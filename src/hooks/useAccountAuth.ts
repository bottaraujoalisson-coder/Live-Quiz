import { useCallback, useEffect, useState } from 'react';
import type { UserAccountPublic } from '../types/account';

interface AuthMePayload {
  ok?: boolean;
  token?: string;
  account?: UserAccountPublic | null;
}

declare global {
  interface Window {
    __initialAuthMePromise?: Promise<AuthMePayload | null>;
  }
}

export function useAccountAuth() {
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState<UserAccountPublic | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [recentSignupBonusGranted, setRecentSignupBonusGranted] = useState(false);

  // Restore active session directly from Supabase via backend /api/auth/me (HttpOnly session cookie)
  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('tiktok_oauth') === '1') {
      const hasSignupBonus = params.get('signup_bonus') === '1';
      params.delete('tiktok_oauth');
      params.delete('signup_bonus');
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
          const data = (await res.json().catch(() => null)) as AuthMePayload | null;
          if (res.ok && data?.ok && data.token && data.account) {
            setToken(data.token);
            setAccount(data.account);
            if (hasSignupBonus) {
              setRecentSignupBonusGranted(true);
            }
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

    if (
      typeof navigator !== 'undefined' &&
      /googlebot|bingbot|duckduckbot|yandex|baiduspider|slurp|facebookexternalhit|twitterbot|whatsapp/i.test(
        navigator.userAgent || '',
      )
    ) {
      setAuthLoading(false);
      return;
    }

    setAuthLoading(true);
    const prefetched = window.__initialAuthMePromise;
    window.__initialAuthMePromise = undefined;

    const authPromise: Promise<AuthMePayload | null> = prefetched
      ? prefetched
      : fetch('/api/auth/me', {
          credentials: 'include',
          headers: { Accept: 'application/json' },
        }).then(async (res) => (res.ok ? ((await res.json().catch(() => null)) as AuthMePayload | null) : null));

    authPromise
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data.account) {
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

  const completeExternalSession = useCallback(
    async (
      sessionToken: string,
      sessionAccount: UserAccountPublic,
      options?: { signupBonusGranted?: boolean },
    ) => {
      setToken(sessionToken);
      setAccount(sessionAccount);
      setRecentSignupBonusGranted(Boolean(options?.signupBonusGranted));
    },
    [],
  );

  const dismissSignupBonusBanner = useCallback(() => {
    setRecentSignupBonusGranted(false);
  }, []);

  const replaceAccount = useCallback((nextAccount: UserAccountPublic) => {
    setAccount(nextAccount);
  }, []);

  const clearSession = useCallback(() => {
    setToken(null);
    setAccount(null);
    setRecentSignupBonusGranted(false);
  }, []);

  return {
    token,
    account,
    isAuthenticated: Boolean(account),
    authLoading,
    recentSignupBonusGranted,
    dismissSignupBonusBanner,
    completeExternalSession,
    replaceAccount,
    clearSession,
  };
}
