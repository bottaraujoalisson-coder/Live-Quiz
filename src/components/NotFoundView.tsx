import { useEffect, type MouseEvent } from 'react';
import { ArrowLeft, BookOpen, Compass, Sparkles } from 'lucide-react';
import { applyNoIndexSeo } from '../seo/applySeoHead';
import {
  DEDICATED_GUIDE_PATHS,
  getPublicSeoRouteConfig,
  type PublicSeoRoutePath,
} from '../seo/publicRoutes';
import { PublicSiteFooter } from './PublicSiteFooter';
import { PublicSiteHeader } from './PublicSiteHeader';
import type { TutorialTopicId } from './tutorial/tutorialData';

interface NotFoundViewProps {
  requestedPath: string;
  onNavigate: (path: PublicSeoRoutePath) => void;
  onOpenLogin: () => void;
  onOpenTutorial?: (topic?: TutorialTopicId) => void;
}

export function NotFoundView({
  requestedPath,
  onNavigate,
  onOpenLogin,
  onOpenTutorial,
}: NotFoundViewProps) {
  useEffect(() => {
    applyNoIndexSeo({
      title: 'Página não encontrada (404) — Level Up Live',
      description:
        'A página solicitada não foi encontrada na plataforma Level Up Live. Volte ao início ou confira os planos disponíveis.',
    });
  }, []);

  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>, path: PublicSeoRoutePath) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div
      data-testid="not-found-page"
      className="min-h-screen bg-[#090C15] text-slate-100 flex flex-col selection:bg-[#FF1E56]/30 selection:text-white"
    >
      <PublicSiteHeader
        activePath="not-found"
        onNavigate={onNavigate}
        onOpenLogin={onOpenLogin}
        onOpenTutorial={onOpenTutorial ? () => onOpenTutorial('primeiro-acesso') : undefined}
        quickNavTestId="not-found-mobile-quick-nav"
      />

      <main
        id="conteudo-principal"
        className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10 sm:py-16"
      >
        <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#121726] p-5 sm:p-10 text-center shadow-2xl space-y-5 sm:space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#FF1E56]/35 bg-[#FF1E56]/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-rose-200">
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            Erro 404
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white">
              Página não encontrada
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              O endereço{' '}
              <code className="rounded-md bg-[#090C15] border border-white/10 px-2 py-0.5 font-mono text-xs text-[#00D8FF] break-all">
                {requestedPath}
              </code>{' '}
              não existe ou foi movido. Escolha um dos caminhos abaixo para continuar navegando.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              data-testid="not-found-home-link"
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-bold transition-all active:scale-[0.98] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              Voltar ao Início
            </a>
            <a
              href="/planos"
              onClick={(e) => handleLinkClick(e, '/planos')}
              data-testid="not-found-plans-link"
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl border border-[#00D8FF]/35 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-[#7CEBFF] text-sm font-bold transition-all active:scale-[0.98] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              Ver Planos
            </a>
            {onOpenTutorial && (
              <button
                type="button"
                onClick={() => onOpenTutorial('primeiro-acesso')}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl border border-white/15 bg-[#090C15] hover:bg-[#1A2136] text-slate-100 text-sm font-bold transition-all cursor-pointer active:scale-[0.98] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]"
              >
                <BookOpen className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                Tutorial
              </button>
            )}
          </div>

          <nav
            aria-label="Páginas populares"
            className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-center gap-2 text-xs"
          >
            {DEDICATED_GUIDE_PATHS.map((guidePath) => {
              const guideCfg = getPublicSeoRouteConfig(guidePath);
              return (
                <a
                  key={`nf-${guidePath}`}
                  href={guidePath}
                  onClick={(e) => handleLinkClick(e, guidePath)}
                  className="inline-flex items-center justify-center min-h-[44px] lg:min-h-[36px] px-3.5 py-2 rounded-xl bg-[#090C15] hover:bg-[#1A2136] border border-white/10 text-slate-200 font-semibold transition-all active:scale-[0.98] touch-manipulation"
                >
                  {guideCfg.navLabel}
                </a>
              );
            })}
          </nav>
        </div>
      </main>

      <PublicSiteFooter
        onNavigate={onNavigate}
        onOpenLogin={onOpenLogin}
        onOpenTutorial={onOpenTutorial ? () => onOpenTutorial('primeiro-acesso') : undefined}
      />
    </div>
  );
}
