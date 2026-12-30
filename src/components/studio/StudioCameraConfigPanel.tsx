import { useEffect, useRef } from 'react';
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  LayoutGrid,
  Loader2,
  RefreshCw,
  SwitchCamera,
  VideoOff,
} from 'lucide-react';
import type { LiveCameraController } from '../../hooks/useLiveCamera';
import {
  resolveGameElementRect,
  type StudioGameLayoutSettings,
} from '../../utils/gameLayoutHelpers';
import { Button } from '../ui/primitives';

interface StudioCameraConfigPanelProps {
  camera?: LiveCameraController;
  studioGameLayout: StudioGameLayoutSettings;
  onOpenLayoutEditor: () => void;
}

export function StudioCameraConfigPanel({
  camera,
  studioGameLayout,
  onOpenLayoutEditor,
}: StudioCameraConfigPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraRect = resolveGameElementRect(studioGameLayout, 'global', 'camera');

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (camera?.stream) {
      if (el.srcObject !== camera.stream) {
        el.srcObject = camera.stream;
      }
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [camera?.stream]);

  return (
    <section
      data-testid="live-config-camera-section"
      aria-label="Configurações da Câmera"
      className="rounded-2xl border border-white/10 bg-[#121726] p-4 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            <Camera className="w-5 h-5 text-pink-400 shrink-0" aria-hidden="true" />
            <span>Câmera da Transmissão</span>
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Configure lente, espelhamento e teste o vídeo ao vivo. A posição e o tamanho na tela são
            ajustados livremente na aba Layout da Tela.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="camera-open-layout-btn"
          onClick={onOpenLayoutEditor}
          className="w-full sm:w-auto justify-center"
        >
          <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Posicionar na Tela</span>
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 sm:gap-5 items-start">
        {/* Camera Preview Surface */}
        <div className="rounded-xl border border-white/10 bg-[#090C15] overflow-hidden aspect-[4/3] sm:aspect-video relative flex items-center justify-center">
          {camera?.status === 'active' && camera.stream ? (
            <video
              ref={videoRef}
              data-testid="studio-camera-preview-video"
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${camera.mirrored ? 'scale-x-[-1]' : ''}`}
            />
          ) : camera?.status === 'requesting' ? (
            <div className="flex flex-col items-center gap-2 text-slate-300 text-center px-4">
              <Loader2 className="w-7 h-7 animate-spin text-[#00D8FF]" aria-hidden="true" />
              <p className="text-sm font-semibold text-white">Ativando câmera...</p>
              <p className="text-xs text-slate-400">
                Autorize o acesso à câmera no navegador para visualizar aqui.
              </p>
            </div>
          ) : camera?.status === 'error' ? (
            <div className="flex flex-col items-center gap-2.5 text-center px-4 max-w-sm">
              <VideoOff className="w-7 h-7 text-rose-400" aria-hidden="true" />
              <p className="text-xs font-semibold text-rose-200">
                {camera.error || 'Não foi possível abrir a câmera.'}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void camera.retryCamera()}
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Tentar novamente
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2 text-center px-4">
              <CameraOff className="w-8 h-8 text-slate-500" aria-hidden="true" />
              <p className="text-sm font-semibold text-slate-200">Câmera desativada</p>
              <p className="text-xs text-slate-400 max-w-xs">
                Ative a câmera para testar o enquadramento antes de entrar ao vivo.
              </p>
            </div>
          )}
        </div>

        {/* Camera Controls Card */}
        <div className="rounded-xl border border-white/10 bg-[#090C15] p-4 space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-400">Controles da Câmera</p>
            {camera ? (
              <div className="space-y-2">
                <Button
                  type="button"
                  variant={camera.enabled ? 'destructive' : 'primary'}
                  size="sm"
                  data-testid="studio-camera-toggle-btn"
                  disabled={camera.status === 'requesting'}
                  onClick={() => void camera.toggleCamera()}
                  className="w-full justify-center"
                >
                  {camera.status === 'requesting' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Solicitando permissão...</span>
                    </>
                  ) : camera.enabled ? (
                    <>
                      <CameraOff className="w-4 h-4" aria-hidden="true" />
                      <span>Desligar Câmera</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" aria-hidden="true" />
                      <span>Ativar Câmera para Teste</span>
                    </>
                  )}
                </Button>

                <button
                  type="button"
                  data-testid="studio-camera-mirror-btn"
                  aria-pressed={camera.mirrored}
                  onClick={camera.toggleMirror}
                  className={`w-full min-h-[44px] lg:min-h-[40px] px-3 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-2 text-left cursor-pointer transition-all active:scale-[0.98] touch-manipulation ${
                    camera.mirrored
                      ? 'border-emerald-400/45 bg-emerald-500/12 text-emerald-200'
                      : 'border-white/12 bg-[#121726] text-slate-300 hover:text-white'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <FlipHorizontal2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="leading-snug">Espelhar vídeo horizontalmente</span>
                  </span>
                  <span className="font-mono text-xs shrink-0">
                    {camera.mirrored ? 'Ligado' : 'Desligado'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="studio-camera-facing-btn"
                  onClick={() =>
                    camera.setFacingModePref(
                      camera.facingMode === 'user' ? 'environment' : 'user',
                    )
                  }
                  className="w-full min-h-[44px] lg:min-h-[40px] px-3 py-2.5 rounded-xl border border-white/12 bg-[#121726] hover:border-white/25 text-xs font-semibold text-slate-200 inline-flex items-center justify-between gap-2 text-left cursor-pointer transition-all active:scale-[0.98] touch-manipulation"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <SwitchCamera className="w-3.5 h-3.5 text-[#00D8FF] shrink-0" aria-hidden="true" />
                    <span className="leading-snug">Lente preferencial</span>
                  </span>
                  <span className="font-mono text-xs text-[#00D8FF] shrink-0">
                    {camera.facingMode === 'user' ? 'Frontal' : 'Traseira'}
                  </span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Os controles da câmera estão disponíveis durante a sessão autenticada.
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-white/10 space-y-1.5 text-xs">
            <p className="font-semibold text-slate-300">Posição atual no Layout Livre</p>
            <p className="font-mono text-xs text-slate-400 tabular-nums">
              X: {cameraRect.xPct}% · Y: {cameraRect.yPct}% · {cameraRect.widthPct}% ×{' '}
              {cameraRect.heightPct}%
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              {cameraRect.visible
                ? 'Visível no palco (dentro da área livre de 90%).'
                : 'Oculta no layout atual — reative na aba Layout da Tela.'}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
