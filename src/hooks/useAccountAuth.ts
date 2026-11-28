import { useCallback, useEffect, useState } from 'react';
import type {
  AuthSessionResponse,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';
import {
  bindTikTokInClientVault,
  getRestoredVaultSession,
  loginInClientVault,
  logoutFromClientVault,
  mirrorAuthenticatedAccountToVault,
  recordSessionMetricsInClientVault,
  recordTowerVictoryInClientVault,
  registerInClientVault,
  resetMetricsInClientVault,
  updateSettingsInClientVault,
} from '../utils/clientAccountVault';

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
  const [token, setToken] = useState<string | null>(() => {
    return getRestoredVaultSession()?.token ?? null;
  });
  const [account, setAccount] = useState<UserAccountPublic | null>(() => {
    return getRestoredVaultSession()?.account ?? null;
  });
  const [authLoading, setAuthLoading] = useState(false);

  // Verify or refresh session from backend /api/auth/me when available; keep local vault session on static hosting (Netlify)
  useEffect(() => {
    const restored = getRestoredVaultSession();
    if (!restored) return;

    let cancelled = false;
    fetch('/api/auth/me', {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${restored.token}`,
      },
    })
      .then(async (res) => {
        if (cancelled) return;
        const data = (await res.json().catch(() => null)) as
          | { ok?: boolean; account?: UserAccountPublic }
          | null;
        if (res.ok && data?.ok && data.account) {
          mirrorAuthenticatedAccountToVault(restored.token, data.account);
          setAccount(data.account);
        }
      })
      .catch(() => {
        // Static hosting (Netlify) or offline: keep restored local vault session active
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const register = useCallback(
    async (input: {
      displayName: string;
      email: string;
      password: string;
    }): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      setAuthLoading(true);
      try {
        try {
          const res = await fetch('/api/auth/register', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(input),
          });
          const contentType = res.headers.get('content-type') || '';
          const data = contentType.includes('application/json')
            ? ((await res.json().catch(() => null)) as
                | (AuthSessionResponse & { error?: string })
                | { ok?: false; error?: string }
                | null)
            : null;

          if (res.ok && data && data.ok && 'token' in data) {
            mirrorAuthenticatedAccountToVault(data.token, data.account, input.password);
            setToken(data.token);
            setAccount(data.account);
            return { ok: true, account: data.account };
          }

          // If the backend returned a structured business error (e.g. 400 validation or 409 duplicate email)
          if (data && typeof data.error === 'string' && (res.status === 400 || res.status === 409 || res.status === 429)) {
            return {
              ok: false,
              error: data.error,
            };
          }
        } catch {
          // Backend unreachable (e.g. static Netlify deploy) — fall through to client vault
        }

        // Seamless Netlify / Edge / Static fallback using Web Crypto SHA-256 salted account vault
        const localResult = await registerInClientVault(input);
        if (!localResult.ok) {
          return { ok: false, error: localResult.error };
        }
        setToken(localResult.token);
        setAccount(localResult.account);
        return { ok: true, account: localResult.account };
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
        let serverError: string | null = null;
        try {
          const res = await fetch('/api/auth/login', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify(input),
          });
          const contentType = res.headers.get('content-type') || '';
          const data = contentType.includes('application/json')
            ? ((await res.json().catch(() => null)) as
                | (AuthSessionResponse & { error?: string })
                | { ok?: false; error?: string }
                | null)
            : null;

          if (res.ok && data && data.ok && 'token' in data) {
            mirrorAuthenticatedAccountToVault(data.token, data.account, input.password);
            setToken(data.token);
            setAccount(data.account);
            return { ok: true, account: data.account };
          }

          if (data && typeof data.error === 'string') {
            serverError = data.error;
          }
        } catch {
          // Backend unreachable — fall through to client vault
        }

        // Also check client vault (handles static Netlify deploys and serverless container cold starts)
        const localResult = await loginInClientVault(input);
        if (localResult.ok) {
          setToken(localResult.token);
          setAccount(localResult.account);
          return { ok: true, account: localResult.account };
        }

        return {
          ok: false,
          error: serverError || localResult.error || 'E-mail ou senha incorretos.',
        };
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    const activeToken = token;
    logoutFromClientVault();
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
      const localUpdated = updateSettingsInClientVault(patch);
      if (localUpdated) {
        setAccount(localUpdated);
      }
      try {
        const res = await fetch('/api/account/settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(patch),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            account?: UserAccountPublic;
          } | null;
          if (data?.ok && data.account) {
            mirrorAuthenticatedAccountToVault(token, data.account);
            setAccount(data.account);
            return data.account;
          }
        }
      } catch {
        // Static host fallback already applied via localUpdated
      }
      return localUpdated;
    },
    [token],
  );

  const syncLiveSessionMetrics = useCallback(
    async (payload: SyncSessionPayload): Promise<UserAccountPublic | null> => {
      if (!token) return null;
      const localUpdated = recordSessionMetricsInClientVault({
        id: payload.sessionId,
        tiktokUsername: payload.tiktokUsername,
        startedAt: payload.startedAt,
        endedAt: Date.now(),
        durationMinutes: payload.durationMinutes,
        peakViewers: payload.peakViewers,
        roundsPlayed: payload.roundsPlayed,
        heroesWins: payload.heroesWins,
        villainWins: payload.villainWins,
        giftsReceived: payload.giftsReceived,
        diamondsEarned: payload.diamondsEarned,
        likesReceived: payload.likesReceived,
        newFollowers: payload.newFollowers,
      });
      if (localUpdated) {
        setAccount(localUpdated);
      }
      try {
        const res = await fetch('/api/account/metrics/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            account?: UserAccountPublic;
          } | null;
          if (data?.ok && data.account) {
            mirrorAuthenticatedAccountToVault(token, data.account);
            setAccount(data.account);
            return data.account;
          }
        }
      } catch {
        // Static host fallback already applied
      }
      return localUpdated;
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
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            username,
            confirmed30DayLock: false,
          }),
        });
        const contentType = res.headers.get('content-type') || '';
        const data = contentType.includes('application/json')
          ? ((await res.json().catch(() => null)) as
              | { ok?: boolean; account?: UserAccountPublic; error?: string }
              | null)
          : null;

        if (res.ok && data?.ok && data.account) {
          mirrorAuthenticatedAccountToVault(token, data.account);
          setAccount(data.account);
          return { ok: true, account: data.account };
        }
        if (data?.error && res.status === 400) {
          return { ok: false, error: data.error };
        }
      } catch {
        // Fall through to client vault on static hosting
      }

      const localBind = bindTikTokInClientVault(username);
      if (!localBind.ok) {
        return localBind;
      }
      setAccount(localBind.account);
      return { ok: true, account: localBind.account };
    },
    [token],
  );

  const resetMetrics = useCallback(async (): Promise<boolean> => {
    if (!token) return false;
    const localReset = resetMetricsInClientVault();
    if (localReset) {
      setAccount(localReset);
    }
    try {
      const res = await fetch('/api/account/metrics', {
        method: 'DELETE',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
        } | null;
        if (data?.ok && data.account) {
          mirrorAuthenticatedAccountToVault(token, data.account);
          setAccount(data.account);
          return true;
        }
      }
    } catch {
      // Static host fallback already applied
    }
    return Boolean(localReset);
  }, [token]);

  const recordTowerVictory = useCallback(
    async (victories: number): Promise<UserAccountPublic | null> => {
      if (!token) return null;
      const localVictory = recordTowerVictoryInClientVault(victories);
      if (localVictory) {
        setAccount(localVictory);
      }
      try {
        const res = await fetch('/api/account/tower-victory', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ victories }),
        });
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            account?: UserAccountPublic;
          } | null;
          if (data?.ok && data.account) {
            mirrorAuthenticatedAccountToVault(token, data.account);
            setAccount(data.account);
            return data.account;
          }
        }
      } catch {
        // Static host fallback already applied
      }
      return localVictory;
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
