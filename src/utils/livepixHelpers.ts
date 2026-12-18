import type {
  LivePixAlertPosition,
  LivePixSizeMode,
  LivePixUserSettings,
} from '../types/livepix.ts';

export const LIVEPIX_DEFAULT_WIDGET_WIDTH = 640;
export const LIVEPIX_DEFAULT_WIDGET_HEIGHT = 360;
export const LIVEPIX_DEFAULT_GOAL_WIDTH = 360;
export const LIVEPIX_DEFAULT_GOAL_HEIGHT = 110;
export const LIVEPIX_DEFAULT_QR_WIDTH = 220;
export const LIVEPIX_DEFAULT_QR_HEIGHT = 220;
export const LIVEPIX_MIN_WIDGET_WIDTH = 40;
export const LIVEPIX_MAX_WIDGET_WIDTH = 2400;
export const LIVEPIX_MIN_WIDGET_HEIGHT = 32;
export const LIVEPIX_MAX_WIDGET_HEIGHT = 1400;
export const LIVEPIX_ALERT_WIDTH_PRESETS = [120, 200, 280, 360, 480, 640, 960, 1200] as const;
export const LIVEPIX_GOAL_WIDTH_PRESETS = [140, 200, 260, 320, 360, 460, 640, 960] as const;
export const LIVEPIX_QR_WIDTH_PRESETS = [120, 160, 200, 220, 260, 320, 420] as const;
export const LIVEPIX_WIDGET_PLACEHOLDER = 'https://widget.livepix.gg/embed/... (Widget de Alerta)';
export const LIVEPIX_GOAL_WIDGET_PLACEHOLDER = 'https://widget.livepix.gg/embed/... (Widget de Meta)';
export const LIVEPIX_QR_WIDGET_PLACEHOLDER = 'https://widget.livepix.gg/embed/... (Widget de QR Code)';
export const LIVEPIX_PUBLIC_URL_PLACEHOLDER = 'Ex.: livepix.gg/seunome, sua chave PIX ou aviso livre (opcional)';
export const LIVEPIX_BUTTON_URL_PLACEHOLDER = 'Ex.: https://livepix.gg/seunome, chave PIX ou texto livre (opcional)';

export function stripControlChars(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function clampLivePixWidth(value: unknown, fallback = LIVEPIX_DEFAULT_WIDGET_WIDTH): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(LIVEPIX_MIN_WIDGET_WIDTH, Math.min(LIVEPIX_MAX_WIDGET_WIDTH, Math.round(value)));
}

export function clampLivePixHeight(value: unknown, fallback = LIVEPIX_DEFAULT_WIDGET_HEIGHT): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(LIVEPIX_MIN_WIDGET_HEIGHT, Math.min(LIVEPIX_MAX_WIDGET_HEIGHT, Math.round(value)));
}

export function clampLivePixPercent(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(0, Math.min(100, value));
  return Math.round(clamped * 10) / 10;
}

export function createDefaultLivePixSettings(): LivePixUserSettings {
  return {
    enabled: false,
    publicUrl: '',
    showPublicAddress: true,
    buttonUrl: '',
    widgetUrl: '',
    sizeMode: 'auto',
    widgetWidthPx: LIVEPIX_DEFAULT_WIDGET_WIDTH,
    widgetHeightPx: LIVEPIX_DEFAULT_WIDGET_HEIGHT,
    alertPosition: 'top',
    posXPct: 50,
    posYPct: null,
    goalEnabled: false,
    goalWidgetUrl: '',
    goalSizeMode: 'auto',
    goalWidthPx: LIVEPIX_DEFAULT_GOAL_WIDTH,
    goalHeightPx: LIVEPIX_DEFAULT_GOAL_HEIGHT,
    goalPosition: 'bottom',
    goalPosXPct: 50,
    goalPosYPct: null,
    qrEnabled: false,
    qrWidgetUrl: '',
    qrSizeMode: 'auto',
    qrWidthPx: LIVEPIX_DEFAULT_QR_WIDTH,
    qrHeightPx: LIVEPIX_DEFAULT_QR_HEIGHT,
    qrPosition: 'bottom',
    qrPosXPct: 86,
    qrPosYPct: null,
    hideCurrencySymbol: false,
  };
}

/**
 * Detects whether a text string contains a currency/money symbol such as R$, US$, $, €, £, ¥, ₿, or BRL/USD adjacent to numbers.
 */
