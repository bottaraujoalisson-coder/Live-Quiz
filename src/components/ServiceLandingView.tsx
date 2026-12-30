import { Suspense, useEffect, useRef, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  BookOpen,
  Play,
  Sparkles,
} from 'lucide-react';
import { applyPublicRouteSeo } from '../seo/applySeoHead';
import type { PublicSeoRoutePath } from '../seo/publicRoutes';
import { SectionErrorBoundary, lazyWithRetry } from '../utils/lazyWithRetry';
import { GAME_COVERS } from '../utils/gameCovers';
import { BRAND_LOGO_SRC } from './BrandMark';
import { PublicSiteHeader } from './PublicSiteHeader';
import { PWAInstallButton } from './PWAInstallButton';
import type { TutorialTopicId } from './tutorial/tutorialData';

const LandingCatalogSections = lazyWithRetry(() =>
  import('./LandingCatalogSections').then((m) => ({ default: m.LandingCatalogSections })),
);

const BATTLE_TIKTOK_COVER = GAME_COVERS['battle-tiktok'].src;

interface ServiceLandingViewProps {
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onNavigatePublicPath?: (path: PublicSeoRoutePath) => void;
  onOpenTutorial?: (topic?: TutorialTopicId) => void;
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
  onOpenTutorial,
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
    <div className="min-h-screen bg-[#090C15] text-slate-100 flex flex-col selection:bg-[#FF1E56]/30 selection:text-white">
      <a
        href="#inicio"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-[#FF1E56] focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>

      <PublicSiteHeader
        activePath="/"
        onNavigate={onNavigatePublicPath}
        onOpenLogin={onOpenLogin}
        onOpenTutorial={onOpenTutorial ? () => onOpenTutorial('primeiro-acesso') : undefined}
        onPrepareLandingSection={() => setShowBelowFold(true)}
        loginTestId="header-login-btn"
        quickNavTestId="landing-mobile-quick-nav"
      />

      <main id="inicio" className="flex-1">
        {/* Clean Standardized Dark Native Hero */}
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 55% 45% at 78% 18%, rgba(255, 30, 86, 0.12), transparent 64%), radial-gradient(ellipse 50% 42% at 18% 18%, rgba(0, 216, 255, 0.11), transparent 60%)',
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-12 pb-10 sm:pb-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
              {/* Left Column */}
              <div className="lg:col-span-6 space-y-4 sm:space-y-5">
                <button
                  type="button"
                  onClick={onOpenRegister}
                  data-testid="landing-signup-bonus-banner"
                  className="w-full sm:w-auto text-left rounded-xl sm:rounded-full bg-[#121726] border border-[#00D8FF]/30 text-slate-100 px-3.5 py-2 min-h-[44px] inline-flex flex-wrap items-center justify-between sm:justify-start gap-2 text-xs font-bold hover:border-[#00D8FF]/60 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-[#7CEBFF]">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>1 hora grátis no primeiro acesso · a partir de R$ 0,99/h</span>
                  </span>
                  <span className="rounded-full bg-[#FF1E56] text-white px-2.5 py-0.5 text-[10px] font-extrabold uppercase shrink-0">
                    Resgatar
                  </span>
                </button>

                <h1 className="font-display text-[clamp(1.85rem,5.2vw,3.5rem)] font-black tracking-tight leading-[1.06] text-white">
                  Jogos interativos onde o{' '}
                  <span className="text-[#00D8FF]">chat decide quem vence</span>
                </h1>

