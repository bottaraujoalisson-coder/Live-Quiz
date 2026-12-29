import type { TikTokAccountBinding } from '../types/account.ts';
import { DEFAULT_TIKTOK_USERNAME, sanitizeUsername } from './tiktokHelpers.ts';

export const PERMANENT_TIKTOK_BINDING_LOCK_MESSAGE =
  'Seu @ do TikTok já está vinculado permanentemente à sua conta e não pode ser alterado. Para alterar o @, entre em contato com o suporte.';

export const REQUIRE_TIKTOK_BINDING_FIRST_MESSAGE =
  'Vincule primeiro o seu @ do TikTok para liberar a sincronização e o início da live.';

export const CONFIRM_TIKTOK_BINDING_REQUIRED_MESSAGE =
  'Revise o @ informado e marque a caixa de confirmação antes de concluir a vinculação.';

export interface ResolvedTikTokBindingState {
  /** Normalized clean handle (without @) if genuinely bound, or null when blank/unbound */
  boundHandle: string | null;
  /** True when the account has a real non-placeholder bound @ */
  hasBoundHandle: boolean;
  /** True when a non-admin user is permanently locked to their bound @ (must contact support to change) */
  isLockedForUser: boolean;
  /** True when the user can edit the @ field in the toolbar */
  canEditHandle: boolean;
  /** True when binding a @ requires showing the confirmation review modal */
  requiresConfirmationModal: boolean;
  /** True when starting the live requires a successful live sync verification first */
  requiresSyncVerification: boolean;
}

/**
 * Extracts a genuinely bound TikTok @handle (without leading @), returning null
 * if empty, invalid, or equal to the legacy placeholder ('aladdin_ofc' / 'tiktok').
 */
export function extractBoundTikTokHandle(
  rawHandle?: string | null,
): string | null {
  if (typeof rawHandle !== 'string') return null;
  const trimmed = rawHandle.trim();
  if (!trimmed) return null;
  const check = sanitizeUsername(trimmed);
  if (!check.ok) return null;
  const lower = check.username.toLowerCase();
  if (!lower || lower === 'tiktok' || lower === DEFAULT_TIKTOK_USERNAME.toLowerCase()) {
    return null;
  }
  return check.username;
}

/**
 * Resolves the active bound handle from account fields, prioritizing tiktokBinding.username,
 * then account.tiktokUsername, then settings.tiktokUsername — always ignoring placeholders.
 */
export function resolveAccountBoundHandle(input: {
  tiktokBinding?: TikTokAccountBinding | null;
  tiktokUsername?: string | null;
  settingsTikTokUsername?: string | null;
}): string | null {
  return (
    extractBoundTikTokHandle(input.tiktokBinding?.username) ??
    extractBoundTikTokHandle(input.tiktokUsername) ??
    extractBoundTikTokHandle(input.settingsTikTokUsername) ??
    null
  );
}

/**
 * Evaluates the exact UI/business permissions for the ConnectionToolbar and binding flow.
 * - Regular users: start with blank input when unbound, require confirmation modal to bind once,
 *   become permanently locked after binding (only support/admin can change), and must sync live
 *   before starting live.
 * - Admins: never locked, unlimited @ changes, no confirmation modal, no sync verification needed.
 */
export function evaluateTikTokBindingPermissions(input: {
  boundHandle: string | null;
  isAdmin: boolean;
}): ResolvedTikTokBindingState {
  const cleanBound = extractBoundTikTokHandle(input.boundHandle);
  const hasBoundHandle = Boolean(cleanBound);

  if (input.isAdmin) {
    return {
      boundHandle: cleanBound,
      hasBoundHandle,
      isLockedForUser: false,
      canEditHandle: true,
      requiresConfirmationModal: false,
      requiresSyncVerification: false,
    };
  }

  return {
    boundHandle: cleanBound,
    hasBoundHandle,
    isLockedForUser: hasBoundHandle,
    canEditHandle: !hasBoundHandle,
    requiresConfirmationModal: true,
    requiresSyncVerification: true,
  };
}

export interface ConnectionButtonPermissionsInput {
  isAdmin: boolean;
  boundHandle: string | null;
  draftInput: string;
  isVerifiedForTarget: boolean;
  availableSeconds: number;
  browserOnline: boolean;
  checkingStatus: boolean;
  isConnecting: boolean;
  isConnected: boolean;
}

export interface ConnectionButtonPermissions {
  /** Target handle that Sync/Connect will operate on (bound handle for users, draft or bound for admin) */
  targetHandle: string | null;
  canBindDraft: boolean;
  canSyncLive: boolean;
  canStartLive: boolean;
}

/**
 * Computes exact enabled/disabled state for the Vincular @, Sincronizar Live, and Iniciar Live buttons.
 */
export function evaluateConnectionButtonPermissions(
  input: ConnectionButtonPermissionsInput,
): ConnectionButtonPermissions {
  const cleanBound = extractBoundTikTokHandle(input.boundHandle);
  const sanitizedDraft = sanitizeUsername(input.draftInput);
  const cleanDraft = sanitizedDraft.ok ? extractBoundTikTokHandle(sanitizedDraft.username) : null;

  if (input.isAdmin) {
    const targetHandle = cleanDraft ?? cleanBound;
    const hasValidTarget = Boolean(targetHandle);
    return {
      targetHandle,
      canBindDraft: Boolean(cleanDraft) && !input.isConnected && !input.isConnecting,
      canSyncLive:
        hasValidTarget &&
        !input.checkingStatus &&
        !input.isConnecting &&
        !input.isConnected &&
        input.browserOnline,
      canStartLive:
        hasValidTarget &&
        input.browserOnline &&
        !input.isConnecting &&
        !input.isConnected,
    };
  }

  // Regular user: strict 3-step progression:
  // 1) Must bind @ first (draft valid & not yet bound)
  // 2) Once bound, Sincronizar Live unlocks
  // 3) Once sync succeeds (isVerifiedForTarget) AND has hours, Iniciar Live unlocks
  const hasBound = Boolean(cleanBound);
  return {
    targetHandle: cleanBound,
    canBindDraft: !hasBound && Boolean(cleanDraft) && !input.isConnected && !input.isConnecting,
    canSyncLive:
      hasBound &&
      !input.checkingStatus &&
      !input.isConnecting &&
      !input.isConnected &&
      input.browserOnline,
    canStartLive:
      hasBound &&
      input.isVerifiedForTarget &&
      input.availableSeconds > 0 &&
      input.browserOnline &&
      !input.isConnecting &&
      !input.isConnected,
  };
}
