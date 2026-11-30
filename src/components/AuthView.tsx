import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import type { UserAccountPublic } from '../types/account';
import {
  validateLoginInput,
  validateRegistrationInput,
} from '../utils/authHelpers';
import heroArenaBanner from '../assets/images/hero_gaming_arena_banner_1796067778503.jpg';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';
import { Button, Input, Tabs, TabsList, TabsTrigger } from './ui/primitives';
import { FadeSlideIn, GridPatternBackground, SpotlightCard, SubtleTopBeam } from './ui/effects';

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  loading: boolean;
  onLogin: (input: { email: string; password: string }) => Promise<{ ok: boolean; error?: string }>;
  onRegister: (input: {
    displayName: string;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRecoverPassword?: (input: {
    email: string;
    displayName: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCompleteExternalAuth?: (token: string, account: UserAccountPublic) => Promise<void>;
  onBackToServices: () => void;
}

const TIKTOK_LOGIN_COMING_SOON = true;

export function AuthView({
  initialMode = 'login',
  loading,
  onLogin,
  onRegister,
  onRecoverPassword,
  onCompleteExternalAuth,
  onBackToServices,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'recover'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [tiktokLoading, setTiktokLoading] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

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
            error?: string;
          }
        | undefined;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'TIKTOK_OAUTH_SUCCESS' && data.token && data.account) {
        setTiktokLoading(false);
        setErrorMessage(null);
        if (onCompleteExternalAuth) {
          void onCompleteExternalAuth(data.token, data.account);
        }
      } else if (data.type === 'TIKTOK_OAUTH_ERROR') {
        setTiktokLoading(false);
        setErrorMessage(data.error || 'Não foi possível autenticar com o TikTok.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [onCompleteExternalAuth]);

  const handleTikTokLogin = async () => {
    setErrorMessage(null);
    setTiktokLoading(true);
    try {
      const res = await fetch('/api/auth/tiktok/url', {
        headers: { Accept: 'application/json' },
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; url?: string; error?: string }
        | null;

      if (!res.ok || !data?.ok || !data.url) {
        setErrorMessage(
          data?.error || 'Login com TikTok indisponível no momento. Verifique as credenciais.',
        );
        setTiktokLoading(false);
        return;
      }

      const authWindow = window.open(
        data.url,
        'tiktok_oauth_popup',
        'width=540,height=720,menubar=no,toolbar=no',
      );
      if (!authWindow) {
        if (window.self === window.top) {
          window.location.assign(data.url);
          return;
        }
        setErrorMessage('Permita pop-ups para concluir o login com o TikTok.');
        setTiktokLoading(false);
        return;
      }

      // Reset spinner cleanly if the user closes the popup manually
      const pollId = window.setInterval(() => {
        if (authWindow.closed) {
          window.clearInterval(pollId);
          setTiktokLoading(false);
        }
      }, 600);
    } catch {
      setErrorMessage('Falha ao conectar com o servidor de autenticação do TikTok.');
      setTiktokLoading(false);
    }
  };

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
      if (!onRecoverPassword) {
        setErrorMessage('Recuperação de senha indisponível no momento.');
        return;
      }
      const res = await onRecoverPassword({
        email: check.data.email,
        displayName: check.data.displayName,
        newPassword: check.data.password,
      });
      if (!res.ok) {
        setErrorMessage(res.error || 'Não foi possível redefinir a senha.');
      }
      return;
    }

    if (mode === 'register') {
      const check = validateRegistrationInput({ displayName, email, password });
      if (!check.ok) {
        setErrorMessage(check.error);
        return;
      }
      const res = await onRegister(check.data);
      if (!res.ok) {
        setErrorMessage(res.error || 'Não foi possível criar a conta.');
      }
      return;
    }

    const check = validateLoginInput({ email, password });
    if (!check.ok) {
      setErrorMessage(check.error);
      return;
    }
    const res = await onLogin(check.data);
    if (!res.ok) {
      setErrorMessage(res.error || 'E-mail ou senha incorretos.');
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 flex flex-col relative">
      <GridPatternBackground />
      <header className="relative z-10 bg-white/90 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-8">
          <button
            type="button"
            onClick={onBackToServices}
            className="inline-flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Voltar para jogos</span>
            <span className="sm:hidden">Voltar</span>
          </button>

          <BrandMark size="md" compactTextOnMobile />

          <PWAInstallButton variant="outline" label="Instalar App" />
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex items-center">
        <FadeSlideIn className="w-full">
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
            {/* Left gaming arena panel */}
            <section className="relative lg:col-span-6 flex flex-col justify-between bg-[#070B14] text-white rounded-2xl p-8 sm:p-10 overflow-hidden border border-slate-800">
              <SubtleTopBeam />
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <BrandMark size="sm" tone="dark" subtitle="Arena de Jogos" />
                  <span className="text-[11px] font-semibold text-rose-400">
                    Conta Individual
                  </span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight leading-tight [text-wrap:balance]">
                  Entre para jogar ao vivo e salvar suas vitórias
                </h1>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Sua conta guarda o @ do TikTok Live, preferências de voz, histórico de vitórias na
                  Torre Espiral 3D e placares do Quiz Heróis contra o Vilão.
                </p>
              </div>

              {!imgFailed && (
                <div className="my-6 rounded-xl overflow-hidden border border-slate-800 aspect-[16/9]">
                  <img
                    src={heroArenaBanner}
                    alt="Arena de jogos interativos Level Up Live"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <ul className="space-y-2.5 text-xs sm:text-sm text-slate-300 pt-3 border-t border-slate-800/90">
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Senhas protegidas com criptografia segura e sessão isolada por usuário</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Histórico de vitórias na Torre 3D, presentes, curtidas e seguidores salvo</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                  <span>Acesso imediato à Torre Espiral 3D e ao Quiz com 500 perguntas</span>
                </li>
              </ul>
            </section>

            {/* Right auth form with shadcn/ui Tabs, Input & Button */}
            <SpotlightCard
              as="section"
              aria-label="Autenticação da conta"
              className="lg:col-span-6 rounded-2xl p-6 sm:p-10 flex flex-col justify-center"
            >
              <div className="w-full max-w-md mx-auto space-y-6">
                <div>
                  <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                    {mode === 'login'
                      ? 'Entrar na sua conta'
                      : mode === 'register'
                        ? 'Criar nova conta'
                        : 'Recuperar senha da conta'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {mode === 'login'
                      ? 'Use seu e-mail e senha para carregar seu painel e suas métricas.'
                      : mode === 'register'
                        ? 'Cadastre-se em segundos para salvar suas lives e seu desempenho.'
                        : 'Confirme seu e-mail e o nome do canal cadastrado para definir uma nova senha.'}
                  </p>
                </div>

                <div className="space-y-4">
                  <button
                    type="button"
                    data-testid="tiktok-login-button"
                    disabled={TIKTOK_LOGIN_COMING_SOON || loading || tiktokLoading}
                    aria-disabled={TIKTOK_LOGIN_COMING_SOON || undefined}
                    onClick={() => {
                      if (!TIKTOK_LOGIN_COMING_SOON) {
                        void handleTikTokLogin();
                      }
                    }}
                    className={
                      TIKTOK_LOGIN_COMING_SOON
                        ? 'w-full h-11 rounded-xl bg-slate-100 text-slate-500 font-semibold text-sm flex items-center justify-center gap-2.5 border border-slate-200 cursor-not-allowed'
                        : 'w-full h-11 rounded-xl bg-slate-950 hover:bg-slate-900 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2.5 border border-slate-800 shadow-sm transition-colors cursor-pointer'
                    }
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className={`w-4 h-4 shrink-0 ${TIKTOK_LOGIN_COMING_SOON ? 'text-slate-400' : ''}`}
                      aria-hidden="true"
                    >
                      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1v-3.5a6.37 6.37 0 0 0-.79-.05A6.34 6.34 0 0 0 3.15 15a6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.34-6.34V8.87a8.16 8.16 0 0 0 4.76 1.52v-3.4a4.85 4.85 0 0 1-1-.3Z" />
                    </svg>
                    <span>
                      {TIKTOK_LOGIN_COMING_SOON
                        ? 'Continuar com TikTok'
                        : tiktokLoading
                          ? 'Conectando com TikTok...'
                          : 'Continuar com TikTok'}
                    </span>
                    {TIKTOK_LOGIN_COMING_SOON && (
                      <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                        Em breve
                      </span>
                    )}
                  </button>

                  <div className="relative flex items-center justify-center">
                    <div className="absolute inset-0 flex items-center" aria-hidden="true">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <span className="relative bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      ou com e-mail
                    </span>
                  </div>
                </div>

                <Tabs
                  value={mode === 'recover' ? 'login' : mode}
                  onValueChange={(val) => switchMode(val as 'login' | 'register')}
                >
                  <TabsList aria-label="Modo de acesso" className="grid grid-cols-2 w-full">
                    <TabsTrigger value="login" className="py-2 text-sm">
                      Entrar
                    </TabsTrigger>
                    <TabsTrigger value="register" className="py-2 text-sm">
                      Criar conta
                    </TabsTrigger>
                  </TabsList>
                </Tabs>

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
                  {(mode === 'register' || mode === 'recover') && (
                    <div>
                      <label
                        htmlFor="auth-display-name"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        {mode === 'recover'
                          ? 'Nome ou nome do canal cadastrado'
                          : 'Nome ou nome do canal'}
                      </label>
                      <div className="relative">
                        <User
                          className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <Input
                          id="auth-display-name"
                          type="text"
                          autoComplete="name"
                          required
                          maxLength={60}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Ex: Canal Aladdin Live"
                          className="h-11 pl-10"
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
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
                        type="email"
                        autoComplete="email"
                        required
                        maxLength={120}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="voce@exemplo.com"
                        className="h-11 pl-10"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        {mode === 'recover' ? 'Nova senha' : 'Senha'}
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => switchMode('recover')}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
                        >
                          Esqueceu a senha?
                        </button>
                      )}
                      {mode === 'recover' && (
                        <button
                          type="button"
                          onClick={() => switchMode('login')}
                          className="text-xs font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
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
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                        required
                        minLength={6}
                        maxLength={128}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Mínimo 6 caracteres"
                        className="h-11 pl-10 pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {errorMessage && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-rose-700"
                    >
                      {errorMessage}
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    disabled={loading}
                    className="w-full"
                  >
                    {loading
                      ? 'Verificando...'
                      : mode === 'login'
                        ? 'Entrar no estúdio'
                        : mode === 'register'
                          ? 'Criar conta e entrar'
                          : 'Redefinir senha e entrar'}
                  </Button>
                </form>
              </div>
            </SpotlightCard>
          </div>
        </FadeSlideIn>
      </main>
    </div>
  );
}
