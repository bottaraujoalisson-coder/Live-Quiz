import type { LivePixAlertPosition, LivePixUserSettings } from '../types/livepix.ts';

export const LIVEPIX_DEFAULT_WIDGET_WIDTH = 800;
export const LIVEPIX_DEFAULT_WIDGET_HEIGHT = 600;
export const LIVEPIX_WIDGET_PLACEHOLDER = 'https://widget.livepix.gg/embed/...';
export const LIVEPIX_PUBLIC_URL_PLACEHOLDER = 'livepix.gg/seunome';
export const LIVEPIX_BUTTON_URL_PLACEHOLDER = 'https://livepix.gg/seunome';

export function stripControlChars(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function createDefaultLivePixSettings(): LivePixUserSettings {
  return {
    enabled: false,
    publicUrl: '',
    buttonUrl: '',
    widgetUrl: '',
    widgetWidthPx: LIVEPIX_DEFAULT_WIDGET_WIDTH,
    widgetHeightPx: LIVEPIX_DEFAULT_WIDGET_HEIGHT,
    alertPosition: 'top',
  };
}

export function isAllowedLivePixHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'livepix.gg' || lower.endsWith('.livepix.gg');
}

export type LivePixUrlValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

/**
 * Validates and normalizes a LivePix button URL (e.g. "https://livepix.gg/seunome").
 * Accepts empty string (unconfigured), shorthand "@seunome", "livepix.gg/seunome",
 * or full HTTPS URLs on livepix.gg / *.livepix.gg.
 */
export function validateLivePixButtonUrl(raw: unknown): LivePixUrlValidationResult {
  if (raw === null || raw === undefined) {
    return { ok: true, url: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Informe um link válido do LivePix.' };
  }

  const cleaned = stripControlChars(raw).slice(0, 512);
  if (!cleaned) {
    return { ok: true, url: '' };
  }

  if (/^(javascript|data|vbscript):/i.test(cleaned)) {
    return { ok: false, error: 'Link do LivePix inválido.' };
  }

  if (/^@?[a-zA-Z0-9._-]{2,48}$/.test(cleaned)) {
    const handle = cleaned.replace(/^@+/, '');
    return { ok: true, url: `https://livepix.gg/${handle}` };
  }

  const candidate =
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned)
      ? `https://${cleaned}`
      : cleaned;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: 'Link do LivePix inválido. Exemplo: https://livepix.gg/seunome',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      ok: false,
      error: 'O link do LivePix precisa usar HTTPS (ex.: https://livepix.gg/seunome).',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (!isAllowedLivePixHostname(host)) {
    return {
      ok: false,
      error: 'Use um link oficial do LivePix (ex.: https://livepix.gg/seunome).',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/') {
    return {
      ok: false,
      error: 'Informe o link completo do seu LivePix (ex.: https://livepix.gg/seunome).',
    };
  }

  return {
    ok: true,
    url: `https://${host}${cleanPath}${parsed.search}`,
  };
}

export function sanitizeLivePixButtonUrl(raw: unknown): string {
  const checked = validateLivePixButtonUrl(raw);
  return checked.ok ? checked.url : '';
}

/**
 * Validates and normalizes a LivePix embed widget link.
 * Accepts empty string (unconfigured) or an HTTPS URL on livepix.gg / *.livepix.gg
 * (e.g. https://widget.livepix.gg/embed/<id>).
 */
export function validateLivePixWidgetUrl(raw: unknown): LivePixUrlValidationResult {
  if (raw === null || raw === undefined) {
    return { ok: true, url: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Informe um link válido do widget LivePix.' };
  }

  const cleaned = stripControlChars(raw).slice(0, 512);
  if (!cleaned) {
    return { ok: true, url: '' };
  }

  // Allow user convenience when pasting without scheme (e.g. widget.livepix.gg/embed/...)
  const candidate =
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned) &&
    /^(widget\.)?livepix\.gg\//i.test(cleaned)
      ? `https://${cleaned}`
      : cleaned;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: 'Link do widget inválido. Cole o link completo (ex.: https://widget.livepix.gg/embed/...).',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'O link do widget LivePix precisa usar HTTPS (https://widget.livepix.gg/...).',
    };
  }

  if (!isAllowedLivePixHostname(parsed.hostname)) {
    return {
      ok: false,
      error: 'Use apenas links oficiais do LivePix (https://widget.livepix.gg/embed/...).',
    };
  }

  if (!parsed.pathname || parsed.pathname === '/') {
    return {
      ok: false,
      error: 'Cole o link completo do widget (ex.: https://widget.livepix.gg/embed/...).',
    };
  }

  return { ok: true, url: parsed.toString() };
}

