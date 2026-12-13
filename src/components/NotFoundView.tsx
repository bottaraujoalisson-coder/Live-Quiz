import { useEffect, type MouseEvent } from 'react';
import { ArrowLeft, Compass, Gamepad2, Sparkles } from 'lucide-react';
import { applyNoIndexSeo } from '../seo/applySeoHead';
import type { PublicSeoRoutePath } from '../seo/publicRoutes';
import { BrandMark } from './BrandMark';

interface NotFoundViewProps {
  requestedPath: string;
  onNavigate: (path: PublicSeoRoutePath) => void;
  onOpenLogin: () => void;
}

export function NotFoundView({
  requestedPath,
  onNavigate,
  onOpenLogin,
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
      className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col selection:bg-rose-500/30 selection:text-rose-100"
    >
      <header className="sticky top-0 z-20 bg-[#070B14]/95 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-xl"
          >
            <BrandMark size="md" tone="dark" compactTextOnMobile />
          </a>

          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] h-11 sm:h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            Entrar e Jogar
          </button>
        </div>
      </header>

      <main
        id="conteudo-principal"
        className="flex-1 flex items-center justify-center px-4 sm:px-6 py-16 pb-28"
      >
        <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-[#0F172A]/90 p-6 sm:p-10 text-center shadow-2xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/10 px-3.5 py-1 text-xs font-bold uppercase tracking-wider text-rose-300">
            <Compass className="w-3.5 h-3.5" aria-hidden="true" />
            Erro 404
          </div>

          <div className="space-y-3">
            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
              Página não encontrada
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              O endereço{' '}
              <code className="rounded-md bg-white/5 border border-white/10 px-2 py-0.5 font-mono text-xs text-rose-300 break-all">
                {requestedPath}
              </code>{' '}
              não existe ou foi movido. Escolha um dos caminhos abaixo para continuar navegando.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              data-testid="not-found-home-link"
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              Voltar ao Início
            </a>
            <a
              href="/planos"
              onClick={(e) => handleLinkClick(e, '/planos')}
              data-testid="not-found-plans-link"
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
            >
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              Ver Planos
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
