import type {
  AuthSessionResponse,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';
import { getClientDeviceFingerprint } from './deviceFingerprint';
import type {
  BattleTikTokAdminMvpPatch,
  BattleTikTokDailyState,
  BattleTikTokRankingResetScope,
  BattleTikTokWeeklyTopState,
} from '../game/battleTikTok/weeklyRecords';

export type AuthMutationResult =
  | { ok: true; token: string; account: UserAccountPublic; signupBonusGranted?: boolean }
  | { ok: false; error: string; code?: string; challengeRequired?: boolean; challengeType?: string | null };

function buildAuthHeaders(token: string | null, includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function loginAccount(input: {
  email: string;
  password: string;
  deviceFingerprint?: string;
  recaptchaToken?: string;
}): Promise<AuthMutationResult> {
  try {
    const deviceFingerprint = input.deviceFingerprint || (await getClientDeviceFingerprint());
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(deviceFingerprint ? { 'X-Device-Fingerprint': deviceFingerprint } : {}),
      },
      body: JSON.stringify({
        ...input,
        ...(deviceFingerprint ? { deviceFingerprint } : {}),
      }),
    });
    const data = (await res.json().catch(() => null)) as
      | (AuthSessionResponse & { error?: string })
      | { ok?: false; error?: string; code?: string; challengeRequired?: boolean; challengeType?: string | null }
      | null;

    if (res.ok && data && data.ok && 'token' in data) {
      return { ok: true, token: data.token, account: data.account };
    }

    return {
      ok: false,
      error:
        (data && typeof data.error === 'string' && data.error) ||
        'Não foi possível autenticar no Supabase. Verifique e-mail e senha.',
      ...(data && 'code' in data && typeof data.code === 'string' ? { code: data.code } : {}),
      ...(data && 'challengeRequired' in data && data.challengeRequired
        ? { challengeRequired: true, challengeType: data.challengeType ?? null }
        : {}),
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor e banco de dados Supabase.',
    };
  }
}

export async function registerAccount(input: {
  displayName: string;
  email: string;
  password: string;
  referralCode?: string;
  deviceFingerprint?: string;
  recaptchaToken?: string;
}): Promise<AuthMutationResult> {
  try {
    const deviceFingerprint = input.deviceFingerprint || (await getClientDeviceFingerprint());
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(deviceFingerprint ? { 'X-Device-Fingerprint': deviceFingerprint } : {}),
      },
      body: JSON.stringify({
        ...input,
        ...(deviceFingerprint ? { deviceFingerprint } : {}),
      }),
    });
    const data = (await res.json().catch(() => null)) as
      | (AuthSessionResponse & { error?: string })
      | { ok?: false; error?: string; code?: string; challengeRequired?: boolean; challengeType?: string | null }
      | null;

    if (res.ok && data && data.ok && 'token' in data) {
      return {
        ok: true,
        token: data.token,
        account: data.account,
        ...(typeof data.signupBonusGranted === 'boolean'
          ? { signupBonusGranted: data.signupBonusGranted }
          : {}),
      };
    }

    return {
      ok: false,
      error:
        (data && typeof data.error === 'string' && data.error) ||
        'Não foi possível concluir o cadastro no Supabase.',
      ...(data && 'code' in data && typeof data.code === 'string' ? { code: data.code } : {}),
      ...(data && 'challengeRequired' in data && data.challengeRequired
        ? { challengeRequired: true, challengeType: data.challengeType ?? null }
        : {}),
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor e banco de dados Supabase.',
    };
  }
}

export async function requestPasswordResetCode(
  email: string,
): Promise<{ ok: true; emailDeliveryConfigured: boolean; message: string } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/auth/request-password-reset', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      emailDeliveryConfigured?: boolean;
      message?: string;
      error?: string;
    } | null;

    if (res.ok && data?.ok) {
      return {
        ok: true,
        emailDeliveryConfigured: Boolean(data.emailDeliveryConfigured),
        message:
          data.message ||
          'Solicitação registrada. Insira o código de recuperação recebido abaixo.',
      };
    }

    return {
      ok: false,
      error: data?.error || 'Não foi possível solicitar o código de recuperação.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor.',
    };
  }
}

