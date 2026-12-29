import type { MouseEvent } from 'react';
import { BookOpen, Gamepad2 } from 'lucide-react';
import type { PublicSeoRoutePath } from '../seo/publicRoutes';
import { BrandMark } from './BrandMark';

export interface PublicSiteHeaderProps {
  activePath: PublicSeoRoutePath | 'not-found';
  onNavigate?: (path: PublicSeoRoutePath) => void;
  onOpenLogin: () => void;
  onOpenTutorial?: () => void;
  onPrepareLandingSection?: () => void;
  loginTestId?: string;
  quickNavTestId?: string;
}

export function PublicSiteHeader({
  activePath,
  onNavigate,
  onOpenLogin,
  onOpenTutorial,
  onPrepareLandingSection,
  loginTestId = 'header-login-btn',
  quickNavTestId = 'public-mobile-quick-nav',
}: PublicSiteHeaderProps) {
  const isLanding = activePath === '/';
  const isPlans = activePath === '/planos';
  const isGuide =
    activePath === '/como-usar-na-live' ||
    activePath === '/batle-tik-tok' ||
    activePath === '/furia-na-granja' ||
    activePath === '/torre-da-comunidade' ||
    activePath === '/torre-espiral-3d';

  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>, path: PublicSeoRoutePath) => {
    if (!onNavigate || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(path);
  };

  const handleGamesClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (isLanding) {
      onPrepareLandingSection?.();
      return;
    }
    if (!onNavigate || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate('/');
    window.setTimeout(() => {
      document.getElementById('jogos')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
  };

  const desktopLinkClass = (active: boolean) =>
    `inline-flex items-center min-h-[40px] px-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
      active
        ? 'text-[#00D8FF] bg-[#00D8FF]/10'
        : 'text-slate-300 hover:text-white hover:bg-white/[0.05]'
    }`;

  const mobilePillClass = (active: boolean) =>
    `snap-start inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 transition-colors active:scale-[0.98] ${
      active
        ? 'border-[#00D8FF]/45 bg-[#00D8FF]/15 text-[#7CEBFF]'
        : 'border-white/10 bg-white/[0.04] text-slate-200 hover:bg-white/[0.08]'
    }`;

  return (
    <header
      className="sticky top-0 z-30 bg-[#090C15]/95 backdrop-blur-md border-b border-white/10"
      style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
        <a
          href="/"
          onClick={(e) => {
            if (isLanding) {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            handleLinkClick(e, '/');
          }}
          className="min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF] rounded-xl"
        >
          <BrandMark size="md" tone="dark" compactTextOnMobile />
        </a>

        <nav
          aria-label="Navegação principal"
          className="hidden lg:flex items-center gap-1.5"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            aria-current={isLanding ? 'page' : undefined}
            className={desktopLinkClass(isLanding)}
          >
            Início
          </a>
          <a
            href={isLanding ? '#jogos' : '/#jogos'}
            onClick={handleGamesClick}
            className={desktopLinkClass(false)}
          >
            Jogos
          </a>
          <a
            href="/planos"
            onClick={(e) => handleLinkClick(e, '/planos')}
            data-testid="header-plans-link"
            aria-current={isPlans ? 'page' : undefined}
            className={desktopLinkClass(isPlans)}
          >
            Planos
          </a>
          <a
            href="/como-usar-na-live"
            onClick={(e) => handleLinkClick(e, '/como-usar-na-live')}
            aria-current={isGuide ? 'page' : undefined}
            className={desktopLinkClass(isGuide)}
          >
            Como Usar
          </a>
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onOpenTutorial && (
            <button
              type="button"
              onClick={onOpenTutorial}
              data-testid="header-tutorial-btn"
              aria-label="Abrir tutorial interativo"
              title="Abrir tutorial interativo"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] h-11 w-11 sm:w-auto sm:h-10 sm:px-3.5 rounded-xl border border-[#00D8FF]/35 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-[#7CEBFF] text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]"
            >
              <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Tutorial</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenLogin}
            data-testid={loginTestId}
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] h-11 sm:h-10 px-3 sm:px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs sm:text-sm font-bold shadow-md shadow-[#FF1E56]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
          >
            <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Entrar e Jogar</span>
          </button>
        </div>
      </div>

      {/* Unified Mobile & Tablet Quick Navigation Strip (< lg) */}
      <nav
        aria-label="Atalhos rápidos mobile"
        data-testid={quickNavTestId}
        className="lg:hidden border-t border-white/10 bg-[#121726]/95 px-3 sm:px-6 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x"
      >
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          aria-current={isLanding ? 'page' : undefined}
          className={mobilePillClass(isLanding)}
        >
          Início
        </a>
        <a
          href={isLanding ? '#jogos' : '/#jogos'}
          onClick={handleGamesClick}
          className={mobilePillClass(false)}
        >
          Jogos
        </a>
        <a
          href="/planos"
          onClick={(e) => handleLinkClick(e, '/planos')}
          aria-current={isPlans ? 'page' : undefined}
          className={mobilePillClass(isPlans)}
        >
          Planos
        </a>
        <a
          href="/como-usar-na-live"
          onClick={(e) => handleLinkClick(e, '/como-usar-na-live')}
          aria-current={isGuide ? 'page' : undefined}
          className={mobilePillClass(isGuide)}
        >
          Como Usar
        </a>
        {onOpenTutorial && (
          <button
            type="button"
            onClick={onOpenTutorial}
            data-testid="mobile-strip-tutorial-btn"
            className="snap-start inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-[#00D8FF]/35 bg-[#00D8FF]/12 text-xs font-bold text-[#7CEBFF] whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98]"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Tutorial Rápido</span>
          </button>
        )}
      </nav>
    </header>
  );
}
