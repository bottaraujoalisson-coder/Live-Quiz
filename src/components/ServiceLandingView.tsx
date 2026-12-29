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
    <div className="min-h-screen bg-[#090C15] text-slate-100 flex flex-col selection:bg-[#FF1E56]/30 selection:text-white">
      <a
        href="#inicio"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-[#FF1E56] focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>
      {/* Top Bar Contract: Logo top-left + familiar nav labels (Jakob's Law) */}
      <header
        className="sticky top-0 z-20 bg-[#090C15]/95 backdrop-blur-md border-b border-white/10"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#inicio"
            className="min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF] rounded-xl"
          >
            <BrandMark size="md" tone="dark" compactTextOnMobile />
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-300"
          >
            <a
              href="#jogos"
              onClick={() => setShowBelowFold(true)}
              className="inline-flex items-center min-h-[40px] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Jogos
            </a>
            <a
              href="/planos"
              onClick={(e) => handlePublicLinkClick(e, '/planos')}
              data-testid="header-plans-link"
              className="inline-flex items-center min-h-[40px] text-[#00D8FF] hover:text-white font-bold transition-colors whitespace-nowrap shrink-0"
            >
              Planos
            </a>
            <a
              href="#como-jogar"
              onClick={() => setShowBelowFold(true)}
              className="inline-flex items-center min-h-[40px] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Como Jogar
            </a>
            <a
              href="#app-mobile"
              onClick={() => setShowBelowFold(true)}
              className="inline-flex items-center min-h-[40px] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              App Mobile
            </a>
            <a
              href="#parceiros"
              onClick={() => setShowBelowFold(true)}
              className="inline-flex items-center min-h-[40px] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Parcerias
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              data-testid="header-login-btn"
              className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] h-11 sm:h-10 px-3 sm:px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs sm:text-sm font-bold shadow-md shadow-[#FF1E56]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
            >
              <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Entrar e Jogar</span>
            </button>
          </div>
        </div>

        {/* Mobile & Tablet Quick Navigation Strip (< lg) — Clear Labels (Jakob's Law) */}
        <nav
          aria-label="Atalhos rápidos mobile"
          data-testid="landing-mobile-quick-nav"
          className="lg:hidden border-t border-white/10 bg-[#121726]/95 px-3 sm:px-6 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x"
        >
          <a
            href="#jogos"
            onClick={() => setShowBelowFold(true)}
            className="snap-start inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-bold text-slate-200 whitespace-nowrap shrink-0 active:scale-[0.98]"
          >
            Jogos
          </a>
          <a
            href="/planos"
            onClick={(e) => handlePublicLinkClick(e, '/planos')}
            className="snap-start inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-xl bg-[#00D8FF]/15 border border-[#00D8FF]/35 text-xs font-bold text-[#00D8FF] whitespace-nowrap shrink-0 active:scale-[0.98]"
          >
            Planos
          </a>
          <a
            href="#como-jogar"
            onClick={() => setShowBelowFold(true)}
            className="snap-start inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-bold text-slate-200 whitespace-nowrap shrink-0 active:scale-[0.98]"
          >
            Como Funciona
          </a>
          <a
            href="#app-mobile"
            onClick={() => setShowBelowFold(true)}
            className="snap-start inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-bold text-slate-200 whitespace-nowrap shrink-0 active:scale-[0.98]"
          >
            App Mobile
          </a>
          <a
            href="#parceiros"
            onClick={() => setShowBelowFold(true)}
            className="snap-start inline-flex items-center justify-center min-h-[44px] px-3.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs font-bold text-slate-200 whitespace-nowrap shrink-0 active:scale-[0.98]"
          >
            Parcerias
          </a>
        </nav>
      </header>

      <main id="inicio" className="flex-1">
        {/* Dark Native Hero — 60% #090C15 · 30% #121726 (+ #00D8FF/#8B5CF6 logo accents) · 10% #FF1E56 CTA */}
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 60% 50% at 76% 24%, rgba(255, 30, 86, 0.16), transparent 64%), radial-gradient(ellipse 52% 45% at 18% 22%, rgba(0, 216, 255, 0.14), transparent 60%)',
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-14 pb-10 sm:pb-14">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
              {/* Left Column */}
              <div className="lg:col-span-6 space-y-4 sm:space-y-5">
                <button
                  type="button"
                  onClick={onOpenRegister}
                  data-testid="landing-signup-bonus-banner"
                  className="w-full sm:w-auto text-left rounded-2xl sm:rounded-full bg-[#121726] border border-[#00D8FF]/35 text-slate-100 px-3.5 sm:px-4 py-2.5 sm:py-2 min-h-[44px] inline-flex flex-wrap items-center justify-between sm:justify-start gap-2 text-xs font-bold tracking-wide hover:border-[#00D8FF]/65 transition-colors cursor-pointer"
                >
                  <span className="leading-snug">1 HORA DE LIVE GRÁTIS NO PRIMEIRO CADASTRO</span>
                  <span className="rounded-full bg-[#FF1E56] text-white px-2.5 py-0.5 text-[11px] font-extrabold uppercase shrink-0">
                    Resgatar
                  </span>
                </button>

                <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider sm:tracking-widest text-[#00D8FF]">
                  <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Planos a partir de R$ 0,99 · Até 25% OFF</span>
                </p>

                <h1 className="font-display text-[clamp(1.75rem,5.4vw,3.75rem)] font-black tracking-tight leading-[1.06] text-white">
                  Jogos interativos onde o{' '}
                  <span className="bg-gradient-to-r from-[#00E5FF] via-[#8B5CF6] to-[#FF1E56] bg-clip-text text-transparent">
                    chat decide quem vence
                  </span>
                </h1>

                <p className="text-sm sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                  Transforme sua live em um show interativo. Cada curtida, compartilhamento e
                  presente do público movimenta a partida ao vivo no{' '}
                  <strong className="text-white">Batle Tik Tok</strong>, na{' '}
                  <strong className="text-white">Fúria na Granja</strong>, na{' '}
                  <strong className="text-white">Torre da Comunidade</strong> e na{' '}
                  <strong className="text-white">Torre Espiral</strong>.
                </p>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                  {/* Single 10% Impact CTA in Rosa LIVE (#FF1E56) */}
                  <button
                    type="button"
                    onClick={onOpenRegister}
                    data-testid="hero-play-now-btn"
                    className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-6 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-bold shadow-lg shadow-[#FF1E56]/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                    Criar Conta e Começar
                  </button>

                  {/* Secondary Actions: compact 2-col row on mobile to avoid a tall 4-button wall */}
                  <div className="grid grid-cols-2 gap-2.5 sm:contents">
                    <a
                      href="/planos"
                      onClick={(e) => handlePublicLinkClick(e, '/planos')}
                      data-testid="hero-plans-btn"
                      className="inline-flex items-center justify-center gap-1.5 sm:gap-2 w-full sm:w-auto min-h-[48px] h-12 px-3 sm:px-5 rounded-xl bg-[#121726] hover:bg-[#1A2136] border border-[#00D8FF]/35 text-[#00D8FF] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                      Ver Planos
                    </a>

                    <button
                      type="button"
                      onClick={onOpenLogin}
                      data-testid="hero-login-btn"
                      className="inline-flex items-center justify-center gap-1.5 sm:gap-2 w-full sm:w-auto min-h-[48px] h-12 px-3 sm:px-5 rounded-xl bg-[#121726] hover:bg-[#1A2136] border border-white/15 text-slate-100 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                      Já tenho conta
                    </button>
                  </div>

                  <PWAInstallButton
                    variant="dark-floating"
                    label="Instalar App"
                    className="w-full sm:w-auto min-h-[48px] h-12 px-5 text-sm"
                  />
                </div>
              </div>

              {/* Right Column: Key Art framed in 30% Dark Surface */}
              <div className="lg:col-span-6">
                <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#121726] shadow-2xl shadow-black/60">
                  <div className="relative aspect-[16/10]">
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
                    <div
                      aria-hidden="true"
                      className="pointer-events-none hidden sm:block absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#090C15] via-[#090C15]/75 to-transparent"
                    />
                  </div>
                  <div className="p-3.5 sm:p-0 sm:absolute sm:bottom-4 sm:left-4 sm:right-4 flex flex-col sm:flex-row sm:items-end justify-between gap-2.5 sm:gap-3 bg-[#121726] sm:bg-transparent border-t border-white/10 sm:border-t-0">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#00D8FF]">
                        Jogos em Destaque
                      </p>
                      <p className="font-display text-sm sm:text-lg font-extrabold text-white leading-tight">
                        Batle Tik Tok · Fúria na Granja · Torres 3D
                      </p>
                    </div>
                    <a
                      href="#jogos"
                      onClick={() => setShowBelowFold(true)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl sm:rounded-full bg-[#090C15]/90 sm:bg-[#121726]/90 border border-white/20 text-white px-4 py-2 text-xs font-extrabold hover:border-[#00D8FF] transition-colors whitespace-nowrap shrink-0"
                    >
                      Explorar jogos
                      <ArrowRight className="w-3.5 h-3.5 text-[#00D8FF]" aria-hidden="true" />
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* 4-Column Clean Highlights Strip (Unified Logo Colors — Zero Random Rainbow) */}
            <div className="mt-8 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 border-t border-white/10 pt-6 sm:pt-8">
              <div>
                <p className="font-mono text-lg sm:text-3xl font-black text-white tabular-nums">
                  4 Jogos
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Disputas prontas para engajar sua audiência do início ao fim da live.
                </p>
              </div>
              <div>
                <p className="font-mono text-lg sm:text-3xl font-black text-[#00D8FF] tabular-nums">
                  R$ 0,99
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  1h grátis no primeiro cadastro e pacotes com descontos progressivos.
                </p>
              </div>
              <div>
                <p className="font-mono text-lg sm:text-3xl font-black text-[#FF1E56] tabular-nums">
                  Ao Vivo
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Curtidas, presentes e seguidores reagem instantaneamente na tela.
                </p>
              </div>
              <div>
                <p className="font-mono text-lg sm:text-3xl font-black text-white tabular-nums">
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
        <div ref={belowFoldSentinelRef} className="min-h-[420px]">
          {showBelowFold ? (
            <SectionErrorBoundary>
              <Suspense
                fallback={
                  <div className="min-h-[420px] bg-[#090C15]" aria-hidden="true" />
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
              className="scroll-mt-32 md:scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-20 space-y-6"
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
