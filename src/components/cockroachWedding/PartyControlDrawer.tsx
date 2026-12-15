import React, { useMemo, useRef } from 'react';
import {
  AlertCircle,
  Camera,
  Crown,
  Disc3,
  EyeOff,
  Flame,
  Gauge,
  Gift,
  Heart,
  MessageCircle,
  Mic,
  Monitor,
  Music,
  Play,
  Radio,
  Shirt,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PARTY_CONFIG } from '../../game/cockroachWedding/partyConfig';
import type {
  ActiveCameraShot,
  CameraMode,
  ExternalBeatSourceMode,
  MusicMood,
  PartySettings,
  PerformanceTelemetry,
} from '../../game/cockroachWedding/types';

interface PartyControlDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  settings: PartySettings;
  onChangeSettings: (patch: Partial<PartySettings>) => void;
  onToggleCleanLiveMode: () => void;
  onExitCleanLiveAndOpen: () => void;
  activeShot: ActiveCameraShot;
  guestCount: number;
  telemetry: PerformanceTelemetry | null;
  customTrackName: string | null;
  externalMode: ExternalBeatSourceMode;
  externalAudioError: string | null;
  onDismissExternalError: () => void;
  onStartTabBeat: () => void;
  onStartMicBeat: () => void;
  onStopExternalBeat: () => void;
  bassBarRef: React.RefObject<HTMLDivElement | null>;
  onLoadCrowdPreset: (count: 50 | 150 | 300 | 500) => void;
  onSimulateSmallGift: () => void;
  onSimulateMediumGift: () => void;
  onSimulateLargeGift: () => void;
  onSimulateOutfitSwap: () => void;
  onSimulateLikes: () => void;
  onSimulateFunnyComment: () => void;
  onTriggerConfetti: () => void;
  onTriggerBouquet: () => void;
  onTriggerVipCelebration: () => void;
  onTriggerHoraCasorio: () => void;
  onClearFloor: () => void;
  onUploadAudioFile: (file: File) => void;
  onClearCustomAudio: () => void;
  isFullscreen: boolean;
  isAdmin?: boolean;
}

const CAMERA_OPTIONS: { id: CameraMode; label: string }[] = [
  { id: 'auto', label: 'Automática' },
  { id: 'orbit', label: 'Geral' },
  { id: 'crowd', label: 'Multidão' },
  { id: 'band', label: 'Banda' },
  { id: 'couple', label: 'Noivos' },
  { id: 'focus', label: 'Destaque' },
];

const MUSIC_MOOD_OPTIONS: { id: MusicMood; label: string }[] = [
  { id: 'forro', label: 'Forró 128' },
  { id: 'axe', label: 'Axé / Pagode' },
  { id: 'pop', label: 'Pop Balada' },
  { id: 'valsa', label: 'Valsa Suave' },
  { id: 'custom', label: 'MP3 / WAV' },
];

const SHOT_LABELS: Record<ActiveCameraShot, string> = {
  orbit: 'Geral (Roda)',
  crowd: 'Travelling Multidão',
  band: 'Palco / Banda',
  couple: 'Close Noivos',
  focus: 'Destaque VIP/Novo',
  vip_event: 'Destaque VIP',
};

const QUALITY_LABELS: Record<PerformanceTelemetry['qualityTier'], string> = {
  high: 'Alta',
  medium: 'Média',
  low: 'Leve',
};

const CROWD_PRESETS: readonly (50 | 150 | 300 | 500)[] = [50, 150, 300, 500];

