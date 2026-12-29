import { type MouseEvent, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  Gamepad2,
  Play,
  ShieldCheck,
} from 'lucide-react';
import { applyPublicRouteSeo } from '../seo/applySeoHead';
import {
  DEDICATED_GUIDE_PATHS,
  getPublicSeoRouteConfig,
  type PublicGuideRoutePath,
  type PublicSeoRoutePath,
} from '../seo/publicRoutes';
import { GAME_COVERS } from '../utils/gameCovers';
import { BrandMark } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';

interface PublicGuidePageViewProps {
  routePath: PublicGuideRoutePath;
  onNavigate: (path: PublicSeoRoutePath) => void;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
}

const ROUTE_MEDIA: Record<
  PublicGuideRoutePath,
  { src: string; srcSet?: string; width: number; height: number; alt: string }
> = {
  '/batle-tik-tok': {
    src: GAME_COVERS['battle-tiktok'].src,
    srcSet: GAME_COVERS['battle-tiktok'].srcSet,
    width: GAME_COVERS['battle-tiktok'].width,
    height: GAME_COVERS['battle-tiktok'].height,
    alt: GAME_COVERS['battle-tiktok'].alt,
  },
  '/furia-na-granja': {
    src: GAME_COVERS['farm-fury'].src,
    srcSet: GAME_COVERS['farm-fury'].srcSet,
    width: GAME_COVERS['farm-fury'].width,
    height: GAME_COVERS['farm-fury'].height,
    alt: GAME_COVERS['farm-fury'].alt,
  },
  '/torre-da-comunidade': {
    src: GAME_COVERS['community-tower'].src,
    srcSet: GAME_COVERS['community-tower'].srcSet,
    width: GAME_COVERS['community-tower'].width,
    height: GAME_COVERS['community-tower'].height,
    alt: GAME_COVERS['community-tower'].alt,
  },
  '/torre-espiral-3d': {
    src: GAME_COVERS.tower.src,
    srcSet: GAME_COVERS.tower.srcSet,
    width: GAME_COVERS.tower.width,
    height: GAME_COVERS.tower.height,
    alt: GAME_COVERS.tower.alt,
  },
  '/como-usar-na-live': {
    src: '/images/hero-arena-1200.v1.webp',
    srcSet:
      '/images/hero-arena-480.v1.webp 480w, /images/hero-arena-760.v1.webp 760w, /images/hero-arena-1200.v1.webp 1200w',
    width: 1200,
    height: 670,
    alt: 'Jogos interativos Level Up Live conectados ao TikTok Live em tempo real',
  },
};

