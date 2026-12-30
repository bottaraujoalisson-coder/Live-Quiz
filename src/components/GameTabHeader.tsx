import type { ReactNode } from 'react';
import {
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  Copy,
  Maximize2,
  ShieldCheck,
} from 'lucide-react';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LiveConnectionStatus } from '../types/tiktok';

export interface GameCameraToggleButtonProps {
  camera?: LiveCameraController;
  presetSpec?: string;
  testId?: string;
  compact?: boolean;
}

export function GameCameraToggleButton({
  camera,
  presetSpec,
  testId,
  compact = false,
}: GameCameraToggleButtonProps) {
  if (!camera) return null;
  const active = Boolean(camera.enabled);
  const titleText = presetSpec
    ? `${active ? 'Desativar' : 'Ativar'} câmera neste jogo (${presetSpec})`
    : active
      ? 'Desativar câmera neste jogo'
      : 'Ativar câmera neste jogo';

  return (
    <button
      type="button"
      data-testid={testId ?? 'game-camera-toggle-btn'}
      aria-pressed={active}
      title={titleText}
      onClick={() => void camera.toggleCamera()}
      className={`inline-flex items-center justify-center gap-1.5 ${
        compact
          ? 'min-h-[44px] lg:min-h-[34px] h-11 lg:h-[34px] px-2.5 text-[11px]'
          : 'min-h-[44px] lg:min-h-[38px] h-11 lg:h-[38px] px-3 sm:px-3.5 text-xs'
      } rounded-xl border font-extrabold cursor-pointer transition-all active:scale-[0.98] touch-manipulation whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
        active
          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 shadow-[0_0_14px_rgba(16,185,129,0.25)]'
          : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1] hover:border-cyan-400/40'
      }`}
    >
      {active ? (
        <>
          <CameraOff className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          <span className="sm:hidden truncate">Câmera ON</span>
          <span className="hidden sm:inline truncate">Desativar Câmera</span>
        </>
      ) : (
        <>
          <Camera className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
          <span className="sm:hidden truncate">Câmera</span>
          <span className="hidden sm:inline truncate">Ativar Câmera</span>
        </>
      )}
    </button>
  );
}

export interface GameTabHeaderProps {
  title: string;
  subtitle: string;
  status: LiveConnectionStatus;
  activeUsername: string;
  onBackToGames?: () => void;
  backButtonTestId?: string;
  statusTestId?: string;
  /** Copy TikTok LIVE link button is rendered STRICTLY ONLY when status === 'connected'. */
  onCopyTikTokLiveLink?: () => void;
  copiedLiveLink?: boolean;
  copyLinkTestId?: string;
  onEnterFullscreen?: () => void;
  fullscreenTestId?: string;
  /** Per-game camera toggle rendered inside each game header. */
  camera?: LiveCameraController;
  cameraPresetSpec?: string;
  cameraToggleTestId?: string;
  /** Secondary row: game-specific controls (left side). */
  controls?: ReactNode;
  /** Secondary row: game-specific controls (right side, e.g. Settings/Rules). */
  controlsRight?: ReactNode;
  /** Admin-only test/simulation toolbar — rendered STRICTLY ONLY when isAdmin === true. */
  isAdmin?: boolean;
  adminTestBar?: ReactNode;
  adminTestBarTestId?: string;
  headerTestId?: string;
}

