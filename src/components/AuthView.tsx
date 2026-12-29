import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ShieldCheck, UserCheck } from 'lucide-react';
import '../styles/app-tailwind.css';
import type { UserAccountPublic } from '../types/account';
import { fetchReferralPreview } from '../utils/partnerApi';
import {
  clearCapturedReferralCode,
  getCapturedReferralCode,
} from '../utils/referralTracking';
import { applyNoIndexSeo } from '../seo/applySeoHead';
import { BRAND_LOGO_SRC } from './BrandMark';

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  initialReferralCode?: string;
  loading: boolean;
  onCompleteExternalAuth: (
    token: string,
    account: UserAccountPublic,
    options?: { signupBonusGranted?: boolean },
  ) => Promise<void>;
  onBackToServices: () => void;
}

function TikTokIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

export function AuthView({
  initialReferralCode,
  loading,
  onCompleteExternalAuth,
  onBackToServices,
}: AuthViewProps) {
  const [tiktokLoading, setTiktokLoading] = useState(false);
  const [tiktokConfigured, setTiktokConfigured] = useState<boolean | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState<string>(
    () => initialReferralCode || getCapturedReferralCode(),
  );
  const [referralPartnerName, setReferralPartnerName] = useState<string | null>(null);
  const popupPollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/tiktok/status', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (active) {
          setTiktokConfigured(Boolean(data?.configured));
        }
      })
      .catch(() => {
        if (active) setTiktokConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    applyNoIndexSeo({
      title: 'Entrar com TikTok — Level Up Live',
      description:
        'Entre exclusivamente com sua conta oficial do TikTok para gerenciar jogos interativos no Level Up Live.',
    });
  }, []);

  useEffect(() => {
    const resolved = initialReferralCode || getCapturedReferralCode();
    if (resolved) setReferralCode(resolved);
  }, [initialReferralCode]);

  useEffect(() => {
    if (!referralCode) {
      setReferralPartnerName(null);
      return;
    }
    let active = true;
    void fetchReferralPreview(referralCode)
      .then((preview) => {
        if (!active) return;
        if (preview.valid && preview.partnerDisplayName) {
          setReferralPartnerName(preview.partnerDisplayName);
        } else {
          setReferralPartnerName(null);
        }
      })
      .catch(() => {
        if (active) setReferralPartnerName(null);
      });
    return () => {
      active = false;
    };
  }, [referralCode]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthErr = params.get('tiktok_oauth_error');
    if (oauthErr) {
      setErrorMessage(oauthErr);
      params.delete('tiktok_oauth_error');
      const nextSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`,
      );
    }
  }, []);

  useEffect(() => {
    const clearPopupPoll = () => {
      if (popupPollTimerRef.current !== null) {
        window.clearInterval(popupPollTimerRef.current);
        popupPollTimerRef.current = null;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as
        | {
            type?: string;
            token?: string;
            account?: UserAccountPublic;
            signupBonusGranted?: boolean;
            error?: string;
          }
        | undefined;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'TIKTOK_OAUTH_SUCCESS') {
        clearPopupPoll();
        setErrorMessage(null);
        setTiktokLoading(false);
        clearCapturedReferralCode();
        if (data.token && data.account) {
          void onCompleteExternalAuth(data.token, data.account, {
            signupBonusGranted: Boolean(data.signupBonusGranted),
          });
        } else {
          void fetch('/api/auth/tiktok/session', {
            credentials: 'include',
            headers: { Accept: 'application/json' },
          })
            .then((res) => (res.ok ? res.json() : null))
            .then(
              (
                sessionData: {
                  ok?: boolean;
                  token?: string;
                  account?: UserAccountPublic;
                } | null,
              ) => {
                if (sessionData?.ok && sessionData.token && sessionData.account) {
                  void onCompleteExternalAuth(sessionData.token, sessionData.account, {
                    signupBonusGranted: Boolean(data.signupBonusGranted),
                  });
                } else {
                  setErrorMessage(
                    'Não foi possível restaurar sua sessão TikTok. Clique em "Entrar com TikTok" novamente.',
                  );
                }
              },
            )
            .catch(() => {
              setErrorMessage('Falha de conexão ao concluir autenticação com o TikTok.');
            });
        }
      } else if (data.type === 'TIKTOK_OAUTH_ERROR') {
        clearPopupPoll();
        setTiktokLoading(false);
        setErrorMessage(data.error || 'Não foi possível autenticar com o TikTok.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      clearPopupPoll();
      window.removeEventListener('message', handleMessage);
    };
  }, [onCompleteExternalAuth]);

  const handleContinueWithTikTok = async () => {
    setErrorMessage(null);
    setTiktokLoading(true);
    try {
      const refQuery = referralCode ? `?ref=${encodeURIComponent(referralCode)}` : '';
      const res = await fetch(`/api/auth/tiktok/url${refQuery}`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        url?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.url) {
        setErrorMessage(
          data?.error || 'Login com TikTok indisponível no momento. Tente novamente em instantes.',
        );
        setTiktokLoading(false);
        return;
      }

      // Inside an embedded iframe, open OAuth in a centered popup window; top-level redirects directly
      let isInIframe = false;
      try {
        isInIframe = window.self !== window.top;
      } catch {
        isInIframe = true;
      }

      if (isInIframe) {
        const popup = window.open(
          data.url,
          'tiktok_oauth_popup',
          'width=540,height=720,scrollbars=yes,resizable=yes',
        );
        if (popup) {
          if (popupPollTimerRef.current !== null) {
            window.clearInterval(popupPollTimerRef.current);
          }
          popupPollTimerRef.current = window.setInterval(() => {
            if (popup.closed) {
              if (popupPollTimerRef.current !== null) {
                window.clearInterval(popupPollTimerRef.current);
                popupPollTimerRef.current = null;
              }
              setTiktokLoading(false);
            }
          }, 500);
          return;
        }
      }

      window.location.assign(data.url);
    } catch {
      setErrorMessage('Falha de conexão ao iniciar login com TikTok.');
      setTiktokLoading(false);
    }
  };

  return (
    <div
      data-testid="auth-fullbleed-view"
      className="min-h-[100dvh] relative overflow-x-hidden flex flex-col justify-between bg-[#090C15] text-slate-100 selection:bg-[#FF1E56]/30 selection:text-white"
    >
      {/* Full-bleed dark neon artwork using the Level Up Live brand gradient */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 70% 50% at 80% 14%, rgba(255, 30, 86, 0.22), transparent 62%), radial-gradient(ellipse 65% 48% at 18% 22%, rgba(0, 216, 255, 0.18), transparent 60%), radial-gradient(ellipse 60% 45% at 50% 48%, rgba(139, 92, 246, 0.16), transparent 65%), linear-gradient(180deg, #0D1326 0%, #090C15 58%, #06080F 100%)',
          }}
        />
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="absolute inset-0 w-full h-full"
        >
          <defs>
            <linearGradient id="lu-auth-wave-1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#00D8FF" stopOpacity="0.22" />
              <stop offset="50%" stopColor="#8B5CF6" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#FF1E56" stopOpacity="0.26" />
            </linearGradient>
          </defs>
          <circle cx="1140" cy="175" r="78" fill="#FF1E56" opacity="0.16" />
          <circle cx="1140" cy="175" r="135" fill="none" stroke="#FF1E56" strokeWidth="2" opacity="0.22" />
          <circle cx="1140" cy="175" r="195" fill="none" stroke="#8B5CF6" strokeWidth="1.5" opacity="0.16" />
          <path
            d="M0 430 Q 280 320 620 405 T 1180 345 T 1440 400 L 1440 900 L 0 900 Z"
            fill="url(#lu-auth-wave-1)"
          />
          <path
            d="M0 520 Q 360 420 740 500 T 1440 455 L 1440 900 L 0 900 Z"
            fill="#121726"
            opacity="0.92"
          />
          <path
            d="M0 645 Q 420 570 860 635 T 1440 590 L 1440 900 L 0 900 Z"
            fill="#090C15"
          />
        </svg>
      </div>

      {/* Top Bar */}
      <header
        className="relative z-20 w-full max-w-5xl mx-auto px-4 sm:px-6 pb-2 flex flex-wrap items-center justify-between gap-2"
        style={{ paddingTop: 'calc(1rem + env(safe-area-inset-top, 0px))' }}
      >
        <button
          type="button"
          onClick={onBackToServices}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-[#121726]/85 hover:bg-[#1A2136] text-slate-100 border border-white/15 text-xs sm:text-sm font-bold backdrop-blur-md transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4 shrink-0 text-[#00D8FF]" aria-hidden="true" />
          <span>Início</span>
        </button>

        {referralPartnerName && (
          <span
            data-testid="auth-referral-banner"
            className="inline-flex items-center gap-1.5 max-w-[65%] sm:max-w-xs rounded-full bg-[#121726]/90 border border-[#00D8FF]/30 text-slate-100 px-3 py-1.5 text-[11px] font-bold shadow-sm min-w-0"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#00D8FF] shrink-0" aria-hidden="true" />
            <span className="truncate">Convite: {referralPartnerName}</span>
          </span>
        )}
      </header>

      {/* Main Content: Exclusive TikTok Login */}
      <main className="relative z-10 flex-1 w-full max-w-sm mx-auto px-4 sm:px-5 py-6 flex flex-col justify-center">
        <div className="w-full space-y-6">
          <div className="text-center space-y-2.5">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-[#121726]/90 ring-1 ring-[#00D8FF]/30 shadow-xl shadow-[#00D8FF]/10 mx-auto overflow-hidden p-1.5">
              <img
                src={BRAND_LOGO_SRC}
                alt="Level Up Live"
                width={54}
                height={54}
                className="w-full h-full object-contain"
              />
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]">
              Level{' '}
              <span className="bg-gradient-to-r from-[#00E5FF] via-[#38BDF8] to-[#8B5CF6] bg-clip-text text-transparent">
                Up
              </span>{' '}
              <span className="inline-flex items-center rounded-full bg-[#FF1E56] px-2.5 py-0.5 text-sm font-extrabold uppercase tracking-wider text-white align-middle shadow-md shadow-[#FF1E56]/35">
                LIVE
              </span>
            </h1>

            <p className="text-sm text-slate-300 font-medium leading-relaxed">
              Acesse sua conta com o login oficial do TikTok. Seu @, avatar e saldo de horas ficam
              vinculados de forma segura ao seu perfil.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              data-testid="auth-error-banner"
              className="rounded-xl border border-[#FF1E56]/50 bg-[#1B1020]/95 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-100 shadow-md"
            >
              {errorMessage}
            </div>
          )}

          <div className="space-y-4" data-testid="auth-tiktok-only-panel">
            <button
              type="button"
              data-testid="auth-continue-tiktok-btn"
              disabled={loading || tiktokLoading}
              onClick={() => void handleContinueWithTikTok()}
              className="w-full min-h-[54px] px-5 rounded-full bg-white hover:bg-slate-100 text-[#090C15] text-sm sm:text-base font-extrabold shadow-xl shadow-black/40 flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
            >
              <TikTokIcon className="w-5 h-5 shrink-0" />
              <span>{tiktokLoading ? 'Conectando ao TikTok...' : 'Entrar com TikTok'}</span>
            </button>

            {tiktokConfigured === false && !errorMessage && (
              <p className="text-center text-xs text-amber-300/90">
                Credenciais OAuth do TikTok aguardando configuração no servidor.
              </p>
            )}

            <div className="rounded-2xl border border-white/10 bg-[#121726]/85 px-4 py-3.5 text-xs text-slate-300 space-y-1.5 backdrop-blur-md">
              <div className="flex items-center gap-2 font-bold text-white">
                <ShieldCheck className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                <span>Autenticação oficial exclusiva</span>
              </div>
              <p className="text-slate-400 leading-relaxed">
                Mesmo que você altere seu nome ou @ no TikTok, seu saldo de horas e histórico
                continuam intactos. Contas antigas podem solicitar transferência de horas ao
                suporte.
              </p>
            </div>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer
        className="relative z-10 w-full px-4 pt-2 sm:pb-14 text-center"
        style={{ paddingBottom: 'calc(6.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <p className="text-xs font-medium text-slate-400 flex items-center justify-center gap-1 flex-wrap">
          <a
            href="/privacy"
            className="inline-flex items-center min-h-[44px] px-2.5 hover:text-white underline underline-offset-2 transition-colors"
          >
            Política de privacidade
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="/terms"
            className="inline-flex items-center min-h-[44px] px-2.5 hover:text-white underline underline-offset-2 transition-colors"
          >
            Termos de uso
          </a>
        </p>
      </footer>
    </div>
  );
}
