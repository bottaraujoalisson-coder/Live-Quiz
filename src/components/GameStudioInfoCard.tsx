import { useState } from 'react';
import { ChevronDown, Gamepad2, Info, Settings2, Sparkles, Target, Tv } from 'lucide-react';
import { Button } from './ui/primitives';

export interface GameStudioInfoCardProps {
  gameTitle: string;
  aspectBadge: string;
  objective: string;
  interactions: string;
  controlsTip: string;
  highlights?: readonly string[];
  onOpenSettings?: () => void;
  settingsOpen?: boolean;
  settingsLabel?: string;
  testId?: string;
}

/**
 * Standardized per-game information & quick-configuration card displayed consistently
 * across every game tab in the Level Up Live Studio (Dark Native 60/30/10 Logo Palette).
 */
export function GameStudioInfoCard({
  gameTitle,
  aspectBadge,
  objective,
  interactions,
  controlsTip,
  highlights = [],
  onOpenSettings,
  settingsOpen = false,
  settingsLabel = 'Configurações e Regras',
  testId = 'game-studio-info-card',
}: GameStudioInfoCardProps) {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  return (
    <section
      data-testid={testId}
      aria-label={`Informações e regras do jogo ${gameTitle}`}
      className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#121726]/95 p-3.5 sm:p-5 shadow-lg space-y-3 sm:space-y-4"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-[#00D8FF]/45 via-[#8B5CF6]/55 to-[#FF1E56]/50"
      />

      {/* Unified Header */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${
          mobileExpanded ? 'border-b border-white/10 pb-3' : 'md:border-b md:border-white/10 md:pb-3'
        }`}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 text-[#00E5FF]">
              <Info className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="font-display text-sm sm:text-base font-black tracking-tight text-white truncate">
                  Sobre {gameTitle}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#8B5CF6]/35 bg-[#8B5CF6]/12 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-violet-200">
                  <Tv className="w-3 h-3" aria-hidden="true" />
                  {aspectBadge}
                </span>
              </div>
              <p className="text-xs text-slate-400 line-clamp-1 sm:line-clamp-none">
                Padrão Level Up Live · Interações sincronizadas em tempo real com sua TikTok LIVE
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setMobileExpanded((prev) => !prev)}
            aria-expanded={mobileExpanded}
            aria-label={mobileExpanded ? 'Recolher detalhes do jogo' : 'Ver detalhes do jogo'}
            className="md:hidden inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-xl border border-white/10 bg-[#090C15]/80 text-xs font-bold text-slate-200 shrink-0 cursor-pointer active:scale-[0.98] touch-manipulation"
          >
            <span>{mobileExpanded ? 'Ocultar' : 'Detalhes'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#00D8FF] transition-transform ${
                mobileExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        {onOpenSettings && (
          <Button
            type="button"
            variant={settingsOpen ? 'primary' : 'outline'}
            size="sm"
            onClick={onOpenSettings}
            className="w-full sm:w-auto justify-center shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
            {settingsOpen ? 'Fechar Configurações' : settingsLabel}
          </Button>
        )}
      </div>

      {/* 3 Standardized Info Columns — collapsible on < md, always visible on md+ */}
      <div className={`${mobileExpanded ? 'block ui-fade-up' : 'hidden md:block'} space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-xl border border-white/10 bg-[#090C15]/80 p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#00E5FF]">
              <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Objetivo da Partida</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{objective}</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090C15]/80 p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#FF6B8B]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Interações da Live</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{interactions}</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090C15]/80 p-3.5 space-y-1.5 sm:col-span-2 md:col-span-1">
            <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-violet-300">
              <Gamepad2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Controles & Dicas</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{controlsTip}</p>
          </div>
        </div>

        {highlights.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {highlights.map((item) => (
              <span
                key={item}
                className="inline-flex items-center rounded-lg border border-white/10 bg-[#090C15] px-2.5 py-1 text-xs font-semibold text-slate-200"
              >
                {item}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
