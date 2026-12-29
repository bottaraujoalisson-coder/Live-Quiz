import { useEffect, useRef } from 'react';
import confetti from 'canvas-confetti';
import { motion } from 'framer-motion';
import { Gift, Heart } from 'lucide-react';
import { resolveParticipantDisplayName } from '../../game/battleTikTok/engine';
import {
  isDuelGoalGradientZone,
  type ArenaLeaderSide,
  type DeltaImpactTier,
  type GiftFeedbackTier,
  type TimerTensionTier,
} from '../../game/battleTikTok/reactiveHud';
import type {
  BattleTikTokArenaDuel,
  BattleTikTokChampionFrameKind,
} from '../../game/battleTikTok/types';
import {
  ArenaCrownBadge,
  CountUpScore,
  HudCoinEmblem,
  HudHeartEmblem,
  ParticipantAvatar,
  WinnerFramedAvatar,
  formatScorePtBr,
  isGrandChampionFrame,
} from './BattleTikTokHudIcons';
import {
  getBattleArenaDuelGridColumns,
  getBattleArenaSubRowFractions,
} from '../../utils/gameCameraPresets';
import { BattleTikTokVsEmblem } from './BattleTikTokVsEmblem';

export interface FloatingDeltaItem {
  id: number;
  amount: number;
  tier: DeltaImpactTier;
}

const CLASH_SPARK_VECTORS = [
  { cx: '-11px', cy: '-10px', delay: '0s' },
  { cx: '11px', cy: '-9px', delay: '0.18s' },
  { cx: '-9px', cy: '9px', delay: '0.36s' },
  { cx: '10px', cy: '10px', delay: '0.52s' },
];

const MEGA_BURST_VECTORS = [
  { bx: '-24px', by: '-18px', size: 'w-1.5 h-1.5' },
  { bx: '24px', by: '-18px', size: 'w-1.5 h-1.5' },
  { bx: '-28px', by: '4px', size: 'w-1 h-1' },
  { bx: '28px', by: '4px', size: 'w-1 h-1' },
  { bx: '-14px', by: '-28px', size: 'w-1.5 h-1.5' },
  { bx: '14px', by: '-28px', size: 'w-1.5 h-1.5' },
  { bx: '-16px', by: '18px', size: 'w-1 h-1' },
  { bx: '16px', by: '18px', size: 'w-1 h-1' },
];

const EMBER_PARTICLES = [
  { left: '9%', bottom: '8%', size: 'w-1.5 h-1.5', dur: '4.2s', delay: '0s', color: 'bg-[#FB923C] shadow-[0_0_6px_rgba(249,115,22,0.9)]' },
  { left: '21%', bottom: '4%', size: 'w-2 h-2', dur: '5.1s', delay: '1.1s', color: 'bg-[#EA580C] shadow-[0_0_7px_rgba(234,88,12,0.9)]' },
  { left: '36%', bottom: '6%', size: 'w-1.5 h-1.5', dur: '4.7s', delay: '2.2s', color: 'bg-[#FDBA74] shadow-[0_0_6px_rgba(253,186,116,0.9)]' },
  { left: '53%', bottom: '5%', size: 'w-1.5 h-1.5', dur: '5.5s', delay: '0.6s', color: 'bg-[#FACC15] shadow-[0_0_6px_rgba(250,204,21,0.9)]' },
  { left: '68%', bottom: '7%', size: 'w-2 h-2', dur: '4.5s', delay: '1.8s', color: 'bg-[#FDE047] shadow-[0_0_7px_rgba(253,224,71,0.9)]' },
  { left: '80%', bottom: '4%', size: 'w-1.5 h-1.5', dur: '4.9s', delay: '2.9s', color: 'bg-[#FEF08A] shadow-[0_0_6px_rgba(254,240,138,0.9)]' },
  { left: '91%', bottom: '9%', size: 'w-1.5 h-1.5', dur: '4.1s', delay: '0.9s', color: 'bg-[#EAB308] shadow-[0_0_6px_rgba(234,179,8,0.9)]' },
];

const ENERGY_MOTE_PARTICLES = [
  { left: '8%', top: '28%', dur: '3.6s', delay: '0s', color: 'bg-[#FF1E42] shadow-[0_0_7px_#FF1E42]' },
  { left: '22%', top: '64%', dur: '4.2s', delay: '0.8s', color: 'bg-[#FB7185] shadow-[0_0_7px_#FB7185]' },
  { left: '34%', top: '38%', dur: '3.9s', delay: '1.7s', color: 'bg-[#E11D48] shadow-[0_0_7px_#E11D48]' },
  { left: '49%', top: '72%', dur: '4.4s', delay: '0.5s', color: 'bg-[#C084FC] shadow-[0_0_7px_#C084FC]' },
  { left: '66%', top: '32%', dur: '3.7s', delay: '1.3s', color: 'bg-[#A855F7] shadow-[0_0_7px_#A855F7]' },
  { left: '81%', top: '62%', dur: '4.1s', delay: '2.1s', color: 'bg-[#9333EA] shadow-[0_0_7px_#9333EA]' },
  { left: '92%', top: '36%', dur: '3.5s', delay: '0.9s', color: 'bg-[#E9D5FF] shadow-[0_0_7px_#C084FC]' },
];