                <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                  Conecte sua live do TikTok em minutos. Curtidas, seguidores e presentes do público
                  movimentam a partida ao vivo no{' '}
                  <strong className="text-white">Batle Tik Tok</strong>,{' '}
                  <strong className="text-white">Fúria na Granja</strong>,{' '}
                  <strong className="text-white">Torre da Comunidade</strong> e{' '}
                  <strong className="text-white">Torre Espiral</strong>.
                </p>

                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onOpenRegister}
                      data-testid="hero-play-now-btn"
                      className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-bold shadow-lg shadow-[#FF1E56]/25 transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                      <span>Criar Conta e Começar</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2.5 sm:contents">
                      {onOpenTutorial && (
                        <button
                          type="button"
                          onClick={() => onOpenTutorial('primeiro-acesso')}
                          data-testid="hero-tutorial-btn"
                          className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[48px] h-12 px-3.5 sm:px-4 rounded-xl bg-[#00D8FF]/12 hover:bg-[#00D8FF]/20 border border-[#00D8FF]/35 text-[#7CEBFF] text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] touch-manipulation"
                        >
                          <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Tutorial Rápido</span>
                        </button>
                      )}

                      <a
                        href="/planos"
                        onClick={(e) => handlePublicLinkClick(e, '/planos')}
                        data-testid="hero-plans-btn"
                        className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[48px] h-12 px-3.5 sm:px-4 rounded-xl bg-[#121726] hover:bg-[#1A2136] border border-white/15 text-slate-100 text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] touch-manipulation"
                      >
                        <Sparkles className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                        <span>Ver Planos</span>
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                    <button
                      type="button"
                      onClick={onOpenLogin}
                      data-testid="hero-login-btn"
                      className="inline-flex items-center min-h-[44px] font-semibold text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer active:scale-[0.98] touch-manipulation"
                    >
                      Já tenho conta — Entrar com TikTok
                    </button>
                    <PWAInstallButton
                      variant="dark-floating"
                      label="Instalar App"
                      className="min-h-[44px] h-11 px-3.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Clean Showcase Card */}
              <div className="lg:col-span-6">
                <div className="rounded-2xl overflow-hidden border border-white/10 bg-[#121726] shadow-2xl shadow-black/50">
                  <div className="relative aspect-[16/10] bg-[#090C15]">
                    {!heroImgFailed ? (
                      <img
                        src={BATTLE_TIKTOK_COVER}
                        width={960}
                        height={960}
                        alt="Batle Tik Tok — Arena interativa ao vivo na Level Up Live"
                        loading="eager"
                        fetchPriority="high"
                        decoding="async"
                        onError={() => setHeroImgFailed(true)}
                        className="w-full h-full object-cover object-center"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-[#121726]">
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
                  </div>

                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-white/10 bg-[#121726]">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
                        Catálogo Integrado
                      </p>
                      <p className="font-display text-sm sm:text-base font-bold text-white leading-snug mt-0.5">
                        Batle Tik Tok · Fúria na Granja · Torres 3D
                      </p>
                    </div>
                    <a
                      href="#jogos"
                      onClick={() => setShowBelowFold(true)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[38px] rounded-xl bg-[#090C15] hover:bg-[#1A2136] border border-white/15 text-white px-4 text-xs font-bold transition-all whitespace-nowrap shrink-0 active:scale-[0.98] touch-manipulation"
                    >
                      Explorar jogos
                      <ArrowRight className="w-3.5 h-3.5 text-[#00D8FF]" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* Standardized 4-Column Highlights Strip */}
            <div className="mt-8 sm:mt-10 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="rounded-2xl border border-white/10 bg-[#121726] p-4">
                <p className="font-mono text-lg sm:text-2xl font-black text-white tabular-nums">
                  4 Jogos
                </p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Disputas prontas para engajar sua audiência do início ao fim da live.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#121726] p-4">
                <p className="font-mono text-lg sm:text-2xl font-black text-[#00D8FF] tabular-nums">
                  R$ 0,99/h
                </p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  1h grátis no primeiro cadastro e pacotes com até 25% OFF.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#121726] p-4">
                <p className="font-mono text-lg sm:text-2xl font-black text-[#FF1E56] tabular-nums">
                  Ao Vivo
                </p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Curtidas, presentes e seguidores reagem na hora na sua tela.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#121726] p-4">
                <p className="font-mono text-lg sm:text-2xl font-black text-white tabular-nums">
                  Celular e PC
                </p>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Use em Tela Cheia no celular ou no TikTok LIVE Studio em 9:16.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Below-the-fold sections lazy-loaded after initial Hero paint */}
        <div ref={belowFoldSentinelRef} className="min-h-[420px]">
          {showBelowFold ? (
            <SectionErrorBoundary>
              <Suspense
                fallback={
                  <div
                    id="jogos"
                    className="scroll-mt-[calc(8.5rem+env(safe-area-inset-top,0px))] lg:scroll-mt-20 min-h-[420px] bg-[#090C15]"
                    aria-hidden="true"
                  />
                }
              >
                <LandingCatalogSections
                  onOpenLogin={onOpenLogin}
                  onOpenRegister={onOpenRegister}
                  onNavigatePublicPath={onNavigatePublicPath}
                  onOpenTutorial={onOpenTutorial}
                />
              </Suspense>
            </SectionErrorBoundary>
          ) : (
            <section
              id="jogos"
              className="scroll-mt-[calc(8.5rem+env(safe-area-inset-top,0px))] lg:scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-20 space-y-6"
            >
              <h2 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white">
                Escolha seu jogo e entre na partida
              </h2>
              <nav aria-label="Links rápidos e documentos legais" className="flex flex-wrap gap-2 text-xs text-slate-300 font-semibold">
                <a
                  href="/planos"
                  onClick={(e) => handlePublicLinkClick(e, '/planos')}
                  className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white"
                >
                  Planos e Vantagens
                </a>
                <a
                  href="/batle-tik-tok"
                  onClick={(e) => handlePublicLinkClick(e, '/batle-tik-tok')}
                  className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white"
                >
                  Batle Tik Tok
                </a>
                <a
                  href="/furia-na-granja"
                  onClick={(e) => handlePublicLinkClick(e, '/furia-na-granja')}
                  className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white"
                >
                  Fúria na Granja 3D
                </a>
                <a
                  href="/torre-da-comunidade"
                  onClick={(e) => handlePublicLinkClick(e, '/torre-da-comunidade')}
                  className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white"
                >
                  Torre da Comunidade
                </a>
                <a
                  href="/torre-espiral-3d"
                  onClick={(e) => handlePublicLinkClick(e, '/torre-espiral-3d')}
                  className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white"
                >
                  Torre Espiral 3D
                </a>
                <a
                  href="/como-usar-na-live"
                  onClick={(e) => handlePublicLinkClick(e, '/como-usar-na-live')}
                  className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white"
                >
                  Como Usar na Live
                </a>
                <a href="/terms" className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white">
                  Termos de Serviço
                </a>
                <a href="/privacy" className="inline-flex items-center min-h-[44px] px-3 rounded-lg bg-white/5 hover:text-white">
                  Política de Privacidade
                </a>
              </nav>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
