import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User, UserCheck } from 'lucide-react';
import '../styles/app-tailwind.css';
import type { UserAccountPublic } from '../types/account';
import {
  loginAccount,
  recoverAccountPassword,
  registerAccount,
} from '../utils/accountApi';
import {
  evaluatePasswordStrength,
  validateLoginInput,
  validateRegistrationInput,
} from '../utils/authHelpers';
import { fetchReferralPreview } from '../utils/partnerApi';
import {
  clearCapturedReferralCode,
  getCapturedReferralCode,
} from '../utils/referralTracking';
import { applyNoIndexSeo } from '../seo/applySeoHead';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';
import { Button, Input, Tabs, TabsList, TabsTrigger } from './ui/primitives';
import { FadeSlideIn, GridPatternBackground, SpotlightCard } from './ui/effects';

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

export function AuthView({
  initialMode = 'login',
  initialReferralCode,
  loading,
  onCompleteExternalAuth,
  onBackToServices,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState<string>(
    () => initialReferralCode || getCapturedReferralCode(),
  );
  const [referralPartnerName, setReferralPartnerName] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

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

      if (data.type === 'TIKTOK_OAUTH_SUCCESS' && data.token && data.account) {
        setErrorMessage(null);
        if (onCompleteExternalAuth) {
          void onCompleteExternalAuth(data.token, data.account, {
            signupBonusGranted: Boolean(data.signupBonusGranted),
          });
        }
      } else if (data.type === 'TIKTOK_OAUTH_ERROR') {
        setErrorMessage(data.error || 'Não foi possível autenticar.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onCompleteExternalAuth]);

  const switchMode = (nextMode: 'login' | 'register' | 'recover') => {
    setMode(nextMode);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (mode === 'recover') {
      const check = validateRegistrationInput({ displayName, email, password });
      if (!check.ok) {
        setErrorMessage(check.error);
        return;
      }
      setSubmitting(true);
      try {
        const res = await recoverAccountPassword({
          email: check.data.email,
          displayName: check.data.displayName,
          newPassword: check.data.password,
        });
        if (!res.ok) {
          setErrorMessage(res.error || 'Não foi possível redefinir a senha.');
          return;
        }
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
    <div className="min-h-[100dvh] bg-[#070B14] text-slate-100 flex flex-col relative selection:bg-rose-500/30 selection:text-rose-100">
      <GridPatternBackground />

      <header className="sticky top-0 z-20 bg-[#070B14]/92 backdrop-blur-md border-b border-white/10">
        <div className="max-w-3xl mx-auto px-2.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-1.5 sm:gap-4">
          <button
            type="button"
            onClick={onBackToServices}
            className="inline-flex items-center gap-1 min-h-[44px] px-2 rounded-xl text-xs sm:text-sm font-semibold text-slate-300 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Voltar</span>
          </button>

          <BrandMark size="sm" tone="dark" compactTextOnMobile />

          <PWAInstallButton
            variant="dark-floating"
            label="Instalar"
            className="min-h-[40px] sm:min-h-0 !px-2.5 !py-2 sm:!px-4 text-xs"
          />
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full max-w-md mx-auto px-4 pt-6 pb-28 sm:pt-10 sm:pb-24 flex items-center justify-center">
        <FadeSlideIn className="w-full">
          <SpotlightCard
            as="section"
            aria-label="Autenticação da conta"
            className="w-full rounded-2xl p-5 sm:p-8 bg-[#0F172A] border border-white/10 shadow-2xl shadow-black/50 space-y-5"
          >
            <div className="text-center space-y-1">
              <h1 className="font-display text-2xl font-black tracking-tight text-white">
                {mode === 'login'
                  ? 'Entrar na sua conta'
                  : mode === 'register'
                    ? 'Criar conta gratuita'
                    : 'Redefinir senha'}
              </h1>
              <p className="text-xs text-slate-400">
                {mode === 'login'
                  ? 'Acesse o estúdio e conecte sua live em segundos.'
                  : mode === 'register'
                    ? 'Preencha seus dados para começar a transmitir.'
                    : 'Confirme seu nome e e-mail para cadastrar uma nova senha.'}
              </p>
            </div>

            <Tabs
              value={mode === 'recover' ? 'login' : mode}
              onValueChange={(val) => switchMode(val as 'login' | 'register')}
            >
              <TabsList aria-label="Modo de acesso" className="grid grid-cols-2 w-full">
                <TabsTrigger value="login" data-testid="auth-tab-login" className="text-sm min-h-[44px]">
                  Entrar
                </TabsTrigger>
                <TabsTrigger value="register" data-testid="auth-tab-register" className="text-sm min-h-[44px]">
                  Criar conta
                </TabsTrigger>
              </TabsList>
            </Tabs>

            <div
              data-testid="signup-promo-banner"
              onClick={mode !== 'register' ? () => switchMode('register') : undefined}
              className={`rounded-xl border border-emerald-400/45 bg-gradient-to-r from-emerald-950/75 via-emerald-900/40 to-amber-950/50 px-3.5 py-2.5 text-xs font-extrabold tracking-wide text-emerald-200 flex items-center justify-between gap-2 ${
                mode !== 'register' ? 'cursor-pointer hover:border-emerald-300/70 transition-colors' : ''
              }`}
            >
              <span>🎁 PRIMEIRO CADASTRO? GANHE 1 HORA DE LIVE GRÁTIS!</span>
              {mode !== 'register' && (
                <span className="shrink-0 text-[11px] font-bold text-amber-300 underline">
                  Cadastrar
                </span>
              )}
            </div>

            {mode === 'register' && referralCode && referralPartnerName && (
              <div
                data-testid="auth-referral-banner"
                className="rounded-xl border border-emerald-500/35 bg-emerald-500/[0.08] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-emerald-200"
              >
                <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="font-semibold">Convite de parceiro identificado:</span>{' '}
                  <strong className="text-white">{referralPartnerName}</strong>{' '}
                  <span className="font-mono text-[11px] text-emerald-300">({referralCode})</span>
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
              {(mode === 'register' || mode === 'recover') && (
                <div>
                  <label
                    htmlFor="auth-display-name"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    {mode === 'recover' ? 'Nome cadastrado' : 'Nome ou canal'}
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <Input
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
                      className="h-12 pl-10 text-base sm:text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
                >
                  E-mail
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <Input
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
                    className="h-12 pl-10 text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    {mode === 'recover' ? 'Nova senha' : 'Senha'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('recover')}
                      className="min-h-[44px] sm:min-h-0 px-1 inline-flex items-center text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
                    >
                      Esqueceu a senha?
                    </button>
                  )}
                  {mode === 'recover' && (
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="min-h-[44px] sm:min-h-0 px-1 inline-flex items-center text-xs font-semibold text-rose-400 hover:text-rose-300 transition-colors cursor-pointer"
                    >
                      Voltar para login
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <Input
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
                      mode === 'login' ? 'Sua senha de acesso' : 'Mín. 8 caracteres (letras e números)'
                    }
                    className="h-12 pl-10 pr-12 text-base sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    aria-pressed={showPassword}
                    className="absolute right-1 top-1/2 -translate-y-1/2 w-11 h-11 rounded-lg flex items-center justify-center text-slate-400 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80"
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
                    className="mt-2 rounded-xl border border-white/10 bg-[#070B14]/80 p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-slate-400">Segurança da senha:</span>
                      <span
                        className={
                          passwordStrength.score >= 4
                            ? 'text-emerald-400 font-bold'
                            : passwordStrength.score === 3
                              ? 'text-sky-400 font-bold'
                              : passwordStrength.score === 2
                                ? 'text-amber-400 font-bold'
                                : 'text-rose-400 font-bold'
                        }
                      >
                        {passwordStrength.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 2, 3, 4].map((idx) => (
                        <span
                          key={idx}
                          className={`h-1.5 rounded-full transition-colors ${
                            passwordStrength.score >= idx
                              ? passwordStrength.score >= 4
                                ? 'bg-emerald-500'
                                : passwordStrength.score === 3
                                  ? 'bg-sky-500'
                                  : passwordStrength.score === 2
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                              : 'bg-white/10'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-slate-400">
                      <span
                        className={
                          passwordStrength.hasMinLength ? 'text-emerald-300' : 'text-slate-400'
                        }
                      >
                        {passwordStrength.hasMinLength ? '✓' : '•'} 8+ caracteres
                      </span>
                      <span
                        className={
                          passwordStrength.hasLetter ? 'text-emerald-300' : 'text-slate-400'
                        }
                      >
                        {passwordStrength.hasLetter ? '✓' : '•'} Letras
                      </span>
                      <span
                        className={
                          passwordStrength.hasDigit ? 'text-emerald-300' : 'text-slate-400'
                        }
                      >
                        {passwordStrength.hasDigit ? '✓' : '•'} Números
                      </span>
                      <span
                        className={
                          passwordStrength.isNotCommon ? 'text-emerald-300' : 'text-rose-300'
                        }
                      >
                        {passwordStrength.isNotCommon ? '✓ Senha não óbvia' : '• Evite sequências'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  data-testid="auth-error-banner"
                  className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-rose-200"
                >
                  {errorMessage}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="lg"
                disabled={loading || submitting}
                data-testid="auth-submit-btn"
                className="w-full h-12 text-sm font-bold shadow-lg shadow-rose-950/40"
              >
                {loading || submitting
                  ? 'Verificando...'
                  : mode === 'login'
                    ? 'Entrar'
                    : mode === 'register'
                      ? 'Criar conta'
                      : 'Redefinir senha'}
              </Button>
            </form>
          </SpotlightCard>
        </FadeSlideIn>
      </main>
    </div>
  );
}
