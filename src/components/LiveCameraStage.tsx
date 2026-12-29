import { useEffect, useRef, type ReactNode } from 'react';
import {
  ArrowLeft,
  CameraOff,
  Eye,
  FlipHorizontal2,
  Loader2,
  RefreshCw,
  SwitchCamera,
  VideoOff,
} from 'lucide-react';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LiveConnectionStatus } from '../types/tiktok';
import { formatNumberPtBr } from '../utils/tiktokHelpers';

interface LiveCameraStageProps {
  camera: LiveCameraController;
  username: string;
  liveStatus: LiveConnectionStatus;
  viewerCount?: number;
  compact?: boolean;
  onExitFullscreen?: () => void;
  headerControls?: ReactNode;
}

export function LiveCameraStage({
  camera,
  username,
  liveStatus,
  viewerCount = 0,
  compact = false,
  onExitFullscreen,
  headerControls,
}: LiveCameraStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    if (camera.stream) {
      if (el.srcObject !== camera.stream) {
        el.srcObject = camera.stream;
      }
      void el.play().catch(() => {
        // Ignore browser autoplay race; playsInline + muted permits playback
      });
    } else {
      el.srcObject = null;
    }
  }, [camera.stream]);

  const isLive = liveStatus === 'connected';

  return (
    <section
      data-testid="live-camera-stage"
      data-camera-status={camera.status}
      aria-label="Câmera ao vivo da transmissão"
      className="relative w-full h-full bg-[#060912] overflow-hidden select-none flex items-center justify-center"
    >
      {/* Live Camera Video Surface */}
      {camera.status === 'active' && camera.stream && (
        <video
          ref={videoRef}
          data-testid="live-camera-video"
          data-mirrored={camera.mirrored ? 'true' : 'false'}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover transition-transform duration-150 ${
            camera.mirrored ? 'scale-x-[-1]' : ''
          }`}
        />
      )}

      {/* Requesting State */}
      {camera.status === 'requesting' && (
        <div
          role="status"
          data-testid="live-camera-loading"
          className="flex flex-col items-center justify-center gap-2 px-4 text-center text-slate-200"
        >
          <Loader2 className="w-7 h-7 animate-spin text-rose-400" aria-hidden="true" />
          <p className="text-xs sm:text-sm font-bold text-white">Ativando câmera ao vivo...</p>
          <p className="text-[11px] text-slate-400 max-w-[260px]">
            Confirme a permissão de câmera no navegador para exibir sua transmissão acima do jogo.
          </p>
        </div>
      )}

      {/* Error / Blocked / No-Webcam Diagnostic State */}
      {camera.status === 'error' && (
        <div
          role="alert"
          data-testid="live-camera-error"
          className="flex flex-col items-center justify-center gap-2.5 px-4 py-3 text-center max-w-xs"
        >
          <div className="w-10 h-10 rounded-full bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-300">
            <VideoOff className="w-5 h-5" aria-hidden="true" />
          </div>
          <p className="text-xs font-semibold text-rose-100 leading-snug">
            {camera.error || 'Não foi possível abrir a câmera.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              data-testid="live-camera-retry-btn"
              onClick={() => void camera.retryCamera()}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs font-bold cursor-pointer transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Tentar novamente
            </button>
            <button
              type="button"
              data-testid="live-camera-close-error-btn"
              onClick={camera.disableCamera}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-white/15 cursor-pointer transition-colors"
            >
              <CameraOff className="w-3.5 h-3.5" aria-hidden="true" />
              Fechar câmera
            </button>
          </div>
        </div>
      )}

      {/* Contrast Scrims for HUD Overlays (>= 4.5:1 text contrast over any video frame) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/80 via-black/40 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/75 via-black/30 to-transparent"
      />

      {/* Top Overlay: Optional Fullscreen Back + Live Status Badge + Quick Camera Controls */}
      <div
        className={`absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-1.5 ${
          compact ? 'px-2 pt-1.5' : 'px-2.5 sm:px-3 pt-2'
        }`}
        style={
          !compact
            ? { paddingTop: 'max(0.5rem, env(safe-area-inset-top, 0px))' }
            : undefined
        }
      >
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {onExitFullscreen && (
            <button
              type="button"
              data-testid="tower-exit-fullscreen-btn"
              aria-label="Voltar"
              onClick={onExitFullscreen}
              className="shrink-0 inline-flex items-center gap-1 min-h-[44px] sm:min-h-[34px] bg-slate-950/85 border border-white/25 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white shadow-lg hover:bg-slate-900 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Voltar</span>
            </button>
          )}

          {headerControls}

          <div
            data-testid="live-camera-badge"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950/80 border border-white/15 text-white min-w-0 max-w-full"
          >
            {isLive && (
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0"
              />
            )}
            <span className="text-[10px] font-black uppercase tracking-wider shrink-0">
              {isLive ? (onExitFullscreen ? 'LIVE' : 'AO VIVO') : 'CÂMERA'}
            </span>
            <span
              className={`text-[10px] font-mono text-slate-200 truncate ${
                headerControls ? 'hidden sm:inline' : ''
              }`}
            >
              @{username}
            </span>
            {isLive && viewerCount > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-mono font-bold text-slate-200 tabular-nums shrink-0 pl-1 border-l border-white/15">
                <Eye className="w-3 h-3 text-slate-300" aria-hidden="true" />
                {formatNumberPtBr(viewerCount)}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="live-camera-switch-btn"
            onClick={() => void camera.switchCamera()}
            title="Alternar câmera (frontal / traseira ou webcam)"
            aria-label="Alternar câmera"
            className={`${
              compact ? 'w-9 h-9' : 'w-11 h-11 sm:w-9 sm:h-9'
            } rounded-xl bg-slate-950/85 hover:bg-slate-900 border border-white/20 text-white flex items-center justify-center cursor-pointer transition-colors`}
          >
            <SwitchCamera className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="live-camera-mirror-btn"
            onClick={camera.toggleMirror}
            aria-pressed={camera.mirrored}
            title={camera.mirrored ? 'Desativar espelhamento' : 'Espelhar vídeo'}
            aria-label={camera.mirrored ? 'Desativar espelhamento' : 'Espelhar vídeo'}
            className={`${
              compact ? 'w-9 h-9' : 'w-11 h-11 sm:w-9 sm:h-9'
            } rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
              camera.mirrored
                ? 'bg-emerald-600/85 border-emerald-300/60 text-white'
                : 'bg-slate-950/85 hover:bg-slate-900 border-white/20 text-slate-200'
            }`}
          >
            <FlipHorizontal2 className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            data-testid="live-camera-off-btn"
            onClick={camera.disableCamera}
            title="Desligar câmera e voltar jogo para tela inteira"
            aria-label="Desligar câmera"
            className={`${
              compact ? 'w-9 h-9 ml-0.5' : 'w-11 h-11 sm:w-9 sm:h-9 ml-1'
            } rounded-xl bg-rose-600/90 hover:bg-rose-500 border border-rose-300/50 text-white flex items-center justify-center cursor-pointer transition-colors`}
          >
            <CameraOff className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Bottom Split-Divider Hint Pill */}
      <div className="pointer-events-none absolute bottom-1.5 inset-x-0 z-10 flex items-center justify-center">
        <span className="px-2 py-0.5 rounded-md bg-black/55 border border-white/10 text-[9.5px] font-semibold tracking-wide text-slate-200">
          Live em cima · Jogo abaixo
        </span>
      </div>
    </section>
  );
}