export function PublicGuidePageView({
  routePath,
  onNavigate,
  onOpenLogin,
  onOpenRegister,
}: PublicGuidePageViewProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const config = getPublicSeoRouteConfig(routePath);
  const media = ROUTE_MEDIA[routePath];

  useEffect(() => {
    applyPublicRouteSeo(routePath);
  }, [routePath]);

  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>, path: PublicSeoRoutePath) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div className="min-h-screen bg-[#090C15] text-slate-100 flex flex-col selection:bg-[#FF1E56]/30 selection:text-white">
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-rose-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>
      <header
        className="sticky top-0 z-20 bg-[#090C15]/95 backdrop-blur-md border-b border-white/10"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="min-w-0 whitespace-nowrap shrink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF] rounded-xl"
          >
            <BrandMark size="md" tone="dark" compactTextOnMobile />
          </a>

          <nav
            aria-label="Guias e jogos"
            className="hidden xl:flex items-center gap-5 text-sm font-medium text-slate-300"
          >
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Início
            </a>
            <a
              href="/planos"
              onClick={(e) => handleLinkClick(e, '/planos')}
              className="text-[#00E5FF] hover:text-white font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Planos
            </a>
            {DEDICATED_GUIDE_PATHS.map((guidePath) => {
              const guideCfg = getPublicSeoRouteConfig(guidePath);
              const active = routePath === guidePath;
              return (
                <a
                  key={guidePath}
                  href={guidePath}
                  onClick={(e) => handleLinkClick(e, guidePath)}
                  aria-current={active ? 'page' : undefined}
                  className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-white font-semibold' : ''
                  }`}
                >
                  {guideCfg.navLabel}
                </a>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={onOpenLogin}
            data-testid="guide-header-login-btn"
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] h-11 sm:h-10 px-3 sm:px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
          >
            <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Entrar e Jogar</span>
          </button>
        </div>

        {/* Mobile & Tablet Quick Nav Strip (< xl) */}
        <nav
          aria-label="Atalhos rápidos mobile"
          data-testid="guide-mobile-quick-nav"
          className="xl:hidden border-t border-white/10 bg-[#121726]/95 px-3 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="snap-start inline-flex items-center min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-white/[0.04] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
          >
            Início
          </a>
          <a
            href="/planos"
            onClick={(e) => handleLinkClick(e, '/planos')}
            className="snap-start inline-flex items-center min-h-[44px] px-3.5 rounded-xl border border-[#00D8FF]/35 bg-[#00D8FF]/10 text-xs font-semibold text-[#7CEBFF] whitespace-nowrap shrink-0"
          >
            Planos
          </a>
          {DEDICATED_GUIDE_PATHS.map((guidePath) => {
            const guideCfg = getPublicSeoRouteConfig(guidePath);
            const active = routePath === guidePath;
            return (
              <a
                key={`mob-${guidePath}`}
                href={guidePath}
                onClick={(e) => handleLinkClick(e, guidePath)}
                aria-current={active ? 'page' : undefined}
                className={`snap-start inline-flex items-center min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#FF1E56]/45 bg-[#FF1E56]/15 text-white'
                    : 'border-white/10 bg-white/[0.04] text-slate-200'
                }`}
              >
                {guideCfg.navLabel}
              </a>
            );
          })}
        </nav>
      </header>

      <main id="conteudo-principal" className="flex-1">
        <section className="relative overflow-hidden border-b border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-12 pb-10 sm:pb-16">
            <nav aria-label="Breadcrumb" className="mb-4 sm:mb-6 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 sm:px-0 -ml-2.5 sm:ml-0 rounded-lg hover:text-white transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Início
              </a>
              <span aria-hidden="true">/</span>
              <span className="text-slate-200 font-medium">{config.h1}</span>
            </nav>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center">
              <div className="lg:col-span-6 space-y-4 sm:space-y-5">
                <p className="inline-flex items-center gap-2 rounded-lg border border-[#00D8FF]/30 bg-[#00D8FF]/10 px-3 py-1.5 text-xs font-bold text-[#7CEBFF]">
                  {config.eyebrow}
                </p>

                <h1 className="font-display text-[clamp(1.75rem,4.8vw,3.35rem)] font-black tracking-tight leading-[1.06] text-white">
                  {config.h1}
                </h1>

                <p className="text-sm sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                  {config.lead}
                </p>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 pt-1">
                  <button
                    type="button"
                    onClick={onOpenRegister}
                    className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] py-2.5 px-5 sm:px-6 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-bold shadow-lg shadow-rose-950/40 transition-colors text-center whitespace-normal sm:whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                    <span>{config.ctaPrimaryLabel}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-100 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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

              <div className="lg:col-span-6">
                <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#121726] shadow-2xl shadow-black/60 aspect-[16/10]">
                  {!imgFailed ? (
                    <img
                      src={media.src}
                      srcSet={media.srcSet}
                      sizes="(max-width: 1023px) calc(100vw - 32px), 600px"
                      width={media.width}
                      height={media.height}
                      alt={media.alt}
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                      onError={() => setImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-8 text-slate-300">
                      <Gamepad2 className="w-12 h-12 text-rose-400" aria-hidden="true" />
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-8 sm:mt-10 grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
              {config.highlights.map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-2"
                >
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {item.label}
                  </p>
                  <p className="font-display text-xl sm:text-2xl font-black text-white">{item.value}</p>
                  <p className="text-sm text-slate-300 leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-16 border-b border-white/10">
          <div className="max-w-2xl mb-6 sm:mb-8">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300 mb-2">
              Passo a passo
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Como funciona na prática durante a transmissão
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {config.steps.map((step, index) => (
              <article
                key={step.title}
                id={`passo-${index + 1}`}
                className="rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-2.5"
              >
                <h3 className="font-display text-lg font-bold text-white">{step.title}</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{step.description}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
          <div className="mb-6 sm:mb-8">
            <p className="text-xs font-bold uppercase tracking-widest text-rose-400 mb-2">
              Dúvidas Frequentes
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Perguntas sobre este recurso
            </h2>
          </div>

          <div className="space-y-3">
            {config.faqs.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-2xl bg-[#121726] border border-white/10 overflow-hidden"
              >
                <summary className="flex items-center justify-between gap-4 min-h-[48px] px-4 sm:px-5 py-3.5 sm:py-4 font-semibold text-sm sm:text-base text-white cursor-pointer list-none select-none">
                  <span>{faq.question}</span>
                  <ChevronDown
                    className="w-4 h-4 text-slate-400 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="px-4 sm:px-5 pb-4 text-sm text-slate-300 leading-relaxed">{faq.answer}</p>
              </details>
            ))}
          </div>

          <div className="mt-8 sm:mt-10 rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-4">
            <div>
              <h3 className="font-display text-lg font-bold text-white">
                Explore os outros guias e jogos da plataforma
              </h3>
              <p className="text-sm text-slate-400 mt-1">
                Veja todos os modos interativos disponíveis com planos de horas a partir de R$ 0,99 e 1h grátis no primeiro cadastro.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {DEDICATED_GUIDE_PATHS.filter((path) => path !== routePath).map((otherPath) => {
                const otherCfg = getPublicSeoRouteConfig(otherPath);
                return (
                  <a
                    key={otherPath}
                    href={otherPath}
                    onClick={(e) => handleLinkClick(e, otherPath)}
                    className="inline-flex items-center justify-between gap-2 min-h-[44px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-200 transition-colors"
                  >
                    <span className="truncate">{otherCfg.navLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[#00D8FF]" aria-hidden="true" />
                  </a>
                );
              })}
            </div>
          </div>
        </section>

        <footer
          className="border-t border-white/10 bg-[#06080F] pt-6 sm:pb-24"
          style={{ paddingBottom: 'calc(7.5rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <BrandMark size="sm" tone="dark" />
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
              >
                Início
              </a>
              <a
                href="/planos"
                onClick={(e) => handleLinkClick(e, '/planos')}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center text-emerald-300 hover:text-white transition-colors font-semibold"
              >
                Planos e Vantagens
              </a>
              {DEDICATED_GUIDE_PATHS.map((guidePath) => {
                const guideCfg = getPublicSeoRouteConfig(guidePath);
                return (
                  <a
                    key={`footer-${guidePath}`}
                    href={guidePath}
                    onClick={(e) => handleLinkClick(e, guidePath)}
                    className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
                  >
                    {guideCfg.navLabel}
                  </a>
                );
              })}
              <a
                href="/terms"
                className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
              >
                Termos de Serviço
              </a>
              <a
                href="/privacy"
                className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
              >
                Política de Privacidade
              </a>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
