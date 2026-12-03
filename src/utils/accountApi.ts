import type {
  AuthSessionResponse,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';

export type AuthMutationResult =
  | { ok: true; token: string; account: UserAccountPublic }
  | { ok: false; error: string };

function buildAuthHeaders(token: string | null, includeJson = true): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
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
}): Promise<AuthMutationResult> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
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
        'Não foi possível autenticar no Supabase. Verifique e-mail e senha.',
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
}): Promise<AuthMutationResult> {
  try {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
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
        'Não foi possível concluir o cadastro no Supabase.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de comunicação com o servidor e banco de dados Supabase.',
    };
  }
}

export async function recoverAccountPassword(input: {
  email: string;
  displayName: string;
  newPassword: string;
}): Promise<AuthMutationResult> {
  try {
    const res = await fetch('/api/auth/recover-password', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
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
      headers: token ? { Authorization: `Bearer ${token}` } : {},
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