function ArenaFighterPortrait({
  avatarUrl,
  alt,
  accent,
  side,
  isLeader,
  leaderBurstKey,
  challengerEntryKey = 0,
  scorePopKey = 0,
  floatingDeltas,
  testIdPrefix,
  arenaKind,
  championFrame,
  compact = false,
  overtakeRisk = false,
}: {
  avatarUrl: string | null;
  alt: string;
  accent: 'amber' | 'gold' | 'crimson' | 'purple';
  side: 'left' | 'right';
  isLeader: boolean;
  leaderBurstKey: number;
  challengerEntryKey?: number;
  scorePopKey?: number;
  floatingDeltas: FloatingDeltaItem[];
  testIdPrefix: string;
  arenaKind: 'coins' | 'likes';
  championFrame: BattleTikTokChampionFrameKind | null;
  compact?: boolean;
  overtakeRisk?: boolean;
}) {
  const palette =
    accent === 'amber'
      ? {
          ringGrad: 'from-[#9A3412] via-[#F97316] to-[#FED7AA]',
          ringGlow: isLeader
            ? 'shadow-[0_0_20px_rgba(249,115,22,0.85)]'
            : 'shadow-[0_0_10px_rgba(249,115,22,0.35)]',
          hudStroke: '#F97316',
          hudStroke2: '#FDBA74',
          deltaText: 'text-[#FED7AA]',
          deltaMegaText: 'text-[#FFF7ED]',
          burstBorder: 'border-[#F97316]',
          sparkBg: 'bg-[#FB923C] shadow-[0_0_6px_#F97316]',
        }
      : accent === 'gold'
        ? {
            ringGrad: 'from-[#A16207] via-[#FACC15] to-[#FEF9C3]',
            ringGlow: isLeader
              ? 'shadow-[0_0_20px_rgba(250,204,21,0.85)]'
              : 'shadow-[0_0_10px_rgba(250,204,21,0.35)]',
            hudStroke: '#FACC15',
            hudStroke2: '#FEF08A',
            deltaText: 'text-[#FEF08A]',
            deltaMegaText: 'text-[#FEFCE8]',
            burstBorder: 'border-[#FACC15]',
            sparkBg: 'bg-[#FDE047] shadow-[0_0_6px_#FACC15]',
          }
        : accent === 'crimson'
          ? {
              ringGrad: 'from-[#9F1239] via-[#FF1E42] to-[#FFE4E6]',
              ringGlow: isLeader
                ? 'shadow-[0_0_20px_rgba(255,30,66,0.88)]'
                : 'shadow-[0_0_10px_rgba(255,30,66,0.38)]',
              hudStroke: '#FF1E42',
              hudStroke2: '#FDA4AF',
              deltaText: 'text-[#FDA4AF]',
              deltaMegaText: 'text-[#FFF1F2]',
              burstBorder: 'border-[#FF1E42]',
              sparkBg: 'bg-[#FF4D6D] shadow-[0_0_6px_#FF1E42]',
            }
          : {
              ringGrad: 'from-[#6B21A8] via-[#A855F7] to-[#F3E8FF]',
              ringGlow: isLeader
                ? 'shadow-[0_0_20px_rgba(168,85,247,0.88)]'
                : 'shadow-[0_0_10px_rgba(168,85,247,0.38)]',
              hudStroke: '#C084FC',
              hudStroke2: '#E9D5FF',
              deltaText: 'text-[#E9D5FF]',
              deltaMegaText: 'text-[#FAF5FF]',
              burstBorder: 'border-[#C084FC]',
              sparkBg: 'bg-[#C084FC] shadow-[0_0_6px_#A855F7]',
            };

  const basePhotoSizeClass = compact
    ? 'w-[clamp(22px,3.0cqh,28px)] h-[clamp(22px,3.0cqh,28px)]'
    : 'w-[clamp(30px,4.2cqh,40px)] h-[clamp(30px,4.2cqh,40px)]';
  const hudRingSizeClass = compact
    ? 'w-[clamp(26px,3.5cqh,33px)] h-[clamp(26px,3.5cqh,33px)]'
    : 'w-[clamp(36px,5.0cqh,46px)] h-[clamp(36px,5.0cqh,46px)]';
  const portraitSlotSizeClass = compact
    ? 'w-[clamp(28px,3.7cqh,35px)] h-[clamp(28px,3.7cqh,35px)]'
    : 'w-[clamp(38px,5.2cqh,48px)] h-[clamp(38px,5.2cqh,48px)]';
  const isGrandFrame = isGrandChampionFrame(championFrame);
  const frameOuterSizeClass = isGrandFrame
    ? compact
      ? 'w-[clamp(28px,3.7cqh,35px)] h-[clamp(28px,3.7cqh,35px)]'
      : 'w-[clamp(38px,5.2cqh,48px)] h-[clamp(38px,5.2cqh,48px)]'
    : compact
      ? 'w-[clamp(25px,3.4cqh,32px)] h-[clamp(25px,3.4cqh,32px)]'
      : 'w-[clamp(34px,4.7cqh,44px)] h-[clamp(34px,4.7cqh,44px)]';

  const spotlightClass =
    accent === 'amber'
      ? 'bg-[radial-gradient(circle,rgba(249,115,22,0.44)_0%,rgba(245,158,11,0.16)_48%,transparent_74%)]'
      : accent === 'gold'
        ? 'bg-[radial-gradient(circle,rgba(250,204,21,0.46)_0%,rgba(234,179,8,0.16)_48%,transparent_74%)]'
        : accent === 'crimson'
          ? 'bg-[radial-gradient(circle,rgba(225,29,72,0.52)_0%,rgba(255,42,84,0.18)_48%,transparent_74%)]'
          : 'bg-[radial-gradient(circle,rgba(192,38,211,0.52)_0%,rgba(168,85,247,0.18)_48%,transparent_74%)]';

  return (
    <div
      data-side={side}
      className="relative flex flex-col items-center justify-center shrink-0 overflow-visible"
    >
      <div
        className={`relative flex items-center justify-center overflow-visible ${portraitSlotSizeClass}`}
      >
        {/* Iluminação radial (Spotlight) suave atrás do avatar do competidor */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-3 rounded-full blur-[6px] z-0 ${spotlightClass}`}
        />
        {/* Alerta de Aversão à Perda: borda pulsando em vermelho/laranja no líder em disputa acirrada */}
        {isLeader && overtakeRisk && (
          <span
            aria-hidden="true"
            data-testid={`${testIdPrefix}-overtake-alert`}
            className="pointer-events-none absolute -inset-1 rounded-full border-2 border-[#FF3B30] shadow-[0_0_12px_rgba(255,59,48,0.85),0_0_20px_rgba(249,115,22,0.55)] z-10 btt-overtake-alert-ring"
          />
        )}
        {/* Coroa de Liderança posicionada rente ao topo do retrato sem empurrar o layout vertical */}
        {isLeader && (
          <span
            data-testid={`${testIdPrefix}-leader-crown`}
            className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-20 ${
              compact ? '-top-1.5 scale-[0.62]' : '-top-2 scale-[0.78]'
            }`}
          >
            <ArenaCrownBadge variant={accent} />
          </span>
        )}
        {/* Anel HUD segmentado giratório (oculto quando há moldura personalizada de campeão) */}
        {!championFrame && (
          <svg
            viewBox="0 0 48 48"
            className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${hudRingSizeClass} pointer-events-none ${
              isLeader ? 'btt-hud-spin-fast opacity-95' : 'btt-hud-spin-slow opacity-60'
            }`}
            aria-hidden="true"
          >
            <circle
              cx="24"
              cy="24"
              r="22.5"
              fill="none"
              stroke={palette.hudStroke}
              strokeWidth="1.35"
              strokeDasharray="12 6 4 6"
              strokeLinecap="round"
            />
            <circle
              cx="24"
              cy="24"
              r="20.2"
              fill="none"
              stroke={palette.hudStroke2}
              strokeWidth="0.9"
              strokeDasharray="3 13"
              opacity="0.75"
            />
          </svg>
        )}

        {/* Pulso de luz na borda do avatar durante rajadas/combos */}
        {scorePopKey > 0 && (
          <span
            key={`combo-ring-${scorePopKey}`}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-full border-2 ${palette.burstBorder} btt-challenger-ring-flash`}
          />
        )}

        {/* Entrada de novo desafiante */}
        {challengerEntryKey > 0 && (
          <span
            key={`challenger-ring-${challengerEntryKey}`}
            aria-hidden="true"
            className={`absolute inset-0 rounded-full border-2 ${palette.burstBorder} pointer-events-none btt-challenger-ring-flash`}
          />
        )}

        {/* Onda de destaque ao assumir liderança */}
        {leaderBurstKey > 0 && (
          <span
            key={leaderBurstKey}
            aria-hidden="true"
            className={`absolute inset-0 rounded-full border-2 ${palette.burstBorder} pointer-events-none btt-new-leader-burst`}
          />
        )}

        {/* Ondas de impacto específicas para Presentes (Moedas) e Novas Curtidas */}
        {floatingDeltas.map((item) => (
          <span
            key={`shock-${item.id}`}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-full border ${palette.burstBorder} ${
              arenaKind === 'coins' ? 'btt-gift-shockwave' : 'btt-like-shockwave'
            }`}
          />
        ))}

        {/* Explosão radial de faíscas para deltas grandes */}
        {floatingDeltas
          .filter((item) => item.tier === 'mega')
          .map((item) => (
            <span
              key={`burst-${item.id}`}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20"
            >
              {MEGA_BURST_VECTORS.map((vec, idx) => (
                <span
                  key={idx}
                  style={{
                    left: '50%',
                    top: '50%',
                    ['--bx' as string]: vec.bx,
                    ['--by' as string]: vec.by,
                  }}
                  className={`absolute rounded-full ${vec.size} ${palette.sparkBg} btt-burst-particle`}
                />
              ))}
            </span>
          ))}

        {/* Foto do competidor: moldura contida no slot sem invadir cabeçalho ou nickname */}
        {championFrame ? (
          <div
            key={`challenger-avatar-${challengerEntryKey}`}
            data-challenger-entry={challengerEntryKey}
            className={`relative flex items-center justify-center ${
              challengerEntryKey > 0 ? 'btt-challenger-enter' : ''
            }`}
          >
            <WinnerFramedAvatar
              variant={championFrame}
              avatarUrl={avatarUrl}
              alt={alt}
              frameSizeClass={frameOuterSizeClass}
              iconSizeClass={compact ? 'w-3.5 h-3.5' : 'w-5 h-5'}
              testId={`${testIdPrefix}-champion-frame`}
            />
          </div>
        ) : (
          <div
            key={`challenger-avatar-${challengerEntryKey}`}
            data-challenger-entry={challengerEntryKey}
            className={`relative rounded-full p-[2px] bg-gradient-to-tr ${palette.ringGrad} ${palette.ringGlow} transition-shadow duration-300 ${
              challengerEntryKey > 0 ? 'btt-challenger-enter' : ''
            }`}
          >
            <ParticipantAvatar
              avatarUrl={avatarUrl}
              alt={alt}
              sizeClass={basePhotoSizeClass}
              iconSizeClass={compact ? 'w-4 h-4' : 'w-6 h-6'}
              ringClass="border-[#070A12]"
            />
          </div>
        )}

        {/* Popup flutuante centralizado acima do avatar para NUNCA cobrir o nome do competidor em telas estreitas */}
        {floatingDeltas.map((item) => (
          <span
            key={item.id}
            data-testid={`${testIdPrefix}-floating-delta`}
            data-impact-tier={item.tier}
            className={`pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-0.5 px-1.5 py-[0.5px] rounded-sm bg-[#050811]/92 border border-white/15 font-display font-black whitespace-nowrap tabular-nums btt-delta-outline ${
              item.tier === 'mega'
                ? `text-[13px] btt-float-up-mega ${palette.deltaMegaText}`
                : item.tier === 'medium'
                  ? `text-[11.5px] btt-float-up ${palette.deltaText}`
                  : `text-[10.5px] btt-float-up ${palette.deltaText}`
            }`}
          >
            {arenaKind === 'coins' ? (
              <Gift strokeWidth={2} className="w-2.5 h-2.5 shrink-0 text-[#FDE047]" aria-hidden="true" />
            ) : (
              <Heart strokeWidth={2} className="w-2.5 h-2.5 shrink-0 fill-current" aria-hidden="true" />
            )}
            +{formatScorePtBr(item.amount)}
          </span>
        ))}
      </div>
    </div>
  );
}

export interface BattleTikTokArenaPanelProps {
  kind: 'coins' | 'likes';
  arena: BattleTikTokArenaDuel;
  leader: ArenaLeaderSide;
  phase: 'active' | 'celebration';
  scorePopLeft: number;
  scorePopRight: number;
  newLeaderLeftKey: number;
  newLeaderRightKey: number;
  challengerEntryLeftKey: number;
  challengerEntryRightKey: number;
  floatingDeltasLeft: FloatingDeltaItem[];
  floatingDeltasRight: FloatingDeltaItem[];
  impactState?: { key: number; tier: DeltaImpactTier };
  clashFlashKey: number;
  viradaKey: number;
  timerTension?: TimerTensionTier;
  isCloseRace?: boolean;
  giftFeedback?: { key: number; tier: GiftFeedbackTier } | null;
  resolveFrame?: (userKey: string) => BattleTikTokChampionFrameKind | null;
}

export function BattleTikTokArenaPanel({
  kind,
  arena,
  leader,
  phase,
  scorePopLeft,
  scorePopRight,
  newLeaderLeftKey,
  newLeaderRightKey,
  challengerEntryLeftKey,
  challengerEntryRightKey,
  floatingDeltasLeft,
  floatingDeltasRight,
  impactState,
  clashFlashKey,
  viradaKey,
  timerTension = 'normal',
  isCloseRace = false,
  giftFeedback = null,
  resolveFrame,
}: BattleTikTokArenaPanelProps) {
  const isCoins = kind === 'coins';
  const leftName = resolveParticipantDisplayName({
    incomingNickname: arena.fighterLeft.nickname,
    incomingUniqueId: arena.fighterLeft.uniqueId,
    userKey: arena.fighterLeft.userKey,
  });
  const rightName = resolveParticipantDisplayName({
    incomingNickname: arena.fighterRight.nickname,
    incomingUniqueId: arena.fighterRight.uniqueId,
    userKey: arena.fighterRight.userKey,
  });

  const prefix = isCoins ? 'btt-coins' : 'btt-likes';
  const isCompact = !isCoins;
  const hasLatestPulse = floatingDeltasLeft.length > 0 || floatingDeltasRight.length > 0;
  const isGoalGradient = isDuelGoalGradientZone(
    arena.fighterLeft.score,
    arena.fighterRight.score,
    arena.leftPct,
    arena.rightPct,
  );
  const isClashZone = isGoalGradient;
  const duelActiveCloseRace =
    isCloseRace ||
    (arena.fighterLeft.score > 0 &&
      arena.fighterRight.score > 0 &&
      Math.abs(arena.fighterLeft.score - arena.fighterRight.score) /
        Math.max(arena.fighterLeft.score, arena.fighterRight.score) <
        0.1);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastCelebratedPhaseRef = useRef<'active' | 'celebration'>(phase);

  useEffect(() => {
    const prevPhase = lastCelebratedPhaseRef.current;
    lastCelebratedPhaseRef.current = phase;
    if (prevPhase === 'celebration' || phase !== 'celebration') return;
    if (leader === 'tie' && !arena.lastWinnerName) return;
    const canvas = confettiCanvasRef.current;
    if (!canvas) return;

    const winnerSide: 'left' | 'right' =
      leader === 'left' || leader === 'right'
        ? leader
        : arena.fighterLeft.score >= arena.fighterRight.score
          ? 'left'
          : 'right';

    try {
      const fire = confetti.create(canvas, { resize: true, useWorker: false });
      const colors = isCoins
        ? ['#FACC15', '#FB923C', '#FEF08A', '#FFFFFF']
        : ['#FF2A54', '#E879F9', '#38BDF8', '#FFFFFF'];

      void fire({
        particleCount: 28,
        spread: 56,
        startVelocity: 22,
        gravity: 0.9,
        ticks: 95,
        scalar: 0.62,
        origin: {
          x: winnerSide === 'left' ? 0.22 : 0.78,
          y: 0.56,
        },
        colors,
        disableForReducedMotion: true,
      });
    } catch {
      // Ignore canvas-confetti errors in unsupported headless environments
    }
  }, [phase, leader, arena.lastWinnerName, arena.fighterLeft.score, arena.fighterRight.score, isCoins]);

  return (
    <div
      data-testid={isCoins ? 'btt-arena-3a-coins' : 'btt-arena-3b-likes'}
      data-area-pct={isCoins ? '13' : '10'}
      data-clash-zone={isClashZone ? 'true' : 'false'}
      data-goal-gradient={isGoalGradient ? 'true' : 'false'}
      data-close-race={duelActiveCloseRace ? 'true' : 'false'}
      style={{ gridTemplateRows: getBattleArenaSubRowFractions(kind) }}
      className="relative z-10 h-full w-full min-h-0 px-1.5 py-[1px] grid overflow-hidden"
    >
      {/* Sublinha 4.1 (3%) / 5.1 (2%) — Grade 3 trilhos (1fr | auto | 1fr) para impedir colisão em 320–360px */}
      <div
        data-testid={`${prefix}-title-row`}
        className="relative z-10 min-h-0 w-full grid grid-cols-[1fr_auto_1fr] items-center gap-1"
      >
        <div className="min-w-0 flex items-center justify-start pl-0.5 overflow-hidden">
          {hasLatestPulse && (
            <span
              aria-hidden="true"
              className={`inline-flex items-center gap-1 min-w-0 max-w-full btt-font-rajdhani text-[8.5px] font-bold uppercase tracking-wider ${
                isCoins ? 'text-[#FDE047]' : 'text-[#FF5C77]'
              }`}
            >
              {isCoins ? (
                <>
                  <Gift strokeWidth={2} className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">Presente</span>
                </>
              ) : (
                <>
                  <Heart strokeWidth={2} className="w-2.5 h-2.5 fill-current shrink-0" />
                  <span className="truncate">Curtidas</span>
                </>
              )}
            </span>
          )}
        </div>

        <div
          className={`shrink-0 p-[1px] btt-chamfer-sm ${
            isCoins
              ? 'bg-gradient-to-r from-[#C98A1A] via-[#FFE27A] to-[#C98A1A] shadow-[0_2px_12px_rgba(201,138,26,0.45)]'
              : 'bg-gradient-to-r from-[#FF2E93] via-[#C084FC] to-[#7B2CBF] shadow-[0_2px_12px_rgba(255,46,147,0.45)]'
          }`}
        >
          <div
            className={`btt-chamfer-sm inline-flex items-center gap-1.5 ${
              isCompact ? 'px-3 py-[0.5px]' : 'px-4 py-[1.5px]'
            } bg-[#070B16]/92 backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]`}
          >
            {isCoins ? <HudCoinEmblem /> : <HudHeartEmblem />}
            <h2
              className={`btt-font-rajdhani ${
                isCompact ? 'text-[clamp(8.5px,1.1cqh,10px)]' : 'text-[clamp(9px,1.22cqh,11px)]'
              } font-bold uppercase tracking-[0.16em] leading-none whitespace-nowrap ${
                isCoins
                  ? 'bg-gradient-to-b from-[#FFE27A] to-[#C98A1A] bg-clip-text text-transparent'
                  : 'bg-gradient-to-r from-[#FF2E93] via-[#F5D0FE] to-[#A855F7] bg-clip-text text-transparent'
              }`}
            >
              {isCoins ? 'MOEDAS' : 'CURTIDAS'}
            </h2>
          </div>
        </div>

        <div className="min-w-0 flex items-center justify-end pr-0.5 overflow-hidden">
          {duelActiveCloseRace && phase !== 'celebration' && (
            <span
              data-testid={`${prefix}-close-race-tag`}
              className="inline-flex items-center max-w-full min-w-0 rounded-full border border-[#FF3B30]/75 bg-[#2A090B]/90 px-1.5 py-[0.5px] btt-font-rajdhani text-[7.5px] sm:text-[8px] font-bold uppercase tracking-[0.06em] text-[#FF8A7A] shadow-[0_0_8px_rgba(255,59,48,0.45)] btt-overtake-alert-ring"
            >
              <span className="truncate">DISPUTA ACIRRADA</span>
            </span>
          )}

          {phase === 'celebration' && arena.lastWinnerName && (
            <span
              data-testid={isCoins ? 'btt-arena-coins-winner-banner' : 'btt-arena-likes-winner-banner'}
              className="btt-font-rajdhani text-[8.5px] font-bold uppercase text-[#22FF88] truncate max-w-full [text-shadow:0_0_8px_rgba(34,255,136,0.7)]"
            >
              Venceu: {arena.lastWinnerName}
            </span>
          )}
        </div>
      </div>

      {/* Sublinha 4.2 (10%) / 5.2 (8%) — Card Único da Arena (Contorno Forte Exclusivo nos Duelos) */}
      <div
        key={
          viradaKey > 0
            ? `${kind}-virada-impact-${viradaKey}`
            : impactState
              ? `${kind}-shake-${impactState.key}`
              : undefined
        }
        data-testid={`${prefix}-card-row`}
        className={`relative h-full w-full min-h-0 overflow-hidden p-[1.5px] btt-chamfer-md ${
          isCoins
            ? 'bg-gradient-to-r from-[#C98A1A]/90 via-[#FFE27A]/85 to-[#C98A1A]/90 shadow-[0_10px_26px_rgba(0,0,0,0.82),0_0_20px_rgba(201,138,26,0.28)]'
            : 'bg-gradient-to-r from-[#FF2E93]/90 via-[#C084FC]/70 to-[#7B2CBF]/90 shadow-[0_10px_26px_rgba(0,0,0,0.82),0_0_20px_rgba(255,46,147,0.28)]'
        } ${
          viradaKey > 0
            ? 'btt-virada-micro-impact'
            : impactState && impactState.key > 0
              ? impactState.tier === 'mega'
                ? 'btt-arena-shake-heavy'
                : 'btt-arena-shake'
              : ''
        }`}
      >
        {/* Border Beam contínuo percorrendo as bordas da arena */}
        <span
          aria-hidden="true"
          className={isCoins ? 'btt-border-beam-gold opacity-80' : 'btt-border-beam-likes opacity-85'}
        />

        {/* Pulso de luz nítido percorrendo a borda do card onde ocorreu a VIRADA! */}
        {viradaKey > 0 && (
          <span
            key={`${kind}-virada-border-${viradaKey}`}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-20 btt-chamfer-md border-2 btt-virada-border-pulse ${
              isCoins
                ? 'border-[#FEF08A] shadow-[inset_0_0_18px_rgba(254,240,138,0.85)]'
                : 'border-[#38BDF8] shadow-[inset_0_0_18px_rgba(56,189,248,0.85)]'
            }`}
          />
        )}

        {impactState && impactState.key > 0 && (
          <span
            key={`${kind}-flash-${impactState.key}`}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 btt-chamfer-md btt-gold-flash ${
              isCoins
                ? 'bg-gradient-to-r from-[#F97316] via-[#FFF3B0] to-[#EAB308]'
                : 'bg-gradient-to-r from-[#FF1E42] via-[#E0F2FE] to-[#A855F7]'
            }`}
          />
        )}

        <div
          className={`relative z-10 btt-chamfer-md h-full w-full btt-metallic-obsidian ${
            isCompact ? 'px-2.5 py-0.5' : 'px-3 py-1'
          } flex flex-col justify-between overflow-hidden`}
        >
          {/* Canvas discreto para rajada de confetes sobre o lado vencedor ao encerrar a rodada */}
          <canvas
            ref={confettiCanvasRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-30 w-full h-full"
          />

          {/* Malha geométrica/hexagonal discreta (opacidade ~4.5%) */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 btt-hex-mesh" />

          {viradaKey > 0 && (
            <span
              key={`${kind}-virada-sweep-${viradaKey}`}
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 z-20 btt-arena-virada-sweep ${
                isCoins
                  ? 'bg-gradient-to-r from-transparent via-[#FEF08A]/55 to-transparent'
                  : 'bg-gradient-to-r from-transparent via-[#38BDF8]/50 to-transparent'
              }`}
            />
          )}

          {/* Fundo atmosférico da arena */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 ${
              isCoins ? 'btt-ember-floor' : 'btt-lightning-floor'
            }`}
          />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            {isCoins
              ? EMBER_PARTICLES.map((p, idx) => (
                  <span
                    key={idx}
                    style={{
                      left: p.left,
                      bottom: p.bottom,
                      ['--ember-dur' as string]: p.dur,
                      ['--ember-delay' as string]: p.delay,
                    }}
                    className={`absolute rounded-full ${p.size} ${p.color} btt-ember-particle opacity-0`}
                  />
                ))
              : ENERGY_MOTE_PARTICLES.map((p, idx) => (
                  <span
                    key={idx}
                    style={{
                      left: p.left,
                      top: p.top,
                      ['--mote-dur' as string]: p.dur,
                      ['--mote-delay' as string]: p.delay,
                    }}
                    className={`absolute w-1.5 h-1.5 rounded-full ${p.color} btt-mote-particle opacity-50`}
                  />
                ))}
          </div>

          {/* Confronto X1 Horizontal: 37,5% Esquerda | 25% VS Central | 37,5% Direita */}
          <div
            style={{ gridTemplateColumns: getBattleArenaDuelGridColumns() }}
            className="relative z-10 flex-1 min-h-0 grid items-center overflow-visible"
          >
            {/* Esquerda (37,5%): [Retrato + Moldura] [Nome + Pontuação] */}
            <div className="flex items-center justify-start gap-1.5 min-w-0 w-full px-0.5 overflow-visible">
              <ArenaFighterPortrait
                avatarUrl={arena.fighterLeft.avatarUrl}
                alt={leftName}
                accent={isCoins ? 'amber' : 'crimson'}
                side="left"
                isLeader={leader === 'left'}
                overtakeRisk={duelActiveCloseRace}
                leaderBurstKey={newLeaderLeftKey}
                challengerEntryKey={challengerEntryLeftKey}
                scorePopKey={scorePopLeft}
                floatingDeltas={floatingDeltasLeft}
                testIdPrefix={`${prefix}-left`}
                arenaKind={kind}
                championFrame={resolveFrame ? resolveFrame(arena.fighterLeft.userKey) : null}
                compact={isCompact}
              />
              <div className="relative z-20 flex flex-col items-start justify-center min-w-0 flex-1 overflow-hidden text-left">
                <span
                  data-testid={`${prefix}-left-name`}
                  className={`block w-full ${
                    isCompact ? 'text-[9px]' : 'text-[10.5px]'
                  } font-extrabold uppercase tracking-[0.04em] text-white opacity-100 truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]`}
                >
                  {leftName}
                </span>
                <motion.span
                  key={`${kind}-l-pop-${scorePopLeft}`}
                  data-testid={`${prefix}-left-score`}
                  initial={scorePopLeft > 0 ? { scale: 1.18 } : false}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                  style={{ fontVariantNumeric: 'tabular-nums', transformOrigin: 'left center' }}
                  className={`btt-font-rajdhani text-[clamp(14.5px,2.05cqh,17.5px)] font-extrabold tabular-nums leading-none truncate max-w-full ${
                    isCoins
                      ? leader === 'left'
                        ? 'text-[#FFE27A] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_14px_rgba(255,226,122,0.85)]'
                        : 'text-[#F59E0B]/95 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                      : leader === 'left'
                        ? 'text-[#FF2E93] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_14px_rgba(255,46,147,0.88)]'
                        : 'text-[#FF5C8A]/90 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                  }`}
                >
                  <CountUpScore value={arena.fighterLeft.score} />
                </motion.span>
              </div>
            </div>

            {/* Centro (25%): Escudo VS Hexagonal */}
            <div className="flex items-center justify-center min-w-0">
              <div className={isCompact ? 'scale-[0.52] -my-3 shrink-0' : 'scale-[0.72] -my-1 shrink-0'}>
                <BattleTikTokVsEmblem
                  variant={isCoins ? 'gold' : 'likes'}
                  viradaKey={viradaKey}
                  viradaTestId={`${prefix}-virada-badge`}
                  isClashZone={isClashZone}
                  timerTension={timerTension}
                />
              </div>
            </div>

            {/* Direita (37,5%): [Nome + Pontuação] [Retrato + Moldura] */}
            <div className="flex items-center justify-end gap-1.5 min-w-0 w-full px-0.5 overflow-visible">
              <div className="relative z-20 flex flex-col items-end justify-center min-w-0 flex-1 overflow-hidden text-right">
                <span
                  data-testid={`${prefix}-right-name`}
                  className={`block w-full ${
                    isCompact ? 'text-[9px]' : 'text-[10.5px]'
                  } font-extrabold uppercase tracking-[0.04em] text-white opacity-100 truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98),0_0_9px_rgba(0,0,0,0.95)]`}
                >
                  {rightName}
                </span>
                <motion.span
                  key={`${kind}-r-pop-${scorePopRight}`}
                  data-testid={`${prefix}-right-score`}
                  initial={scorePopRight > 0 ? { scale: 1.18 } : false}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.28, ease: 'easeOut' }}
                  style={{ fontVariantNumeric: 'tabular-nums', transformOrigin: 'right center' }}
                  className={`btt-font-rajdhani text-[clamp(14.5px,2.05cqh,17.5px)] font-extrabold tabular-nums leading-none truncate max-w-full ${
                    isCoins
                      ? leader === 'right'
                        ? 'text-[#FFE27A] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_14px_rgba(255,226,122,0.85)]'
                        : 'text-[#EAB308]/90 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                      : leader === 'right'
                        ? 'text-[#D946EF] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_14px_rgba(192,38,211,0.88)]'
                        : 'text-[#C084FC]/90 [text-shadow:0_1px_3px_rgba(0,0,0,0.95)]'
                  }`}
                >
                  <CountUpScore value={arena.fighterRight.score} />
                </motion.span>
              </div>
              <ArenaFighterPortrait
                avatarUrl={arena.fighterRight.avatarUrl}
                alt={rightName}
                accent={isCoins ? 'gold' : 'purple'}
                side="right"
                isLeader={leader === 'right'}
                overtakeRisk={duelActiveCloseRace}
                leaderBurstKey={newLeaderRightKey}
                challengerEntryKey={challengerEntryRightKey}
                scorePopKey={scorePopRight}
                floatingDeltas={floatingDeltasRight}
                testIdPrefix={`${prefix}-right`}
                arenaKind={kind}
                championFrame={resolveFrame ? resolveFrame(arena.fighterRight.userKey) : null}
                compact={isCompact}
              />
            </div>
          </div>

          {/* Barra de Progresso Metálica Animada + Flare Luminoso Vertical no Centro */}
          <div
            data-testid={`${prefix}-force-pct`}
            className="relative z-10 shrink-0 flex items-center gap-1.5 px-0.5 pb-0.5"
          >
            <span
              className={`btt-font-rajdhani ${
                isCompact ? 'text-[8.5px]' : 'text-[9.5px]'
              } font-bold tabular-nums leading-none whitespace-nowrap shrink-0 min-w-[24px] text-left ${
                isCoins ? 'text-[#FB923C]' : 'text-[#FF5C77]'
              }`}
            >
              {arena.leftPct}%
            </span>

            <div className={`relative flex-1 min-w-0 ${isCompact ? 'h-1.5' : 'h-2'} flex items-center`}>
              <div
                className={`relative ${isCompact ? 'h-1.5' : 'h-2'} w-full rounded-full overflow-hidden flex border shadow-[inset_0_1px_4px_rgba(0,0,0,0.95)] ${
                  isCoins ? 'bg-[#120C06] border-[#C98A1A]/55' : 'bg-[#090D18] border-[#FF2E93]/50'
                }`}
              >
                {/* Lado Esquerdo: Ouro Âmbar Metálico (Moedas) ou Magenta Vibrante (Curtidas) com brilho interno superior */}
                <div
                  style={{ width: `${arena.leftPct}%` }}
                  className={`relative overflow-hidden h-full transition-all duration-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] ${
                    isCoins
                      ? 'bg-gradient-to-r from-[#8A4F0B] via-[#C98A1A] to-[#FFE27A]'
                      : 'bg-gradient-to-r from-[#9D174D] via-[#FF2E93] to-[#FF6EB4]'
                  }`}
                >
                  <span aria-hidden="true" className="absolute inset-0 btt-gauge-ticks opacity-40" />
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/75 to-transparent btt-bar-flow-left"
                  />
                </div>

                {/* Lado Direito: Ouro Champanhe Premium (Moedas) ou Roxo Elétrico (Curtidas) com brilho interno superior */}
                <div
                  style={{ width: `${arena.rightPct}%` }}
                  className={`relative overflow-hidden h-full transition-all duration-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] ${
                    isCoins
                      ? 'bg-gradient-to-r from-[#FFE27A] via-[#E5B84B] to-[#C98A1A]'
                      : 'bg-gradient-to-r from-[#C084FC] via-[#7B2CBF] to-[#5B21B6]'
                  }`}
                >
                  <span aria-hidden="true" className="absolute inset-0 btt-gauge-ticks opacity-40" />
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 w-10 bg-gradient-to-r from-transparent via-white/75 to-transparent btt-bar-flow-right"
                  />
                </div>

                {/* Recompensa Variável Nível 2 & 3: flash luminoso + partículas leves percorrendo a barra de Moedas */}
                {isCoins && giftFeedback && giftFeedback.tier >= 2 && (
                  <>
                    <span
                      key={`bar-gift-flash-${giftFeedback.key}`}
                      data-testid="btt-coins-bar-tier-flash"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-1/2 z-20 bg-gradient-to-r from-transparent via-[#FFFBEB]/95 to-transparent btt-gift-tier2-bar-flash"
                    />
                    <span
                      key={`bar-gift-particles-${giftFeedback.key}`}
                      data-testid="btt-coins-bar-tier-particles"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 z-20"
                    >
                      {CLASH_SPARK_VECTORS.map((vec, idx) => (
                        <span
                          key={idx}
                          style={{
                            left: `${18 + idx * 14}%`,
                            top: '50%',
                            ['--cs-x' as string]: vec.cx,
                            ['--cs-y' as string]: vec.cy,
                            ['--cs-delay' as string]: `${idx * 45}ms`,
                          }}
                          className="absolute w-1 h-1 rounded-full bg-[#FFFBEB] shadow-[0_0_6px_#FFE27A] btt-clash-spark"
                        />
                      ))}
                    </span>
                  </>
                )}
              </div>

              {/* Flare vertical intenso exatamente na linha divisória branca central (intensificado em 45%–55%) */}
              <span
                aria-hidden="true"
                style={{ left: `${arena.leftPct}%` }}
                className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                  isGoalGradient ? 'w-7 h-7 blur-[6px]' : 'w-5 h-5 blur-[5px]'
                } ${
                  isCoins
                    ? 'bg-[radial-gradient(circle,rgba(255,255,255,0.98)_0%,rgba(255,226,122,0.75)_42%,transparent_75%)]'
                    : 'bg-[radial-gradient(circle,rgba(255,255,255,0.98)_0%,rgba(255,46,147,0.7)_42%,transparent_75%)]'
                }`}
              />
              {/* Efeito Gradiente de Meta ("Quase Lá"): faíscas e micro-tremor na divisória entre 45% e 55% */}
              {isGoalGradient && (
                <span
                  aria-hidden="true"
                  data-testid={`${prefix}-goal-gradient-sparks`}
                  style={{ left: `${arena.leftPct}%` }}
                  className="pointer-events-none absolute top-1/2 z-20"
                >
                  {CLASH_SPARK_VECTORS.map((vec, idx) => (
                    <span
                      key={idx}
                      style={{
                        ['--cs-x' as string]: vec.cx,
                        ['--cs-y' as string]: vec.cy,
                        ['--cs-delay' as string]: vec.delay,
                      }}
                      className={`absolute w-1 h-1 rounded-full btt-clash-spark ${
                        isCoins
                          ? 'bg-[#FFE27A] shadow-[0_0_6px_#FFE27A]'
                          : 'bg-[#FF2E93] shadow-[0_0_6px_#FF2E93]'
                      }`}
                    />
                  ))}
                </span>
              )}
              <span
                aria-hidden="true"
                data-testid={`${prefix}-plasma-blade`}
                style={{ left: `${arena.leftPct}%` }}
                className={`pointer-events-none absolute top-1/2 rounded-full ${
                  isGoalGradient
                    ? 'w-[3px] h-[16px] bg-white btt-clash-tremor shadow-[0_0_12px_#ffffff,0_0_20px_#FFE27A,0_0_26px_#FF2E93]'
                    : 'w-[2.5px] h-[14px] -translate-x-1/2 -translate-y-1/2 bg-white shadow-[0_0_8px_#ffffff,0_0_14px_rgba(255,255,255,0.95),0_0_20px_rgba(56,189,248,0.55)]'
                }`}
              />
              {clashFlashKey > 0 && (
                <span
                  key={`${kind}-clash-${clashFlashKey}`}
                  aria-hidden="true"
                  style={{ left: `${arena.leftPct}%` }}
                  className={`absolute top-1/2 w-4 h-4 rounded-full pointer-events-none btt-lead-clash-flash ${
                    isCoins
                      ? 'bg-[#FFE27A]/95 shadow-[0_0_18px_#C98A1A]'
                      : 'bg-white/95 shadow-[0_0_20px_#FF2E93,0_0_26px_#7B2CBF]'
                  }`}
                />
              )}
            </div>

            <span
              className={`btt-font-rajdhani ${
                isCompact ? 'text-[8.5px]' : 'text-[9.5px]'
              } font-bold tabular-nums leading-none whitespace-nowrap shrink-0 min-w-[24px] text-right ${
                isCoins ? 'text-[#FFE27A]' : 'text-[#C084FC]'
              }`}
            >
              {arena.rightPct}%
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
