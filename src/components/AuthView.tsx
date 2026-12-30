import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, Loader2, ShieldCheck, UserCheck } from 'lucide-react';
import '../styles/app-tailwind.css';
import type { UserAccountPublic } from '../types/account';
import { fetchReferralPreview } from '../utils/partnerApi';
import {
  clearCapturedReferralCode,
  getCapturedReferralCode,
} from '../utils/referralTracking';
import { applyNoIndexSeo } from '../seo/applySeoHead';
import { BrandMark } from './BrandMark';
import type { TutorialTopicId } from './tutorial/tutorialData';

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
  onOpenTutorial?: (topic?: TutorialTopicId) => void;
}

function TikTokIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

export function AuthView({
  initialMode = 'login',
  initialReferralCode,
  loading,
  onCompleteExternalAuth,
  onBackToServices,
  onOpenTutorial,
}: AuthViewProps) {
  const isRegisterMode = initialMode === 'register';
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
      title: isRegisterMode
        ? 'Criar conta com TikTok — Level Up Live'
        : 'Entrar com TikTok — Level Up Live',
      description:
        'Entre exclusivamente com sua conta oficial do TikTok para gerenciar jogos interativos no Level Up Live.',
    });
  }, [isRegisterMode]);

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
                    'Não foi possível restaurar sua sessão TikTok. Toque em "Entrar com TikTok" novamente.',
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

  const isBusy = loading || tiktokLoading;

  return (
    <div
      data-testid="auth-fullbleed-view"
      className="min-h-[100dvh] relative overflow-x-hidden flex flex-col justify-between bg-[#090C15] text-slate-100 selection:bg-[#FF1E56]/30 selection:text-white"
    >
      {/* Subtle Unified Brand Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(ellipse 60% 45% at 80% 10%, rgba(255, 30, 86, 0.14), transparent 62%), radial-gradient(ellipse 55% 45% at 18% 18%, rgba(0, 216, 255, 0.12), transparent 60%)',
        }}
      />

      {/* Standardized Top Bar */}
      <header
        className="relative z-20 w-full border-b border-white/10 bg-[#090C15]/90 backdrop-blur-md"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToServices}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-[#121726] hover:bg-[#1A2136] text-slate-100 border border-white/10 text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
          >
            <ArrowLeft className="w-4 h-4 shrink-0 text-[#00D8FF]" aria-hidden="true" />
            <span>Início</span>
          </button>

          <div className="flex items-center gap-2 min-w-0">
            {referralPartnerName && (
              <span
                data-testid="auth-referral-banner"
                className="hidden sm:inline-flex items-center gap-1.5 max-w-xs rounded-full bg-[#121726] border border-[#00D8FF]/30 text-slate-100 px-3 py-1.5 text-[11px] font-bold min-w-0"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#00D8FF] shrink-0" aria-hidden="true" />
                <span className="truncate">Convite: {referralPartnerName}</span>
              </span>
            )}

            {onOpenTutorial && (
              <button
                type="button"
                onClick={() => onOpenTutorial('primeiro-acesso')}
                data-testid="auth-tutorial-btn"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#00D8FF]/35 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-[#7CEBFF] text-xs sm:text-sm font-bold transition-all cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
              >
                <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Tutorial</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content: Standardized Dark Surface Login Card + First Access Guide */}
      <main className="relative z-10 flex-1 w-full max-w-md mx-auto px-4 sm:px-6 py-3 sm:py-8 flex flex-col justify-center">
        <div className="rounded-2xl border border-white/10 bg-[#121726] p-4 sm:p-7 shadow-2xl space-y-4 sm:space-y-5 ui-fade-up">
          <div className="flex flex-col items-center text-center space-y-2.5 sm:space-y-3">
            <BrandMark size="md" tone="dark" />

            {referralPartnerName && (
              <span
                data-testid="auth-referral-banner-mobile"
                className="sm:hidden inline-flex items-center gap-1.5 max-w-full rounded-full bg-[#090C15] border border-[#00D8FF]/30 text-slate-100 px-3 py-1 text-[11px] font-bold"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#00D8FF] shrink-0" aria-hidden="true" />
                <span className="truncate">Convite: {referralPartnerName}</span>
              </span>
            )}

            <div className="space-y-1">
              <h1 className="font-display text-2xl font-black tracking-tight text-white">
                {isRegisterMode ? 'Crie sua conta grátis' : 'Acesse sua conta'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                {isRegisterMode
                  ? 'Use o login oficial do TikTok e receba 1 hora grátis (01:00:00) no primeiro acesso.'
                  : 'Entre com o login oficial do TikTok. Seu @, avatar e saldo de horas ficam vinculados com segurança ao seu perfil.'}
              </p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              data-testid="auth-error-banner"
              className="rounded-xl border border-[#FF1E56]/50 bg-[#FF1E56]/10 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-100"
            >
              {errorMessage}
            </div>
          )}

          <div className="space-y-3 sm:space-y-3.5" data-testid="auth-tiktok-only-panel">
            <button
              type="button"
              data-testid="auth-continue-tiktok-btn"
              disabled={isBusy}
              onClick={() => void handleContinueWithTikTok()}
              className="w-full min-h-[50px] sm:min-h-[52px] px-5 rounded-xl bg-white hover:bg-slate-100 text-[#090C15] text-sm sm:text-base font-extrabold shadow-lg shadow-black/30 flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] disabled:opacity-60 cursor-pointer touch-manipulation"
            >
              {isBusy ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <TikTokIcon className="w-5 h-5 shrink-0" />
              )}
              <span>
                {isBusy
                  ? 'Conectando ao TikTok...'
                  : isRegisterMode
                    ? 'Criar conta com TikTok · 1h grátis'
                    : 'Entrar com TikTok'}
              </span>
            </button>

            {tiktokConfigured === false && !errorMessage && (
              <p className="text-center text-xs text-amber-300/90">
                Credenciais OAuth do TikTok aguardando configuração no servidor.
              </p>
            )}

            {/* First-Access Quick Steps */}
            <div className="rounded-xl border border-white/10 bg-[#090C15]/85 p-3.5 sm:p-4 space-y-2 sm:space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
                  Primeiro acesso? Veja como é simples
                </p>
              </div>
              <ul className="space-y-1.5 sm:space-y-2 text-xs text-slate-300">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>1 hora grátis (01:00:00) liberada automaticamente no primeiro cadastro.</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Escolha um dos 4 jogos, conecte à sua live e transmita pelo celular ou PC.</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#00D8FF] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Mesmo mudando seu @ no TikTok, seu saldo e histórico continuam intactos.</span>
                </li>
              </ul>

              {onOpenTutorial && (
                <button
                  type="button"
                  onClick={() => onOpenTutorial('primeiro-acesso')}
                  className="w-full min-h-[44px] mt-0.5 sm:mt-1 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-xs font-bold text-[#7CEBFF] inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Ver tutorial passo a passo antes de entrar</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Footer — clears floating WhatsApp button on mobile and desktop GlobalFooter */}
      <footer className="relative z-10 w-full px-4 pt-1 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:pb-16 text-center">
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