export function GameTabHeader({
  title,
  subtitle,
  status,
  activeUsername,
  onBackToGames,
  backButtonTestId,
  statusTestId,
  onCopyTikTokLiveLink,
  copiedLiveLink = false,
  copyLinkTestId,
  onEnterFullscreen,
  fullscreenTestId,
  camera,
  cameraPresetSpec,
  cameraToggleTestId,
  controls,
  controlsRight,
  isAdmin = false,
  adminTestBar,
  adminTestBarTestId,
  headerTestId,
}: GameTabHeaderProps) {
  const isLiveSynced = status === 'connected';
  const isConnecting = status === 'connecting' || status === 'reconnecting';
  const cleanHandle = activeUsername.replace(/^@+/, '').trim();
  const hasCopyLink = Boolean(isLiveSynced && onCopyTikTokLiveLink);
  const actionCount = (hasCopyLink ? 1 : 0) + (camera ? 1 : 0) + (onEnterFullscreen ? 1 : 0);

  return (
    <div
      data-testid={headerTestId}
      className="rounded-2xl border border-white/10 bg-[#121726] shadow-lg shadow-black/25 overflow-hidden"
    >
      {/* Row 1: Unified Game Identity, Live Status & Primary Broadcast Actions */}
      <div className="px-3 sm:px-4 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {onBackToGames && (
            <button
              type="button"
              data-testid={backButtonTestId}
              onClick={onBackToGames}
              className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[38px] h-11 lg:h-[38px] px-3 rounded-xl border border-white/12 bg-[#090C15]/80 hover:bg-[#1A2136] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00D8FF] text-xs font-bold text-slate-200 cursor-pointer transition-all active:scale-[0.98] touch-manipulation shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#00D8FF]" aria-hidden="true" />
              Jogos
            </button>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h1 className="font-display text-base sm:text-lg font-black tracking-tight text-white truncate">
                {title}
              </h1>
              <span
                data-testid={statusTestId}
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                  isLiveSynced
                    ? 'text-emerald-400'
                    : isConnecting
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isLiveSynced
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                      : isConnecting
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-slate-500'
                  }`}
                />
                <span className="truncate max-w-[180px] sm:max-w-none">
                  {isLiveSynced
                    ? `Ao vivo${cleanHandle ? ` · @${cleanHandle}` : ''}`
                    : isConnecting
                      ? `Conectando${cleanHandle ? ` (@${cleanHandle})` : ''}...`
                      : 'Aguardando Live'}
                </span>
              </span>
            </div>
            <p className="hidden sm:block text-xs text-slate-400 truncate max-w-xl mt-0.5">{subtitle}</p>
          </div>
        </div>

        {actionCount > 0 && (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Strictly shown ONLY AFTER live synchronization is connected */}
            {hasCopyLink && onCopyTikTokLiveLink && (
              <button
                type="button"
                data-testid={copyLinkTestId}
                onClick={onCopyTikTokLiveLink}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[38px] h-11 lg:h-[38px] px-3 sm:px-3.5 rounded-xl border border-[#00D8FF]/40 bg-[#00D8FF]/12 hover:bg-[#00D8FF]/22 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00D8FF] text-xs font-extrabold text-[#7CEBFF] cursor-pointer transition-all active:scale-[0.98] touch-manipulation whitespace-nowrap"
              >
                {copiedLiveLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                    <span>Link Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#00D8FF] shrink-0" aria-hidden="true" />
                    <span className="truncate">Copiar Link TikTok LIVE</span>
                  </>
                )}
              </button>
            )}

            {camera && (
              <GameCameraToggleButton
                camera={camera}
                presetSpec={cameraPresetSpec}
                testId={cameraToggleTestId}
              />
            )}

            {onEnterFullscreen && (
              <button
                type="button"
                data-testid={fullscreenTestId}
                onClick={onEnterFullscreen}
                className={`${
                  actionCount === 1 || (hasCopyLink && !camera) ? 'col-span-2 sm:col-span-1' : ''
                } inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[38px] h-11 lg:h-[38px] px-3.5 sm:px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white text-xs font-extrabold text-white cursor-pointer transition-all active:scale-[0.98] touch-manipulation shadow-md shadow-[#FF1E56]/25 whitespace-nowrap`}
              >
                <Maximize2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Tela Cheia</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Row 2: Unified Game Controls — horizontal strip on mobile to keep the 9:16 stage high */}
      {(controls || controlsRight) && (
        <div className="relative border-t border-white/10 bg-[#090C15]/75">
          <div className="px-3 sm:px-4 pr-8 sm:pr-4 py-2 flex flex-nowrap sm:flex-wrap items-center justify-between gap-2 overflow-x-auto no-scrollbar">
            <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 sm:min-w-0">
              {controls}
            </div>
            {controlsRight && (
              <div className="flex flex-nowrap sm:flex-wrap items-center gap-1.5 sm:gap-2 shrink-0 sm:min-w-0">
                {controlsRight}
              </div>
            )}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none sm:hidden absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[#090C15] to-transparent"
          />
        </div>
      )}

      {/* Row 3: Strictly Admin-Only Test & Simulation Tools */}
      {isAdmin && adminTestBar && (
        <div
          data-testid={adminTestBarTestId}
          className="px-3.5 sm:px-4 py-2.5 border-t border-[#00D8FF]/20 bg-[#090C15]/85 space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#00D8FF]/15 border border-[#00D8FF]/35 text-[10px] font-black uppercase tracking-wider text-[#7CEBFF] shrink-0">
              <ShieldCheck className="w-3 h-3" aria-hidden="true" />
              Testes ADM
            </span>
            <div className="flex flex-wrap items-center gap-1.5">{adminTestBar}</div>
          </div>
        </div>
      )}
    </div>
  );
}
