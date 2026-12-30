import type { MouseEvent } from 'react';
import { BookOpen } from 'lucide-react';
import {
  DEDICATED_GUIDE_PATHS,
  getPublicSeoRouteConfig,
  type PublicSeoRoutePath,
} from '../seo/publicRoutes';
import { BrandMark } from './BrandMark';

export interface PublicSiteFooterProps {
  onNavigate?: (path: PublicSeoRoutePath) => void;
  onOpenLogin?: () => void;
  onOpenTutorial?: () => void;
}

export function PublicSiteFooter({
  onNavigate,
  onOpenLogin,
  onOpenTutorial,
}: PublicSiteFooterProps) {
  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>, path: PublicSeoRoutePath) => {
    if (!onNavigate || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <footer className="border-t border-white/10 bg-[#06080F] text-slate-400 pt-8 pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <BrandMark size="sm" tone="dark" />
            <p className="text-xs text-slate-400">
              Jogos interativos ao vivo para TikTok LIVE no celular e no computador.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenTutorial && (
              <button
                type="button"
                onClick={onOpenTutorial}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[38px] px-3.5 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-xs font-bold text-[#7CEBFF] transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Abrir Central de Tutoriais</span>
              </button>
            )}
            {onOpenLogin && (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center justify-center min-h-[44px] lg:min-h-[38px] px-4 rounded-xl bg-[#121726] hover:bg-[#1A2136] border border-white/12 text-xs font-bold text-white transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
              >
                Entrar na conta
              </button>
            )}
          </div>
        </div>

        <div className="pt-4 border-t border-white/10 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 px-2 inline-flex items-center justify-center hover:text-white transition-colors"
          >
            Início
          </a>
          <a
            href="/planos"
            onClick={(e) => handleLinkClick(e, '/planos')}
            className="min-h-[44px] min-w-[44px] lg:min-h-0 lg:min-w-0 px-2 inline-flex items-center justify-center text-[#00D8FF] hover:text-white transition-colors font-semibold"
          >
            Planos
          </a>
          {DEDICATED_GUIDE_PATHS.map((guidePath) => {
            const cfg = getPublicSeoRouteConfig(guidePath);
            return (
              <a
                key={`footer-${guidePath}`}
                href={guidePath}
                onClick={(e) => handleLinkClick(e, guidePath)}
                className="min-h-[44px] lg:min-h-0 px-2 inline-flex items-center hover:text-white transition-colors"
              >
                {cfg.navLabel}
              </a>
            );
          })}
          <a
            href="/terms"
            className="min-h-[44px] lg:min-h-0 px-2 inline-flex items-center hover:text-white transition-colors"
          >
            Termos de Serviço
          </a>
          <a
            href="/privacy"
            className="min-h-[44px] lg:min-h-0 px-2 inline-flex items-center hover:text-white transition-colors"
          >
            Política de Privacidade
          </a>
        </div>
      </div>
    </footer>
  );
}
