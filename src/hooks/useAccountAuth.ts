import { useCallback, useState } from 'react';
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
  // Token kept strictly in React memory (never persisted to localStorage/sessionStorage)
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<UserAccountPublic | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => null)) as
          | (AuthSessionResponse & { error?: string })
          | { ok?: false; error?: string }
          | null;

        if (!res.ok || !data || !data.ok || !('token' in data)) {
          return {
            ok: false,
            error: data?.error || 'Não foi possível criar a conta agora.',
          };
        }

        setToken(data.token);
        setAccount(data.account);
        return { ok: true, account: data.account };
      } catch {
        return { ok: false, error: 'Erro de conexão ao criar a conta. Tente novamente.' };
      } finally {
        setAuthLoading(false);
      }
    },
    [],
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
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => null)) as
          | (AuthSessionResponse & { error?: string })
          | { ok?: false; error?: string }
          | null;

        if (!res.ok || !data || !data.ok || !('token' in data)) {
          return {
            ok: false,
            error: data?.error || 'E-mail ou senha incorretos.',
          };
        }

        setToken(data.token);
        setAccount(data.account);
        return { ok: true, account: data.account };
      } catch {
        return { ok: false, error: 'Erro de conexão ao entrar. Tente novamente.' };
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    const activeToken = token;
    setToken(null);
    setAccount(null);
    if (!activeToken) return;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
    } catch {
      // Session already cleared locally
    }
  }, [token]);

  const updateSettings = useCallback(
    async (patch: Partial<UserAccountSettings>): Promise<UserAccountPublic | null> => {
      if (!token) return null;
      try {
        const res = await fetch('/api/account/settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(patch),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { ok?: boolean; account?: UserAccountPublic };
        if (data.ok && data.account) {
          setAccount(data.account);
          return data.account;
        }
        return null;
      } catch {
        return null;
      }
    },
    [token],
  );

  const syncLiveSessionMetrics = useCallback(
    async (payload: SyncSessionPayload): Promise<UserAccountPublic | null> => {
      if (!token) return null;
      try {
        const res = await fetch('/api/account/metrics/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { ok?: boolean; account?: UserAccountPublic };
        if (data.ok && data.account) {
          setAccount(data.account);
          return data.account;
        }
        return null;
      } catch {
        return null;
      }
    },
    [token],
  );

  const bindTikTokAccount = useCallback(
    async (
      username: string,
    ): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      if (!token) {
        return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
      }
      try {
        const res = await fetch('/api/account/tiktok-binding', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            username,
            confirmed30DayLock: true,
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; account?: UserAccountPublic; error?: string }
          | null;

        if (!res.ok || !data?.ok || !data.account) {
          return {
            ok: false,
            error: data?.error || 'Não foi possível vincular a conta do TikTok agora.',
          };
        }

        setAccount(data.account);
        return { ok: true, account: data.account };
      } catch {
        return {
          ok: false,
          error: 'Erro de conexão ao vincular a conta do TikTok. Tente novamente.',
        };
      }
    },
    [token],
  );

  const resetMetrics = useCallback(async (): Promise<boolean> => {
    if (!token) return false;
    try {
      const res = await fetch('/api/account/metrics', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { ok?: boolean; account?: UserAccountPublic };
      if (data.ok && data.account) {
        setAccount(data.account);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, [token]);

  const recordTowerVictory = useCallback(
    async (victories: number): Promise<UserAccountPublic | null> => {
      if (!token) return null;
      try {
        const res = await fetch('/api/account/tower-victory', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ victories }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as { ok?: boolean; account?: UserAccountPublic };
        if (data.ok && data.account) {
          setAccount(data.account);
          return data.account;
        }
        return null;
      } catch {
        return null;
      }
    },
    [token],
  );

  return {
    token,
    account,
    isAuthenticated: Boolean(token && account),
    authLoading,
    register,
    login,
    logout,
    updateSettings,
    bindTikTokAccount,
    syncLiveSessionMetrics,
    resetMetrics,
    recordTowerVictory,
  };
}
