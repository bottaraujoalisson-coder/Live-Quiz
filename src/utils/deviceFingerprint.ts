/**
 * Coletor client-side de Device Fingerprint baseado em sinais estáveis do navegador/hardware.
 *
 * Privacidade:
 * - Gera apenas um resumo determinístico (SHA-256 hex) no navegador;
 * - No servidor (Express / Edge Function), esse valor ainda recebe um hash HMAC-SHA-256
 *   com pepper secreto antes de ser persistido em `public.user_devices` e `public.app_accounts`.
 */

let cachedFingerprintPromise: Promise<string | null> | null = null;

function probeCanvasSignal(): string {
  try {
    if (typeof document === 'undefined') return 'no-doc';
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-2d';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 220, 40);
    ctx.fillStyle = '#00e5ff';
    ctx.fillText('LevelUpLive-FP-v1', 6, 8);
    ctx.strokeStyle = '#ff1e56';
    ctx.beginPath();
    ctx.arc(180, 20, 12, 0, Math.PI * 2);
    ctx.stroke();
    return canvas.toDataURL().slice(0, 160);
  } catch {
    return 'canvas-err';
  }
}

function probeWebglSignal(): string {
  try {
    if (typeof document === 'undefined') return 'no-doc';
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'no-webgl';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (!dbg) return String(gl.getParameter(gl.VERSION) || 'webgl');
    const vendor = String(gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) || '');
    const renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
    return `${vendor}|${renderer}`;
  } catch {
    return 'webgl-err';
  }
}

function fallbackDeterministicHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const part1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const part2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${part1}${part2}${part1}${part2}`;
}

async function sha256HexClient(raw: string): Promise<string> {
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const encoded = new TextEncoder().encode(raw);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      const bytes = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < bytes.length; i += 1) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return hex;
    }
  } catch {
    // Fallback determinístico em contextos sem Web Crypto (ex.: HTTP não-local)
  }
  return fallbackDeterministicHex(raw);
}

export async function collectClientDeviceFingerprint(): Promise<string | null> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return null;
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  const tz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch {
      return '';
    }
  })();

  const signals = [
    'v1',
    navigator.userAgent || '',
    navigator.language || '',
    Array.isArray(navigator.languages) ? navigator.languages.join(',') : '',
    navigator.platform || '',
    String(navigator.hardwareConcurrency ?? ''),
    String(nav.deviceMemory ?? ''),
    String(navigator.maxTouchPoints ?? ''),
    typeof screen !== 'undefined'
      ? `${screen.width}x${screen.height}x${screen.colorDepth}`
      : '',
    String(window.devicePixelRatio ?? ''),
    tz,
    probeWebglSignal(),
    probeCanvasSignal(),
  ].join('||');

  return sha256HexClient(signals);
}

export function getClientDeviceFingerprint(): Promise<string | null> {
  if (!cachedFingerprintPromise) {
    cachedFingerprintPromise = collectClientDeviceFingerprint().catch(() => null);
  }
  return cachedFingerprintPromise;
}

export function resetClientDeviceFingerprintCache(): void {
  cachedFingerprintPromise = null;
}
