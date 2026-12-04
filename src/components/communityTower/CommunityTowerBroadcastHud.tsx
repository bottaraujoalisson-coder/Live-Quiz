import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Coins,
  Flame,
  Gift,
  Heart,
  Share2,
  Shield,
  Trophy,
  UserPlus,
  Zap,
} from 'lucide-react';
import {
  TOP_VICTORY_COUNTDOWN_MS,
  WALL_ROWS,
  WALL_TOTAL_BLOCKS,
  type CommunityTowerGiftRule,
  type CommunityTowerHudSnapshot,
  type CommunityTowerSocialRules,
} from '../../game/communityTower/types';
import { getHazardLabelPtBr } from '../../game/communityTower/eventManager';
import type { LiveControlButtonsSettings } from '../../types/account';
import type {
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
} from '../../types/tiktok';
import { buildGiftImageProxyUrl } from '../../utils/giftCatalogHelpers';
import { GameFooterWatermark } from '../BrandMark';
import { LiveGameHeaderControls } from '../LiveGameHeaderControls';

export interface CommunityTowerBroadcastHudProps {
  hud: CommunityTowerHudSnapshot;
  isPortrait: boolean;
  isFullscreen: boolean;
  isCameraSplitActive?: boolean;
  livepixPublicAddress: string;
  liveControlButtons?: LiveControlButtonsSettings;
  isPaused: boolean;
  onTogglePause: () => void;
  onSkipAlert: () => void;
  onExitFullscreen?: () => void;
  liveLikeRankings?: LikeRankingEntry[];
  liveCoinRankings?: CoinRankingEntry[];
  liveMaxLoveCombo?: HighestLoveComboRecord | null;
  builderGiftRules: CommunityTowerGiftRule[];
  destroyerGiftRules: CommunityTowerGiftRule[];
  socialRules: CommunityTowerSocialRules;
}

function HudMiniAvatar({
  avatarUrl,
  name,
  tone,
  sizeClass,
}: {
  avatarUrl?: string;
  name: string;
  tone: 'amber' | 'rose' | 'emerald';
  sizeClass: string;
}) {
  const initial = (name || '?').trim().slice(0, 1).toUpperCase();
  const toneClass =
    tone === 'amber'
      ? 'bg-amber-500/25 border-amber-400/65 text-amber-100'
      : tone === 'rose'
        ? 'bg-rose-500/25 border-rose-400/65 text-rose-100'
        : 'bg-emerald-500/25 border-emerald-400/65 text-emerald-100';

  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt=""
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover border shrink-0 ${toneClass}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} rounded-full border shrink-0 inline-flex items-center justify-center text-[8px] font-black ${toneClass}`}
    >
      {initial}
    </span>
  );
}

function HudGiftIcon({
  imageUrl,
  alt,
  tone,
  sizeClass,
}: {
  imageUrl?: string | null;
  alt: string;
  tone: 'emerald' | 'rose';
  sizeClass: string;
}) {
  const [stage, setStage] = useState<'proxy' | 'direct' | 'fallback'>('proxy');
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmed), [trimmed]);
  const directUrl = useMemo(() => (trimmed.startsWith('https://') ? trimmed : null), [trimmed]);
  const activeSrc =
    stage === 'proxy' && proxyUrl
      ? proxyUrl
      : stage === 'direct' && directUrl
        ? directUrl
        : null;

  if (!activeSrc || stage === 'fallback') {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-md border flex items-center justify-center shrink-0 ${
          tone === 'emerald'
            ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-300'
            : 'bg-rose-950/80 border-rose-500/40 text-rose-300'
        }`}
      >
        <Gift className="w-3/5 h-3/5" />
      </span>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'proxy' && directUrl) {
          setStage('direct');
        } else {
          setStage('fallback');
        }
      }}
      className={`${sizeClass} object-contain shrink-0 select-none`}
    />
  );
}

