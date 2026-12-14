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
      className={`inline-flex items-center gap-1.5 ${
        compact ? 'min-h-[34px] h-[34px] px-2.5 text-[11px]' : 'min-h-[38px] h-[38px] px-3.5 text-xs'
      } rounded-xl border font-extrabold cursor-pointer transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 ${
        active
          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30 shadow-[0_0_14px_rgba(16,185,129,0.25)]'
          : 'border-white/15 bg-white/[0.05] text-slate-200 hover:bg-white/[0.1] hover:border-cyan-400/40'
      }`}
    >
      {active ? (
        <>
          <CameraOff className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
          <span>Desativar Câmera</span>
        </>
      ) : (
        <>
          <Camera className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
          <span>Ativar Câmera</span>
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

  return (
    <div
      data-testid={headerTestId}
      className="rounded-2xl border border-white/10 bg-[#0B1120]/95 shadow-lg overflow-hidden"
    >
      {/* Row 1: Unified Game Identity, Live Status & Primary Broadcast Actions */}
      <div className="px-3.5 sm:px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBackToGames && (
            <button
              type="button"
              data-testid={backButtonTestId}
              onClick={onBackToGames}
              className="inline-flex items-center gap-1.5 min-h-[38px] h-[38px] px-3 rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 text-xs font-bold text-slate-200 cursor-pointer transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Jogos
            </button>
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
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
                  className={`w-1.5 h-1.5 rounded-full ${
                    isLiveSynced
                      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]'
                      : isConnecting
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-slate-500'
                  }`}
                />
                {isLiveSynced
                  ? `Ao vivo${cleanHandle ? ` · @${cleanHandle}` : ''}`
                  : isConnecting
                    ? `Conectando${cleanHandle ? ` (@${cleanHandle})` : ''}...`
                    : 'Aguardando Live'}
              </span>
            </div>
            <p className="text-xs text-slate-400 truncate max-w-xl mt-0.5">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Strictly shown ONLY AFTER live synchronization is connected */}
          {isLiveSynced && onCopyTikTokLiveLink && (
            <button
              type="button"
              data-testid={copyLinkTestId}
              onClick={onCopyTikTokLiveLink}
              className="inline-flex items-center gap-1.5 min-h-[38px] h-[38px] px-3.5 rounded-xl border border-cyan-400/45 bg-cyan-500/15 hover:bg-cyan-500/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-400 text-xs font-extrabold text-cyan-200 cursor-pointer transition-colors whitespace-nowrap"
            >
              {copiedLiveLink ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                  Link Copiado!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-cyan-300" aria-hidden="true" />
                  Copiar Link TikTok LIVE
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
              className="inline-flex items-center gap-1.5 min-h-[38px] h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#FF2A54] to-[#E11D48] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white text-xs font-extrabold text-white cursor-pointer transition-all shadow-[0_0_16px_rgba(255,42,84,0.3)] whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              Tela Cheia
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Unified Game Controls */}
      {(controls || controlsRight) && (
        <div className="px-3.5 sm:px-4 py-2.5 border-t border-white/[0.07] bg-[#070B14]/60 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">{controls}</div>
          {controlsRight && (
            <div className="flex flex-wrap items-center gap-2">{controlsRight}</div>
          )}
        </div>
      )}

      {/* Row 3: Strictly Admin-Only Test & Simulation Tools */}
      {isAdmin && adminTestBar && (
        <div
          data-testid={adminTestBarTestId}
          className="px-3.5 sm:px-4 py-2.5 border-t border-emerald-500/20 bg-emerald-950/25 space-y-2"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-black uppercase tracking-wider text-emerald-300 shrink-0">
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