export async function recoverAccountPassword(input: {
  email: string;
  recoveryToken: string;
  newPassword: string;
  displayName?: string;
}): Promise<AuthMutationResult> {
  try {
    const res = await fetch('/api/auth/recover-password', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => null)) as
      | (AuthSessionResponse & { error?: string })
      | { ok?: false; error?: string }
      | null;

    if (res.ok && data && data.ok && 'token' in data) {
      return { ok: true, token: data.token, account: data.account };
    }

    return {
      ok: false,
      error:
        (data && typeof data.error === 'string' && data.error) ||
        'Não foi possível redefinir a senha no Supabase.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o Supabase.',
    };
  }
}

export async function logoutAccount(token: string | null): Promise<void> {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(token, false),
    });
  } catch {
    // Proceed to clear local React memory
  }
}

export async function updateAccountSettings(
  token: string | null,
  patch: Partial<UserAccountSettings>,
): Promise<UserAccountPublic | null> {
  try {
    const res = await fetch('/api/account/settings', {
      method: 'PUT',
      credentials: 'include',
      headers: buildAuthHeaders(token, true),
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      account?: UserAccountPublic;
    } | null;
    if (data?.ok && data.account) {
      return data.account;
    }
    return null;
  } catch {
    return null;
  }
}

export async function updateAccountProfile(
  token: string | null,
  displayName: string,
): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/account/profile', {
      method: 'PUT',
      credentials: 'include',
      headers: buildAuthHeaders(token, true),
      body: JSON.stringify({ displayName }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      account?: UserAccountPublic;
      error?: string;
    } | null;
    if (res.ok && data?.ok && data.account) {
      return { ok: true, account: data.account };
    }
    return {
      ok: false,
      error: data?.error || 'Não foi possível salvar a alteração do perfil no Supabase.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o Supabase.',
    };
  }
}

export async function deleteUserAccount(token: string | null): Promise<boolean> {
  try {
    const res = await fetch('/api/account', {
      method: 'DELETE',
      credentials: 'include',
      headers: buildAuthHeaders(token, false),
    });
    const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    return Boolean(res.ok && data?.ok);
  } catch {
    return false;
  }
}

export type BindTikTokHandleResult =
  | { ok: true; account: UserAccountPublic; weeklyProgressReset: boolean }
  | {
      ok: false;
      error: string;
      code?: string;
      requiresResetConfirmation?: boolean;
      currentUsername?: string;
    };

