import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import {
  validateLoginInput,
  validateRegistrationInput,
} from '../utils/authHelpers';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthViewProps {
  initialMode?: 'login' | 'register';
  loading: boolean;
  onLogin: (input: { email: string; password: string }) => Promise<{ ok: boolean; error?: string }>;
  onRegister: (input: {
    displayName: string;
    email: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onBackToServices: () => void;
}

const STUDIO_PREVIEW_IMAGE = '/src/assets/images/hero_live_quiz_studio_1795759381009.jpg';

export function AuthView({
  initialMode = 'login',
  loading,
  onLogin,
  onRegister,
  onBackToServices,
}: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setErrorMessage(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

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
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={onBackToServices}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Voltar para serviços
          </button>

          <span className="text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0">
            TikTok Live Quiz
          </span>

          <PWAInstallButton variant="outline" label="Instalar App" />
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 flex items-center">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          {/* Left editorial panel */}
          <section className="lg:col-span-6 flex flex-col justify-between bg-slate-950 text-white rounded-2xl p-8 sm:p-10 overflow-hidden border border-slate-800">
            <div className="space-y-4">
              <p className="text-xs font-semibold text-rose-400">
                Área do Criador · Conta Individual
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight leading-tight [text-wrap:balance]">
                Cada conta guarda suas próprias configurações e métricas de live
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Ao entrar com seu login e senha, seu perfil do TikTok, ajustes da tela 9:16, voz
                narradora, proteção anti-ociosidade e todo o histórico de desempenho ficam salvos
                exclusivamente na sua conta.
              </p>
            </div>

            {!imgFailed && (
              <div className="my-6 rounded-xl overflow-hidden border border-slate-800 aspect-[16/9]">
                <img
                  src={STUDIO_PREVIEW_IMAGE}
                  alt="Estúdio de live preparado para transmissões verticais"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <ul className="space-y-2.5 text-xs sm:text-sm text-slate-300 pt-2 border-t border-slate-800">
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Senhas protegidas com criptografia segura e sessão isolada por usuário</span>
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Histórico de presentes, diamantes, curtidas, seguidores e vitórias salvo</span>
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Acesso imediato ao banco de 500 perguntas e tela 9:16 instalável</span>
              </li>
            </ul>
          </section>

          {/* Right auth form */}
          <section
            aria-label="Autenticação da conta"
            className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 flex flex-col justify-center"
          >
            <div className="w-full max-w-md mx-auto space-y-6">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                  {mode === 'login' ? 'Entrar na sua conta' : 'Criar nova conta'}
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  {mode === 'login'
                    ? 'Use seu e-mail e senha para carregar seu painel e suas métricas.'
                    : 'Cadastre-se em segundos para salvar suas lives e seu desempenho.'}
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Modo de acesso"
                className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'login'}
                  onClick={() => switchMode('login')}
                  className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Entrar
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'register'}
                  onClick={() => switchMode('register')}
                  className={`py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-slate-950 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Criar conta
                </button>
              </div>

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-display-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Nome ou nome do canal
                    </label>
                    <div className="relative">
                      <User
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-display-name"
                        type="text"
                        autoComplete="name"
                        required
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Ex: Canal Aladdin Live"
                        className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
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
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      required
                      maxLength={120}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="voce@exemplo.com"
                      className="w-full h-11 pl-10 pr-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Senha
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      required
                      minLength={6}
                      maxLength={128}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full h-11 pl-10 pr-11 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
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

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 rounded-lg bg-rose-600 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2"
                >
                  {loading
                    ? 'Verificando...'
                    : mode === 'login'
                      ? 'Entrar no estúdio'
                      : 'Criar conta e entrar'}
                </button>
              </form>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
