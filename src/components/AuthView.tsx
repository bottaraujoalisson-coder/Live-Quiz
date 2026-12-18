import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Mail, User, UserCheck } from 'lucide-react';
import '../styles/app-tailwind.css';
import type { UserAccountPublic } from '../types/account';
import {
  loginAccount,
  recoverAccountPassword,
  registerAccount,
  requestPasswordResetCode,
} from '../utils/accountApi';
import {
  evaluatePasswordStrength,
  validateEmail,
  validateLoginInput,
  validateRegistrationInput,
  validateStrongPassword,
} from '../utils/authHelpers';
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

type LastAuthMethod = 'tiktok' | 'email';
const LAST_AUTH_METHOD_KEY = 'levelup_last_auth_method_v1';

function readLastAuthMethod(): LastAuthMethod | null {
  try {
    const val = window.localStorage.getItem(LAST_AUTH_METHOD_KEY);
    return val === 'tiktok' || val === 'email' ? val : null;
  } catch {
    return null;
  }
}

function saveLastAuthMethod(method: LastAuthMethod): void {
  try {
    window.localStorage.setItem(LAST_AUTH_METHOD_KEY, method);
  } catch {
    // Ignore storage restriction
  }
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
}: AuthViewProps) {
  const [step, setStep] = useState<'chooser' | 'email'>('chooser');
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [requestingCode, setRequestingCode] = useState(false);
  const [tiktokLoading, setTiktokLoading] = useState(false);
  const [tiktokConfigured, setTiktokConfigured] = useState(false);
  const [lastAuthMethod, setLastAuthMethod] = useState<LastAuthMethod | null>(() =>
    typeof window !== 'undefined' ? readLastAuthMethod() : null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState<string>(
    () => initialReferralCode || getCapturedReferralCode(),
  );
  const [referralPartnerName, setReferralPartnerName] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    void fetch('/api/auth/tiktok/status', { headers: { Accept: 'application/json' } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (active && data?.configured) {
          setTiktokConfigured(true);
        }
      })
      .catch(() => {
        // Optional social login check
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const title =
      mode === 'register'
        ? 'Criar conta — Level Up Live'
        : mode === 'recover'
          ? 'Recuperar senha — Level Up Live'
          : 'Entrar na conta — Level Up Live';
    applyNoIndexSeo({
      title,
      description: 'Acesse sua conta Level Up Live para gerenciar jogos interativos no TikTok Live.',
    });
  }, [mode]);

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
        setErrorMessage(null);
        saveLastAuthMethod('tiktok');
        setLastAuthMethod('tiktok');
        if (onCompleteExternalAuth) {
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
                    setErrorMessage('Não foi possível restaurar sua sessão TikTok. Tente novamente.');
                  }
                },
              )
              .catch(() => {
                setErrorMessage('Falha de conexão ao concluir autenticação TikTok.');
              });
          }
        }
      } else if (data.type === 'TIKTOK_OAUTH_ERROR') {
        setErrorMessage(data.error || 'Não foi possível autenticar com o TikTok.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onCompleteExternalAuth]);

  const openEmailStep = (nextMode: 'login' | 'register' | 'recover') => {
    setMode(nextMode);
    setStep('email');
    setErrorMessage(null);
    setInfoMessage(null);
  };

  const handleRequestRecoveryCode = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    const emailCheck = validateEmail(email);
    if (!emailCheck.ok) {
      setErrorMessage(emailCheck.error);
      return;
    }
    setRequestingCode(true);
    try {
      const res = await requestPasswordResetCode(emailCheck.email);
      if (!res.ok) {
        setErrorMessage(res.error || 'Não foi possível solicitar o código de recuperação.');
        return;
      }
      setInfoMessage(
        res.message ||
          'Se houver uma conta ativa com este e-mail, enviamos um código de recuperação válido por 15 minutos.',
      );
    } finally {
      setRequestingCode(false);
    }
  };

  const handleContinueWithTikTok = async () => {
    setErrorMessage(null);
    setTiktokLoading(true);
    try {
      const refQuery = referralCode ? `?ref=${encodeURIComponent(referralCode)}` : '';
      const res = await fetch(`/api/auth/tiktok/url${refQuery}`, {
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        url?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.url) {
        setErrorMessage(data?.error || 'Login com TikTok indisponível no momento.');
        return;
      }
      saveLastAuthMethod('tiktok');
      setLastAuthMethod('tiktok');
      window.location.assign(data.url);
    } catch {
      setErrorMessage('Falha de conexão ao iniciar login com TikTok.');
    } finally {
      setTiktokLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (mode === 'recover') {
      const emailCheck = validateEmail(email);
      if (!emailCheck.ok) {
        setErrorMessage(emailCheck.error);
        return;
      }
      const cleanToken = recoveryToken.trim();
      if (!cleanToken || !cleanToken.includes('.') || cleanToken.length < 16) {
        setErrorMessage(
          'Informe o código de recuperação válido. Clique em "Enviar código de recuperação" ou solicite ao suporte oficial.',
        );
        return;
      }
      const passCheck = validateStrongPassword(password, { email: emailCheck.email });
      if (!passCheck.ok) {
        setErrorMessage(passCheck.error);
        return;
      }
      setSubmitting(true);
      try {
        const res = await recoverAccountPassword({
          email: emailCheck.email,
          recoveryToken: cleanToken,
          newPassword: passCheck.password,
        });
        if (!res.ok) {
          setErrorMessage(res.error || 'Não foi possível redefinir a senha.');
          return;
        }
        setInfoMessage(null);
        saveLastAuthMethod('email');
        setLastAuthMethod('email');
        await onCompleteExternalAuth(res.token, res.account);
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'register') {
      const check = validateRegistrationInput({ displayName, email, password });
      if (!check.ok) {
        setErrorMessage(check.error);
        return;
      }
      setSubmitting(true);
      try {
        const activeRef = referralCode || getCapturedReferralCode();
        const res = await registerAccount({
          ...check.data,
          ...(activeRef ? { referralCode: activeRef } : {}),
        });
        if (!res.ok) {
          setErrorMessage(res.error || 'Não foi possível criar a conta.');
          return;
        }
        clearCapturedReferralCode();
        saveLastAuthMethod('email');
        setLastAuthMethod('email');
        await onCompleteExternalAuth(res.token, res.account, {
          signupBonusGranted: Boolean(res.signupBonusGranted),
        });
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const check = validateLoginInput({ email, password });
    if (!check.ok) {
      setErrorMessage(check.error);
      return;
    }
    setSubmitting(true);
    try {
      const res = await loginAccount(check.data);
      if (!res.ok) {
        setErrorMessage(res.error || 'E-mail ou senha incorretos.');
        return;
      }
      saveLastAuthMethod('email');
      setLastAuthMethod('email');
      await onCompleteExternalAuth(res.token, res.account);
    } finally {
      setSubmitting(false);
    }
  };

  const passwordStrength =
    mode === 'register' || mode === 'recover'
      ? evaluatePasswordStrength(password, email)
      : null;

  return (
    <div
      data-testid="auth-fullbleed-view"
      className="min-h-[100dvh] relative overflow-hidden flex flex-col justify-between bg-[#090C15] text-slate-100 selection:bg-[#FF1E56]/30 selection:text-white"
    >
      {/* Full-bleed dark neon artwork using the exact Level Up Live logo gradient (#00E5FF -> #8B5CF6 -> #FF1E56) */}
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
          {/* Neon signal arcs echoing the Level Up Live broadcast icon */}
          <circle cx="1140" cy="175" r="78" fill="#FF1E56" opacity="0.16" />
          <circle cx="1140" cy="175" r="135" fill="none" stroke="#FF1E56" strokeWidth="2" opacity="0.22" />
          <circle cx="1140" cy="175" r="195" fill="none" stroke="#8B5CF6" strokeWidth="1.5" opacity="0.16" />
          {/* Layered dark neon horizons */}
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

      {/* Minimal Top Bar: Back button on top-left (Jakob's Law) */}
      <header className="relative z-20 w-full max-w-2xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 flex items-center justify-between">
        <button
          type="button"
          onClick={step === 'email' ? () => setStep('chooser') : onBackToServices}
          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full bg-[#121726]/85 hover:bg-[#1A2136] text-slate-100 border border-white/15 text-xs sm:text-sm font-bold backdrop-blur-md transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 shrink-0 text-[#00D8FF]" aria-hidden="true" />
          <span>{step === 'email' ? 'Voltar' : 'Início'}</span>
        </button>

        {referralPartnerName && (
          <span
            data-testid="auth-referral-banner"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#121726]/90 border border-[#00D8FF]/30 text-slate-100 px-3 py-1.5 text-[11px] font-bold shadow-sm"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#00D8FF] shrink-0" aria-hidden="true" />
            <span>Convite: {referralPartnerName}</span>
          </span>
        )}
      </header>

      {/* Main Content positioned cleanly over the full-bleed canvas — NO generic white card, NO AI tabs */}
      <main className="relative z-10 flex-1 w-full max-w-sm mx-auto px-5 pb-6 flex flex-col justify-end sm:justify-center">
        <div className="w-full space-y-6">
          {/* Clean Brand Hero */}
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

            {step === 'chooser' ? (
              <p className="text-sm text-slate-300 font-medium">
                1 hora de live grátis no primeiro cadastro.
              </p>
            ) : (
              <p className="text-sm text-slate-300 font-medium">
                {mode === 'register'
                  ? 'Crie sua conta grátis em segundos.'
                  : mode === 'recover'
                    ? 'Solicite um código de recuperação ou informe o código enviado pelo suporte.'
                    : 'Entre com seu e-mail e senha.'}
              </p>
            )}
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

          {infoMessage && (
            <div
              role="status"
              data-testid="auth-info-banner"
              className="rounded-xl border border-[#00D8FF]/45 bg-[#0C1D2E]/95 px-4 py-3 text-xs sm:text-sm font-medium text-cyan-100 shadow-md"
            >
              {infoMessage}
            </div>
          )}

          {step === 'chooser' ? (
            <div className="space-y-3" data-testid="auth-method-chooser">
              {/* Fast Social Login First (TikTok OAuth when configured) */}
              {tiktokConfigured && (
                <div className="relative">
                  {lastAuthMethod === 'tiktok' && (
                    <span
                      data-testid="auth-last-used-badge"
                      className="absolute -top-2.5 right-3 z-10 rounded-full bg-[#00D8FF] text-[#090C15] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider shadow-sm"
                    >
                      Último usado
                    </span>
                  )}
                  <button
                    type="button"
                    data-testid="auth-continue-tiktok-btn"
                    disabled={loading || tiktokLoading}
                    onClick={() => void handleContinueWithTikTok()}
                    className="w-full min-h-[52px] px-5 rounded-full bg-white hover:bg-slate-100 text-[#090C15] text-sm font-bold shadow-lg shadow-black/30 flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                  >
                    <TikTokIcon className="w-4.5 h-4.5 shrink-0" />
                    <span>{tiktokLoading ? 'Conectando...' : 'Continuar com TikTok'}</span>
                  </button>
                </div>
              )}

              {/* Single Email CTA Button (10% Impact Color — Rosa LIVE #FF1E56) */}
              <div className="relative">
                {lastAuthMethod === 'email' && (
                  <span
                    data-testid="auth-last-used-badge"
                    className="absolute -top-2.5 right-3 z-10 rounded-full bg-[#00D8FF] text-[#090C15] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider shadow-sm"
                  >
                    Último usado
                  </span>
                )}
                <button
                  type="button"
                  data-testid="auth-continue-email-btn"
                  disabled={loading}
                  onClick={() => openEmailStep(initialMode === 'register' ? 'register' : 'login')}
                  className="w-full min-h-[52px] px-5 rounded-full bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-bold shadow-lg shadow-[#FF1E56]/35 flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  <Mail className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                  <span>
                    {initialMode === 'register'
                      ? 'Cadastrar com e-mail'
                      : 'Continuar com e-mail'}
                  </span>
                </button>
              </div>

              {/* Clean secondary text link instead of heavy tabs */}
              <div className="pt-1 text-center">
                {initialMode === 'register' ? (
                  <button
                    type="button"
                    data-testid="auth-tab-login"
                    onClick={() => openEmailStep('login')}
                    className="min-h-[44px] px-3 text-xs font-semibold text-slate-300 hover:text-[#00D8FF] underline underline-offset-4 cursor-pointer transition-colors"
                  >
                    Já tenho conta — Entrar
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="auth-tab-register"
                    onClick={() => openEmailStep('register')}
                    className="min-h-[44px] px-3 text-xs font-semibold text-slate-300 hover:text-[#00D8FF] underline underline-offset-4 cursor-pointer transition-colors"
                  >
                    Primeira vez aqui? Criar conta grátis (1h de live)
                  </button>
                )}
              </div>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-3.5"
              noValidate
            >
              {mode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-semibold text-slate-300 mb-1.5 pl-1"
                  >
                    Nome ou canal
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-display-name"
                      data-testid="auth-display-name-input"
                      type="text"
                      autoComplete="name"
                      autoCapitalize="words"
                      enterKeyHint="next"
                      required
                      maxLength={60}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Ex: Canal Level Up"
                      className="w-full h-12 rounded-2xl bg-[#121726]/95 text-white placeholder:text-slate-500 pl-11 pr-4 text-base sm:text-sm font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D8FF]/70 focus:border-[#00D8FF]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-300 mb-1.5 pl-1"
                >
                  E-mail
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    data-testid="auth-email-input"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    maxLength={120}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="voce@exemplo.com"
                    className="w-full h-12 rounded-2xl bg-[#121726]/95 text-white placeholder:text-slate-500 pl-11 pr-4 text-base sm:text-sm font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D8FF]/70 focus:border-[#00D8FF]"
                  />
                </div>
              </div>

              {mode === 'recover' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    data-testid="auth-request-recovery-code-btn"
                    disabled={loading || submitting || requestingCode}
                    onClick={() => void handleRequestRecoveryCode()}
                    className="w-full min-h-[44px] px-4 rounded-2xl bg-[#121726]/95 hover:bg-[#1A2136] text-[#00D8FF] border border-[#00D8FF]/35 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {requestingCode
                        ? 'Solicitando código...'
                        : 'Enviar código de recuperação'}
                    </span>
                  </button>

                  <div>
                    <label
                      htmlFor="auth-recovery-token"
                      className="block text-xs font-semibold text-slate-300 mb-1.5 pl-1"
                    >
                      Código de recuperação
                    </label>
                    <div className="relative">
                      <KeyRound
                        className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-recovery-token"
                        data-testid="auth-recovery-token-input"
                        type="text"
                        autoComplete="one-time-code"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        enterKeyHint="next"
                        required
                        maxLength={160}
                        value={recoveryToken}
                        onChange={(e) => setRecoveryToken(e.target.value)}
                        placeholder="Cole o código recebido por e-mail ou suporte"
                        className="w-full h-12 rounded-2xl bg-[#121726]/95 text-white placeholder:text-slate-500 pl-11 pr-4 text-base sm:text-sm font-mono border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D8FF]/70 focus:border-[#00D8FF]"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5 px-1">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    {mode === 'recover' ? 'Nova senha' : 'Senha'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => openEmailStep('recover')}
                      className="text-xs font-semibold text-slate-400 hover:text-[#00D8FF] underline underline-offset-2 cursor-pointer"
                    >
                      Esqueceu a senha?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    data-testid="auth-password-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    minLength={mode === 'login' ? 6 : 8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={
                      mode === 'login'
                        ? 'Sua senha de acesso'
                        : 'Mín. 8 caracteres (letras e números)'
                    }
                    className="w-full h-12 rounded-2xl bg-[#121726]/95 text-white placeholder:text-slate-500 pl-11 pr-12 text-base sm:text-sm font-medium border border-white/15 focus:outline-none focus:ring-2 focus:ring-[#00D8FF]/70 focus:border-[#00D8FF]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    aria-pressed={showPassword}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {passwordStrength && password.length > 0 && (
                  <div
                    data-testid="auth-password-strength"
                    className="mt-2 rounded-xl bg-[#121726]/90 border border-white/12 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-slate-400">Força da senha:</span>
                      <span className="text-[#00D8FF] font-bold">{passwordStrength.label}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((idx) => (
                        <span
                          key={idx}
                          className={`h-1.5 rounded-full transition-colors ${
                            passwordStrength.score >= idx
                              ? passwordStrength.score >= 3
                                ? 'bg-[#00D8FF]'
                                : 'bg-[#FF1E56]'
                              : 'bg-white/15'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={loading || submitting}
                data-testid="auth-submit-btn"
                className="w-full min-h-[52px] rounded-full bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-bold shadow-lg shadow-[#FF1E56]/35 transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer mt-1"
              >
                {loading || submitting
                  ? 'Verificando...'
                  : mode === 'login'
                    ? 'Entrar'
                    : mode === 'register'
                      ? 'Criar conta e ganhar 1h grátis'
                      : 'Redefinir senha'}
              </button>

              <div className="pt-1 text-center">
                {mode === 'login' ? (
                  <button
                    type="button"
                    data-testid="auth-tab-register"
                    onClick={() => openEmailStep('register')}
                    className="min-h-[44px] px-3 text-xs font-semibold text-slate-300 hover:text-[#00D8FF] underline underline-offset-4 cursor-pointer"
                  >
                    Não tem conta? Criar grátis
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="auth-tab-login"
                    onClick={() => openEmailStep('login')}
                    className="min-h-[44px] px-3 text-xs font-semibold text-slate-300 hover:text-[#00D8FF] underline underline-offset-4 cursor-pointer"
                  >
                    Já tem conta? Entrar
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </main>

      {/* Clean Footer: Privacy Policy · Terms of Use (Video 2 specification) */}
      <footer
        className="relative z-10 w-full px-4 pt-3 pb-10 sm:pb-8 text-center"
        style={{ paddingBottom: 'calc(2.25rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <p className="text-[11px] font-medium text-slate-400 flex items-center justify-center gap-2 flex-wrap">
          <a
            href="/privacy"
            className="hover:text-white underline underline-offset-2 transition-colors"
          >
            Política de privacidade
          </a>
          <span aria-hidden="true">·</span>
          <a
            href="/terms"
            className="hover:text-white underline underline-offset-2 transition-colors"
          >
            Termos de uso
          </a>
        </p>
      </footer>
    </div>
  );
}