export function sanitizeLivePixWidgetUrl(raw: unknown): string | null {
  const checked = validateLivePixWidgetUrl(raw);
  return checked.ok ? checked.url : null;
}

export function maskLivePixWidgetUrl(url: string): string {
  const clean = url.trim();
  if (!clean) return '';
  try {
    const parsed = new URL(clean);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length === 0) return `${parsed.origin}/••••`;
    const last = segments[segments.length - 1] ?? '';
    const maskedLast = last.length > 4 ? `${last.slice(0, 2)}${'•'.repeat(Math.min(12, Math.max(4, last.length - 2)))}` : '••••';
    const prefix = segments.slice(0, -1).join('/');
    return `${parsed.origin}/${prefix ? `${prefix}/` : ''}${maskedLast}`;
  } catch {
    return '••••••••••••••••';
  }
}

/**
 * Validates and normalizes a public LivePix address displayed as plain text inside the live game
 * (e.g., "livepix.gg/seunome"). Accepts full HTTPS URLs, domain + path, or "@seunome" / "seunome".
 * Rejects private widget embed links (widget.livepix.gg/embed/...) so private tokens are never leaked.
 */
export function validateLivePixPublicUrl(raw: unknown): LivePixUrlValidationResult {
  if (raw === null || raw === undefined) {
    return { ok: true, url: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Informe um endereço público válido do LivePix.' };
  }

  const cleaned = stripControlChars(raw).slice(0, 120);
  if (!cleaned) {
    return { ok: true, url: '' };
  }

  if (/^(javascript|data|vbscript):/i.test(cleaned)) {
    return { ok: false, error: 'Endereço do LivePix inválido.' };
  }

  // Handle shorthand "@seunome" or plain handle "seunome"
  if (/^@?[a-zA-Z0-9._-]{2,48}$/.test(cleaned)) {
    const handle = cleaned.replace(/^@+/, '');
    return { ok: true, url: `livepix.gg/${handle}` };
  }

  const candidate = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      error: 'Endereço público inválido. Exemplo: livepix.gg/seunome',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host === 'widget.livepix.gg' || parsed.pathname.toLowerCase().startsWith('/embed/')) {
    return {
      ok: false,
      error:
        'Não cole o link privado do widget aqui. Informe seu endereço público (ex.: livepix.gg/seunome).',
    };
  }

  if (host !== 'livepix.gg') {
    return {
      ok: false,
      error: 'Informe um endereço oficial do LivePix (ex.: livepix.gg/seunome).',
    };
  }

  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (!cleanPath || cleanPath === '/' || !/^\/[a-zA-Z0-9._/-]{1,64}$/.test(cleanPath)) {
    return {
      ok: false,
      error: 'Informe seu usuário no endereço do LivePix (ex.: livepix.gg/seunome).',
    };
  }

  return { ok: true, url: `livepix.gg${cleanPath}` };
}

export function formatLivePixDisplayAddress(raw: string | null | undefined): string {
  if (!raw) return '';
  const checked = validateLivePixPublicUrl(raw);
  return checked.ok ? checked.url : '';
}