export async function bindAccountTikTokUsername(
  token: string | null,
  username: string,
  confirmedPermanentLock = false,
): Promise<BindTikTokHandleResult> {
  try {
    const res = await fetch('/api/account/tiktok-binding', {
      method: 'POST',
      credentials: 'include',
      headers: {
        ...buildAuthHeaders(token, true),
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        username,
        confirmedPermanentLock,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      account?: UserAccountPublic;
      weeklyProgressReset?: boolean;
      requiresResetConfirmation?: boolean;
      currentUsername?: string;
      code?: string;
      error?: string;
    } | null;

    if (res.ok && data?.ok && data.account) {
      return {
        ok: true,
        account: data.account,
        weeklyProgressReset: Boolean(data.weeklyProgressReset),
      };
    }

    return {
      ok: false,
      error: data?.error || 'Não foi possível vincular o @ do TikTok à sua conta.',
      ...(typeof data?.code === 'string' ? { code: data.code } : {}),
      requiresResetConfirmation: Boolean(data?.requiresResetConfirmation),
      currentUsername: typeof data?.currentUsername === 'string' ? data.currentUsername : undefined,
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor ao salvar o @ vinculado.',
    };
  }
}

export type AdminUpdateUserTikTokResult =
  | {
      ok: true;
      account: UserAccountPublic;
      previousUsername: string | null;
      newUsername: string | null;
    }
  | { ok: false; error: string };

export async function adminUpdateUserTikTokUsername(
  token: string | null,
  userId: string,
  tiktokUsername: string,
  reason?: string,
): Promise<AdminUpdateUserTikTokResult> {
  try {
    const res = await fetch(
      `/api/admin/accounts/${encodeURIComponent(userId)}/tiktok-username`,
      {
        method: 'PUT',
        credentials: 'include',
        headers: buildAuthHeaders(token, true),
        body: JSON.stringify({
          tiktokUsername,
          ...(reason ? { reason } : {}),
        }),
      },
    );
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      account?: UserAccountPublic;
      previousUsername?: string | null;
      newUsername?: string | null;
      error?: string;
    } | null;

    if (res.ok && data?.ok && data.account) {
      return {
        ok: true,
        account: data.account,
        previousUsername: data.previousUsername ?? null,
        newUsername: data.newUsername ?? null,
      };
    }

    return {
      ok: false,
      error: data?.error || 'Não foi possível alterar o @ do usuário.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor ao alterar o @ do usuário.',
    };
  }
}

export async function changeAccountPassword(
  token: string | null,
  input: { currentPassword: string; newPassword: string },
): Promise<AuthMutationResult> {
  try {
    const res = await fetch('/api/account/password', {
      method: 'PUT',
      credentials: 'include',
      headers: buildAuthHeaders(token, true),
      body: JSON.stringify(input),
    });
    const data = (await res.json().catch(() => null)) as
      | (AuthSessionResponse & { error?: string })
      | { ok?: false; error?: string }
      | null;

    if (res.ok && data && data.ok && 'token' in data) {
      return { ok: true, token: data.token, account: data.account };
    }

    return {
      ok: false,
      error:
        (data && typeof data.error === 'string' && data.error) ||
        'Não foi possível alterar a senha.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor ao alterar a senha.',
    };
  }
}

export interface BattleTikTokWeeklyTopApiResult {
  ok: boolean;
  accountId: string | null;
  boundUsername: string | null;
  weekKey: string;
  weeklyTop: BattleTikTokWeeklyTopState | null;
  dailyState?: BattleTikTokDailyState | null;
  statusCode?: number;
  error?: string;
}

export async function fetchBattleTikTokWeeklyTop(
  token: string | null,
): Promise<BattleTikTokWeeklyTopApiResult | null> {
  try {
    const res = await fetch('/api/battle-tiktok/weekly-top', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: buildAuthHeaders(token, false),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      accountId?: string | null;
      boundUsername?: string | null;
      weekKey?: string;
      weeklyTop?: BattleTikTokWeeklyTopState | null;
      dailyState?: BattleTikTokDailyState | null;
      error?: string;
    } | null;

    if (res.ok && data?.ok) {
      return {
        ok: true,
        accountId: data.accountId ?? null,
        boundUsername: data.boundUsername ?? null,
        weekKey: data.weekKey ?? '',
        weeklyTop: data.weeklyTop ?? null,
        dailyState: data.dailyState ?? null,
        statusCode: res.status,
      };
    }
    return {
      ok: false,
      accountId: null,
      boundUsername: null,
      weekKey: '',
      weeklyTop: null,
      dailyState: null,
      statusCode: res.status,
      error: data?.error,
    };
  } catch {
    return null;
  }
}

export async function syncBattleTikTokWeeklyTop(
  token: string | null,
  weeklyTop: BattleTikTokWeeklyTopState,
  accountId: string,
  options?: { keepalive?: boolean; dailyState?: BattleTikTokDailyState | null },
): Promise<BattleTikTokWeeklyTopApiResult | null> {
  try {
    const res = await fetch('/api/battle-tiktok/weekly-top', {
      method: 'PUT',
      credentials: 'include',
      keepalive: Boolean(options?.keepalive),
      headers: {
        ...buildAuthHeaders(token, true),
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        accountId,
        weeklyTop,
        ...(options?.dailyState ? { dailyState: options.dailyState } : {}),
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      accountId?: string | null;
      boundUsername?: string | null;
      weekKey?: string;
      weeklyTop?: BattleTikTokWeeklyTopState | null;
      dailyState?: BattleTikTokDailyState | null;
      error?: string;
    } | null;

    if (res.ok && data?.ok) {
      return {
        ok: true,
        accountId: data.accountId ?? accountId,
        boundUsername: data.boundUsername ?? null,
        weekKey: data.weekKey ?? weeklyTop.weekKey,
        weeklyTop: data.weeklyTop ?? weeklyTop,
        dailyState: data.dailyState ?? options?.dailyState ?? null,
        statusCode: res.status,
      };
    }

    return {
      ok: false,
      accountId: null,
      boundUsername: null,
      weekKey: weeklyTop.weekKey,
      weeklyTop: null,
      dailyState: null,
      statusCode: res.status,
      error: data?.error,
    };
  } catch {
    return null;
  }
}

export interface BattleTikTokResetRankingsApiResult {
  ok: boolean;
  scope: BattleTikTokRankingResetScope;
  accountId: string | null;
  boundUsername: string | null;
  weekKey: string;
  weeklyTop: BattleTikTokWeeklyTopState | null;
  dailyState: BattleTikTokDailyState | null;
  account?: UserAccountPublic;
  statusCode?: number;
  error?: string;
}

export async function resetBattleTikTokRankings(
  token: string | null,
  input: { scope: BattleTikTokRankingResetScope; confirmed: true },
): Promise<BattleTikTokResetRankingsApiResult> {
  try {
    const res = await fetch('/api/battle-tiktok/reset-rankings', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(token, true),
      body: JSON.stringify({
        scope: input.scope,
        confirmed: input.confirmed,
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      scope?: BattleTikTokRankingResetScope;
      accountId?: string | null;
      boundUsername?: string | null;
      weekKey?: string;
      weeklyTop?: BattleTikTokWeeklyTopState | null;
      dailyState?: BattleTikTokDailyState | null;
      account?: UserAccountPublic;
      error?: string;
    } | null;

    if (res.ok && data?.ok) {
      return {
        ok: true,
        scope: data.scope ?? input.scope,
        accountId: data.accountId ?? null,
        boundUsername: data.boundUsername ?? null,
        weekKey: data.weekKey ?? '',
        weeklyTop: data.weeklyTop ?? null,
        dailyState: data.dailyState ?? null,
        account: data.account,
        statusCode: res.status,
      };
    }

    return {
      ok: false,
      scope: input.scope,
      accountId: null,
      boundUsername: null,
      weekKey: '',
      weeklyTop: null,
      dailyState: null,
      statusCode: res.status,
      error: data?.error || 'Não foi possível zerar o ranking no servidor.',
    };
  } catch {
    return {
      ok: false,
      scope: input.scope,
      accountId: null,
      boundUsername: null,
      weekKey: '',
      weeklyTop: null,
      dailyState: null,
      error: 'Falha de comunicação com o servidor ao zerar o ranking.',
    };
  }
}

export interface BattleTikTokAdminMvpApiResult {
  ok: boolean;
  accountId: string | null;
  boundUsername: string | null;
  weekKey: string;
  weeklyTop: BattleTikTokWeeklyTopState | null;
  dailyState: BattleTikTokDailyState | null;
  account?: UserAccountPublic;
  statusCode?: number;
  error?: string;
}

export async function adminUpdateBattleTikTokMvp(
  token: string | null,
  patch: BattleTikTokAdminMvpPatch,
  targetAccountId?: string,
): Promise<BattleTikTokAdminMvpApiResult> {
  try {
    const res = await fetch('/api/admin/battle-tiktok/mvp', {
      method: 'PUT',
      credentials: 'include',
      headers: buildAuthHeaders(token, true),
      body: JSON.stringify({
        patch,
        ...(targetAccountId ? { targetAccountId } : {}),
      }),
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      accountId?: string | null;
      boundUsername?: string | null;
      weekKey?: string;
      weeklyTop?: BattleTikTokWeeklyTopState | null;
      dailyState?: BattleTikTokDailyState | null;
      account?: UserAccountPublic;
      error?: string;
    } | null;

    if (res.ok && data?.ok) {
      return {
        ok: true,
        accountId: data.accountId ?? null,
        boundUsername: data.boundUsername ?? null,
        weekKey: data.weekKey ?? '',
        weeklyTop: data.weeklyTop ?? null,
        dailyState: data.dailyState ?? null,
        account: data.account,
        statusCode: res.status,
      };
    }

    return {
      ok: false,
      accountId: null,
      boundUsername: null,
      weekKey: '',
      weeklyTop: null,
      dailyState: null,
      statusCode: res.status,
      error: data?.error || 'Não foi possível salvar os MVPs como administrador.',
    };
  } catch {
    return {
      ok: false,
      accountId: null,
      boundUsername: null,
      weekKey: '',
      weeklyTop: null,
      dailyState: null,
      error: 'Falha de comunicação com o servidor ao salvar os MVPs.',
    };
  }
}


