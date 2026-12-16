import { Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  Clock,
  Gamepad2,
  Play,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { applyPublicRouteSeo } from '../seo/applySeoHead';
import type { PublicSeoRoutePath } from '../seo/publicRoutes';
import { SectionErrorBoundary, lazyWithRetry } from '../utils/lazyWithRetry';
import { GAME_COVERS } from '../utils/gameCovers';
import { BrandMark, BRAND_LOGO_SRC } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

const LandingCatalogSections = lazyWithRetry(() =>
  import('./LandingCatalogSections').then((m) => ({ default: m.LandingCatalogSections })),
);

const BATTLE_TIKTOK_COVER = GAME_COVERS['battle-tiktok'].src;

interface ServiceLandingViewProps {
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onNavigatePublicPath?: (path: PublicSeoRoutePath) => void;
}

const BELOW_FOLD_HASHES = new Set([
  '#jogos',
  '#como-jogar',
  '#app-mobile',
  '#faq',
  '#parceiros',
]);

const SEARCH_CRAWLER_RE =
  /googlebot|bingbot|duckduckbot|yandex|baiduspider|slurp|facebookexternalhit|twitterbot|whatsapp/i;

export function ServiceLandingView({
  onOpenLogin,
  onOpenRegister,
  onNavigatePublicPath,
}: ServiceLandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [showBelowFold, setShowBelowFold] = useState(
    () =>
      typeof window !== 'undefined' &&
      (BELOW_FOLD_HASHES.has(window.location.hash) ||
        (typeof navigator !== 'undefined' && SEARCH_CRAWLER_RE.test(navigator.userAgent))),
  );
  const belowFoldSentinelRef = useRef<HTMLDivElement | null>(null);

  const handlePublicLinkClick = (e: MouseEvent<HTMLAnchorElement>, path: PublicSeoRoutePath) => {
    if (!onNavigatePublicPath || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigatePublicPath(path);
  };

  useEffect(() => {
    applyPublicRouteSeo('/');
  }, []);

  useEffect(() => {
    if (showBelowFold) return;

    const triggerLoad = () => setShowBelowFold(true);
    const onHashChange = () => {
      if (BELOW_FOLD_HASHES.has(window.location.hash)) {
        triggerLoad();
      }
    };
    const onScrollOrInteract = () => {
      if (window.scrollY > 24) {
        triggerLoad();
      }
    };

    window.addEventListener('hashchange', onHashChange);
    window.addEventListener('scroll', onScrollOrInteract, { passive: true, once: true });
    window.addEventListener('pointerdown', triggerLoad, { passive: true, once: true });
    window.addEventListener('keydown', triggerLoad, { passive: true, once: true });
    window.addEventListener('touchstart', triggerLoad, { passive: true, once: true });

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined' && belowFoldSentinelRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            triggerLoad();
            observer?.disconnect();
          }
        },
        { rootMargin: '20px 0px' },
      );
      observer.observe(belowFoldSentinelRef.current);
    }

    const fallbackTimer = window.setTimeout(triggerLoad, 3600);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener('scroll', onScrollOrInteract);
      window.removeEventListener('pointerdown', triggerLoad);
      window.removeEventListener('keydown', triggerLoad);
      window.removeEventListener('touchstart', triggerLoad);
      observer?.disconnect();
      window.clearTimeout(fallbackTimer);
    };
  }, [showBelowFold]);

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col selection:bg-rose-500/30 selection:text-rose-100">
      <a
        href="#inicio"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-rose-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>
      {/* Top Bar Contract: clean single-line header */}
      <header className="sticky top-0 z-20 bg-[#070B14]/95 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#inicio"
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-xl"
          >
            <BrandMark size="md" tone="dark" compactTextOnMobile />
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300"
          >
            <a
              href="#jogos"
              onClick={() => setShowBelowFold(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Jogos
            </a>
            <a
              href="/planos"
              onClick={(e) => handlePublicLinkClick(e, '/planos')}
              data-testid="header-plans-link"
              className="text-emerald-300 hover:text-emerald-200 font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Planos
            </a>
            <a
              href="#como-jogar"
              onClick={() => setShowBelowFold(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Como Jogar
            </a>
            <a
              href="#app-mobile"
              onClick={() => setShowBelowFold(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              App Mobile
            </a>
            <a
              href="#parceiros"
              onClick={() => setShowBelowFold(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Parcerias
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              data-testid="header-login-btn"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] h-11 sm:h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              Entrar e Jogar
            </button>
          </div>
        </div>

        {/* Mobile Quick Navigation Strip (< md) */}
        <nav
          aria-label="Atalhos rápidos mobile"
          data-testid="landing-mobile-quick-nav"
          className="md:hidden border-t border-white/10 bg-[#0B1120]/95 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          <a
            href="#jogos"
            onClick={() => setShowBelowFold(true)}
            className="inline-flex items-center justify-center min-h-[38px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
          >
            Jogos
          </a>
          <a
            href="/planos"
            onClick={(e) => handlePublicLinkClick(e, '/planos')}
            className="inline-flex items-center justify-center min-h-[38px] px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs font-bold text-emerald-300 whitespace-nowrap shrink-0"
          >
            Planos
          </a>
          <a
            href="#como-jogar"
            onClick={() => setShowBelowFold(true)}
            className="inline-flex items-center justify-center min-h-[38px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
          >
            Como Funciona
          </a>
          <a
            href="#parceiros"
            onClick={() => setShowBelowFold(true)}
            className="inline-flex items-center justify-center min-h-[38px] px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
          >
            Parcerias
          </a>
        </nav>
      </header>

      <main id="inicio" className="flex-1">
        {/* Gaming Hero Section */}
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 65% 55% at 72% 28%, rgba(225, 29, 72, 0.2), transparent 65%), radial-gradient(ellipse 50% 45% at 20% 20%, rgba(16, 185, 129, 0.14), transparent 60%)',
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12 sm:pb-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
              {/* Left Column */}
              <div className="lg:col-span-6 space-y-5">
                <button
                  type="button"
                  onClick={onOpenRegister}
                  data-testid="landing-signup-bonus-banner"
                  className="w-full sm:w-auto text-left rounded-xl border border-emerald-400/50 bg-gradient-to-r from-emerald-950/85 via-emerald-900/45 to-amber-950/55 px-4 py-2.5 inline-flex flex-wrap items-center gap-2.5 text-xs font-extrabold tracking-wide text-emerald-200 hover:border-emerald-300 transition-colors cursor-pointer"
                >
                  <span>🎁 PRIMEIRO CADASTRO? GANHE 1 HORA DE LIVE GRÁTIS!</span>
                  <span className="text-amber-300 underline">Aproveitar</span>
                </button>

                <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-300">
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Planos a partir de R$ 0,99 · Descontos progressivos até 25% OFF</span>
                </p>

                <h1 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-black tracking-tight leading-[1.04] text-white">
                  Jogos interativos onde o{' '}
                  <span className="bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400 bg-clip-text text-transparent">
                    chat decide quem vence
                  </span>
                </h1>

                <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                  Transforme sua live em um show interativo. Cada curtida, compartilhamento e
                  presente do público movimenta a partida ao vivo no{' '}
                  <strong className="text-white">Batle Tik Tok</strong>, na{' '}
                  <strong className="text-white">Torre da Comunidade</strong> e na{' '}
                  <strong className="text-white">Torre Espiral</strong>.
                </p>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={onOpenRegister}
                    data-testid="hero-play-now-btn"
                    className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold shadow-lg shadow-rose-950/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                    Criar Conta e Começar
                  </button>

                  <a
                    href="/planos"
                    onClick={(e) => handlePublicLinkClick(e, '/planos')}
                    data-testid="hero-plans-btn"
                    className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    <Sparkles className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                    Ver Planos
                  </a>

                  <button
                    type="button"
                    onClick={onOpenLogin}
                    data-testid="hero-login-btn"
                    className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-100 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                  >
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                    Já tenho conta
                  </button>

                  <PWAInstallButton
                    variant="dark-floating"
                    label="Instalar App"
                    className="w-full sm:w-auto min-h-[48px] h-12 px-5 text-sm"
                  />
                </div>
              </div>

              {/* Right Column: Key Art */}
              <div className="lg:col-span-6">
                <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#0F172A] shadow-2xl shadow-black/60 aspect-[16/10]">
                  {!heroImgFailed ? (
                    <img
                      src={BATTLE_TIKTOK_COVER}
                      width={1024}
                      height={1024}
                      alt="Batle Tik Tok — Arena interativa ao vivo na Level Up Live"
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      onError={() => setHeroImgFailed(true)}
                      className="w-full h-full object-cover object-center"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#0F172A] to-[#070B14]">
                      <img
                        src={BRAND_LOGO_SRC}
                        alt="Level Up Live"
                        width={80}
                        height={80}
                        className="w-20 h-20 rounded-2xl mb-4 ring-1 ring-white/15 shadow-lg object-cover"
                      />
                      <p className="font-display text-lg font-bold text-white">
                        Level Up Live — Jogos ao Vivo
                      </p>
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#070B14] via-[#070B14]/75 to-transparent"
                  />
                  <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                        Jogos em Destaque
                      </p>
                      <p className="font-display text-base sm:text-lg font-extrabold text-white leading-tight">
                        Batle Tik Tok · Torre da Comunidade · Torre Espiral
                      </p>
                    </div>
                    <a
                      href="#jogos"
                      onClick={() => setShowBelowFold(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-white hover:text-rose-300 transition-colors whitespace-nowrap"
                    >
                      Explorar jogos
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* 4-Column Clean Highlights Strip */}
            <div className="mt-10 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-white/10 pt-8">
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-amber-300 tabular-nums">
                  3 Jogos
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Disputas prontas para engajar sua audiência do início ao fim da live.
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums">
                  R$ 0,99
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  1h grátis no primeiro cadastro e pacotes com descontos progressivos.
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-rose-400 tabular-nums">
                  Ao Vivo
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Curtidas, presentes e seguidores reagem instantaneamente na tela.
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-sky-300 tabular-nums">
                  PC e Celular
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Jogue direto do navegador ou instale como app no seu aparelho.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Below-the-fold sections lazy-loaded after initial Hero paint */}
        <div ref={belowFoldSentinelRef} className="min-h-[2400px]">
          {showBelowFold ? (
            <SectionErrorBoundary>
              <Suspense
                fallback={
                  <div className="min-h-[2400px] bg-[#070B14]" aria-hidden="true" />
                }
              >
                <LandingCatalogSections
                  onOpenLogin={onOpenLogin}
                  onOpenRegister={onOpenRegister}
                  onNavigatePublicPath={onNavigatePublicPath}
                />
              </Suspense>
            </SectionErrorBoundary>
          ) : (
            <section
              id="jogos"
              className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-6"
            >
              <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
                Escolha seu jogo e entre na partida
              </h2>
              <nav aria-label="Links rápidos e documentos legais" className="flex flex-wrap gap-4 text-xs text-slate-400">
                <a
                  href="/planos"
                  onClick={(e) => handlePublicLinkClick(e, '/planos')}
                  className="hover:text-white"
                >
                  Planos e Vantagens
                </a>
                <a
                  href="/torre-espiral-3d"
                  onClick={(e) => handlePublicLinkClick(e, '/torre-espiral-3d')}
                  className="hover:text-white"
                >
                  Torre Espiral
                </a>
                <a
                  href="/como-usar-na-live"
                  onClick={(e) => handlePublicLinkClick(e, '/como-usar-na-live')}
                  className="hover:text-white"
                >
                  Como Usar na Live
                </a>
                <a href="/terms" className="hover:text-white">Termos de Serviço</a>
                <a href="/privacy" className="hover:text-white">Política de Privacidade</a>
              </nav>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
