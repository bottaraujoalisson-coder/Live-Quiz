import { useCallback, useEffect, useState } from 'react';
import type {
  AuthSessionResponse,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';

export interface SyncSessionPayload {
  sessionId: string;
  tiktokUsername: string;
  startedAt: number;
  durationMinutes: number;
  peakViewers: number;
  roundsPlayed: number;
  heroesWins: number;
  villainWins: number;
  giftsReceived: number;
  diamondsEarned: number;
  likesReceived: number;
  newFollowers: number;
}

export function useAccountAuth() {
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<UserAccountPublic | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  // Restore active session directly from Supabase via backend /api/auth/me (HttpOnly session cookie)
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tiktok_oauth') === '1') {
      params.delete('tiktok_oauth');
      const nextSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`,
      );

      setAuthLoading(true);
      fetch('/api/auth/tiktok/session', {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
        .then(async (res) => {
          if (cancelled) return;
          const data = (await res.json().catch(() => null)) as
            | { ok?: boolean; token?: string; account?: UserAccountPublic }
            | null;
          if (res.ok && data?.ok && data.token && data.account) {
            setToken(data.token);
            setAccount(data.account);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!cancelled) setAuthLoading(false);
        });

      return () => {
        cancelled = true;
      };
    }

    setAuthLoading(true);
    fetch('/api/auth/me', {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
      },
    })
      .then(async (res) => {
        if (cancelled) return;
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; token?: string; account?: UserAccountPublic }
          | null;
        if (res.ok && data?.ok && data.account) {
          setToken(data.token || null);
          setAccount(data.account);
        } else {
          setToken(null);
          setAccount(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setToken(null);
          setAccount(null);
        }
      })
      .finally(() => {
        if (!cancelled) setAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const buildAuthHeaders = useCallback(
    (includeJson = true): Record<string, string> => {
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
    },
    [token],
  );

  const login = useCallback(
    async (input: {
      email: string;
      password: string;
    }): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      setAuthLoading(true);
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
          setToken(data.token);
          setAccount(data.account);
          return { ok: true, account: data.account };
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
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const register = useCallback(
    async (input: {
      displayName: string;
      email: string;
      password: string;
    }): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      setAuthLoading(true);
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
          setToken(data.token);
          setAccount(data.account);
          return { ok: true, account: data.account };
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
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const completeExternalSession = useCallback(
    async (sessionToken: string, sessionAccount: UserAccountPublic) => {
      setToken(sessionToken);
      setAccount(sessionAccount);
    },
    [],
  );

  const logout = useCallback(async () => {
    const activeToken = token;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: activeToken ? { Authorization: `Bearer ${activeToken}` } : {},
      });
    } catch {
      // Proceed to clear local React memory
    } finally {
      setToken(null);
      setAccount(null);
    }
  }, [token]);

  const updateSettings = useCallback(
    async (patch: Partial<UserAccountSettings>): Promise<UserAccountPublic | null> => {
      if (!account) return null;
      try {
        const res = await fetch('/api/account/settings', {
          method: 'PUT',
          credentials: 'include',
          headers: buildAuthHeaders(true),
          body: JSON.stringify(patch),
        });
        if (!res.ok) return null;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
        } | null;
        if (data?.ok && data.account) {
          setAccount(data.account);
          return data.account;
        }
        return null;
      } catch {
        return null;
      }
    },
    [account, buildAuthHeaders],
  );

  const syncLiveSessionMetrics = useCallback(
    async (payload: SyncSessionPayload): Promise<UserAccountPublic | null> => {
      if (!account) return null;
      try {
        const res = await fetch('/api/account/metrics/sync', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(true),
          body: JSON.stringify(payload),
        });
        if (!res.ok) return null;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
        } | null;
        if (data?.ok && data.account) {
          setAccount(data.account);
          return data.account;
        }
        return null;
      } catch {
        return null;
      }
    },
    [account, buildAuthHeaders],
  );

  const bindTikTokAccount = useCallback(
    async (
      username: string,
    ): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      if (!account) {
        return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
      }
      try {
        const res = await fetch('/api/account/tiktok-binding', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(true),
          body: JSON.stringify({
            username,
            confirmed30DayLock: false,
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; account?: UserAccountPublic; error?: string }
          | null;

        if (res.ok && data?.ok && data.account) {
          setAccount(data.account);
          return { ok: true, account: data.account };
        }
        return {
          ok: false,
          error: data?.error || 'Não foi possível atualizar o usuário TikTok no Supabase.',
        };
      } catch {
        return {
          ok: false,
          error: 'Falha de comunicação com o Supabase.',
        };
      }
    },
    [account, buildAuthHeaders],
  );

  const resetMetrics = useCallback(async (): Promise<boolean> => {
    if (!account) return false;
    try {
      const res = await fetch('/api/account/metrics', {
        method: 'DELETE',
        credentials: 'include',
        headers: buildAuthHeaders(false),
      });
      if (!res.ok) return false;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        account?: UserAccountPublic;
      } | null;
      if (data?.ok && data.account) {
        setAccount(data.account);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [account, buildAuthHeaders]);

  const recordTowerVictory = useCallback(
    async (victories: number): Promise<UserAccountPublic | null> => {
      if (!account) return null;
      try {
        const res = await fetch('/api/account/tower-victory', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(true),
          body: JSON.stringify({ victories }),
        });
        if (!res.ok) return null;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
        } | null;
        if (data?.ok && data.account) {
          setAccount(data.account);
          return data.account;
        }
        return null;
      } catch {
        return null;
      }
    },
    [account, buildAuthHeaders],
  );

  const updateProfile = useCallback(
    async (
      displayName: string,
    ): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      if (!account) {
        return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
      }
      try {
        const res = await fetch('/api/account/profile', {
          method: 'PUT',
          credentials: 'include',
          headers: buildAuthHeaders(true),
          body: JSON.stringify({ displayName }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
          error?: string;
        } | null;
        if (res.ok && data?.ok && data.account) {
          setAccount(data.account);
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
    },
    [account, buildAuthHeaders],
  );

  const recoverPassword = useCallback(
    async (input: {
      email: string;
      displayName: string;
      newPassword: string;
    }): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      setAuthLoading(true);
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
          setToken(data.token);
          setAccount(data.account);
          return { ok: true, account: data.account };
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
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    if (!account) return false;
    try {
      const res = await fetch('/api/account', {
        method: 'DELETE',
        credentials: 'include',
        headers: buildAuthHeaders(false),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (res.ok && data?.ok) {
        setToken(null);
        setAccount(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [account, buildAuthHeaders]);

  const replaceAccount = useCallback((nextAccount: UserAccountPublic) => {
    setAccount(nextAccount);
  }, []);

  return {
    token,
    account,
    isAuthenticated: Boolean(account),
    authLoading,
    register,
    login,
    recoverPassword,
    completeExternalSession,
    logout,
    replaceAccount,
    updateSettings,
    updateProfile,
    deleteAccount,
    bindTikTokAccount,
    syncLiveSessionMetrics,
    resetMetrics,
    recordTowerVictory,
  };
}