export function CommunityTowerBroadcastHud({
  hud,
  isPortrait,
  isFullscreen,
  isCameraSplitActive = false,
  livepixPublicAddress,
  liveControlButtons,
  isPaused,
  onTogglePause,
  onSkipAlert,
  onExitFullscreen,
  liveLikeRankings = [],
  liveCoinRankings = [],
  liveMaxLoveCombo = null,
  builderGiftRules,
  destroyerGiftRules,
  socialRules,
}: CommunityTowerBroadcastHudProps) {
  const topCoins = useMemo(
    () =>
      [...liveCoinRankings]
        .sort((a, b) => b.coins - a.coins)
        .slice(0, 3)
        .map((c, idx) => ({
          id: c.uniqueId,
          rank: idx + 1,
          name: c.nickname || c.uniqueId,
          avatarUrl: c.avatarUrl || '',
          score: c.coins,
        })),
    [liveCoinRankings],
  );

  const topLikes = useMemo(
    () =>
      [...liveLikeRankings]
        .sort((a, b) => b.likeCount - a.likeCount)
        .slice(0, 3)
        .map((l, idx) => ({
          id: l.uniqueId,
          rank: idx + 1,
          name: l.nickname || l.uniqueId,
          avatarUrl: l.avatarUrl || '',
          score: l.likeCount,
        })),
    [liveLikeRankings],
  );

  const showHeaderControls = Boolean(
    liveControlButtons &&
      (liveControlButtons.pauseResume?.enabled || liveControlButtons.skipAlert?.enabled),
  );

  const isTightEmbedded = !isPortrait && !isFullscreen;
  const ultraCompact = isPortrait && isCameraSplitActive;

  // Dual Rankings matching SpiralTowerGameView: Ranking Moedas + Ranking Curtidas
  const renderInGameRankings = (compact: boolean) => (
    <div
      data-testid="ct-ingame-rankings"
      className={`pointer-events-auto grid grid-cols-2 min-w-0 ${
        ultraCompact ? 'gap-1 w-full' : compact || isTightEmbedded ? 'gap-1 w-full' : 'gap-1.5 w-[350px] xl:w-[380px]'
      }`}
    >
      {/* Ranking Moedas (Top 3) */}
      <div
        data-testid="ct-ingame-coin-ranking"
        className={`bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-amber-400/35 rounded-xl text-white shadow-[0_0_14px_rgba(245,158,11,0.14)] min-w-0 ${
          ultraCompact ? 'px-1.5 py-0.5' : compact || isTightEmbedded ? 'px-2 py-1' : 'px-2.5 py-1.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1 pb-0.5 mb-0.5 border-b border-amber-400/25">
          <div className="flex items-center gap-1 min-w-0">
            <Coins
              className={`${ultraCompact || isTightEmbedded ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-amber-400 shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${ultraCompact ? 'text-[8px]' : isTightEmbedded ? 'text-[9px]' : 'text-[10px] sm:text-[11px]'} font-black uppercase tracking-wider text-amber-300 truncate`}
            >
              Ranking Moedas
            </span>
          </div>
          {!isTightEmbedded && (
            <span className="text-[8px] font-mono font-bold text-amber-400/80 uppercase shrink-0">
              TOP 3
            </span>
          )}
        </div>
        {topCoins.length === 0 ? (
          <p className={`${ultraCompact ? 'text-[8px]' : 'text-[10px]'} text-slate-300 py-0.5 truncate`}>
            Aguardando moedas
          </p>
        ) : (
          <div className="space-y-0.5">
            {topCoins.map((row) => (
              <div
                key={`ct-coin-${row.id}`}
                data-testid={`ct-coin-rank-row-${row.rank}`}
                className={`flex items-center justify-between gap-1 rounded-md px-1 py-0.5 ${
                  row.rank === 1 ? 'bg-white/10 border border-white/15' : 'border border-transparent'
                } ${ultraCompact ? 'text-[9px]' : 'text-[10px] sm:text-xs'} leading-tight min-w-0`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <strong className="font-mono text-amber-400 shrink-0">{row.rank}.</strong>
                  <HudMiniAvatar
                    avatarUrl={row.avatarUrl}
                    name={row.name}
                    tone="amber"
                    sizeClass={ultraCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.name}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-amber-300 shrink-0">
                  {row.score.toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ranking Curtidas (Top 3) */}
      <div
        data-testid="ct-ingame-like-ranking"
        className={`bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-rose-400/35 rounded-xl text-white shadow-[0_0_14px_rgba(244,63,94,0.14)] min-w-0 ${
          ultraCompact ? 'px-1.5 py-0.5' : compact || isTightEmbedded ? 'px-2 py-1' : 'px-2.5 py-1.5'
        }`}
      >
        <div className="flex items-center justify-between gap-1 pb-0.5 mb-0.5 border-b border-rose-400/25">
          <div className="flex items-center gap-1 min-w-0">
            <Heart
              className={`${ultraCompact || isTightEmbedded ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-rose-400 shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${ultraCompact ? 'text-[8px]' : isTightEmbedded ? 'text-[9px]' : 'text-[10px] sm:text-[11px]'} font-black uppercase tracking-wider text-rose-300 truncate`}
            >
              Ranking Curtidas
            </span>
          </div>
          {!isTightEmbedded && (
            <span className="text-[8px] font-mono font-bold text-rose-400/80 uppercase shrink-0">
              TOP 3
            </span>
          )}
        </div>
        {topLikes.length === 0 ? (
          <p className={`${ultraCompact ? 'text-[8px]' : 'text-[10px]'} text-slate-300 py-0.5 truncate`}>
            Aguardando curtidas
          </p>
        ) : (
          <div className="space-y-0.5">
            {topLikes.map((row) => (
              <div
                key={`ct-like-${row.id}`}
                data-testid={`ct-like-rank-row-${row.rank}`}
                className={`flex items-center justify-between gap-1 rounded-md px-1 py-0.5 ${
                  row.rank === 1 ? 'bg-white/10 border border-white/15' : 'border border-transparent'
                } ${ultraCompact ? 'text-[9px]' : 'text-[10px] sm:text-xs'} leading-tight min-w-0`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <strong className="font-mono text-rose-400 shrink-0">{row.rank}.</strong>
                  <HudMiniAvatar
                    avatarUrl={row.avatarUrl}
                    name={row.name}
                    tone="rose"
                    sizeClass={ultraCompact ? 'w-3.5 h-3.5' : 'w-4 h-4'}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.name}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-rose-300 shrink-0">
                  {row.score.toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderHighestComboCard = (compact: boolean) => (
    <div
      data-testid="ct-highest-combo-card"
      className={`pointer-events-auto relative overflow-hidden rounded-xl border bg-slate-950/92 border-amber-400/50 text-white shadow-lg ${
        compact ? 'px-2 py-1' : 'px-2.5 py-1.5'
      }`}
    >
      <div className="flex items-center gap-1 border-b border-white/15 pb-0.5 mb-0.5">
        <Flame className={`${compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} text-amber-400 shrink-0`} aria-hidden="true" />
        <span className={`${compact ? 'text-[8px]' : 'text-[9.5px]'} font-black uppercase tracking-wider text-amber-300 truncate`}>
          MAIOR COMBO
        </span>
      </div>
      {liveMaxLoveCombo && liveMaxLoveCombo.comboCount > 0 ? (
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <HudMiniAvatar
              avatarUrl={liveMaxLoveCombo.avatarUrl ?? undefined}
              name={liveMaxLoveCombo.nickname || liveMaxLoveCombo.uniqueId}
              tone="amber"
              sizeClass={compact ? 'w-4 h-4' : 'w-5 h-5'}
            />
            <span className={`${compact ? 'text-[9px]' : 'text-[11px]'} font-bold text-white truncate`}>
              {liveMaxLoveCombo.nickname || liveMaxLoveCombo.uniqueId}
            </span>
          </div>
          <span className="shrink-0 rounded-md bg-amber-400 px-1.5 py-0.5 text-[10px] font-mono font-black tabular-nums text-slate-950">
            ×{liveMaxLoveCombo.comboCount.toLocaleString('pt-BR')}
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-1">
          <span className={`${compact ? 'text-[8.5px]' : 'text-[10px]'} font-semibold text-slate-300 truncate`}>
            Aguardando combo
          </span>
          <span className="font-mono text-[9.5px] font-black text-amber-300 shrink-0">×0</span>
        </div>
      )}
    </div>
  );

  const renderForceBar = (compact: boolean) => (
    <div
      data-testid="ct-force-bar"
      className={`pointer-events-auto bg-slate-950/92 border border-white/20 rounded-xl text-white shadow-xl ${
        compact || isTightEmbedded ? 'w-full px-2 py-1' : 'w-full max-w-[420px] mx-auto px-2.5 py-1.5'
      }`}
    >
      <div
        className={`flex items-center justify-between gap-1 font-black uppercase tracking-wide mb-1 whitespace-nowrap ${
          compact || isTightEmbedded ? 'text-[8.5px]' : 'text-[10px]'
        }`}
      >
        <span className="inline-flex items-center gap-0.5 text-rose-300">
          <ArrowDown className="w-2.5 h-2.5 text-rose-400 stroke-[3] shrink-0" aria-hidden="true" />
          DESTRUIDORES
          <span className="font-mono tabular-nums text-rose-100">{hud.destroyersPct}%</span>
        </span>
        <span className="text-[9px] font-extrabold text-amber-300">{hud.currentTierLabel}</span>
        <span className="inline-flex items-center gap-0.5 text-emerald-300">
          <span className="font-mono tabular-nums text-emerald-100">{hud.buildersPct}%</span>
          CONSTRUTORES
          <ArrowUp className="w-2.5 h-2.5 text-emerald-400 stroke-[3] shrink-0" aria-hidden="true" />
        </span>
      </div>
      <div className="relative h-2.5 w-full rounded-full overflow-hidden bg-slate-800 border border-white/20 flex">
        <div
          className="h-full bg-gradient-to-r from-rose-600 to-orange-400 transition-all duration-300"
          style={{ width: `${hud.destroyersPct}%` }}
        />
        <div
          className="h-full bg-gradient-to-r from-sky-400 to-emerald-500 transition-all duration-300"
          style={{ width: `${hud.buildersPct}%` }}
        />
        <div aria-hidden="true" className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/85" />
      </div>
    </div>
  );

  return (
    <div
      data-testid="ct-broadcast-hud-overlay"
      className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between ${
        isPortrait
          ? 'px-2 pt-2 pb-1.5'
          : isFullscreen
            ? 'px-4 pt-3 pb-2'
            : 'px-2.5 pt-2.5 pb-1.5'
      }`}
    >
      {/* TOP BROADCAST HEADER */}
      <div className="space-y-1.5">
        {isPortrait ? (
          <>
            {(isFullscreen || showHeaderControls) && (
              <div className="flex flex-wrap items-center gap-1.5">
                {isFullscreen && onExitFullscreen && (
                  <button
                    type="button"
                    data-testid="ct-stage-exit-fullscreen-btn"
                    onClick={onExitFullscreen}
                    className="pointer-events-auto inline-flex items-center gap-1.5 bg-slate-950/90 border border-white/25 rounded-xl px-2.5 py-1 text-xs font-bold text-white hover:bg-slate-900 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Voltar</span>
                  </button>
                )}
                <LiveGameHeaderControls
                  controls={liveControlButtons}
                  isPaused={isPaused}
                  onTogglePause={onTogglePause}
                  onSkipAlert={onSkipAlert}
                  compact
                />
              </div>
            )}

            <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-1">
              <div
                data-testid="ct-stage-victories-card"
                className="pointer-events-auto bg-slate-950/92 border border-amber-400/45 rounded-xl px-2 py-1.5 text-white shadow-lg flex items-center gap-1 shrink-0"
              >
                <Trophy className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                <span className="text-[8px] font-black uppercase text-amber-300">VIT</span>
                <span
                  data-testid="ct-stage-victories-count"
                  className="text-xs font-black font-mono tabular-nums text-white leading-none"
                >
                  {hud.victoryCount}
                </span>
              </div>

              <div
                data-testid="ct-stage-progress-card"
                className="pointer-events-auto bg-slate-950/92 border border-sky-400/50 rounded-xl px-2 py-1.5 text-white shadow-lg flex items-center justify-center shrink-0"
              >
                <p
                  data-testid="ct-stage-wall-progress"
                  className="text-xs font-black font-mono tabular-nums text-white leading-none whitespace-nowrap"
                >
                  {hud.activeBlocksCount}
                  <span className="text-[9.5px] font-bold text-emerald-300">
                    /{WALL_TOTAL_BLOCKS}
                  </span>
                </p>
              </div>

              <div className="min-w-0">{renderHighestComboCard(true)}</div>
            </div>

            {renderForceBar(true)}
            {renderInGameRankings(true)}
          </>
        ) : (
          <div
            className={`grid items-start gap-2 ${
              isFullscreen
                ? 'grid-cols-[minmax(300px,380px)_minmax(280px,1fr)_minmax(190px,225px)]'
                : 'grid-cols-[minmax(0,1.3fr)_minmax(0,1.05fr)_minmax(0,0.8fr)]'
            }`}
          >
            {/* Left: Voltar + Ranking Moedas & Ranking Curtidas */}
            <div className="flex flex-col items-start gap-1.5 min-w-0">
              {(isFullscreen || showHeaderControls) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {isFullscreen && onExitFullscreen && (
                    <button
                      type="button"
                      data-testid="ct-stage-exit-fullscreen-btn"
                      onClick={onExitFullscreen}
                      className="pointer-events-auto inline-flex items-center gap-1.5 bg-slate-950/90 border border-white/25 rounded-xl px-3 py-1 text-xs font-bold text-white hover:bg-slate-900 cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Voltar</span>
                    </button>
                  )}
                  <LiveGameHeaderControls
                    controls={liveControlButtons}
                    isPaused={isPaused}
                    onTogglePause={onTogglePause}
                    onSkipAlert={onSkipAlert}
                    compact
                  />
                </div>
              )}
              {renderInGameRankings(false)}
            </div>

            {/* Center: Wall Progress (30 rows / 300 blocks) + Force Bar */}
            <div className="flex flex-col items-center gap-1.5 min-w-0">
              <div
                data-testid="ct-stage-progress-card"
                className={`pointer-events-auto bg-slate-950/92 border border-sky-400/50 rounded-xl ${
                  isTightEmbedded ? 'px-2.5 py-1 gap-1.5' : 'px-3.5 py-1.5 gap-2.5'
                } text-white shadow-lg flex items-center`}
              >
                <p
                  data-testid="ct-stage-wall-progress"
                  className={`${
                    isTightEmbedded ? 'text-xs' : 'text-base xl:text-lg'
                  } font-black font-mono tabular-nums text-white leading-none whitespace-nowrap`}
                >
                  {hud.activeBlocksCount}
                  <span className={`${isTightEmbedded ? 'text-[10px]' : 'text-xs'} font-bold text-emerald-300`}>
                    /{WALL_TOTAL_BLOCKS} blocos
                  </span>
                </p>
                <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 border-l border-white/15 pl-2 whitespace-nowrap font-mono tabular-nums">
                  Linha {hud.completedRows}/{WALL_ROWS}
                </span>
              </div>

              {renderForceBar(false)}
            </div>

            {/* Right: Vitórias + Maior Combo */}
            <div className="flex flex-col items-end gap-1.5 justify-self-end w-full min-w-0 max-w-[225px]">
              <div
                data-testid="ct-stage-victories-card"
                className={`pointer-events-auto w-full flex items-center justify-between gap-1.5 bg-slate-950/92 border border-amber-400/45 rounded-xl ${
                  isTightEmbedded ? 'px-2 py-1' : 'px-2.5 py-1.5'
                } text-white shadow-lg`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-amber-400 shrink-0">
                    <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <p className="text-[9.5px] font-black uppercase tracking-wider text-amber-300 leading-none truncate">
                    VITÓRIAS
                  </p>
                </div>
                <p
                  data-testid="ct-stage-victories-count"
                  className={`${isTightEmbedded ? 'text-sm' : 'text-lg'} font-black font-mono tabular-nums text-white leading-none`}
                >
                  {hud.victoryCount}
                </p>
              </div>

              <div className="w-full">{renderHighestComboCard(isTightEmbedded)}</div>
            </div>
          </div>
        )}
      </div>

      {/* MIDDLE REGION: LEFT (DESTRUIDORES), CENTER (COUNTDOWN + LIVE CALLOUT), RIGHT (CONSTRUTORES) */}
      <div className="relative flex-1 flex items-start justify-between gap-1.5 pt-1.5 min-h-0">
        {/* LEFT GUIDE PANEL: DESTRUIDORES (read-only live gift rules matching Spiral Tower) */}
        <aside
          data-testid="ct-destroyers-guide-panel"
          aria-label="Presentes dos Destruidores"
          className={`pointer-events-none shrink-0 flex flex-col bg-slate-950/88 border border-rose-500/45 rounded-xl text-white shadow-lg ${
            isPortrait ? 'w-[86px] p-1 gap-1' : 'w-[144px] p-1.5 gap-1'
          }`}
        >
          <div className="flex items-center justify-center gap-1 pb-1 border-b border-rose-500/35">
            <ArrowDown className="w-3 h-3 text-rose-400 stroke-[3] shrink-0" aria-hidden="true" />
            <span className={`${isPortrait ? 'text-[7.5px]' : 'text-[9.5px]'} font-black uppercase tracking-wider text-rose-300 leading-none`}>
              DESTRUIDORES
            </span>
          </div>

          {destroyerGiftRules.map((rule) => {
            const giftName = rule.selectedGiftName || rule.label;
            const hazardText = getHazardLabelPtBr(rule.hazardType);
            return (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-1 bg-rose-950/75 border border-rose-500/35 rounded-lg px-1.5 py-1"
              >
                <div className="flex items-center gap-1 min-w-0">
                  <HudGiftIcon
                    imageUrl={rule.selectedGiftImageUrl}
                    alt={giftName}
                    tone="rose"
                    sizeClass={isPortrait ? 'w-5 h-5' : 'w-7 h-7'}
                  />
                  {rule.requiredQuantity > 1 && (
                    <span className="font-mono text-[8.5px] font-black text-rose-200">
                      {rule.requiredQuantity}×
                    </span>
                  )}
                </div>
                <span className={`${isPortrait ? 'text-[8px]' : 'text-[9.5px]'} font-extrabold text-rose-100 truncate`}>
                  {hazardText}
                </span>
              </div>
            );
          })}
        </aside>

        {/* CENTER: TOP 10s COUNTDOWN + LIVE INTERACTION CALLOUT */}
        <div className="flex-1 min-w-0 flex flex-col items-center gap-2 px-1">
          {hud.matchPhase === 'countdown' && (
            <div
              data-testid="ct-top-countdown-overlay"
              className="pointer-events-none bg-slate-950/92 border-2 border-amber-400 rounded-2xl px-4 py-2.5 text-center shadow-[0_0_30px_rgba(250,204,21,0.35)] min-w-[200px] max-w-[280px]"
            >
              <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                PAREDE NO TOPO! DEFENDA
              </p>
              <p
                data-testid="ct-top-countdown-number"
                className="font-display text-4xl sm:text-5xl font-black font-mono tabular-nums text-white leading-none my-1"
              >
                {hud.topCountdownDisplaySec}s
              </p>
              <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden border border-amber-400/40">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-100"
                  style={{
                    width: `${Math.min(100, Math.max(0, (hud.topCountdownRemainingMs / TOP_VICTORY_COUNTDOWN_MS) * 100))}%`,
                  }}
                />
              </div>
            </div>
          )}

          {hud.activeCallout && (
            <div
              data-testid="ct-stage-live-callout"
              className={`rounded-xl border px-2.5 py-1.5 shadow-xl max-w-[270px] flex items-center gap-2 ${
                hud.activeCallout.side === 'builders'
                  ? 'bg-[#071525]/92 border-emerald-400/55 text-white'
                  : 'bg-[#1D0B12]/92 border-rose-400/60 text-white'
              }`}
            >
              <HudMiniAvatar
                avatarUrl={hud.activeCallout.viewerAvatar}
                name={hud.activeCallout.viewerName}
                tone={hud.activeCallout.side === 'builders' ? 'emerald' : 'rose'}
                sizeClass="w-5 h-5"
              />
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[9px] font-black uppercase tracking-wider leading-none ${
                    hud.activeCallout.side === 'builders' ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {hud.activeCallout.side === 'builders' ? 'CONSTRUTORES' : 'DESTRUIDORES'} ·{' '}
                  {hud.activeCallout.actionLabel}
                </p>
                <p className="text-[10.5px] font-bold text-white truncate leading-tight mt-0.5">
                  {hud.activeCallout.message}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT GUIDE PANEL: CONSTRUTORES (social interactions + configured gifts) */}
        <aside
          data-testid="ct-builders-guide-panel"
          aria-label="Interações e presentes dos Construtores"
          className={`pointer-events-none shrink-0 flex flex-col bg-slate-950/88 border border-emerald-500/45 rounded-xl text-white shadow-lg ${
            isPortrait ? 'w-[86px] p-1 gap-1' : 'w-[144px] p-1.5 gap-1'
          }`}
        >
          <div className="flex items-center justify-center gap-1 pb-1 border-b border-emerald-500/35">
            <ArrowUp className="w-3 h-3 text-emerald-400 stroke-[3] shrink-0" aria-hidden="true" />
            <span className={`${isPortrait ? 'text-[7.5px]' : 'text-[9.5px]'} font-black uppercase tracking-wider text-emerald-300 leading-none`}>
              CONSTRUTORES
            </span>
          </div>

          {/* Social actions: Curtidas, Compartilhar, Seguir */}
          <div className="flex items-center justify-between gap-1 bg-emerald-950/75 border border-emerald-400/40 rounded-lg px-1.5 py-0.5">
            <span className="inline-flex items-center gap-1 min-w-0">
              <Heart className="w-3 h-3 text-rose-300 shrink-0" aria-hidden="true" />
              <span className={`${isPortrait ? 'text-[7.5px]' : 'text-[9px]'} font-bold text-white truncate`}>
                {socialRules.likesThreshold} Likes
              </span>
            </span>
            <span className="font-mono text-[9px] font-black text-emerald-200 shrink-0">
              +{socialRules.likesBlocks}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1 bg-emerald-950/75 border border-emerald-400/40 rounded-lg px-1.5 py-0.5">
            <span className="inline-flex items-center gap-1 min-w-0">
              <Share2 className="w-3 h-3 text-sky-300 shrink-0" aria-hidden="true" />
              <span className={`${isPortrait ? 'text-[7.5px]' : 'text-[9px]'} font-bold text-white truncate`}>
                Compart.
              </span>
            </span>
            <span className="font-mono text-[9px] font-black text-emerald-200 shrink-0">
              +{socialRules.shareBlocks}
            </span>
          </div>

          <div className="flex items-center justify-between gap-1 bg-emerald-950/75 border border-emerald-400/40 rounded-lg px-1.5 py-0.5">
            <span className="inline-flex items-center gap-1 min-w-0">
              <UserPlus className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
              <span className={`${isPortrait ? 'text-[7.5px]' : 'text-[9px]'} font-bold text-white truncate`}>
                Seguir
              </span>
            </span>
            <span className="font-mono text-[9px] font-black text-emerald-200 shrink-0">
              +{socialRules.followBlocks}
            </span>
          </div>

          {builderGiftRules.map((rule) => {
            const giftName = rule.selectedGiftName || rule.label;
            return (
              <div
                key={rule.id}
                className="flex items-center justify-between gap-1 bg-emerald-950/75 border border-emerald-500/35 rounded-lg px-1.5 py-0.5"
              >
                <div className="flex items-center gap-1 min-w-0">
                  <HudGiftIcon
                    imageUrl={rule.selectedGiftImageUrl}
                    alt={giftName}
                    tone="emerald"
                    sizeClass={isPortrait ? 'w-5 h-5' : 'w-6 h-6'}
                  />
                  {rule.requiredQuantity > 1 && (
                    <span className="font-mono text-[8.5px] font-black text-emerald-200">
                      {rule.requiredQuantity}×
                    </span>
                  )}
                </div>
                <span className="font-mono text-[9.5px] font-black text-emerald-100 shrink-0">
                  +{rule.blockAmount}
                </span>
              </div>
            );
          })}
        </aside>
      </div>

      {/* BOTTOM REGION: Active Buffs + Official Footer Watermark matching Spiral Tower */}
      <div className="relative z-30 flex flex-col items-center gap-1 pt-1">
        {(hud.shieldRemainingSec > 0 || hud.buildBoostRemainingSec > 0) && (
          <div className="flex items-center gap-1.5">
            {hud.shieldRemainingSec > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-cyan-950/92 border border-cyan-400/55 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                <Shield className="w-3 h-3" aria-hidden="true" />
                Escudo {hud.shieldRemainingSec}s
              </span>
            )}
            {hud.buildBoostRemainingSec > 0 && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-amber-950/92 border border-amber-400/55 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                <Zap className="w-3 h-3" aria-hidden="true" />
                Turbo {hud.buildBoostRemainingSec}s
              </span>
            )}
          </div>
        )}
        <GameFooterWatermark
          tone="dark"
          testId="ct-site-watermark"
          livePixAddress={livepixPublicAddress || null}
        />
      </div>
    </div>
  );
}