export function sanitizeLivePixSettings(
  current: LivePixUserSettings | undefined,
  patch: Partial<Record<keyof LivePixUserSettings, unknown>> | undefined,
): LivePixUserSettings {
  const defaults = createDefaultLivePixSettings();
  const baseUrl = sanitizeLivePixWidgetUrl(current?.widgetUrl) ?? '';
  const basePublicUrl = formatLivePixDisplayAddress(current?.publicUrl);
  const baseButtonUrl =
    sanitizeLivePixButtonUrl(current?.buttonUrl) ||
    (basePublicUrl ? `https://${basePublicUrl}` : '');
  const base: LivePixUserSettings = {
    enabled: typeof current?.enabled === 'boolean' ? current.enabled : defaults.enabled,
    publicUrl: basePublicUrl,
    buttonUrl: baseButtonUrl,
    widgetUrl: baseUrl,
    widgetWidthPx:
      typeof current?.widgetWidthPx === 'number' && Number.isFinite(current.widgetWidthPx)
        ? Math.max(320, Math.min(1920, Math.round(current.widgetWidthPx)))
        : defaults.widgetWidthPx,
    widgetHeightPx:
      typeof current?.widgetHeightPx === 'number' && Number.isFinite(current.widgetHeightPx)
        ? Math.max(240, Math.min(1080, Math.round(current.widgetHeightPx)))
        : defaults.widgetHeightPx,
    alertPosition:
      current?.alertPosition === 'top' ||
      current?.alertPosition === 'center' ||
      current?.alertPosition === 'bottom'
        ? current.alertPosition
        : defaults.alertPosition,
  };

  if (!patch || typeof patch !== 'object') {
    return base;
  }

  if (typeof patch.enabled === 'boolean') {
    base.enabled = patch.enabled;
  }
  if (patch.publicUrl !== undefined) {
    const validatedPublic = validateLivePixPublicUrl(patch.publicUrl);
    if (validatedPublic.ok) {
      base.publicUrl = validatedPublic.url;
    }
  }
  if (patch.buttonUrl !== undefined) {
    const validatedButton = validateLivePixButtonUrl(patch.buttonUrl);
    if (validatedButton.ok) {
      base.buttonUrl = validatedButton.url;
      if (!base.publicUrl && validatedButton.url) {
        const derivedPublic = validateLivePixPublicUrl(validatedButton.url);
        if (derivedPublic.ok) {
          base.publicUrl = derivedPublic.url;
        }
      }
    }
  } else if (!base.buttonUrl && base.publicUrl) {
    base.buttonUrl = `https://${base.publicUrl}`;
  }
  if (patch.widgetUrl !== undefined) {
    const validated = validateLivePixWidgetUrl(patch.widgetUrl);
    if (validated.ok) {
      base.widgetUrl = validated.url;
    }
  }
  if (typeof patch.widgetWidthPx === 'number' && Number.isFinite(patch.widgetWidthPx)) {
    base.widgetWidthPx = Math.max(320, Math.min(1920, Math.round(patch.widgetWidthPx)));
  }
  if (typeof patch.widgetHeightPx === 'number' && Number.isFinite(patch.widgetHeightPx)) {
    base.widgetHeightPx = Math.max(240, Math.min(1080, Math.round(patch.widgetHeightPx)));
  }
  if (
    patch.alertPosition === 'top' ||
    patch.alertPosition === 'center' ||
    patch.alertPosition === 'bottom'
  ) {
    base.alertPosition = patch.alertPosition;
  }

  return base;
}

export function getLivePixAlertPositionClass(position: LivePixAlertPosition): string {
  if (position === 'center') {
    return 'top-1/2 -translate-y-1/2';
  }
  if (position === 'bottom') {
    return 'bottom-4';
  }
  return 'top-3';
}

export interface AutoLivePixWidgetDimensions {
  widthPx: number;
  heightPx: number;
  mode: 'portrait' | 'landscape';
}

/**
 * Automatically computes optimal LivePix iframe dimensions from the active game/screen stage size
 * and selected aspect ratio (Horizontal 16:9 vs Vertical 9:16, Fullscreen, or Camera Split-Screen),
 * ensuring the widget scales proportionally without ever overflowing the game canvas.
 */
export function resolveAutoLivePixWidgetDimensions(
  stageWidth: number,
  stageHeight: number,
  options?: {
    screenAspect?: '16:9' | '9:16';
    compact?: boolean;
  },
): AutoLivePixWidgetDimensions {
  const compact = Boolean(options?.compact);
  const hasMeasuredStage =
    Number.isFinite(stageWidth) &&
    Number.isFinite(stageHeight) &&
    stageWidth >= 120 &&
    stageHeight >= 120;

  const isPortrait = hasMeasuredStage
    ? stageHeight > stageWidth * 1.05
    : options?.screenAspect === '9:16';

  if (!hasMeasuredStage) {
    if (isPortrait) {
      return {
        widthPx: compact ? 300 : 340,
        heightPx: compact ? 180 : 240,
        mode: 'portrait',
      };
    }
    return {
      widthPx: compact ? 420 : 560,
      heightPx: compact ? 250 : 360,
      mode: 'landscape',
    };
  }

  const maxAllowedW = Math.max(120, Math.floor(stageWidth - 16));
  const maxAllowedH = Math.max(100, Math.floor(stageHeight * (compact ? 0.48 : 0.56)));

  if (isPortrait) {
    const targetW = Math.round(stageWidth * 0.92);
    const widthPx = Math.max(120, Math.min(maxAllowedW, 440, targetW));
    const proportionalH = Math.round(widthPx * 0.72);
    const heightCap = Math.min(maxAllowedH, Math.round(stageHeight * (compact ? 0.44 : 0.38)));
    const heightPx = Math.max(100, Math.min(360, heightCap, proportionalH));
    return { widthPx, heightPx, mode: 'portrait' };
  }

  const targetW = Math.round(stageWidth * (compact ? 0.62 : 0.58));
  const widthPx = Math.max(120, Math.min(maxAllowedW, 800, Math.max(300, targetW)));
  const proportionalH = Math.round(widthPx * 0.65);
  const heightPx = Math.max(100, Math.min(600, maxAllowedH, proportionalH));
  return { widthPx, heightPx, mode: 'landscape' };
}

