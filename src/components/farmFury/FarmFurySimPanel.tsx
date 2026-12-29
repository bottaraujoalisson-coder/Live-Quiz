import { useState } from 'react';
import {
  Camera,
  Compass,
  Crosshair,
  Flame,
  Heart,
  Music,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Share2,
  Shield,
  Snowflake,
  Sparkles,
  UserCheck,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { CommunityTowerGiftRule } from '../../game/communityTower/types';
import {
  HERO_GIFT_TIERS,
  MAX_EGGS,
  SIMULATED_FARM_VIEWERS,
  VILLAIN_GIFT_TIERS,
  type FarmCameraMode,
  type FarmGiftInput,
  type FarmGiftTier,
  type FarmHudSnapshot,
  type FarmSocialRules,
  type FarmTeam,
} from '../../game/farmFury/types';

export type FarmFuryAudioTestKind =
  | 'chicken'
  | 'footstep'
  | 'basket'
  | 'wheelbarrow'
  | 'broom'
  | 'rooster';

export interface FarmFurySimPanelProps {
  hud: FarmHudSnapshot;
  muted: boolean;
  pointerLocked: boolean;
  liveConnected: boolean;
  liveUsername: string;
  villainGiftRules: CommunityTowerGiftRule[];
  heroGiftRules: CommunityTowerGiftRule[];
  socialRules: FarmSocialRules;
  onSimulateGift: (input: FarmGiftInput, rule?: CommunityTowerGiftRule) => void;
  onSimulateComboBurst: (team: FarmTeam) => void;
  onSimulateLikes: (count: number) => void;
  onSimulateShares: (count: number) => void;
  onSimulateFollow: () => void;
  onSimulateMember: () => void;
  onChangeCameraMode: (mode: FarmCameraMode) => void;
  onTogglePointerLock: () => void;
  onRecenterCamera: () => void;
  onTestAudioSfx: (kind: FarmFuryAudioTestKind) => void;
  onTogglePause: () => void;
  onResetRound: () => void;
  onToggleMute: () => void;
}

const CAMERA_MODE_OPTIONS: ReadonlyArray<{ id: FarmCameraMode; label: string }> = [
  { id: 'free', label: 'Livre (FPS)' },
  { id: 'auto', label: 'Auto-Foco' },
];

export function FarmFurySimPanel({
  hud,
  muted,
  pointerLocked,
  liveConnected,
  liveUsername,
  villainGiftRules,
  heroGiftRules,
  socialRules,
  onSimulateGift,
  onSimulateComboBurst,
  onSimulateLikes,
  onSimulateShares,
  onSimulateFollow,
  onSimulateMember,
  onChangeCameraMode,
  onTogglePointerLock,
  onRecenterCamera,
  onTestAudioSfx,
  onTogglePause,
  onResetRound,
  onToggleMute,
}: FarmFurySimPanelProps) {
  const [selectedViewerId, setSelectedViewerId] = useState<string>('auto');
  const [viewerCursor, setViewerCursor] = useState<number>(0);

  const pickViewer = (team: FarmTeam) => {
    if (selectedViewerId !== 'auto') {
      const explicit = SIMULATED_FARM_VIEWERS.find((v) => v.viewerId === selectedViewerId);
      if (explicit) return explicit;
    }
    const teamPool = SIMULATED_FARM_VIEWERS.filter((v) => v.preferredTeam === team);
    const chosen = teamPool[viewerCursor % teamPool.length] ?? SIMULATED_FARM_VIEWERS[0];
    setViewerCursor((c) => c + 1);
    return chosen;
  };

  const triggerRuleGift = (team: FarmTeam, tierIdx: number, rule?: CommunityTowerGiftRule) => {
    const tier = (Math.min(6, Math.max(1, tierIdx + 1)) as FarmGiftTier);
    const fallbackDef =
      team === 'villain' ? VILLAIN_GIFT_TIERS[tierIdx] : HERO_GIFT_TIERS[tierIdx];
    const viewer = pickViewer(team);
    onSimulateGift(
      {
        team,
        tier,
        viewerId: viewer.viewerId,
        username: viewer.username,
        displayName: viewer.displayName,
        avatarUrl: viewer.avatarUrl,
        giftName: rule?.selectedGiftName || rule?.label || fallbackDef?.name || 'Presente',
        eggDeltaOverride: rule?.blockAmount ?? fallbackDef?.eggImpact,
        coins: rule?.minDiamonds ?? fallbackDef?.coins ?? 1,
      },
      rule,
    );
  };

  const speedLabel =
    hud.speedBoostRemainingSec > 0
      ? `1.5× (${hud.speedBoostDisplay}s)`
      : hud.slowRemainingSec > 0
        ? `0.5× (${hud.slowDisplay}s)`
        : '1.0× Normal';

  return (
    <aside
      data-testid="farm-fury-sim-panel"
      aria-label="Painel de Testes 3D Fúria na Granja"
      className="rounded-2xl border border-amber-500/30 bg-[#161D31] p-4 space-y-4 shadow-xl text-slate-100"
    >
      {/* Header & Live WebSocket Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
        <div>
          <h3 className="font-display text-sm font-black uppercase tracking-wider text-[#FFC83D] flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#FFC83D]" />
            Painel de Testes 3D & Live
          </h3>
          <p className="text-[11px] text-slate-400">
            Fúria na Granja · 6 presentes/lado (1 a 500 moedas) · 100 curtidas & 3 compartilhamentos
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${
            liveConnected
              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-300'
              : 'border-amber-400/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          {liveConnected ? `@${liveUsername}` : 'Modo Teste'}
        </div>
      </div>

      {/* Live 3D State Telemetry Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
            Ovos 3D
          </p>
          <p
            data-testid="sim-floor-egg-count"
            className="font-mono font-bold text-[#FFC83D] tabular-nums mt-0.5 text-[11px]"
          >
            {hud.visibleFloorEggs.toLocaleString('pt-BR')} / {MAX_EGGS.toLocaleString('pt-BR')}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
            Velocidade
          </p>
          <p
            data-testid="sim-player-speed"
            className={`font-mono font-bold tabular-nums mt-0.5 text-[11px] ${
              hud.speedBoostRemainingSec > 0
                ? 'text-[#2DE08A]'
                : hud.slowRemainingSec > 0
                  ? 'text-[#38B6FF]'
                  : 'text-white'
            }`}
          >
            {speedLabel}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
            Galinhas
          </p>
          <p
            data-testid="sim-active-chicken-count"
            className="font-mono font-bold text-[#FF8FA3] tabular-nums mt-0.5 text-[11px]"
          >
            {hud.activeChickenCount > 0
              ? `${hud.activeChickenCount} botando`
              : `${hud.shelteredChickenCount} nos ninhos`}
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2">
          <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
            Fazendeiros
          </p>
          <p
            data-testid="sim-active-farmer-count"
            className="font-mono font-bold text-[#2DE08A] tabular-nums mt-0.5 text-[11px]"
          >
            {hud.activeFarmerCount} ativos · -{hud.basketCollectedEggs}
          </p>
        </div>
      </div>

      {/* Social Interactions: 100 Curtidas (-50% vel / +5 ovos) & 3 Compartilhamentos (+50% vel / -5 ovos) */}
      <div className="space-y-2 rounded-xl border border-white/10 bg-[#090C15]/70 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-black uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#FFC83D]" />
            Interações Sociais da Live
          </span>
          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
            Curtidas: {hud.likesAccumulator}/{socialRules.likesThreshold} · Shares:{' '}
            {hud.sharesAccumulator}/{socialRules.shareThreshold}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <button
            type="button"
            data-testid="sim-likes-100"
            onClick={() => onSimulateLikes(socialRules.likesThreshold)}
            className="min-h-[44px] sm:min-h-[34px] rounded-xl border border-[#FF3B5C]/50 bg-[#2A0B15] hover:bg-[#3D1020] px-2.5 py-1.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-white">
              <Heart className="w-3.5 h-3.5 text-[#FF3B5C] shrink-0" />
              +{socialRules.likesThreshold} Curtidas
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-black text-[#38B6FF] shrink-0">
              <Snowflake className="w-3 h-3" />
              -50% · +{socialRules.likesEggs} ovos
            </span>
          </button>

          <button
            type="button"
            data-testid="sim-shares-3"
            onClick={() => onSimulateShares(socialRules.shareThreshold)}
            className="min-h-[44px] sm:min-h-[34px] rounded-xl border border-[#2DE08A]/50 bg-[#07261C] hover:bg-[#0C3B2B] px-2.5 py-1.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black text-white whitespace-nowrap">
              <Share2 className="w-3.5 h-3.5 text-[#2DE08A] shrink-0" />
              +{socialRules.shareThreshold} Compart.
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono font-black text-[#7CF3B8] shrink-0 whitespace-nowrap">
              <Zap className="w-3 h-3" />
              +50% · -{socialRules.shareEggs} ovos
            </span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          <button
            type="button"
            data-testid="sim-shares-1"
            onClick={() => onSimulateShares(1)}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] px-2 text-[10px] font-bold text-emerald-200 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Share2 className="w-3 h-3 shrink-0" />
            +1 Compartilhar
          </button>
          <button
            type="button"
            data-testid="sim-follow"
            onClick={onSimulateFollow}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] px-2 text-[10px] font-bold text-amber-200 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <UserPlus className="w-3 h-3 shrink-0" />
            Novo Seguidor
          </button>
          <button
            type="button"
            data-testid="sim-member"
            onClick={onSimulateMember}
            className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.09] px-2 text-[10px] font-bold text-sky-200 inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Users className="w-3 h-3 shrink-0" />
            Entrou na Live
          </button>
        </div>
      </div>

      {/* Donor Profile Selector */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-[#FFC83D]" />
            Espectador Simulado
          </span>
          <button
            type="button"
            onClick={() => setSelectedViewerId('auto')}
            className={`min-h-[44px] sm:min-h-[34px] text-[10px] font-bold px-2.5 py-1 rounded-md cursor-pointer transition-colors ${
              selectedViewerId === 'auto'
                ? 'bg-[#FFC83D] text-[#0B1633]'
                : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Alternar Auto
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {SIMULATED_FARM_VIEWERS.map((viewer) => {
            const active = selectedViewerId === viewer.viewerId;
            return (
              <button
                key={viewer.viewerId}
                type="button"
                onClick={() => setSelectedViewerId(viewer.viewerId)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 rounded-xl border p-1.5 transition-all cursor-pointer ${
                  active
                    ? 'border-[#FFC83D] bg-[#FFC83D]/15'
                    : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
                }`}
              >
                <img
                  src={viewer.avatarUrl}
                  alt={viewer.username}
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-full object-cover border border-white/40"
                />
                <span className="text-[9.5px] font-bold text-slate-200 truncate w-full text-center">
                  @{viewer.username}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Symmetric 5-Tier Gift Triggers (Exact Torre da Comunidade parity): Vilões (+) vs. Heróis (-) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* Villain Gifts (+) */}
        <div className="rounded-xl border border-[#FF3B5C]/40 bg-rose-950/20 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-[#FF8FA3] flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#FF3B5C]" />
              Vilões (+ Ovos)
            </span>
            <button
              type="button"
              data-testid="sim-villain-combo-burst"
              onClick={() => onSimulateComboBurst('villain')}
              className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 px-2.5 py-1 text-[10px] font-black text-rose-200 cursor-pointer inline-flex items-center gap-1"
            >
              <Zap className="w-3 h-3" />
              Combo x3
            </button>
          </div>
          <div className="space-y-1.5">
            {VILLAIN_GIFT_TIERS.map((tier, idx) => {
              const rule = villainGiftRules[idx];
              const giftName = rule?.selectedGiftName || rule?.label || tier.name;
              const eggs = rule?.blockAmount ?? tier.eggImpact;
              const coins = rule?.minDiamonds ?? tier.coins;
              return (
                <button
                  key={tier.id}
                  type="button"
                  data-testid={`sim-${tier.id}`}
                  onClick={() => triggerRuleGift('villain', idx, rule)}
                  className="w-full min-h-[44px] sm:min-h-[34px] rounded-xl border border-rose-400/30 bg-[#230B11] hover:bg-[#351019] px-2.5 py-1.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white truncate">
                      T{tier.tier} · {giftName}
                    </p>
                    <p className="text-[10px] text-rose-200/80 truncate">{tier.actionTitle}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-black text-[#FF8FA3] tabular-nums">
                      +{eggs.toLocaleString('pt-BR')}
                    </p>
                    <p className="font-mono text-[9px] font-bold text-[#FFC83D] tabular-nums">
                      {coins} {coins === 1 ? 'moeda' : 'moedas'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hero Gifts (-) */}
        <div className="rounded-xl border border-[#2DE08A]/40 bg-emerald-950/20 p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-[#7CF3B8] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#2DE08A]" />
              Heróis (- Ovos)
            </span>
            <button
              type="button"
              data-testid="sim-hero-combo-burst"
              onClick={() => onSimulateComboBurst('hero')}
              className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 px-2.5 py-1 text-[10px] font-black text-emerald-200 cursor-pointer inline-flex items-center gap-1"
            >
              <Zap className="w-3 h-3" />
              Combo x3
            </button>
          </div>
          <div className="space-y-1.5">
            {HERO_GIFT_TIERS.map((tier, idx) => {
              const rule = heroGiftRules[idx];
              const giftName = rule?.selectedGiftName || rule?.label || tier.name;
              const eggs = rule?.blockAmount ?? tier.eggImpact;
              const coins = rule?.minDiamonds ?? tier.coins;
              return (
                <button
                  key={tier.id}
                  type="button"
                  data-testid={`sim-${tier.id}`}
                  onClick={() => triggerRuleGift('hero', idx, rule)}
                  className="w-full min-h-[44px] sm:min-h-[34px] rounded-xl border border-emerald-400/30 bg-[#08221A] hover:bg-[#0D3528] px-2.5 py-1.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white truncate">
                      T{tier.tier} · {giftName}
                    </p>
                    <p className="text-[10px] text-emerald-200/80 truncate">{tier.actionTitle}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-xs font-black text-[#7CF3B8] tabular-nums">
                      -{eggs.toLocaleString('pt-BR')}
                    </p>
                    <p className="font-mono text-[9px] font-bold text-[#FFC83D] tabular-nums">
                      {coins} {coins === 1 ? 'moeda' : 'moedas'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Free First-Person Movement & PointerLock Camera Controls */}
      <div className="space-y-2 pt-1 border-t border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-[#FFC83D]" />
            Movimentação 3D Primeira Pessoa
          </span>
          <button
            type="button"
            onClick={onRecenterCamera}
            className="min-h-[44px] sm:min-h-[34px] text-[10px] font-bold px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-amber-200 inline-flex items-center gap-1 cursor-pointer"
          >
            <Compass className="w-3 h-3" />
            Resetar (R)
          </button>
        </div>
        <div className="grid grid-cols-2 [@media(pointer:fine)]:sm:grid-cols-3 gap-1.5">
          {CAMERA_MODE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChangeCameraMode(opt.id)}
              className={`min-h-[44px] sm:min-h-[34px] rounded-lg px-2 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                hud.cameraMode === opt.id
                  ? 'bg-[#FFC83D] text-[#0B1633]'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={onTogglePointerLock}
            className={`hidden [@media(pointer:fine)]:inline-flex min-h-[44px] sm:min-h-[34px] rounded-lg px-2 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap items-center justify-center gap-1 ${
              pointerLocked
                ? 'bg-[#2DE08A] text-[#0B1633]'
                : 'bg-white/5 text-amber-200 hover:bg-white/10'
            }`}
          >
            <Crosshair className="w-3 h-3" />
            {pointerLocked ? 'Mouse Travado' : 'Travar Mouse'}
          </button>
        </div>
        <p className="text-[10px] text-slate-400">
          Use <strong>WASD / Setas</strong> ou o <strong>Joystick Virtual</strong> para andar com a{' '}
          <strong>Cesta de Coleta</strong> e recolher ovos um a um por todo o celeiro.
        </p>
      </div>

      {/* Authentic Henhouse Audio Test Row */}
      <div className="space-y-1.5 pt-1 border-t border-white/10">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
          <Music className="w-3.5 h-3.5 text-[#FFC83D]" />
          Áudio Ambiente do Galinheiro
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onTestAudioSfx('chicken')}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 px-2 text-[10.5px] font-bold text-rose-200 cursor-pointer"
          >
            Cacarejos
          </button>
          <button
            type="button"
            onClick={() => onTestAudioSfx('footstep')}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 px-2 text-[10.5px] font-bold text-amber-200 cursor-pointer"
          >
            Passos
          </button>
          <button
            type="button"
            onClick={() => onTestAudioSfx('basket')}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 px-2 text-[10.5px] font-bold text-emerald-200 cursor-pointer"
          >
            Ovo na Cesta
          </button>
          <button
            type="button"
            onClick={() => onTestAudioSfx('wheelbarrow')}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 px-2 text-[10.5px] font-bold text-emerald-200 cursor-pointer"
          >
            Carrinho
          </button>
          <button
            type="button"
            onClick={() => onTestAudioSfx('broom')}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 px-2 text-[10.5px] font-bold text-emerald-200 cursor-pointer"
          >
            Vassoura
          </button>
          <button
            type="button"
            onClick={() => onTestAudioSfx('rooster')}
            className="min-h-[44px] sm:min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 px-2 text-[10.5px] font-bold text-amber-300 cursor-pointer"
          >
            Galo
          </button>
        </div>
      </div>

      {/* Match Controls */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
        <button
          type="button"
          onClick={onTogglePause}
          className="min-h-[44px] sm:min-h-[34px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-2 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {hud.phase === 'paused' ? (
            <Play className="w-3.5 h-3.5" />
          ) : (
            <Pause className="w-3.5 h-3.5" />
          )}
          {hud.phase === 'paused' ? 'Retomar' : 'Pausar'}
        </button>
        <button
          type="button"
          data-testid="sim-reset-round"
          onClick={onResetRound}
          className="min-h-[44px] sm:min-h-[34px] rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-2 text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reiniciar
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[34px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-2 text-xs font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
        >
          {muted ? (
            <VolumeX className="w-3.5 h-3.5 text-rose-300" />
          ) : (
            <Volume2 className="w-3.5 h-3.5 text-emerald-300" />
          )}
          {muted ? 'Mudo' : 'Áudio'}
        </button>
      </div>
    </aside>
  );
}
