import type { LivePixAlertPosition, LivePixUserSettings } from '../types/livepix.ts';

export const LIVEPIX_DEFAULT_WIDGET_WIDTH = 800;
export const LIVEPIX_DEFAULT_WIDGET_HEIGHT = 600;
export const LIVEPIX_WIDGET_PLACEHOLDER = 'https://widget.livepix.gg/embed/...';

export function stripControlChars(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function createDefaultLivePixSettings(): LivePixUserSettings {
  return {
    enabled: false,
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

export function sanitizeLivePixSettings(
  current: LivePixUserSettings | undefined,
  patch: Partial<Record<keyof LivePixUserSettings, unknown>> | undefined,
): LivePixUserSettings {
  const defaults = createDefaultLivePixSettings();
  const baseUrl = sanitizeLivePixWidgetUrl(current?.widgetUrl) ?? '';
  const base: LivePixUserSettings = {
    enabled: typeof current?.enabled === 'boolean' ? current.enabled : defaults.enabled,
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
