import {
  isValidPartnerReferralCode,
  normalizePartnerReferralCode,
} from './partnerHelpers';

const REF_STORAGE_KEY = 'levelup_partner_ref_code_v1';
const REF_COOKIE_NAME = 'lvl_ref_code';
const REF_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

interface StoredReferralPayload {
  code: string;
  capturedAt: number;
  expiresAt: number;
}

function readCookieValue(name: string): string {
  if (typeof document === 'undefined' || !document.cookie) return '';
  const pairs = document.cookie.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    if (key !== name) continue;
    try {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    } catch {
      return '';
    }
  }
  return '';
}

function writeCookieValue(name: string, value: string, maxAgeSeconds: number): void {
  if (typeof document === 'undefined') return;
  try {
    const secure =
      typeof window !== 'undefined' && window.location?.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie restrictions (e.g. strict browser privacy modes)
  }
}

function readJsonStorage(storage: Storage | undefined): string {
  if (!storage) return '';
  try {
    const raw = storage.getItem(REF_STORAGE_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as Partial<StoredReferralPayload>;
    if (!parsed || typeof parsed.code !== 'string') return '';
    if (typeof parsed.expiresAt === 'number' && Date.now() > parsed.expiresAt) {
      storage.removeItem(REF_STORAGE_KEY);
      return '';
    }
    const normalized = normalizePartnerReferralCode(parsed.code);
    return isValidPartnerReferralCode(normalized) ? normalized : '';
  } catch {
    return '';
  }
}

function writeJsonStorage(storage: Storage | undefined, code: string): void {
  if (!storage) return;
  try {
    const now = Date.now();
    const payload: StoredReferralPayload = {
      code,
      capturedAt: now,
      expiresAt: now + REF_TTL_MS,
    };
    storage.setItem(REF_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota or privacy errors
  }
}

/**
 * Extracts a referral code from URL search params (?ref=CODE or ?codigo=CODE).
 */
export function extractReferralCodeFromSearch(search: string): string {
  if (!search) return '';
  try {
    const params = new URLSearchParams(search);
    const raw = params.get('ref') || params.get('codigo') || '';
    const normalized = normalizePartnerReferralCode(raw);
    return isValidPartnerReferralCode(normalized) ? normalized : '';
  } catch {
    return '';
  }
}

/**
 * Captures and persists the referral code across sessionStorage, localStorage,
 * and a SameSite=Lax cookie so tracking never depends solely on cookies.
 */
export function captureReferralCodeFromUrl(search?: string): string {
  const query = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  const fromUrl = extractReferralCodeFromSearch(query);
  if (fromUrl) {
    if (typeof window !== 'undefined') {
      writeJsonStorage(window.sessionStorage, fromUrl);
      writeJsonStorage(window.localStorage, fromUrl);
    }
    writeCookieValue(REF_COOKIE_NAME, fromUrl, Math.floor(REF_TTL_MS / 1000));
    return fromUrl;
  }
  return getCapturedReferralCode();
}

/**
 * Resolves the active referral code from URL -> sessionStorage -> localStorage -> cookie.
 */
export function getCapturedReferralCode(): string {
  if (typeof window !== 'undefined') {
    const fromUrl = extractReferralCodeFromSearch(window.location.search);
    if (fromUrl) return fromUrl;

    const fromSession = readJsonStorage(window.sessionStorage);
    if (fromSession) return fromSession;

    const fromLocal = readJsonStorage(window.localStorage);
    if (fromLocal) return fromLocal;
  }

  const fromCookie = normalizePartnerReferralCode(readCookieValue(REF_COOKIE_NAME));
  return isValidPartnerReferralCode(fromCookie) ? fromCookie : '';
}

/**
 * Clears all stored referral code layers once registration completes.
 */
export function clearCapturedReferralCode(): void {
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem(REF_STORAGE_KEY);
    } catch {
      // ignore
    }
    try {
      window.localStorage.removeItem(REF_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  writeCookieValue(REF_COOKIE_NAME, '', 0);
}

/**
 * Detects whether the current pathname is the dedicated registration route (/cadastro).
 */
export function isDirectRegisterPath(pathname: string): boolean {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '');
  return clean === '/cadastro' || clean === '/register';
}