export const PartyControlDrawer: React.FC<PartyControlDrawerProps> = ({
  open,
  onToggleOpen,
  settings,
  onChangeSettings,
  onToggleCleanLiveMode,
  onExitCleanLiveAndOpen,
  activeShot,
  guestCount,
  telemetry,
  customTrackName,
  externalMode,
  externalAudioError,
  onDismissExternalError,
  onStartTabBeat,
  onStartMicBeat,
  onStopExternalBeat,
  bassBarRef,
  onLoadCrowdPreset,
  onSimulateSmallGift,
  onSimulateMediumGift,
  onSimulateLargeGift,
  onSimulateOutfitSwap,
  onSimulateLikes,
  onSimulateFunnyComment,
  onTriggerConfetti,
  onTriggerBouquet,
  onTriggerVipCelebration,
  onTriggerHoraCasorio,
  onClearFloor,
  onUploadAudioFile,
  onClearCustomAudio,
  isFullscreen,
  isAdmin = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isMobileDevice = useMemo(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
    const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const coarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    return uaMobile || coarsePointer;
  }, []);

  // Clean Live Mode keeps the 9:16 screen spotless while offering a nearly invisible top-left touch hotspot
  if (settings.cleanLiveMode && !open) {
    return (
      <button
        type="button"
        onClick={onExitCleanLiveAndOpen}
        title="Toque aqui ou pressione H / Esc para abrir o painel"
        aria-label="Sair do Modo Live Limpo e abrir painel"
        className={`absolute left-2.5 z-50 flex items-center justify-center w-9 h-9 rounded-lg text-amber-200 opacity-15 hover:opacity-85 active:opacity-100 transition-opacity cursor-pointer ${
          isFullscreen ? 'top-10 sm:top-11' : 'top-2.5'
        }`}
        style={{
          backgroundColor: 'rgba(18, 12, 10, 0.55)',
          border: '1px solid rgba(251, 191, 36, 0.35)',
        }}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
      </button>
    );
  }

  return (
    <>
      {/* Discreet Top-Left Toggle Button + Mute Button */}
      <div
        className={`absolute left-3 z-50 flex items-center gap-1.5 ${
          isFullscreen ? 'top-10 sm:top-11' : 'top-3'
        }`}
      >
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={open}
          title="Abrir/ocultar controles e simulador (Tecla H)"
          aria-label="Abrir painel de controles e simulador"
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-amber-100 transition-transform active:scale-95 cursor-pointer shadow-[0_4px_14px_rgba(0,0,0,0.5)]"
          style={{
            backgroundColor: open
              ? 'rgba(217, 119, 6, 0.94)'
              : 'rgba(32, 23, 17, 0.84)',
            border: '1px solid rgba(216, 196, 135, 0.65)',
          }}
        >
          {open ? (
            <X className="w-3.5 h-3.5 text-slate-950" />
          ) : (
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#D8C487]" />
          )}
          <span className={open ? 'text-slate-950 font-black' : ''}>
            {open ? 'Fechar' : 'Painel'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onChangeSettings({ musicEnabled: !settings.musicEnabled })}
          title={settings.musicEnabled ? 'Silenciar música' : 'Ativar música da banda'}
          aria-label="Alternar música da banda"
          className="flex items-center justify-center w-7 h-7 rounded-lg text-amber-200 transition-transform active:scale-95 cursor-pointer shadow-[0_4px_14px_rgba(0,0,0,0.5)]"
          style={{
            backgroundColor: 'rgba(32, 23, 17, 0.84)',
            border: '1px solid rgba(216, 196, 135, 0.5)',
          }}
        >
          {settings.musicEnabled ? (
            <Volume2 className="w-3.5 h-3.5 text-[#D8C487]" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>
      </div>

      {/* Collapsible Simulator & Settings Panel */}
      {open && (
        <aside
          aria-label="Painel de Controles da Festa das Baratas"
          className={`absolute left-3 right-3 sm:right-auto sm:w-[332px] z-50 max-h-[82%] overflow-y-auto rounded-2xl p-3.5 text-xs text-amber-50 shadow-[0_16px_42px_rgba(0,0,0,0.85)] ${
            isFullscreen ? 'top-[82px] sm:top-[86px]' : 'top-[52px]'
          }`}
          style={{
            backgroundColor: 'rgba(22, 15, 13, 0.96)',
            border: '1.5px solid rgba(216, 196, 135, 0.6)',
          }}
        >
          <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-amber-500/20">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-[#DBC095]">
                {isAdmin ? 'Simulador & Controles' : 'Controles da Live'}
              </h3>
              <p className="text-[10px] text-amber-100/70">
                Tecla <kbd className="px-1 py-0.5 rounded bg-amber-950 border border-amber-500/40 font-mono">H</kbd> • {guestCount} na roda
              </p>
            </div>
            <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200 border border-amber-400/35">
              {SHOT_LABELS[activeShot]}
            </span>
          </div>

          {isAdmin && (
            <>
              {/* 0. Benchmark de Multidão (50 / 150 / 300 / 500) + Live Performance Readout */}
          <div className="space-y-1.5 mb-3 rounded-xl bg-black/35 border border-amber-400/25 p-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#DBC095]">
                <Users className="w-3 h-3" />
                <span>Teste de Multidão</span>
              </span>
              {telemetry && (
                <span className="flex items-center gap-1 text-[10px] font-mono font-bold text-emerald-300">
                  <Gauge className="w-3 h-3" />
                  {telemetry.fps} FPS • {QUALITY_LABELS[telemetry.qualityTier]}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {CROWD_PRESETS.map((count) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => onLoadCrowdPreset(count)}
                  className={`rounded-lg py-1.5 text-[11px] font-extrabold border cursor-pointer transition-colors ${
                    guestCount === count
                      ? 'bg-amber-400 text-slate-950 border-amber-200'
                      : 'bg-white/8 hover:bg-white/15 text-amber-100 border-white/15'
                  }`}
                >
                  {count}
                </button>
              ))}
            </div>
            {telemetry && (
              <div className="flex items-center justify-between text-[9.5px] font-mono text-amber-100/70 pt-0.5">
                <span>Visíveis: {telemetry.visibleGuests}/{telemetry.totalGuests}</span>
                <span>Draw calls: {telemetry.drawCalls}</span>
                <span>DPR: {telemetry.pixelRatio.toFixed(1)}x</span>
              </div>
            )}
          </div>

          {/* 1. Simulator Buttons (Tiered Gifts, Comments, Likes, Outfit Swap, Auto-Demo) */}
          <div className="space-y-1.5 mb-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#DBC095]/90">
              Simular Interações ao Vivo
            </p>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={onSimulateSmallGift}
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 px-1.5 py-1.5 text-[10px] font-bold text-amber-100 cursor-pointer"
              >
                <Gift className="w-3.5 h-3.5 text-amber-300" />
                <span>Pequeno</span>
              </button>
              <button
                type="button"
                onClick={onSimulateMediumGift}
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-yellow-500/25 hover:bg-yellow-500/35 border border-yellow-300/60 px-1.5 py-1.5 text-[10px] font-extrabold text-yellow-100 cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5 text-yellow-300" />
                <span>Médio VIP</span>
              </button>
              <button
                type="button"
                onClick={onSimulateLargeGift}
                className="flex flex-col items-center justify-center gap-0.5 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-300/65 px-1.5 py-1.5 text-[10px] font-extrabold text-rose-100 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-rose-200" />
                <span>Grande 💍</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onSimulateFunnyComment}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 px-2 py-1.5 text-[10.5px] font-bold text-white cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                <span>+ Comentário</span>
              </button>
              <button
                type="button"
                onClick={onSimulateOutfitSwap}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 px-2 py-1.5 text-[10.5px] font-bold text-fuchsia-100 cursor-pointer"
              >
                <Shirt className="w-3.5 h-3.5 text-fuchsia-300 shrink-0" />
                <span>Trocar Roupa</span>
              </button>
            </div>

            <div className="grid grid-cols-[1fr_auto] gap-1.5">
              <button
                type="button"
                onClick={onSimulateLikes}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-pink-500/20 hover:bg-pink-500/30 border border-pink-400/45 px-2 py-1.5 text-[10.5px] font-bold text-pink-100 cursor-pointer"
              >
                <Heart className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                <span>+25 Curtidas (Energia)</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeSettings({ autoDemo: !settings.autoDemo })}
                className={`flex items-center justify-center gap-1 rounded-xl border px-2.5 py-1.5 text-[10px] font-bold cursor-pointer ${
                  settings.autoDemo
                    ? 'bg-emerald-600/30 border-emerald-400/60 text-emerald-100'
                    : 'bg-slate-800/70 border-slate-600/50 text-slate-300'
                }`}
              >
                <Play className="w-3 h-3" />
                <span>{settings.autoDemo ? 'Demo: ON' : 'Demo: OFF'}</span>
              </button>
            </div>
          </div>
            </>
          )}

          {/* 1b. Special Peak Events */}
          <div className="space-y-1.5 mb-3 pt-2.5 border-t border-amber-500/15">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#DBC095]/90">
              Eventos Especiais de Pico
            </p>
            <button
              type="button"
              onClick={onTriggerHoraCasorio}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500/35 via-rose-500/35 to-amber-500/35 hover:brightness-115 border border-yellow-300/70 px-2.5 py-2 text-[11px] font-black text-yellow-50 cursor-pointer"
            >
              <span>💍 Hora do Casório (Show 10s + Beijo + Fogos)</span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onTriggerBouquet}
                className="flex items-center justify-center gap-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/45 px-2 py-1.5 text-[10.5px] font-extrabold text-rose-100 cursor-pointer"
              >
                <span>💐 Hora do Buquê</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeSettings({ baladaMode: !settings.baladaMode })}
                className={`flex items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-[10.5px] font-extrabold cursor-pointer ${
                  settings.baladaMode
                    ? 'bg-fuchsia-600/45 border-cyan-300 text-white shadow-[0_0_12px_rgba(236,72,153,0.45)]'
                    : 'bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border-fuchsia-400/45 text-fuchsia-100'
                }`}
              >
                <Disc3 className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                <span>{settings.baladaMode ? 'Balada: ON' : 'Modo Balada'}</span>
              </button>
              <button
                type="button"
                onClick={onTriggerVipCelebration}
                className="flex items-center justify-center gap-1 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-300/60 px-2 py-1.5 text-[10.5px] font-extrabold text-amber-100 cursor-pointer"
              >
                <Flame className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>Destaque VIP</span>
              </button>
              <button
                type="button"
                onClick={onTriggerConfetti}
                className="flex items-center justify-center gap-1 rounded-xl bg-pink-500/20 hover:bg-pink-500/30 border border-pink-400/40 px-2 py-1.5 text-[10.5px] font-bold text-pink-100 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-pink-300 shrink-0" />
                <span>Chuva Confete</span>
              </button>
            </div>
          </div>

          {/* 2. Camera Director */}
          <div className="space-y-1.5 mb-3 pt-2.5 border-t border-amber-500/15">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#DBC095]/90">
              <Camera className="w-3 h-3" />
              <span>Câmera de Cinema</span>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {CAMERA_OPTIONS.map((opt) => {
                const active = settings.cameraMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onChangeSettings({ cameraMode: opt.id })}
                    className={`rounded-lg px-2 py-1.5 text-[10px] font-bold border cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : 'bg-white/5 text-amber-100/85 border-white/15 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Rules & Customization */}
          <div className="space-y-2 mb-3 pt-2.5 border-t border-amber-500/15">
            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[11px] text-amber-100/90">
                Comentário também entra na roda
              </span>
              <input
                type="checkbox"
                checked={settings.allowCommentJoin}
                onChange={(e) =>
                  onChangeSettings({ allowCommentJoin: e.target.checked })
                }
                className="accent-amber-400 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between gap-2 cursor-pointer">
              <span className="text-[11px] text-amber-100/90">
                Mostrar contador na tela
              </span>
              <input
                type="checkbox"
                checked={settings.showGuestCounter}
                onChange={(e) =>
                  onChangeSettings({ showGuestCounter: e.target.checked })
                }
                className="accent-amber-400 w-4 h-4"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[10px] text-amber-200/80 mb-0.5">
                  Mínimo VIP (moedas)
                </span>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={settings.vipThreshold}
                  onChange={(e) =>
                    onChangeSettings({
                      vipThreshold: Math.max(1, Number(e.target.value) || 50),
                    })
                  }
                  className="w-full rounded-lg bg-black/50 border border-amber-500/35 px-2 py-1 text-xs font-bold text-white"
                />
              </label>

              <label className="block">
                <span className="block text-[10px] text-amber-200/80 mb-0.5">
                  Máx. baratas (até {PARTY_CONFIG.MAX_GUESTS_HARD_CAP})
                </span>
                <input
                  type="number"
                  min={10}
                  max={PARTY_CONFIG.MAX_GUESTS_HARD_CAP}
                  value={settings.maxGuests}
                  onChange={(e) =>
                    onChangeSettings({
                      maxGuests: Math.max(
                        10,
                        Math.min(
                          PARTY_CONFIG.MAX_GUESTS_HARD_CAP,
                          Number(e.target.value) || PARTY_CONFIG.DEFAULT_MAX_GUESTS,
                        ),
                      ),
                    })
                  }
                  className="w-full rounded-lg bg-black/50 border border-amber-500/35 px-2 py-1 text-xs font-bold text-white"
                />
              </label>
            </div>

            <label className="block">
              <span className="block text-[10px] text-amber-200/80 mb-0.5">
                Texto da Placa 3D
              </span>
              <input
                type="text"
                maxLength={32}
                value={settings.signTitle}
                onChange={(e) => onChangeSettings({ signTitle: e.target.value })}
                className="w-full rounded-lg bg-black/50 border border-amber-500/35 px-2 py-1 text-xs font-bold text-white"
              />
            </label>

            <label className="block">
              <span className="block text-[10px] text-amber-200/80 mb-0.5">
                Texto do CTA (rodapé)
              </span>
              <input
                type="text"
                maxLength={60}
                value={settings.ctaText}
                onChange={(e) => onChangeSettings({ ctaText: e.target.value })}
                className="w-full rounded-lg bg-black/50 border border-amber-500/35 px-2 py-1 text-xs font-bold text-white"
              />
            </label>
          </div>

          {/* 4. Audio, Brazilian Party Styles & External Beat Detector */}
          <div className="space-y-2 mb-3 pt-2.5 border-t border-amber-500/15">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#DBC095]/90">
                <Music className="w-3 h-3" />
                <span>Áudio 128 BPM & Batida</span>
              </span>
              <button
                type="button"
                onClick={() => onChangeSettings({ musicEnabled: !settings.musicEnabled })}
                className="text-[10px] font-bold text-amber-300 underline cursor-pointer"
              >
                {settings.musicEnabled ? 'Pausar Música' : 'Tocar Música'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {MUSIC_MOOD_OPTIONS.map((opt) => {
                const active = settings.musicMood === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (opt.id === 'custom') {
                        onChangeSettings({ musicMood: 'custom' });
                        if (!customTrackName) {
                          fileInputRef.current?.click();
                        }
                      } else {
                        if (customTrackName) onClearCustomAudio();
                        onChangeSettings({ musicMood: opt.id });
                      }
                    }}
                    className={`rounded-lg px-1.5 py-1.5 text-[10px] font-bold border cursor-pointer ${
                      active
                        ? 'bg-amber-400 text-slate-950 border-amber-200'
                        : 'bg-white/5 text-amber-100/85 border-white/15 hover:bg-white/10'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="block text-[10px] text-amber-200/75">
                  Música ({Math.round(settings.musicVolume * 100)}%)
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.musicVolume}
                  onChange={(e) =>
                    onChangeSettings({ musicVolume: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>

              <label className="block">
                <span className="block text-[10px] text-amber-200/75">
                  Efeitos ({Math.round(settings.sfxVolume * 100)}%)
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.sfxVolume}
                  onChange={(e) =>
                    onChangeSettings({ sfxVolume: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".mp3,.wav,audio/mpeg,audio/wav,audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadAudioFile(file);
                e.target.value = '';
              }}
            />

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/45 px-2.5 py-2 text-[10.5px] font-bold text-amber-100 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span className="truncate">
                    {customTrackName ? customTrackName : 'Carregar Música (MP3/WAV)'}
                  </span>
                </button>
                {customTrackName && (
                  <button
                    type="button"
                    onClick={onClearCustomAudio}
                    title="Voltar para trilha da banda"
                    className="rounded-xl bg-red-500/20 border border-red-400/40 px-2 py-2 text-[10px] font-bold text-red-200 cursor-pointer"
                  >
                    Banda
                  </button>
                )}
              </div>

              <label className="block pt-1">
                <div className="flex items-center justify-between text-[10px] text-amber-200/80 mb-0.5">
                  <span>Sensibilidade da Batida</span>
                  <span className="font-mono font-bold text-amber-300">
                    {settings.beatSensitivity.toFixed(1)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.5}
                  step={0.1}
                  value={settings.beatSensitivity}
                  onChange={(e) =>
                    onChangeSettings({ beatSensitivity: Number(e.target.value) })
                  }
                  className="w-full accent-amber-400"
                />
              </label>

              {/* External Rhythm Capture */}
              <div className="rounded-xl bg-black/35 border border-cyan-400/25 p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-cyan-200/90">
                    <Radio className="w-3 h-3 text-cyan-300" />
                    <span>Seguir Ritmo Externo</span>
                  </span>
                  {externalMode !== 'none' && (
                    <span className="rounded bg-emerald-500/25 border border-emerald-400/50 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-200">
                      {externalMode === 'tab' ? 'Aba / PC' : 'Microfone'}
                    </span>
                  )}
                </div>

                {externalMode === 'none' ? (
                  isMobileDevice ? (
                    <button
                      type="button"
                      onClick={onStartMicBeat}
                      className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 px-2.5 py-2 text-[10.5px] font-extrabold text-cyan-100 cursor-pointer"
                    >
                      <Mic className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                      <span>Ouvir Ritmo (Microfone)</span>
                    </button>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={onStartTabBeat}
                        className="flex items-center justify-center gap-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 px-2 py-1.5 text-[10px] font-bold text-cyan-100 cursor-pointer"
                      >
                        <Monitor className="w-3 h-3 text-cyan-300 shrink-0" />
                        <span>Áudio da Aba / PC</span>
                      </button>
                      <button
                        type="button"
                        onClick={onStartMicBeat}
                        className="flex items-center justify-center gap-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 px-2 py-1.5 text-[10px] font-bold text-emerald-100 cursor-pointer"
                      >
                        <Mic className="w-3 h-3 text-emerald-300 shrink-0" />
                        <span>Microfone</span>
                      </button>
                    </div>
                  )
                ) : (
                  <button
                    type="button"
                    onClick={onStopExternalBeat}
                    className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600/45 border border-rose-400/60 px-2.5 py-1.5 text-[10.5px] font-extrabold text-rose-100 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current shrink-0" />
                    <span>Parar Escuta Externa</span>
                  </button>
                )}

                <p className="text-[9.5px] leading-snug text-amber-100/65">
                  Captura só os graves (40–180Hz) sem retorno de som, sem eco.
                </p>

                {externalAudioError && (
                  <div className="flex items-start gap-1.5 rounded-lg bg-rose-950/80 border border-rose-400/50 px-2 py-1.5 text-[10px] text-rose-100 leading-snug">
                    <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0 mt-0.5" />
                    <span className="flex-1">{externalAudioError}</span>
                    <button
                      type="button"
                      onClick={onDismissExternalError}
                      aria-label="Fechar aviso"
                      className="text-rose-200 hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* Real-time VU / bass energy bar */}
              <div className="space-y-0.5">
                <div className="flex items-center justify-between text-[9.5px] text-amber-200/70">
                  <span>Medidor de Graves (VU)</span>
                  <span>{externalMode !== 'none' ? 'Externo' : 'Interno'}</span>
                </div>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    ref={bassBarRef}
                    className="h-full rounded-full bg-gradient-to-r from-amber-400 via-pink-400 to-cyan-300 transition-[width] duration-75"
                    style={{ width: '10%' }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 5. Clean Live Mode & Clear Dance Floor */}
          <div className="space-y-1.5 pt-2 border-t border-amber-500/15">
            <button
              type="button"
              onClick={onToggleCleanLiveMode}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
              <span>Modo Live Limpo (Toque canto sup. esq. ou H)</span>
            </button>

            <button
              type="button"
              onClick={onClearFloor}
              className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-red-600/20 hover:bg-red-600/35 border border-red-400/45 px-2.5 py-1.5 text-[11px] font-bold text-red-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpar Pista</span>
            </button>
          </div>
        </aside>
      )}
    </>
  );
};