export function containsLivePixCurrencySymbol(input: string | null | undefined): boolean {
  if (typeof input !== 'string' || !input) return false;
  // Don't treat URLs/domains as currency strings
  if (/^https?:\/\//i.test(input.trim())) return false;
  return (
    /(?:^|[\s(+-])(?:R\$|US\$|CA\$|A\$|NZ\$|HK\$|MX\$|ARS\$|CLP\$)(?=\s*\d|\s*$|[),.:;!])/i.test(
      input,
    ) ||
    /[€£¥₿¢]/.test(input) ||
    /^\s*(?:R\$|US\$|\$|BRL)\s*$/i.test(input) ||
    /(?:^|[\s(+-])\$\s*(?=\d)/.test(input) ||
    /(?<=\d)\s*\$(?=$|[\s),.:;!])/.test(input) ||
    /(?:^|[\s(+-])(?:BRL|USD|EUR)\s+(?=\d)/i.test(input) ||
    /(?<=\d)\s+(?:BRL|USD|EUR)(?=$|[\s),.:;!])/i.test(input)
  );
}

/**
 * Strips currency symbols (R$, $, US$, €, £, ¥, ₿, BRL) from text while preserving numbers,
 * decimal separators, and surrounding message text.
 */
export function stripLivePixCurrencySymbols(
  input: string | null | undefined,
  hideCurrencySymbol = true,
): string {
  if (typeof input !== 'string') return '';
  if (!hideCurrencySymbol || !input) return input;
  if (/^https?:\/\//i.test(input.trim())) return input;

  // Standalone currency token inside its own DOM node (e.g. <span>R$</span> or <span>$</span>)
  if (/^\s*(?:R\$|US\$|CA\$|A\$|NZ\$|HK\$|MX\$|ARS\$|CLP\$|\$|€|£|¥|₿|¢|BRL)\s*$/i.test(input)) {
    return '';
  }

  let out = input;

  // 1. Compound currency signs like R$, US$, CA$, etc. (with optional trailing non-breaking or normal spaces)
  out = out.replace(
    /(^|[\s(+-])(?:R\$|US\$|CA\$|A\$|NZ\$|HK\$|MX\$|ARS\$|CLP\$)[\s\u00A0]*/gi,
    '$1',
  );

  // 2. Single-character currency signs (€, £, ¥, ₿, ¢) before or after digits
  out = out.replace(/(^|[\s(+-])[€£¥₿¢][\s\u00A0]*(?=\d)/g, '$1');
  out = out.replace(/(?<=\d)[\s\u00A0]*[€£¥₿¢](?=$|[\s),.:;!])/g, '');

  // 3. Dollar sign ($) before or after numbers
  out = out.replace(/(^|[\s(+-])\$[\s\u00A0]*(?=\d)/g, '$1');
  out = out.replace(/(?<=\d)[\s\u00A0]*\$(?=$|[\s),.:;!])/g, '');

  // 4. ISO currency codes (BRL, USD, EUR) adjacent to numbers
  out = out.replace(/(^|[\s(+-])(?:BRL|USD|EUR)[\s\u00A0]+(?=\d)/gi, '$1');
  out = out.replace(/(?<=\d)[\s\u00A0]+(?:BRL|USD|EUR)(?=$|[\s),.:;!])/gi, '');

  // Normalize accidental double spaces introduced by removing a symbol in the middle of a sentence
  out = out.replace(/ {2,}/g, ' ');
  return out;
}

/**
 * Recursively strips currency symbols from LivePix API / WebSocket JSON payloads
 * (such as `formatted: "R$ 1.000,00"`, `message: "Enviou R$ 10,00"`, etc.) without altering URLs or IDs.
 */
export function sanitizeLivePixPayloadCurrency<T>(
  payload: T,
  hideCurrencySymbol = true,
  depth = 0,
): T {
  if (!hideCurrencySymbol || payload === null || payload === undefined || depth > 16) {
    return payload;
  }
  if (typeof payload === 'string') {
    return (
      containsLivePixCurrencySymbol(payload)
        ? stripLivePixCurrencySymbols(payload, true).trim()
        : payload
    ) as unknown as T;
  }
  if (Array.isArray(payload)) {
    return payload.map((item) => sanitizeLivePixPayloadCurrency(item, true, depth + 1)) as unknown as T;
  }
  if (typeof payload === 'object') {
    const record = payload as Record<string, unknown>;
    const clone: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(record)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      if (
        (key === 'currencySymbol' || key === 'symbol' || key === 'currencyPrefix') &&
        typeof val === 'string'
      ) {
        clone[key] = '';
      } else if (typeof val === 'string') {
        clone[key] = containsLivePixCurrencySymbol(val)
          ? stripLivePixCurrencySymbols(val, true).trim()
          : val;
      } else if (val && typeof val === 'object') {
        clone[key] = sanitizeLivePixPayloadCurrency(val, true, depth + 1);
      } else {
        clone[key] = val;
      }
    }
    return clone as T;
  }
  return payload;
}

/**
 * Resolves the iframe `src` to use for a validated LivePix embed widget URL.
 * When `hideCurrencySymbol` is enabled, routes `/embed/<widgetId>` through the same-origin
 * currency-scrubbing wrapper (`/embed/<widgetId>?hideCurrency=1`) so `R$` / `$` never appears on stream.
 */
export function resolveLivePixEmbedIframeSrc(
  safeWidgetUrl: string | null | undefined,
  hideCurrencySymbol?: boolean,
): string | null {
  if (!safeWidgetUrl) return null;
  if (!hideCurrencySymbol) return safeWidgetUrl;
  try {
    const parsed = new URL(safeWidgetUrl);
    if (
      isAllowedLivePixHostname(parsed.hostname) &&
      /^\/embed\/[a-zA-Z0-9_-]{4,128}\/?$/.test(parsed.pathname)
    ) {
      const cleanPath = parsed.pathname.replace(/\/+$/, '');
      const search = new URLSearchParams(parsed.search);
      search.set('hideCurrency', '1');
      return `${cleanPath}?${search.toString()}`;
    }
  } catch {
    // Fallback to original URL if parsing fails
  }
  return safeWidgetUrl;
}

export function isAnyLivePixWidgetEnabled(settings?: LivePixUserSettings | null): boolean {
  return Boolean(settings?.enabled || settings?.goalEnabled || settings?.qrEnabled);
}

export function isAllowedLivePixHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'livepix.gg' || lower.endsWith('.livepix.gg');
}

export type LivePixUrlValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

/**
 * Resolves a safe HTTP(S) href if the user's input is a web link/domain; returns null for plain free text.
 */
export function resolveLivePixHref(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = stripControlChars(raw).slice(0, 512);
  if (!cleaned || /\s/.test(cleaned)) return null;
  if (/^(javascript|data|vbscript):/i.test(cleaned)) return null;

  const hasExplicitScheme = /^https?:\/\//i.test(cleaned);
  const looksLikeDomain = /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+([/?#].*)?$/.test(cleaned);
  if (!hasExplicitScheme && !looksLikeDomain) return null;

  const candidate = hasExplicitScheme ? cleaned : `https://${cleaned}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates the user's LivePix link or custom text field.
 * Completely optional (empty allowed) and accepts any free text or URL at the user's discretion,
 * blocking only unsafe script schemes (javascript:, data:, vbscript:).
 */
export function validateLivePixButtonUrl(raw: unknown): LivePixUrlValidationResult {
  if (raw === null || raw === undefined) {
    return { ok: true, url: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Valor inválido para o campo do LivePix.' };
  }

  const cleaned = stripControlChars(raw).slice(0, 512);
  if (!cleaned) {
    return { ok: true, url: '' };
  }

  if (/^(javascript|data|vbscript):/i.test(cleaned)) {
    return { ok: false, error: 'Conteúdo não permitido neste campo.' };
  }

  return { ok: true, url: cleaned };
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

  if (parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) {
    return {
      ok: false,
      error: 'Link do widget LivePix inválido (não informe credenciais ou portas personalizadas).',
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
 * Validates the public LivePix text/address displayed as plain text inside the live game.
 * Completely optional (empty allowed) and accepts any free text or URL at the user's discretion.
 * Still blocks unsafe XSS schemes and private widget.livepix.gg/embed/ tokens so secret tokens are never leaked.
 */
export function validateLivePixPublicUrl(raw: unknown): LivePixUrlValidationResult {
  if (raw === null || raw === undefined) {
    return { ok: true, url: '' };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Valor inválido para o texto exibido no jogo.' };
  }

  const cleaned = stripControlChars(raw).slice(0, 160);
  if (!cleaned) {
    return { ok: true, url: '' };
  }

  if (/^(javascript|data|vbscript):/i.test(cleaned)) {
    return { ok: false, error: 'Conteúdo não permitido neste campo.' };
  }

  if (/widget\.livepix\.gg\/embed\//i.test(cleaned)) {
    return {
      ok: false,
      error:
        'Não cole o link privado do widget aqui para não expor seu token. Informe seu link público ou texto livre.',
    };
  }

  return { ok: true, url: cleaned };
}

export function formatLivePixDisplayAddress(
  raw: string | null | undefined,
  options?: { hideCurrencySymbol?: boolean },
): string {
  if (!raw) return '';
  const checked = validateLivePixPublicUrl(raw);
  if (!checked.ok) return '';
  return options?.hideCurrencySymbol
    ? stripLivePixCurrencySymbols(checked.url, true).trim()
    : checked.url;
}

export function sanitizeLivePixSettings(
  current: LivePixUserSettings | undefined,
  patch: Partial<Record<keyof LivePixUserSettings, unknown>> | undefined,
): LivePixUserSettings {
  const defaults = createDefaultLivePixSettings();
  const baseUrl = sanitizeLivePixWidgetUrl(current?.widgetUrl) ?? '';
  const baseGoalUrl = sanitizeLivePixWidgetUrl(current?.goalWidgetUrl) ?? '';
  const baseQrUrl = sanitizeLivePixWidgetUrl(current?.qrWidgetUrl) ?? '';
  const basePublicUrl = formatLivePixDisplayAddress(current?.publicUrl);
  const baseButtonUrl = sanitizeLivePixButtonUrl(current?.buttonUrl);
  const base: LivePixUserSettings = {
    enabled: typeof current?.enabled === 'boolean' ? current.enabled : defaults.enabled,
    publicUrl: basePublicUrl,
    showPublicAddress:
      typeof current?.showPublicAddress === 'boolean'
        ? current.showPublicAddress
        : defaults.showPublicAddress,
    buttonUrl: baseButtonUrl,
    widgetUrl: baseUrl,
    sizeMode:
      current?.sizeMode === 'custom' || current?.sizeMode === 'auto'
        ? current.sizeMode
        : defaults.sizeMode,
    widgetWidthPx: clampLivePixWidth(current?.widgetWidthPx, defaults.widgetWidthPx),
    widgetHeightPx: clampLivePixHeight(current?.widgetHeightPx, defaults.widgetHeightPx),
    alertPosition:
      current?.alertPosition === 'top' ||
      current?.alertPosition === 'center' ||
      current?.alertPosition === 'bottom'
        ? current.alertPosition
        : defaults.alertPosition,
    posXPct: clampLivePixPercent(current?.posXPct, 50),
    posYPct:
      current?.posYPct === null || current?.posYPct === undefined
        ? null
        : clampLivePixPercent(current.posYPct, 50),
    goalEnabled:
      typeof current?.goalEnabled === 'boolean'
        ? current.goalEnabled
        : Boolean(defaults.goalEnabled),
    goalWidgetUrl: baseGoalUrl,
    goalSizeMode:
      current?.goalSizeMode === 'custom' || current?.goalSizeMode === 'auto'
        ? current.goalSizeMode
        : defaults.goalSizeMode,
    goalWidthPx: clampLivePixWidth(
      current?.goalWidthPx,
      defaults.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH,
    ),
    goalHeightPx: clampLivePixHeight(
      current?.goalHeightPx,
      defaults.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT,
    ),
    goalPosition:
      current?.goalPosition === 'top' ||
      current?.goalPosition === 'center' ||
      current?.goalPosition === 'bottom'
        ? current.goalPosition
        : (defaults.goalPosition ?? 'bottom'),
    goalPosXPct: clampLivePixPercent(current?.goalPosXPct, 50),
    goalPosYPct:
      current?.goalPosYPct === null || current?.goalPosYPct === undefined
        ? null
        : clampLivePixPercent(current.goalPosYPct, 50),
    qrEnabled:
      typeof current?.qrEnabled === 'boolean'
        ? current.qrEnabled
        : Boolean(defaults.qrEnabled),
    qrWidgetUrl: baseQrUrl,
    qrSizeMode:
      current?.qrSizeMode === 'custom' || current?.qrSizeMode === 'auto'
        ? current.qrSizeMode
        : defaults.qrSizeMode,
    qrWidthPx: clampLivePixWidth(
      current?.qrWidthPx,
      defaults.qrWidthPx ?? LIVEPIX_DEFAULT_QR_WIDTH,
    ),
    qrHeightPx: clampLivePixHeight(
      current?.qrHeightPx,
      defaults.qrHeightPx ?? LIVEPIX_DEFAULT_QR_HEIGHT,
    ),
    qrPosition:
      current?.qrPosition === 'top' ||
      current?.qrPosition === 'center' ||
      current?.qrPosition === 'bottom'
        ? current.qrPosition
        : (defaults.qrPosition ?? 'bottom'),
    qrPosXPct: clampLivePixPercent(current?.qrPosXPct, defaults.qrPosXPct ?? 86),
    qrPosYPct:
      current?.qrPosYPct === null || current?.qrPosYPct === undefined
        ? null
        : clampLivePixPercent(current.qrPosYPct, 50),
    hideCurrencySymbol:
      typeof current?.hideCurrencySymbol === 'boolean'
        ? current.hideCurrencySymbol
        : Boolean(defaults.hideCurrencySymbol),
  };

  if (!patch || typeof patch !== 'object') {
    return base;
  }

  if (typeof patch.enabled === 'boolean') {
    base.enabled = patch.enabled;
  }
  if (typeof patch.showPublicAddress === 'boolean') {
    base.showPublicAddress = patch.showPublicAddress;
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
    }
  }
  if (patch.widgetUrl !== undefined) {
    const validated = validateLivePixWidgetUrl(patch.widgetUrl);
    if (validated.ok) {
      base.widgetUrl = validated.url;
    }
  }
  if (patch.sizeMode === 'auto' || patch.sizeMode === 'custom') {
    base.sizeMode = patch.sizeMode;
  }
  if (typeof patch.widgetWidthPx === 'number' && Number.isFinite(patch.widgetWidthPx)) {
    base.widgetWidthPx = clampLivePixWidth(patch.widgetWidthPx, base.widgetWidthPx);
  }
  if (typeof patch.widgetHeightPx === 'number' && Number.isFinite(patch.widgetHeightPx)) {
    base.widgetHeightPx = clampLivePixHeight(patch.widgetHeightPx, base.widgetHeightPx);
  }
  if (
    patch.alertPosition === 'top' ||
    patch.alertPosition === 'center' ||
    patch.alertPosition === 'bottom'
  ) {
    base.alertPosition = patch.alertPosition;
  }
  if (typeof patch.posXPct === 'number' && Number.isFinite(patch.posXPct)) {
    base.posXPct = clampLivePixPercent(patch.posXPct, base.posXPct ?? 50);
  }
  if (patch.posYPct === null) {
    base.posYPct = null;
  } else if (typeof patch.posYPct === 'number' && Number.isFinite(patch.posYPct)) {
    base.posYPct = clampLivePixPercent(patch.posYPct, 50);
  }

  // Goal widget fields
  if (typeof patch.goalEnabled === 'boolean') {
    base.goalEnabled = patch.goalEnabled;
  }
  if (patch.goalWidgetUrl !== undefined) {
    const validatedGoal = validateLivePixWidgetUrl(patch.goalWidgetUrl);
    if (validatedGoal.ok) {
      base.goalWidgetUrl = validatedGoal.url;
    }
  }
  if (patch.goalSizeMode === 'auto' || patch.goalSizeMode === 'custom') {
    base.goalSizeMode = patch.goalSizeMode;
  }
  if (typeof patch.goalWidthPx === 'number' && Number.isFinite(patch.goalWidthPx)) {
    base.goalWidthPx = clampLivePixWidth(
      patch.goalWidthPx,
      base.goalWidthPx ?? LIVEPIX_DEFAULT_GOAL_WIDTH,
    );
  }
  if (typeof patch.goalHeightPx === 'number' && Number.isFinite(patch.goalHeightPx)) {
    base.goalHeightPx = clampLivePixHeight(
      patch.goalHeightPx,
      base.goalHeightPx ?? LIVEPIX_DEFAULT_GOAL_HEIGHT,
    );
  }
  if (
    patch.goalPosition === 'top' ||
    patch.goalPosition === 'center' ||
    patch.goalPosition === 'bottom'
  ) {
    base.goalPosition = patch.goalPosition;
  }
  if (typeof patch.goalPosXPct === 'number' && Number.isFinite(patch.goalPosXPct)) {
    base.goalPosXPct = clampLivePixPercent(patch.goalPosXPct, base.goalPosXPct ?? 50);
  }
  if (patch.goalPosYPct === null) {
    base.goalPosYPct = null;
  } else if (typeof patch.goalPosYPct === 'number' && Number.isFinite(patch.goalPosYPct)) {
    base.goalPosYPct = clampLivePixPercent(patch.goalPosYPct, 50);
  }

  // QR Code widget fields
  if (typeof patch.qrEnabled === 'boolean') {
    base.qrEnabled = patch.qrEnabled;
  }
  if (patch.qrWidgetUrl !== undefined) {
    const validatedQr = validateLivePixWidgetUrl(patch.qrWidgetUrl);
    if (validatedQr.ok) {
      base.qrWidgetUrl = validatedQr.url;
    }
  }
  if (patch.qrSizeMode === 'auto' || patch.qrSizeMode === 'custom') {
    base.qrSizeMode = patch.qrSizeMode;
  }
  if (typeof patch.qrWidthPx === 'number' && Number.isFinite(patch.qrWidthPx)) {
    base.qrWidthPx = clampLivePixWidth(
      patch.qrWidthPx,
      base.qrWidthPx ?? LIVEPIX_DEFAULT_QR_WIDTH,
    );
  }
  if (typeof patch.qrHeightPx === 'number' && Number.isFinite(patch.qrHeightPx)) {
    base.qrHeightPx = clampLivePixHeight(
      patch.qrHeightPx,
      base.qrHeightPx ?? LIVEPIX_DEFAULT_QR_HEIGHT,
    );
  }
  if (
    patch.qrPosition === 'top' ||
    patch.qrPosition === 'center' ||
    patch.qrPosition === 'bottom'
  ) {
    base.qrPosition = patch.qrPosition;
  }
  if (typeof patch.qrPosXPct === 'number' && Number.isFinite(patch.qrPosXPct)) {
    base.qrPosXPct = clampLivePixPercent(patch.qrPosXPct, base.qrPosXPct ?? 86);
  }
  if (patch.qrPosYPct === null) {
    base.qrPosYPct = null;
  } else if (typeof patch.qrPosYPct === 'number' && Number.isFinite(patch.qrPosYPct)) {
    base.qrPosYPct = clampLivePixPercent(patch.qrPosYPct, 50);
  }

  if (typeof patch.hideCurrencySymbol === 'boolean') {
    base.hideCurrencySymbol = patch.hideCurrencySymbol;
  }

  return base;
}

export function getLivePixAlertPositionClass(position: LivePixAlertPosition): string {
  if (position === 'center') {
    return 'top-1/2 -translate-y-1/2';
  }
  if (position === 'bottom') {
    return 'bottom-2';
  }
  return 'top-3';
}

export interface AutoLivePixWidgetDimensions {
  widthPx: number;
  heightPx: number;
  mode: 'portrait' | 'landscape';
}

/**
 * Automatically computes compact, balanced LivePix iframe dimensions from the active game/screen
 * stage size and selected aspect ratio, keeping the card sleek and unobstructed on screen.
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
        widthPx: compact ? 240 : 270,
        heightPx: compact ? 108 : 124,
        mode: 'portrait',
      };
    }
    return {
      widthPx: compact ? 360 : 460,
      heightPx: compact ? 180 : 240,
      mode: 'landscape',
    };
  }

  const maxAllowedW = Math.max(120, Math.floor(stageWidth - 20));
  const maxAllowedH = Math.max(92, Math.floor(stageHeight * (compact ? 0.36 : 0.42)));

  if (isPortrait) {
    const targetW = Math.round(stageWidth * (compact ? 0.74 : 0.78));
    const widthPx = Math.max(120, Math.min(maxAllowedW, 330, targetW));
    const proportionalH = Math.round(widthPx * 0.44);
    const heightCap = Math.min(maxAllowedH, Math.round(stageHeight * (compact ? 0.30 : 0.26)));
    const heightPx = Math.max(92, Math.min(185, heightCap, proportionalH));
    return { widthPx, heightPx, mode: 'portrait' };
  }

  const targetW = Math.round(stageWidth * (compact ? 0.50 : 0.48));
  const widthPx = Math.max(120, Math.min(maxAllowedW, 640, Math.max(260, targetW)));
  const proportionalH = Math.round(widthPx * 0.50);
  const heightPx = Math.max(92, Math.min(420, maxAllowedH, proportionalH));
  return { widthPx, heightPx, mode: 'landscape' };
}

export function resolveAutoLivePixGoalDimensions(
  stageWidth: number,
  stageHeight: number,
  options?: {
    screenAspect?: '16:9' | '9:16';
    compact?: boolean;
  },
): AutoLivePixWidgetDimensions {
  const baseAuto = resolveAutoLivePixWidgetDimensions(stageWidth, stageHeight, options);
  if (baseAuto.mode === 'portrait') {
    const widthPx = Math.max(140, Math.min(310, Math.round(baseAuto.widthPx * 0.94)));
    const heightPx = Math.max(56, Math.min(115, Math.round(widthPx * 0.32)));
    return { widthPx, heightPx, mode: 'portrait' };
  }
  const widthPx = Math.max(200, Math.min(460, Math.round(baseAuto.widthPx * 0.85)));
  const heightPx = Math.max(64, Math.min(140, Math.round(widthPx * 0.30)));
  return { widthPx, heightPx, mode: 'landscape' };
}

export function resolveAutoLivePixQrDimensions(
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
    const side = isPortrait ? (compact ? 128 : 148) : compact ? 168 : 200;
    return { widthPx: side, heightPx: side, mode: isPortrait ? 'portrait' : 'landscape' };
  }

  if (isPortrait) {
    const side = Math.max(
      96,
      Math.min(190, Math.round(Math.min(stageWidth * (compact ? 0.32 : 0.36), stageHeight * 0.24))),
    );
    return { widthPx: side, heightPx: side, mode: 'portrait' };
  }

  const side = Math.max(
    120,
    Math.min(240, Math.round(Math.min(stageWidth * (compact ? 0.19 : 0.21), stageHeight * 0.34))),
  );
  return { widthPx: side, heightPx: side, mode: 'landscape' };
}

export interface LivePixOverlayBox {
  sizeMode: LivePixSizeMode;
  widthPx: number;
  heightPx: number;
  mode: 'portrait' | 'landscape';
  posXPct: number;
  posYPct: number | null;
  alertPosition: LivePixAlertPosition;
}

export function resolveLivePixOverlayBox(
  settings: LivePixUserSettings,
  stageWidth: number,
  stageHeight: number,
  options?: {
    screenAspect?: '16:9' | '9:16';
    compact?: boolean;
  },
): LivePixOverlayBox {
  const autoDims = resolveAutoLivePixWidgetDimensions(stageWidth, stageHeight, options);
  const sizeMode: LivePixSizeMode = settings.sizeMode === 'custom' ? 'custom' : 'auto';
  const widthPx =
    sizeMode === 'custom'
      ? clampLivePixWidth(settings.widgetWidthPx, autoDims.widthPx)
      : autoDims.widthPx;
  const heightPx =
    sizeMode === 'custom'
      ? clampLivePixHeight(settings.widgetHeightPx, autoDims.heightPx)
      : autoDims.heightPx;

  const posXPct = clampLivePixPercent(settings.posXPct, 50);
  const posYPct =
    settings.posYPct === null || settings.posYPct === undefined
      ? null
      : clampLivePixPercent(settings.posYPct, 50);

  return {
    sizeMode,
    widthPx,
    heightPx,
    mode: autoDims.mode,
    posXPct,
    posYPct,
    alertPosition: settings.alertPosition,
  };
}

export function resolveLivePixGoalOverlayBox(
  settings: LivePixUserSettings,
  stageWidth: number,
  stageHeight: number,
  options?: {
    screenAspect?: '16:9' | '9:16';
    compact?: boolean;
  },
): LivePixOverlayBox {
  const autoDims = resolveAutoLivePixGoalDimensions(stageWidth, stageHeight, options);
  const sizeMode: LivePixSizeMode = settings.goalSizeMode === 'custom' ? 'custom' : 'auto';
  const widthPx =
    sizeMode === 'custom'
      ? clampLivePixWidth(settings.goalWidthPx, autoDims.widthPx)
      : autoDims.widthPx;
  const heightPx =
    sizeMode === 'custom'
      ? clampLivePixHeight(settings.goalHeightPx, autoDims.heightPx)
      : autoDims.heightPx;

  const posXPct = clampLivePixPercent(settings.goalPosXPct, 50);
  const posYPct =
    settings.goalPosYPct === null || settings.goalPosYPct === undefined
      ? null
      : clampLivePixPercent(settings.goalPosYPct, 50);
  const alertPosition: LivePixAlertPosition =
    settings.goalPosition === 'top' ||
    settings.goalPosition === 'center' ||
    settings.goalPosition === 'bottom'
      ? settings.goalPosition
      : 'bottom';

  return {
    sizeMode,
    widthPx,
    heightPx,
    mode: autoDims.mode,
    posXPct,
    posYPct,
    alertPosition,
  };
}

export function resolveLivePixQrOverlayBox(
  settings: LivePixUserSettings,
  stageWidth: number,
  stageHeight: number,
  options?: {
    screenAspect?: '16:9' | '9:16';
    compact?: boolean;
  },
): LivePixOverlayBox {
  const autoDims = resolveAutoLivePixQrDimensions(stageWidth, stageHeight, options);
  const sizeMode: LivePixSizeMode = settings.qrSizeMode === 'custom' ? 'custom' : 'auto';
  const widthPx =
    sizeMode === 'custom'
      ? clampLivePixWidth(settings.qrWidthPx, autoDims.widthPx)
      : autoDims.widthPx;
  const heightPx =
    sizeMode === 'custom'
      ? clampLivePixHeight(settings.qrHeightPx, autoDims.heightPx)
      : autoDims.heightPx;

  const posXPct = clampLivePixPercent(settings.qrPosXPct, 86);
  const posYPct =
    settings.qrPosYPct === null || settings.qrPosYPct === undefined
      ? null
      : clampLivePixPercent(settings.qrPosYPct, 50);
  const alertPosition: LivePixAlertPosition =
    settings.qrPosition === 'top' ||
    settings.qrPosition === 'center' ||
    settings.qrPosition === 'bottom'
      ? settings.qrPosition
      : 'bottom';

  return {
    sizeMode,
    widthPx,
    heightPx,
    mode: autoDims.mode,
    posXPct,
    posYPct,
    alertPosition,
  };
}

export function getReferenceStageWidth(screenAspect: '16:9' | '9:16'): number {
  return screenAspect === '9:16' ? 420 : 960;
}

export function resolvePreviewScaledDimensions(
  widthPx: number,
  heightPx: number,
  previewStageWidth: number,
  screenAspect: '16:9' | '9:16',
  customReferenceWidth?: number,
): { widthPx: number; heightPx: number; scale: number } {
  const refW =
    typeof customReferenceWidth === 'number' &&
    Number.isFinite(customReferenceWidth) &&
    customReferenceWidth >= 240
      ? customReferenceWidth
      : getReferenceStageWidth(screenAspect);
  const safePreviewW = previewStageWidth > 40 ? previewStageWidth : screenAspect === '9:16' ? 280 : 520;
  const scale = safePreviewW / refW;
  return {
    widthPx: Math.max(20, Math.min(safePreviewW, Math.round(widthPx * scale))),
    heightPx: Math.max(16, Math.round(heightPx * scale)),
    scale,
  };
}

export const LIVEPIX_IFRAME_MIN_WIDTH = 440;
export const LIVEPIX_IFRAME_MIN_HEIGHT = 140;

export interface LivePixIframeViewportTransform {
  iframeWidthPx: number;
  iframeHeightPx: number;
  scale: number;
}

/**
 * Computes an adaptive inner iframe layout size + CSS uniform scale so the LivePix
 * widget content scales proportionally to fit any user-chosen width/height without
 * clipping text or alerts inside narrow or short containers.
 */
export function resolveLivePixIframeTransform(
  containerWidthPx: number,
  containerHeightPx: number,
): LivePixIframeViewportTransform {
  const safeW = Math.max(
    16,
    Number.isFinite(containerWidthPx) ? containerWidthPx : LIVEPIX_IFRAME_MIN_WIDTH,
  );
  const safeH = Math.max(
    10,
    Number.isFinite(containerHeightPx) ? containerHeightPx : LIVEPIX_IFRAME_MIN_HEIGHT,
  );

  const scaleX = safeW < LIVEPIX_IFRAME_MIN_WIDTH ? safeW / LIVEPIX_IFRAME_MIN_WIDTH : 1;
  const scaleY = safeH < LIVEPIX_IFRAME_MIN_HEIGHT ? safeH / LIVEPIX_IFRAME_MIN_HEIGHT : 1;
  const scale = Math.max(0.04, Math.min(1, scaleX, scaleY));

  return {
    iframeWidthPx: Math.round((safeW / scale) * 10) / 10,
    iframeHeightPx: Math.round((safeH / scale) * 10) / 10,
    scale: Math.round(scale * 10000) / 10000,
  };
}
