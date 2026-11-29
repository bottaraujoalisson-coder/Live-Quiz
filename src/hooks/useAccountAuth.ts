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

  // Verify or refresh session from backend /api/auth/me when available; or finalize TikTok OAuth redirect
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
        headers: { Accept: 'application/json' },
      })
        .then(async (res) => {
          if (cancelled) return;
          const data = (await res.json().catch(() => null)) as
            | { ok?: boolean; token?: string; account?: UserAccountPublic }
            | null;
          if (res.ok && data?.ok && data.token && data.account) {
            await mirrorAuthenticatedAccountToVault(data.token, data.account);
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

    const restored = getRestoredVaultSession();
    if (!restored) return;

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
          await mirrorAuthenticatedAccountToVault(restored.token, data.account);
          setAccount(data.account);
          return;
        }
        if (res.status === 401) {
          // Cold container: sync the restored client vault session to the server
          await fetch('/api/auth/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
            },
            body: JSON.stringify({
              token: restored.token,
              account: restored.account,
            }),
          }).catch(() => {});
        }
      })
      .catch(() => {
        // Static hosting or offline: keep restored local vault session active
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const syncVaultSessionToServer = useCallback(
    async (
      sessionToken: string,
      sessionAccount?: UserAccountPublic | null,
      rawPassword?: string,
    ) => {
      const targetAccount = sessionAccount ?? getRestoredVaultSession()?.account ?? account;
      if (!targetAccount) return;
      try {
        await fetch('/api/auth/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            token: sessionToken,
            password: rawPassword,
            account: targetAccount,
          }),
        });
      } catch {
        // Static hosting or offline
      }
    },
    [account],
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
            await mirrorAuthenticatedAccountToVault(data.token, data.account, input.password);
            setToken(data.token);
            setAccount(data.account);
            return { ok: true, account: data.account };
          }

          if (data && typeof data.error === 'string' && res.status !== 404) {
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
          void syncVaultSessionToServer(localResult.token, localResult.account, input.password);
          return { ok: true, account: localResult.account };
        }

        return {
          ok: false,
          error: localResult.error || serverError || 'E-mail ou senha incorretos.',
        };
      } finally {
        setAuthLoading(false);
      }
    },
    [syncVaultSessionToServer],
  );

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
            await mirrorAuthenticatedAccountToVault(data.token, data.account, input.password);
            setToken(data.token);
            setAccount(data.account);
            return { ok: true, account: data.account };
          }

          // If email is already registered (409), try logging in seamlessly if the password matches
          if (res.status === 409) {
            const autoLogin = await login({ email: input.email, password: input.password });
            if (autoLogin.ok) {
              return autoLogin;
            }
            return {
              ok: false,
              error:
                (data && typeof data.error === 'string' && data.error) ||
                'Já existe uma conta cadastrada com este e-mail. Verifique sua senha.',
            };
          }

          if (data && typeof data.error === 'string' && (res.status === 400 || res.status === 429)) {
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
          if (localResult.statusCode === 409) {
            const localLogin = await loginInClientVault({
              email: input.email,
              password: input.password,
            });
            if (localLogin.ok) {
              setToken(localLogin.token);
              setAccount(localLogin.account);
              void syncVaultSessionToServer(localLogin.token, localLogin.account, input.password);
              return { ok: true, account: localLogin.account };
            }
          }
          return { ok: false, error: localResult.error };
        }
        setToken(localResult.token);
        setAccount(localResult.account);
        void syncVaultSessionToServer(localResult.token, localResult.account, input.password);
        return { ok: true, account: localResult.account };
      } finally {
        setAuthLoading(false);
      }
    },
    [login, syncVaultSessionToServer],
  );

  const completeExternalSession = useCallback(
    async (sessionToken: string, sessionAccount: UserAccountPublic) => {
      await mirrorAuthenticatedAccountToVault(sessionToken, sessionAccount);
      setToken(sessionToken);
      setAccount(sessionAccount);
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
        let res = await fetch('/api/account/settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(patch),
        });
        if (res.status === 401) {
          await syncVaultSessionToServer(token);
          res = await fetch('/api/account/settings', {
            method: 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(patch),
          });
        }
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            account?: UserAccountPublic;
          } | null;
          if (data?.ok && data.account) {
            await mirrorAuthenticatedAccountToVault(token, data.account);
            setAccount(data.account);
            return data.account;
          }
        }
      } catch {
        // Static host fallback already applied via localUpdated
      }
      return localUpdated;
    },
    [token, syncVaultSessionToServer],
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
        let res = await fetch('/api/account/metrics/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });
        if (res.status === 401) {
          await syncVaultSessionToServer(token);
          res = await fetch('/api/account/metrics/sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(payload),
          });
        }
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            account?: UserAccountPublic;
          } | null;
          if (data?.ok && data.account) {
            await mirrorAuthenticatedAccountToVault(token, data.account);
            setAccount(data.account);
            return data.account;
          }
        }
      } catch {
        // Static host fallback already applied
      }
      return localUpdated;
    },
    [token, syncVaultSessionToServer],
  );

  const bindTikTokAccount = useCallback(
    async (
      username: string,
    ): Promise<{ ok: true; account: UserAccountPublic } | { ok: false; error: string }> => {
      if (!token) {
        return { ok: false, error: 'Sessão expirada. Faça login novamente.' };
      }
      try {
        let res = await fetch('/api/account/tiktok-binding', {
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
        if (res.status === 401) {
          await syncVaultSessionToServer(token);
          res = await fetch('/api/account/tiktok-binding', {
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
        }
        const contentType = res.headers.get('content-type') || '';
        const data = contentType.includes('application/json')
          ? ((await res.json().catch(() => null)) as
              | { ok?: boolean; account?: UserAccountPublic; error?: string }
              | null)
          : null;

        if (res.ok && data?.ok && data.account) {
          await mirrorAuthenticatedAccountToVault(token, data.account);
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
    [token, syncVaultSessionToServer],
  );

  const resetMetrics = useCallback(async (): Promise<boolean> => {
    if (!token) return false;
    const localReset = resetMetricsInClientVault();
    if (localReset) {
      setAccount(localReset);
    }
    try {
      let res = await fetch('/api/account/metrics', {
        method: 'DELETE',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.status === 401) {
        await syncVaultSessionToServer(token);
        res = await fetch('/api/account/metrics', {
          method: 'DELETE',
          headers: {
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
      }
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
        } | null;
        if (data?.ok && data.account) {
          await mirrorAuthenticatedAccountToVault(token, data.account);
          setAccount(data.account);
          return true;
        }
      }
    } catch {
      // Static host fallback already applied
    }
    return Boolean(localReset);
  }, [token, syncVaultSessionToServer]);

  const recordTowerVictory = useCallback(
    async (victories: number): Promise<UserAccountPublic | null> => {
      if (!token) return null;
      const localVictory = recordTowerVictoryInClientVault(victories);
      if (localVictory) {
        setAccount(localVictory);
      }
      try {
        let res = await fetch('/api/account/tower-victory', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ victories }),
        });
        if (res.status === 401) {
          await syncVaultSessionToServer(token);
          res = await fetch('/api/account/tower-victory', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ victories }),
          });
        }
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as {
            ok?: boolean;
            account?: UserAccountPublic;
          } | null;
          if (data?.ok && data.account) {
            await mirrorAuthenticatedAccountToVault(token, data.account);
            setAccount(data.account);
            return data.account;
          }
        }
      } catch {
        // Static host fallback already applied
      }
      return localVictory;
    },
    [token, syncVaultSessionToServer],
  );

  return {
    token,
    account,
    isAuthenticated: Boolean(token && account),
    authLoading,
    register,
    login,
    completeExternalSession,
    logout,
    updateSettings,
    bindTikTokAccount,
    syncLiveSessionMetrics,
    resetMetrics,
    recordTowerVictory,
  };
}
