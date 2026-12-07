import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Coins,
  Flame,
  Gift,
  Heart,
  Share2,
  Snowflake,
  Trophy,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import {
  LIVE_INTERACTION_SLOT_DEFS,
  type CommunityLiveSlotsMap,
  type LiveInteractionCategory,
} from '../../game/communityTower/liveInteractionSlots';
import {
  TOP_VICTORY_COUNTDOWN_MS,
  WALL_TOTAL_BLOCKS,
  type CommunityTowerGiftRule,
  type CommunityTowerHudSnapshot,
  type CommunityTowerSocialRules,
} from '../../game/communityTower/types';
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
  liveInteractionSlots?: CommunityLiveSlotsMap;
  expandedSlotIds?: Record<LiveInteractionCategory, string | null>;
}

function HudMiniAvatar({
  avatarUrl,
  name,
  tone,
  sizeClass,
}: {
  avatarUrl?: string | null;
  name: string;
  tone: 'amber' | 'rose' | 'emerald' | 'sky';
  sizeClass: string;
}) {
  const [stage, setStage] = useState<'proxy' | 'direct' | 'fallback'>('proxy');
  const trimmedUrl = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
  const proxyUrl = useMemo(
    () => (trimmedUrl ? buildGiftImageProxyUrl(trimmedUrl) : null),
    [trimmedUrl],
  );
  const directSafeUrl = useMemo(() => {
    if (!trimmedUrl) return null;
    if (
      trimmedUrl.startsWith('https://') ||
      trimmedUrl.startsWith('http://') ||
      trimmedUrl.startsWith('/') ||
      trimmedUrl.startsWith('data:image/')
    ) {
      return trimmedUrl;
    }
    return null;
  }, [trimmedUrl]);

  useEffect(() => {
    setStage(proxyUrl ? 'proxy' : directSafeUrl ? 'direct' : 'fallback');
  }, [proxyUrl, directSafeUrl]);

  const activeSrc =
    stage === 'proxy' && proxyUrl
      ? proxyUrl
      : stage === 'direct' && directSafeUrl
        ? directSafeUrl
        : null;

  const initial = (name || '?').replace(/^@+/, '').trim().slice(0, 1).toUpperCase() || 'U';
  const toneClass =
    tone === 'amber'
      ? 'border-amber-400 bg-gradient-to-br from-amber-500 to-orange-700 text-white'
      : tone === 'rose'
        ? 'border-rose-400 bg-gradient-to-br from-rose-500 to-pink-700 text-white'
        : tone === 'emerald'
          ? 'border-emerald-400 bg-gradient-to-br from-emerald-500 to-teal-700 text-white'
          : 'border-sky-300 bg-gradient-to-br from-sky-500 to-blue-700 text-white';

  if (!activeSrc || stage === 'fallback') {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-full border shrink-0 inline-flex items-center justify-center text-[9px] font-black shadow-sm ${toneClass}`}
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={activeSrc}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'proxy' && directSafeUrl && directSafeUrl !== proxyUrl) {
          setStage('direct');
        } else {
          setStage('fallback');
        }
      }}
      className={`${sizeClass} rounded-full object-cover border shrink-0 bg-slate-800 shadow-sm ${
        tone === 'amber'
          ? 'border-amber-400'
          : tone === 'rose'
            ? 'border-rose-400'
            : tone === 'emerald'
              ? 'border-emerald-400'
              : 'border-sky-300'
      }`}
    />
  );
}


function HudGiftIcon({
  imageUrl,
  alt,
  sizeClass,
  tone,
}: {
  imageUrl?: string | null;
  alt: string;
  sizeClass: string;
  tone: 'emerald' | 'rose' | 'amber';
}) {
  const [stage, setStage] = useState<'primary' | 'proxy' | 'fallback'>('primary');
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const isRemoteHttps = trimmed.startsWith('https://');
  const proxyUrl = useMemo(
    () => (isRemoteHttps ? buildGiftImageProxyUrl(trimmed) : null),
    [isRemoteHttps, trimmed],
  );

  useEffect(() => {
    setStage('primary');
  }, [trimmed]);

  let activeSrc: string | null = null;
  if (isRemoteHttps) {
    if (stage === 'primary') {
      activeSrc = proxyUrl ?? trimmed;
    } else if (stage === 'proxy') {
      activeSrc = trimmed;
    }
  } else if (trimmed.startsWith('/')) {
    activeSrc = trimmed;
  }

  if (!activeSrc || stage === 'fallback') {
    return (
      <span
        className={`${sizeClass} rounded-md border inline-flex items-center justify-center shrink-0 ${
          tone === 'emerald'
            ? 'border-emerald-400/50 bg-emerald-950/80 text-emerald-300'
            : tone === 'rose'
              ? 'border-rose-400/50 bg-rose-950/80 text-rose-300'
              : 'border-amber-400/50 bg-amber-950/80 text-amber-300'
        }`}
        title={alt}
      >
        <Gift className="w-3/4 h-3/4" aria-hidden="true" />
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
        if (stage === 'primary' && trimmed) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className={`${sizeClass} object-contain shrink-0 select-none rounded-sm drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]`}
    />
  );
}

/**
 * 5 dedicated vertical center interaction cards replicated faithfully from Torre Espiral 3D:
 * 1. Seguidores, 2. Curtidas, 3. Presentes, 4. Compartilhamentos, 5. Entrou na live.
 * Each category auto-collapses independently after 3 seconds and newer events replace immediately.
 */
function CenterLiveInteractionStack({
  liveInteractionSlots,
  expandedSlotIds,
  isPortrait,
  isCameraSplitActive,
}: {
  liveInteractionSlots?: CommunityLiveSlotsMap;
  expandedSlotIds?: Record<LiveInteractionCategory, string | null>;
  isPortrait: boolean;
  isCameraSplitActive: boolean;
}) {
  if (!liveInteractionSlots || !expandedSlotIds) return null;

  const visibleSlots = LIVE_INTERACTION_SLOT_DEFS.filter((slotMeta) => {
    const slotEntry = liveInteractionSlots[slotMeta.category];
    return Boolean(slotEntry) && expandedSlotIds[slotMeta.category] === slotEntry!.item.queueId;
  });

  if (visibleSlots.length === 0) return null;

  const compactCard = isPortrait || isCameraSplitActive;

  return (
    <div
      data-testid="ct-center-social-feed"
      aria-label="Interações ao vivo da transmissão"
      className="w-full flex flex-col items-center gap-1.5"
    >
      {visibleSlots.map((slotMeta) => {
        const slotEntry = liveInteractionSlots[slotMeta.category]!;
        const item = slotEntry.item;
        const activeBorderClass =
          slotMeta.category === 'gift'
            ? item.polarity === 'negative'
              ? 'border-rose-400/90 bg-slate-950/94 text-white'
              : item.polarity === 'positive'
                ? 'border-emerald-400/90 bg-slate-950/94 text-white'
                : 'border-amber-400/90 bg-slate-950/94 text-white'
            : slotMeta.borderActive;
        const activeLabelColor =
          slotMeta.category === 'gift'
            ? item.polarity === 'negative'
              ? 'text-rose-300'
              : item.polarity === 'positive'
                ? 'text-emerald-300'
                : 'text-amber-300'
            : slotMeta.labelColor;
        const showRepeatBadge = slotMeta.category === 'gift' && item.repeatCount > 1;
        const avatarTone =
          slotMeta.category === 'gift'
            ? item.polarity === 'negative'
              ? ('rose' as const)
              : item.polarity === 'positive'
                ? ('emerald' as const)
                : ('amber' as const)
            : slotMeta.avatarTone;

        const renderSlotSymbol = (sizeClass: string) => {
          switch (slotMeta.category) {
            case 'follower':
              return <UserPlus className={sizeClass} aria-hidden="true" />;
            case 'like':
              return <Heart className={sizeClass} aria-hidden="true" />;
            case 'gift':
              return <Gift className={sizeClass} aria-hidden="true" />;
            case 'share':
              return <Share2 className={sizeClass} aria-hidden="true" />;
            case 'member':
              return <Users className={sizeClass} aria-hidden="true" />;
          }
        };

        return (
          <div
            key={slotMeta.category}
            data-testid={`ct-interaction-slot-${slotMeta.category}`}
            data-expanded="true"
            title={slotMeta.title}
            className={`pointer-events-auto rounded-xl border shadow-lg backdrop-blur-sm overflow-hidden w-full max-w-[148px] sm:max-w-[260px] transition-all duration-150 ${
              compactCard ? 'px-1.5 py-1' : 'px-2.5 py-1.5'
            } ${activeBorderClass}`}
          >
            {compactCard ? (
              <div className="flex flex-col gap-0.5 min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <HudMiniAvatar
                    avatarUrl={item.senderAvatarUrl}
                    name={item.senderNickname}
                    tone={avatarTone}
                    sizeClass="w-4 h-4"
                  />
                  <span className="text-[9.5px] font-bold text-white truncate leading-tight">
                    {item.senderNickname}
                    {showRepeatBadge ? ` ×${item.repeatCount}` : ''}
                  </span>
                </div>
                <div className="flex items-center gap-1 min-w-0">
                  {slotMeta.category === 'gift' && item.giftImageUrl ? (
                    <HudGiftIcon
                      imageUrl={item.giftImageUrl}
                      alt={item.giftName || 'Presente'}
                      tone={
                        item.polarity === 'negative'
                          ? 'rose'
                          : item.polarity === 'positive'
                            ? 'emerald'
                            : 'amber'
                      }
                      sizeClass="w-5 h-5"
                    />
                  ) : (
                    <span className={`shrink-0 ${activeLabelColor}`}>
                      {renderSlotSymbol('w-3 h-3')}
                    </span>
                  )}
                  <span className={`text-[8.5px] font-black leading-tight break-words min-w-0 ${activeLabelColor}`}>
                    {item.effectLabel}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 min-w-0">
                <HudMiniAvatar
                  avatarUrl={item.senderAvatarUrl}
                  name={item.senderNickname}
                  tone={avatarTone}
                  sizeClass="w-7 h-7"
                />
                {slotMeta.category === 'gift' && item.giftImageUrl ? (
                  <HudGiftIcon
                    imageUrl={item.giftImageUrl}
                    alt={item.giftName || 'Presente'}
                    tone={
                      item.polarity === 'negative'
                        ? 'rose'
                        : item.polarity === 'positive'
                          ? 'emerald'
                          : 'amber'
                    }
                    sizeClass="w-8 h-8"
                  />
                ) : (
                  <span className={`shrink-0 ${activeLabelColor}`}>
                    {renderSlotSymbol('w-4 h-4')}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate leading-tight">
                    {item.senderNickname}
                    {showRepeatBadge ? ` · ×${item.repeatCount}` : ''}
                  </p>
                  <p className={`text-[11px] font-black leading-tight break-words ${activeLabelColor}`}>
                    {item.effectLabel}
                  </p>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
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
  liveInteractionSlots,
  expandedSlotIds,
}: CommunityTowerBroadcastHudProps) {
  const activeBuilders = builderGiftRules.filter((r) => r.active !== false).slice(0, 7);
  const activeDestroyers = destroyerGiftRules.filter((r) => r.active !== false).slice(0, 7);
  const countFormatted = hud.activeBlocksCount.toLocaleString('pt-BR');
  const totalFormatted = WALL_TOTAL_BLOCKS.toLocaleString('pt-BR');
  const shareTriggerLabel =
    socialRules.shareThreshold <= 1
      ? '1 compartilhamento'
      : `${socialRules.shareThreshold} compartilhamentos`;

  const renderInGameRankings = (compact: boolean, ultraCompact = false) => (
    <div
      data-testid="ct-ingame-rankings"
      className={`pointer-events-auto grid grid-cols-2 ${ultraCompact ? 'gap-1' : 'gap-1.5'} w-full`}
    >
      {/* Ranking Moedas (3 Primeiros) */}
      <div
        data-testid="ct-ingame-gift-ranking"
        className={`bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-amber-400/35 rounded-xl text-white shadow-[0_0_16px_rgba(245,158,11,0.16)] min-w-0 ${
          ultraCompact ? 'px-1.5 py-0.5' : compact ? 'px-2 py-1' : 'px-2 py-1.5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 pb-0.5 mb-0.5 border-b border-amber-400/25">
          <div className="flex items-center gap-1 min-w-0">
            <Coins
              className={`${ultraCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-amber-400 shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${
                ultraCompact
                  ? 'text-[8px]'
                  : compact
                    ? 'text-[8.5px] sm:text-[9.5px]'
                    : 'text-[9.5px] xl:text-[10px]'
              } font-black uppercase tracking-tight text-amber-300 whitespace-nowrap`}
            >
              Ranking Moedas
            </span>
          </div>
          <span className="text-[7px] font-bold text-amber-400/85 uppercase whitespace-nowrap shrink-0">
            3 PRIMEIROS
          </span>
        </div>
        {liveCoinRankings.length === 0 ? (
          <p
            className={`${
              ultraCompact ? 'text-[8.5px]' : 'text-[9.5px] sm:text-[10.5px]'
            } text-slate-300 py-0.5`}
          >
            Aguardando moedas
          </p>
        ) : (
          <div className={ultraCompact || compact ? 'space-y-0.5' : 'space-y-1'}>
            {liveCoinRankings.slice(0, 3).map((row) => (
              <div
                key={`ct-coin-${row.uniqueId || row.rank}`}
                className={`flex items-center justify-between gap-1 rounded-md px-1 py-0.5 ${
                  row.rank === 1 ? 'bg-white/10 border border-white/15' : 'border border-transparent'
                } ${ultraCompact ? 'text-[9px]' : 'text-[10px] sm:text-xs'} leading-tight min-w-0`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <strong className="font-mono text-amber-400 shrink-0">{row.rank}.</strong>
                  <HudMiniAvatar
                    avatarUrl={row.avatarUrl}
                    name={row.nickname}
                    tone="amber"
                    sizeClass={ultraCompact ? 'w-3.5 h-3.5' : compact ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.nickname}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-amber-300 shrink-0">
                  {row.coins.toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Ranking Curtidas (3 Primeiros) */}
      <div
        data-testid="ct-ingame-like-ranking"
        className={`bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-rose-400/35 rounded-xl text-white shadow-[0_0_16px_rgba(244,63,94,0.16)] min-w-0 ${
          ultraCompact ? 'px-1.5 py-0.5' : compact ? 'px-2 py-1' : 'px-2 py-1.5'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-1 gap-y-0.5 pb-0.5 mb-0.5 border-b border-rose-400/25">
          <div className="flex items-center gap-1 min-w-0">
            <Heart
              className={`${ultraCompact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-rose-400 shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${
                ultraCompact
                  ? 'text-[8px]'
                  : compact
                    ? 'text-[8.5px] sm:text-[9.5px]'
                    : 'text-[9.5px] xl:text-[10px]'
              } font-black uppercase tracking-tight text-rose-300 whitespace-nowrap`}
            >
              Ranking Curtidas
            </span>
          </div>
          <span className="text-[7px] font-bold text-rose-400/85 uppercase whitespace-nowrap shrink-0">
            3 PRIMEIROS
          </span>
        </div>
        {liveLikeRankings.length === 0 ? (
          <p
            className={`${
              ultraCompact ? 'text-[8.5px]' : 'text-[9.5px] sm:text-[10.5px]'
            } text-slate-300 py-0.5`}
          >
            Aguardando curtidas
          </p>
        ) : (
          <div className={ultraCompact || compact ? 'space-y-0.5' : 'space-y-1'}>
            {liveLikeRankings.slice(0, 3).map((row) => (
              <div
                key={`ct-like-${row.uniqueId || row.rank}`}
                className={`flex items-center justify-between gap-1 rounded-md px-1 py-0.5 ${
                  row.rank === 1 ? 'bg-white/10 border border-white/15' : 'border border-transparent'
                } ${ultraCompact ? 'text-[9px]' : 'text-[10px] sm:text-xs'} leading-tight min-w-0`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <strong className="font-mono text-rose-400 shrink-0">{row.rank}.</strong>
                  <HudMiniAvatar
                    avatarUrl={row.avatarUrl}
                    name={row.nickname}
                    tone="rose"
                    sizeClass={ultraCompact ? 'w-3.5 h-3.5' : compact ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                  />
                  <span className="truncate text-slate-100 font-semibold">{row.nickname}</span>
                </div>
                <span className="font-mono font-bold tabular-nums text-rose-300 shrink-0">
                  {row.likeCount.toLocaleString('pt-BR')}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  const renderHighestLoveComboWidget = (compact: boolean) => (
    <div
      data-testid="ct-highest-love-combo-card"
      className={`pointer-events-auto relative overflow-hidden rounded-xl border bg-slate-950/92 border-amber-400/55 text-white shadow-[0_0_16px_rgba(245,158,11,0.2)] ${
        compact ? 'px-2 py-1' : 'px-3 py-1.5'
      }`}
    >
      <div className="flex items-center gap-1 border-b border-white/15 pb-0.5 mb-1">
        <Flame
          className={`${compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} text-amber-400 shrink-0`}
          aria-hidden="true"
        />
        <span
          className={`${
            compact ? 'text-[8px]' : 'text-[9.5px]'
          } font-black uppercase tracking-wider text-amber-300 truncate`}
        >
          MAIOR COMBO
        </span>
      </div>

      {liveMaxLoveCombo ? (
        <div className="flex items-center justify-between gap-1.5 min-w-0">
          <div className="flex items-center gap-1 min-w-0 flex-1">
            <HudMiniAvatar
              avatarUrl={liveMaxLoveCombo.avatarUrl}
              name={liveMaxLoveCombo.nickname}
              tone="amber"
              sizeClass={compact ? 'w-4.5 h-4.5' : 'w-6 h-6'}
            />
            <p
              className={`${
                compact ? 'text-[9.5px]' : 'text-xs'
              } font-bold text-white truncate leading-tight`}
            >
              {liveMaxLoveCombo.nickname}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {liveMaxLoveCombo.giftImageUrl && (
              <HudGiftIcon
                imageUrl={liveMaxLoveCombo.giftImageUrl}
                alt={liveMaxLoveCombo.giftName || 'Presente'}
                tone="amber"
                sizeClass={compact ? 'w-4 h-4' : 'w-5 h-5'}
              />
            )}
            <span
              className={`shrink-0 rounded-md bg-amber-400 ${
                compact ? 'px-1 py-0.5 text-[9.5px]' : 'px-1.5 py-0.5 text-xs'
              } font-mono font-black tabular-nums text-slate-950 shadow-sm`}
            >
              ×{(Number(liveMaxLoveCombo.comboCount) || 0).toLocaleString('pt-BR')}
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={`${
              compact ? 'text-[8.5px]' : 'text-[10px]'
            } font-semibold text-slate-300 truncate`}
          >
            Aguardando combo
          </span>
          <span className="font-mono text-[9.5px] font-black text-amber-300 shrink-0">×0</span>
        </div>
      )}
    </div>
  );

  // Power bar: strictly DESTRUIDORES (left) vs CONSTRUTORES (right), live-only scoring
  const renderRoundPowerBar = (compact: boolean, ultraCompact = false) => (
    <div
      data-testid="ct-round-power-bar"
      className={`pointer-events-auto bg-gradient-to-b from-slate-950/92 to-slate-900/90 border border-white/25 rounded-xl text-white shadow-[0_0_22px_rgba(15,23,42,0.85)] ${
        ultraCompact
          ? 'w-full px-1.5 py-1'
          : compact
            ? 'w-full px-2 py-1.5'
            : 'w-full max-w-[490px] mx-auto px-2 py-1.5 xl:px-2.5 xl:py-2'
      }`}
    >
      <div className="flex items-center gap-1.5 xl:gap-2">
        {/* Destruidores Live Score */}
        <div
          data-testid="ct-destroyers-score"
          title={`Destruidores: ${hud.totalDestroyedBricks.toLocaleString('pt-BR')}`}
          className={`shrink-0 ${
            ultraCompact
              ? 'min-w-[26px] h-6 px-1'
              : compact
                ? 'min-w-[30px] h-7 sm:h-8 px-1.5'
                : 'min-w-[32px] xl:min-w-[40px] h-7 xl:h-9 px-1.5 xl:px-2'
          } rounded-lg bg-rose-500/25 border border-rose-400/65 shadow-[0_0_12px_rgba(244,63,94,0.3)] flex items-center justify-center`}
        >
          <span
            className={`font-mono ${
              ultraCompact ? 'text-[11px]' : compact ? 'text-xs sm:text-sm' : 'text-xs xl:text-base'
            } font-black tabular-nums text-rose-100 leading-none`}
          >
            {hud.totalDestroyedBricks.toLocaleString('pt-BR')}
          </span>
        </div>

        {/* Center Labels + Tug-of-War Force Bar */}
        <div className="flex-1 min-w-0">
          <div
            className={`flex items-center justify-between gap-1 font-black uppercase tracking-tight mb-1 whitespace-nowrap ${
              ultraCompact
                ? 'text-[7.5px]'
                : compact
                  ? 'text-[8px] sm:text-[9.5px]'
                  : 'text-[8.5px] xl:text-[10.5px]'
            }`}
          >
            <span className="flex items-center gap-0.5 text-rose-300 min-w-0 overflow-hidden">
              <ArrowDown
                className="w-2.5 h-2.5 xl:w-3 xl:h-3 text-rose-400 stroke-[3] shrink-0"
                aria-hidden="true"
              />
              <span className="shrink-0">DESTRUIDORES</span>
              <span className="font-mono tabular-nums text-rose-100 shrink-0">
                {hud.destroyersPct}%
              </span>
            </span>

            <span className="flex items-center justify-end gap-0.5 text-emerald-300 min-w-0 overflow-hidden">
              <span className="font-mono tabular-nums text-emerald-100 shrink-0">
                {hud.buildersPct}%
              </span>
              <span className="shrink-0">CONSTRUTORES</span>
              <ArrowUp
                className="w-2.5 h-2.5 xl:w-3 xl:h-3 text-emerald-400 stroke-[3] shrink-0"
                aria-hidden="true"
              />
            </span>
          </div>

          <div className="relative h-3 sm:h-3.5 xl:h-4 w-full rounded-full overflow-hidden bg-slate-800 border border-white/25 flex shadow-inner">
            <div
              className="h-full bg-gradient-to-r from-rose-600 via-rose-500 to-rose-400 transition-all duration-300 shadow-[0_0_12px_rgba(244,63,94,0.5)]"
              style={{ width: `${hud.destroyersPct}%` }}
            />
            <div
              className="h-full bg-gradient-to-r from-emerald-400 via-emerald-500 to-emerald-600 transition-all duration-300 shadow-[0_0_12px_rgba(16,185,129,0.5)]"
              style={{ width: `${hud.buildersPct}%` }}
            />
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/85 pointer-events-none"
            />
          </div>
        </div>

        {/* Construtores Live Score */}
        <div
          data-testid="ct-builders-score"
          title={`Construtores: ${hud.totalBuiltBricks.toLocaleString('pt-BR')}`}
          className={`shrink-0 ${
            ultraCompact
              ? 'min-w-[26px] h-6 px-1'
              : compact
                ? 'min-w-[30px] h-7 sm:h-8 px-1.5'
                : 'min-w-[32px] xl:min-w-[40px] h-7 xl:h-9 px-1.5 xl:px-2'
          } rounded-lg bg-emerald-500/25 border border-emerald-400/65 shadow-[0_0_12px_rgba(16,185,129,0.3)] flex items-center justify-center`}
        >
          <span
            className={`font-mono ${
              ultraCompact ? 'text-[11px]' : compact ? 'text-xs sm:text-sm' : 'text-xs xl:text-base'
            } font-black tabular-nums text-emerald-100 leading-none`}
          >
            {hud.totalBuiltBricks.toLocaleString('pt-BR')}
          </span>
        </div>
      </div>
    </div>
  );

  // Balanced side panel width so full-word social labels & effect rows fit cleanly without clipping
  const sidePanelWidthClass = isCameraSplitActive
    ? 'w-[130px] sm:w-[140px]'
    : isPortrait
      ? 'w-[138px] sm:w-[152px]'
      : 'w-[190px] xl:w-[208px]';

  return (
    <div
      data-testid="ct-broadcast-hud"
      className={`pointer-events-none absolute inset-0 z-10 flex flex-col justify-between select-none ${
        isCameraSplitActive
          ? 'px-1.5 pt-1 pb-1'
          : isPortrait
            ? isFullscreen
              ? 'px-1.5 pt-6 pb-1.5'
              : 'px-2 pt-3 pb-2'
            : isFullscreen
              ? 'px-3 sm:px-5 pt-5 pb-2.5 md:pt-5 md:pb-3'
              : 'p-2.5 sm:p-3'
      }`}
    >
      {/* ==================== TOP HEADER REGION (Exact Torre 3D Visual Standard) ==================== */}
      <div className={isCameraSplitActive || isPortrait ? 'space-y-1' : 'space-y-1.5'}>
        {isPortrait || isCameraSplitActive ? (
          <>
            {!isCameraSplitActive && isFullscreen && (
              <div className="flex flex-wrap items-center justify-start gap-1.5">
                {onExitFullscreen && (
                  <button
                    type="button"
                    onClick={onExitFullscreen}
                    className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[34px] bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-lg cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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

            {/* Row 1: Vitórias + Progress Counter + Maior Combo */}
            <div className="grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-1">
              <div
                className={`pointer-events-auto bg-slate-950/88 border border-amber-400/45 rounded-xl ${
                  isCameraSplitActive ? 'px-1.5 py-1' : 'px-2 py-1.5'
                } text-white shadow-lg flex items-center gap-1 shrink-0`}
              >
                <Trophy className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                <div className="flex items-baseline gap-1">
                  <span className="text-[8.5px] font-black uppercase tracking-wider text-amber-300">
                    VITÓRIAS
                  </span>
                  <span
                    className={`${
                      isCameraSplitActive ? 'text-xs' : 'text-xs sm:text-sm'
                    } font-black font-mono tabular-nums text-white leading-none`}
                  >
                    {hud.victoryCount}
                  </span>
                </div>
              </div>

              <div
                data-testid="ct-hud-progress-card"
                title={`${countFormatted} de ${totalFormatted}`}
                className={`pointer-events-auto bg-slate-950/88 border border-sky-400/45 rounded-xl ${
                  isCameraSplitActive ? 'px-2 py-1' : 'px-2 py-1.5'
                } text-white shadow-[0_0_14px_rgba(56,189,248,0.22)] flex flex-col items-center justify-center shrink-0`}
              >
                <p
                  className={`${
                    isCameraSplitActive ? 'text-xs' : 'text-sm sm:text-base'
                  } font-black font-mono tabular-nums text-white leading-none whitespace-nowrap`}
                >
                  {countFormatted}
                  <span
                    className={`${
                      isCameraSplitActive ? 'text-[9.5px]' : 'text-[10.5px]'
                    } font-bold text-slate-300`}
                  >
                    /{totalFormatted}
                  </span>
                </p>
              </div>

              <div className="min-w-0">{renderHighestLoveComboWidget(true)}</div>
            </div>

            {renderRoundPowerBar(true, isCameraSplitActive)}
            {renderInGameRankings(true, isCameraSplitActive)}
          </>
        ) : (
          <>
            {/* Mobile (< md) stacked header */}
            <div className="md:hidden space-y-1.5">
              {isFullscreen && (
                <div className="flex flex-wrap items-center justify-start gap-1.5">
                  {onExitFullscreen && (
                    <button
                      type="button"
                      onClick={onExitFullscreen}
                      className="pointer-events-auto shrink-0 inline-flex items-center gap-1.5 min-h-[36px] bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-lg cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
                <div className="pointer-events-auto bg-slate-950/88 border border-amber-400/45 rounded-xl px-2 py-1.5 text-white shadow-lg flex items-center gap-1 shrink-0">
                  <Trophy className="w-3 h-3 text-amber-400 shrink-0" aria-hidden="true" />
                  <div className="flex items-baseline gap-1">
                    <span className="text-[8.5px] font-black uppercase tracking-wider text-amber-300">
                      VITÓRIAS
                    </span>
                    <span className="text-xs sm:text-sm font-black font-mono tabular-nums text-white leading-none">
                      {hud.victoryCount}
                    </span>
                  </div>
                </div>

                <div
                  data-testid="ct-hud-progress-card"
                  className="pointer-events-auto bg-slate-950/88 border border-sky-400/45 rounded-xl px-2 py-1.5 text-white shadow-lg flex items-center justify-center shrink-0"
                >
                  <p className="text-sm sm:text-base font-black font-mono tabular-nums text-white leading-none whitespace-nowrap">
                    {countFormatted}
                    <span className="text-[10.5px] font-bold text-slate-300">
                      /{totalFormatted}
                    </span>
                  </p>
                </div>

                <div className="min-w-0">{renderHighestLoveComboWidget(true)}</div>
              </div>

              {renderRoundPowerBar(true)}
              {renderInGameRankings(true)}
            </div>

            {/* Desktop (>= md) 3-Column Header matching Torre Espiral 3D */}
            <div className="hidden md:grid md:grid-cols-[minmax(250px,315px)_minmax(310px,1fr)_minmax(185px,220px)] items-start gap-2.5 xl:gap-3">
              {/* Left Column: Voltar (fullscreen) + Rankings */}
              <div className="flex flex-col items-start gap-1.5">
                {isFullscreen && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {onExitFullscreen && (
                      <button
                        type="button"
                        onClick={onExitFullscreen}
                        className="pointer-events-auto inline-flex items-center gap-1.5 bg-slate-950/84 border border-white/25 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-lg cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Voltar</span>
                      </button>
                    )}
                    <LiveGameHeaderControls
                      controls={liveControlButtons}
                      isPaused={isPaused}
                      onTogglePause={onTogglePause}
                      onSkipAlert={onSkipAlert}
                    />
                  </div>
                )}
                {renderInGameRankings(false)}
              </div>

              {/* Center Column: Progress Counter + Round Power Bar */}
              <div className="flex flex-col items-center gap-1.5 min-w-0">
                <div
                  data-testid="ct-hud-progress-card"
                  title={`${countFormatted} de ${totalFormatted}`}
                  className="pointer-events-auto bg-slate-950/88 border border-sky-400/50 rounded-xl px-4 py-1.5 text-white shadow-[0_0_16px_rgba(56,189,248,0.25)] flex items-center justify-center"
                >
                  <p className="text-lg xl:text-xl font-black font-mono tabular-nums text-white leading-none whitespace-nowrap">
                    {countFormatted}
                    <span className="text-xs xl:text-sm font-bold text-slate-300">
                      /{totalFormatted}
                    </span>
                  </p>
                </div>

                {renderRoundPowerBar(false)}
              </div>

              {/* Right Column: Vitórias Card + Maior Combo Card */}
              <div className="flex flex-col items-end gap-1.5 justify-self-end w-full max-w-[235px]">
                <div className="pointer-events-auto w-full flex items-center justify-between gap-2.5 bg-slate-950/88 border border-amber-400/45 rounded-xl px-3 py-1.5 text-white shadow-[0_0_16px_rgba(245,158,11,0.2)]">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-amber-400 shrink-0">
                      <Trophy className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <p className="text-[10px] font-black uppercase tracking-wider text-amber-300 leading-none">
                      VITÓRIAS
                    </p>
                  </div>
                  <p className="text-lg xl:text-xl font-black font-mono tabular-nums text-white leading-tight">
                    {hud.victoryCount}
                  </p>
                </div>

                <div className="w-full">{renderHighestLoveComboWidget(false)}</div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ==================== MIDDLE REGION (TOP-ANCHORED like Torre Espiral 3D — leaves entire lower stage 100% open!) ==================== */}
      <div className="relative flex-1 flex items-start justify-between gap-1 pt-0.5 my-0.5 min-h-0">
        {/* LEFT SIDE PANEL: ↓ DESTRUIDORES (NO extra interaction cards!) */}
        <aside
          data-testid="ct-hud-destroyers-panel"
          aria-label="Ações e bombas dos Destruidores"
          className={`pointer-events-auto shrink-0 flex flex-col bg-slate-950/90 border border-rose-500/45 rounded-xl text-white shadow-[0_0_20px_rgba(244,63,94,0.18)] ${sidePanelWidthClass} ${
            isCameraSplitActive || isPortrait ? 'p-1 gap-0.5' : 'p-1.5 gap-1'
          }`}
        >
          <div
            className={`flex items-center justify-center gap-0.5 ${
              isCameraSplitActive ? 'pb-0.5' : 'pb-1'
            } border-b border-rose-500/40`}
          >
            <ArrowDown
              className={`${
                isCameraSplitActive || isPortrait ? 'w-2.5 h-2.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'
              } text-rose-400 stroke-[3] shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${
                isCameraSplitActive
                  ? 'text-[7.5px]'
                  : isPortrait
                    ? 'text-[8px] sm:text-[9px]'
                    : 'text-[10px] xl:text-[11px]'
              } font-black uppercase tracking-tight text-rose-300 leading-none whitespace-nowrap`}
            >
              DESTRUIDORES
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {/* Fixed Social Slot: Compartilhamentos → Velocidade -50% (5s) + -5 blocos */}
            <div
              data-testid="ct-hud-social-shares"
              title={`Destruidores: ${shareTriggerLabel} ativa velocidade -50% por 5 segundos e -${socialRules.shareBlocks} blocos`}
              className={`flex flex-col gap-1 bg-gradient-to-b from-rose-900/95 to-rose-950/95 border border-rose-400/80 rounded-lg shadow-md ${
                isCameraSplitActive || isPortrait ? 'px-1.5 py-1.5' : 'px-2 py-1.5'
              }`}
            >
              <div className="flex items-center justify-center gap-1 min-w-0">
                <Share2
                  className={`${
                    isCameraSplitActive || isPortrait ? 'w-3 h-3' : 'w-3.5 h-3.5'
                  } text-rose-300 shrink-0`}
                  aria-hidden="true"
                />
                <span
                  className={`font-extrabold text-white leading-tight whitespace-nowrap ${
                    isCameraSplitActive
                      ? 'text-[8.5px]'
                      : isPortrait
                        ? 'text-[9.5px]'
                        : 'text-[11px] xl:text-xs'
                  }`}
                >
                  Compartilhamentos
                </span>
              </div>

              <div className="flex items-center justify-between gap-1 bg-rose-950/80 border border-rose-400/35 rounded px-1.5 py-0.5">
                <span
                  className={`font-bold text-rose-200/90 leading-none whitespace-nowrap ${
                    isCameraSplitActive ? 'text-[8px]' : isPortrait ? 'text-[8.5px]' : 'text-[10px]'
                  }`}
                >
                  A cada {socialRules.shareThreshold}
                </span>
                <span
                  className={`font-mono font-black text-rose-100 tabular-nums shrink-0 leading-none ${
                    isCameraSplitActive ? 'text-[8.5px]' : isPortrait ? 'text-[9px]' : 'text-[10.5px]'
                  }`}
                >
                  {hud.shareProgress}/{socialRules.shareThreshold}
                </span>
              </div>

              <div className="flex flex-col gap-0.5">
                <div className="flex items-center justify-center bg-rose-950/95 border border-rose-400/50 rounded px-1 py-0.5">
                  <span
                    className={`font-mono font-black text-rose-100 leading-tight whitespace-nowrap ${
                      isCameraSplitActive ? 'text-[8.5px]' : isPortrait ? 'text-[9px]' : 'text-[10.5px]'
                    }`}
                  >
                    -{socialRules.shareBlocks} blocos
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center bg-sky-950/80 border border-sky-400/50 rounded px-1 py-0.5 text-center">
                  <span
                    className={`inline-flex items-center justify-center gap-1 font-mono font-black text-sky-100 leading-tight whitespace-nowrap ${
                      isCameraSplitActive ? 'text-[8px]' : isPortrait ? 'text-[8.5px]' : 'text-[10px]'
                    }`}
                  >
                    <Snowflake className="w-2.5 h-2.5 text-sky-300 shrink-0" aria-hidden="true" />
                    <span>Velocidade -50%</span>
                  </span>
                  <span
                    className={`font-bold text-sky-200/90 leading-tight whitespace-nowrap ${
                      isCameraSplitActive ? 'text-[7.5px]' : isPortrait ? 'text-[8px]' : 'text-[9.5px]'
                    }`}
                  >
                    por 5 segundos
                  </span>
                </div>
              </div>
            </div>

            {/* 7 Categorias Fixas de Destruidores: Somente Ícone do Presente + Pontuação Fixa (-12 .. -3.000) */}
            {activeDestroyers.map((rule) => {
              const fullName = rule.selectedGiftName || rule.label || 'Bomba';
              const qtySuffix =
                rule.requiredQuantity > 1 ? ` (${rule.requiredQuantity}×)` : '';

              return (
                <div
                  key={rule.id}
                  data-testid={`ct-hud-rule-${rule.id}`}
                  title={`Destruidores: ${fullName}${qtySuffix} (-${rule.blockAmount.toLocaleString('pt-BR')})`}
                  aria-label={`Destruidores: ${fullName} -${rule.blockAmount.toLocaleString('pt-BR')}`}
                  className={`flex items-center justify-between gap-1.5 bg-rose-950/80 border border-rose-500/45 rounded-lg ${
                    isCameraSplitActive
                      ? 'px-1.5 py-1'
                      : isPortrait
                        ? 'px-1.5 py-1'
                        : 'px-2 py-1.5'
                  }`}
                >
                  <div className="flex items-center min-w-0 shrink-0">
                    <HudGiftIcon
                      imageUrl={rule.selectedGiftImageUrl}
                      alt={fullName}
                      tone="rose"
                      sizeClass={
                        isCameraSplitActive
                          ? 'w-5 h-5'
                          : isPortrait
                            ? 'w-5.5 h-5.5'
                            : 'w-6.5 h-6.5 xl:w-7 xl:h-7'
                      }
                    />
                  </div>
                  <div className="min-w-0 text-right leading-tight">
                    <span
                      className={`block font-mono font-black tabular-nums text-rose-100 whitespace-nowrap ${
                        isCameraSplitActive
                          ? 'text-[9.5px]'
                          : isPortrait
                            ? 'text-[10.5px]'
                            : 'text-xs xl:text-sm'
                      }`}
                    >
                      -{rule.blockAmount.toLocaleString('pt-BR')}
                    </span>
                    {rule.requiredQuantity > 1 && (
                      <span className="block text-[7.5px] font-bold text-rose-300/90 truncate">
                        {rule.requiredQuantity}×
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>

        {/* CENTER RAIL: Exato padrão de 5 cards centrais da Torre Espiral 3D + badges de velocidade/lentidão */}
        <div
          data-testid="ct-live-interaction-rail"
          className="pointer-events-none flex-1 min-w-0 self-stretch flex flex-col items-center justify-start pt-0.5 gap-1.5 px-1"
        >
          {(hud.iceSlowRemainingSec > 0 || hud.energyBoostRemainingSec > 0) && (
            <div className="flex flex-wrap items-center justify-center gap-1 max-w-full">
              {hud.iceSlowRemainingSec > 0 && (
                <span
                  data-testid="ct-ice-slow-badge"
                  className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-lg bg-sky-950/95 border border-sky-300/65 text-[8.5px] sm:text-[9.5px] font-black text-sky-100 tabular-nums shadow leading-tight text-center"
                >
                  <Snowflake className="w-2.5 h-2.5 text-sky-300 shrink-0" aria-hidden="true" />
                  <span>Lentidão -50%: {hud.iceSlowDisplay} segundos</span>
                </span>
              )}
              {hud.energyBoostRemainingSec > 0 && (
                <span
                  data-testid="ct-energy-boost-badge"
                  className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-lg bg-cyan-950/95 border border-cyan-300/70 text-[8.5px] sm:text-[9.5px] font-black text-cyan-100 tabular-nums shadow leading-tight text-center"
                >
                  <Zap className="w-2.5 h-2.5 text-cyan-300 shrink-0" aria-hidden="true" />
                  <span>Velocidade +50%: {hud.energyBoostDisplay} segundos</span>
                </span>
              )}
            </div>
          )}

          {/* 5 Slots Verticais Fixos (Seguidores, Curtidas, Presentes, Compartilhamentos, Entrou na live) */}
          {hud.matchPhase !== 'victory' && (
            <CenterLiveInteractionStack
              liveInteractionSlots={liveInteractionSlots}
              expandedSlotIds={expandedSlotIds}
              isPortrait={isPortrait}
              isCameraSplitActive={isCameraSplitActive}
            />
          )}
        </div>

        {/* Centered High-Z Overlays for Countdown & Victory */}
        {hud.matchPhase === 'countdown' && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 flex justify-center px-3">
            <div className="bg-slate-950/96 border-2 border-amber-400 rounded-2xl px-4 py-2.5 text-white shadow-[0_0_32px_rgba(251,191,36,0.35)] text-center w-full max-w-[260px] sm:max-w-[300px]">
              <p className="text-[9.5px] sm:text-[10.5px] font-black uppercase tracking-wider text-amber-300 leading-tight">
                TOPO COMPLETO • DEFENDA A TORRE!
              </p>
              <div className="mt-1 flex items-baseline justify-center gap-1.5 leading-none">
                <span className="text-3xl sm:text-4xl font-black font-mono text-amber-400 tabular-nums">
                  {hud.topCountdownDisplaySec}
                </span>
                <span className="text-sm sm:text-base font-black uppercase tracking-wide text-amber-200">
                  segundos
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-100"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(100, (hud.topCountdownRemainingMs / TOP_VICTORY_COUNTDOWN_MS) * 100),
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {hud.matchPhase === 'victory' && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 flex justify-center px-3">
            <div
              data-testid="ct-victory-modal"
              className="bg-slate-950/96 border-2 border-amber-400 rounded-2xl px-5 py-4 text-white shadow-[0_0_36px_rgba(251,191,36,0.4)] text-center w-full max-w-[290px] sm:max-w-sm"
            >
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400 text-amber-300 mb-1.5">
                <Trophy className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-base sm:text-lg font-black uppercase tracking-wider text-amber-400">
                Vitória no Topo!
              </h3>
              <p className="text-xs text-slate-200 mt-1">
                Torre de {totalFormatted} concluída! Vitórias: {hud.victoryCount}.
              </p>
              <p className="text-[11px] font-bold text-amber-200 mt-2 tabular-nums">
                Próxima partida automática em {hud.victoryCelebrationDisplaySec} segundos...
              </p>
            </div>
          </div>
        )}

        {/* RIGHT SIDE PANEL: ↑ CONSTRUTORES (NO extra interaction cards!) */}
        <aside
          data-testid="ct-hud-builders-panel"
          aria-label="Ações e veículos dos Construtores"
          className={`pointer-events-auto shrink-0 flex flex-col bg-slate-950/90 border border-emerald-500/45 rounded-xl text-white shadow-[0_0_20px_rgba(16,185,129,0.18)] ${sidePanelWidthClass} ${
            isCameraSplitActive || isPortrait ? 'p-1 gap-0.5' : 'p-1.5 gap-1'
          }`}
        >
          <div
            className={`flex items-center justify-center gap-0.5 ${
              isCameraSplitActive ? 'pb-0.5' : 'pb-1'
            } border-b border-emerald-500/40`}
          >
            <ArrowUp
              className={`${
                isCameraSplitActive || isPortrait ? 'w-2.5 h-2.5' : 'w-3 h-3 sm:w-3.5 sm:h-3.5'
              } text-emerald-400 stroke-[3] shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${
                isCameraSplitActive
                  ? 'text-[7.5px]'
                  : isPortrait
                    ? 'text-[8px] sm:text-[9px]'
                    : 'text-[10px] xl:text-[11px]'
              } font-black uppercase tracking-tight text-emerald-300 leading-none whitespace-nowrap`}
            >
              CONSTRUTORES
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {/* Fixed Social Slot: Curtidas Individuais → Velocidade +50% (5s) + +5 blocos */}
            <div
              data-testid="ct-hud-social-likes"
              title={`Construtores: ${socialRules.likesThreshold} curtidas individuais ativa velocidade +50% por 5 segundos e +${socialRules.likesBlocks} blocos`}
              className={`flex flex-col gap-1 bg-gradient-to-b from-emerald-900/95 to-emerald-950/95 border border-emerald-400/80 rounded-lg shadow-md ${
                isCameraSplitActive || isPortrait ? 'px-1.5 py-1.5' : 'px-2 py-1.5'
              }`}
            >
              <div className="flex items-center justify-center gap-1 min-w-0">
                <Heart
                  className={`${
                    isCameraSplitActive || isPortrait ? 'w-3 h-3' : 'w-3.5 h-3.5'
                  } text-emerald-300 fill-emerald-400/35 shrink-0`}
                  aria-hidden="true"
                />
                <span
                  className={`font-extrabold text-white leading-tight whitespace-nowrap ${
                    isCameraSplitActive
                      ? 'text-[8.5px]'
                      : isPortrait
                        ? 'text-[9.5px]'
                        : 'text-[11px] xl:text-xs'
                  }`}
                >
                  Curtidas
                </span>
              </div>

              <div className="flex items-center justify-between gap-1 bg-emerald-950/80 border border-emerald-400/35 rounded px-1.5 py-0.5">
                <span
                  className={`font-bold text-emerald-200/90 leading-none whitespace-nowrap ${
                    isCameraSplitActive ? 'text-[8px]' : isPortrait ? 'text-[8.5px]' : 'text-[10px]'
                  }`}
                >
                  A cada {socialRules.likesThreshold}
                </span>
                <span
                  className={`font-mono font-black text-emerald-100 tabular-nums shrink-0 leading-none ${
                    isCameraSplitActive ? 'text-[8.5px]' : isPortrait ? 'text-[9px]' : 'text-[10.5px]'
                  }`}
                >
                  {hud.likesProgress}/{socialRules.likesThreshold}
                </span>
              </div>

              <div className="flex flex-col gap-0.5">
                <div className="flex items-center justify-center bg-emerald-950/95 border border-emerald-400/50 rounded px-1 py-0.5">
                  <span
                    className={`font-mono font-black text-emerald-100 leading-tight whitespace-nowrap ${
                      isCameraSplitActive ? 'text-[8.5px]' : isPortrait ? 'text-[9px]' : 'text-[10.5px]'
                    }`}
                  >
                    +{socialRules.likesBlocks} blocos
                  </span>
                </div>
                <div className="flex flex-col items-center justify-center bg-cyan-950/80 border border-cyan-400/50 rounded px-1 py-0.5 text-center">
                  <span
                    className={`inline-flex items-center justify-center gap-1 font-mono font-black text-emerald-100 leading-tight whitespace-nowrap ${
                      isCameraSplitActive ? 'text-[8px]' : isPortrait ? 'text-[8.5px]' : 'text-[10px]'
                    }`}
                  >
                    <Zap className="w-2.5 h-2.5 text-emerald-300 shrink-0" aria-hidden="true" />
                    <span>Velocidade +50%</span>
                  </span>
                  <span
                    className={`font-bold text-cyan-200/90 leading-tight whitespace-nowrap ${
                      isCameraSplitActive ? 'text-[7.5px]' : isPortrait ? 'text-[8px]' : 'text-[9.5px]'
                    }`}
                  >
                    por 5 segundos
                  </span>
                </div>
              </div>
            </div>

            {/* 7 Categorias Fixas de Construtores: Somente Ícone do Presente + Pontuação Fixa (+12 .. +3.000) */}
            {activeBuilders.map((rule) => {
              const fullName = rule.selectedGiftName || rule.label || 'Drone';
              const qtySuffix =
                rule.requiredQuantity > 1 ? ` (${rule.requiredQuantity}×)` : '';

              return (
                <div
                  key={rule.id}
                  data-testid={`ct-hud-rule-${rule.id}`}
                  title={`Construtores: ${fullName}${qtySuffix} (+${rule.blockAmount.toLocaleString('pt-BR')})`}
                  aria-label={`Construtores: ${fullName} +${rule.blockAmount.toLocaleString('pt-BR')}`}
                  className={`flex items-center justify-between gap-1.5 bg-emerald-950/80 border border-emerald-500/45 rounded-lg ${
                    isCameraSplitActive
                      ? 'px-1.5 py-1'
                      : isPortrait
                        ? 'px-1.5 py-1'
                        : 'px-2 py-1.5'
                  }`}
                >
                  <div className="flex items-center min-w-0 shrink-0">
                    <HudGiftIcon
                      imageUrl={rule.selectedGiftImageUrl}
                      alt={fullName}
                      tone="emerald"
                      sizeClass={
                        isCameraSplitActive
                          ? 'w-5 h-5'
                          : isPortrait
                            ? 'w-5.5 h-5.5'
                            : 'w-6.5 h-6.5 xl:w-7 xl:h-7'
                      }
                    />
                  </div>
                  <div className="min-w-0 text-right leading-tight">
                    <span
                      className={`block font-mono font-black tabular-nums text-emerald-100 whitespace-nowrap ${
                        isCameraSplitActive
                          ? 'text-[9.5px]'
                          : isPortrait
                            ? 'text-[10.5px]'
                            : 'text-xs xl:text-sm'
                      }`}
                    >
                      +{rule.blockAmount.toLocaleString('pt-BR')}
                    </span>
                    {rule.requiredQuantity > 1 && (
                      <span className="block text-[7.5px] font-bold text-emerald-300/90 truncate">
                        {rule.requiredQuantity}×
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {/* ==================== BOTTOM FOOTER REGION (Exact Torre 3D Pattern) ==================== */}
      <div
        data-testid="ct-footer-region"
        className="pointer-events-none relative z-30 w-full flex flex-col justify-end pt-1"
      >
        <footer
          data-testid="ct-footer-bar"
          className={`pointer-events-none relative z-30 w-full flex items-center justify-center ${
            isCameraSplitActive
              ? 'pb-0.5'
              : isPortrait && isFullscreen
                ? 'pb-2.5'
                : 'pb-1'
          }`}
        >
          <GameFooterWatermark
            tone="dark"
            testId="ct-site-watermark"
            livePixAddress={livepixPublicAddress || null}
          />
        </footer>
      </div>
    </div>
  );
}
