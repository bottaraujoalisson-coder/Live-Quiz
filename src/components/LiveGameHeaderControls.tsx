import { BellOff, Pause, Play, SkipForward } from 'lucide-react';
import type { LiveControlButtonsSettings } from '../types/account';

interface LiveGameHeaderControlsProps {
  controls?: LiveControlButtonsSettings | null;
  isPaused: boolean;
  onSkipLivePix?: () => void;
  onTogglePause?: () => void;
  onSkipAlert?: () => void;
  compact?: boolean;
  className?: string;
}

export function hasEnabledLiveControlButtons(
  controls?: LiveControlButtonsSettings | null,
): boolean {
  if (!controls) return false;
  return Boolean(
    controls.skipLivePix?.enabled ||
      controls.pauseResume?.enabled ||
      controls.skipAlert?.enabled,
  );
}

/**
 * Renders the user-configured live control buttons inside the game header,
 * matching the exact positioning and visual pattern of the "Voltar" button.
 */
export function LiveGameHeaderControls({
  controls,
  isPaused,
  onSkipLivePix,
  onTogglePause,
  onSkipAlert,
  compact = false,
  className = '',
}: LiveGameHeaderControlsProps) {
  if (!controls || !hasEnabledLiveControlButtons(controls)) {
    return null;
  }

  const baseButtonClass = compact
    ? 'pointer-events-auto shrink-0 inline-flex items-center gap-1 min-h-[34px] sm:min-h-[32px] bg-slate-950/85 border border-white/25 rounded-xl px-2 py-1 text-[11px] font-bold text-white shadow-lg opacity-80 hover:opacity-100 hover:bg-slate-900 transition-all cursor-pointer whitespace-nowrap'
    : 'pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[34px] bg-slate-950/84 border border-white/25 rounded-xl px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-white shadow-lg opacity-75 hover:opacity-95 hover:bg-slate-900 transition-all cursor-pointer whitespace-nowrap';

  const pauseLabel = isPaused
    ? controls.pauseResume.resumeLabel?.trim() || 'Retomar'
    : controls.pauseResume.label?.trim() || 'Pausar';

  return (
    <div
      data-testid="live-game-header-controls"
      className={className ? `inline-flex flex-wrap items-center gap-1.5 ${className}` : 'contents'}
    >
      {controls.skipLivePix.enabled && onSkipLivePix && (
        <button
          type="button"
          data-testid="live-header-btn-skip-livepix"
          aria-label={controls.skipLivePix.label || 'Passar LivePix'}
          title="Avançar interação atual da LivePix"
          onClick={onSkipLivePix}
          className={baseButtonClass}
        >
          <SkipForward className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          <span>{controls.skipLivePix.label || 'Passar LivePix'}</span>
        </button>
      )}

      {controls.pauseResume.enabled && onTogglePause && (
        <button
          type="button"
          data-testid="live-header-btn-pause-resume"
          data-paused={isPaused ? 'true' : 'false'}
          aria-pressed={isPaused}
          aria-label={pauseLabel}
          title={isPaused ? 'Retomar execução do jogo' : 'Pausar execução do jogo'}
          onClick={onTogglePause}
          className={`${baseButtonClass} ${
            isPaused ? 'border-emerald-400/60 text-emerald-200' : ''
          }`}
        >
          {isPaused ? (
            <Play className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          ) : (
            <Pause className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
          )}
          <span>{pauseLabel}</span>
        </button>
      )}

      {controls.skipAlert.enabled && onSkipAlert && (
        <button
          type="button"
          data-testid="live-header-btn-skip-alert"
          aria-label={controls.skipAlert.label || 'Pular Alerta'}
          title="Pular alerta atual mantendo a fila"
          onClick={onSkipAlert}
          className={baseButtonClass}
        >
          <BellOff className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
          <span>{controls.skipAlert.label || 'Pular Alerta'}</span>
        </button>
      )}
    </div>
  );
}
