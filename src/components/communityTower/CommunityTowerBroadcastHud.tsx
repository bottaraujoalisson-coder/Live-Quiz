import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildRankingSnapshotMap,
  computeRankingTransitionMap,
  type RankingRowSnapshot,
} from '../../game/communityTower/hudTransitionHelpers';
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
import type { LiveCameraController } from '../../hooks/useLiveCamera';
import type { LiveControlButtonsSettings } from '../../types/account';
import type {
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
  LiveConnectionStatus,
} from '../../types/tiktok';
import type { StudioGameLayoutSettings } from '../../utils/gameLayoutHelpers';
import { buildGiftImageProxyUrl } from '../../utils/giftCatalogHelpers';
import { GameFooterWatermark } from '../BrandMark';
import { LiveGameHeaderControls } from '../LiveGameHeaderControls';
import {
  StudioFixedFooterBar,
  StudioFixedHeaderBar,
  StudioFloatingCameraOverlay,
  StudioFreeElementSlot,
} from '../game/StudioFreeElementSlot';

interface PixelSvgIconProps {
  className?: string;
  'aria-hidden'?: boolean | 'true' | 'false';
}

function Trophy({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="4" y="2" width="8" height="2" fill="#FFF3B0" />
      <rect x="2" y="3" width="2" height="4" fill="#FFC83D" />
      <rect x="12" y="3" width="2" height="4" fill="#FFC83D" />
      <rect x="4" y="4" width="8" height="4" fill="#FFC83D" />
      <rect x="5" y="4" width="2" height="3" fill="#FFF3B0" />
      <rect x="5" y="8" width="6" height="2" fill="#D99B16" />
      <rect x="7" y="10" width="2" height="2" fill="#FFC83D" />
      <rect x="5" y="12" width="6" height="1" fill="#FFF3B0" />
      <rect x="4" y="13" width="8" height="2" fill="#B87D00" />
    </svg>
  );
}

function Flame({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="7" y="1" width="2" height="2" fill="#FFC83D" />
      <rect x="6" y="3" width="4" height="2" fill="#FFC83D" />
      <rect x="5" y="5" width="6" height="3" fill="#FF9F1C" />
      <rect x="4" y="8" width="8" height="4" fill="#FF3B5C" />
      <rect x="5" y="12" width="6" height="2" fill="#FF3B5C" />
      <rect x="6" y="7" width="4" height="4" fill="#FFC83D" />
      <rect x="7" y="9" width="2" height="3" fill="#FFF3B0" />
    </svg>
  );
}

function Heart({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="3" y="3" width="4" height="2" fill="#FF3B5C" />
      <rect x="9" y="3" width="4" height="2" fill="#FF3B5C" />
      <rect x="2" y="5" width="12" height="4" fill="#FF3B5C" />
      <rect x="3" y="4" width="2" height="2" fill="#FF9EB0" />
      <rect x="3" y="9" width="10" height="2" fill="#FF3B5C" />
      <rect x="5" y="11" width="6" height="2" fill="#D91B42" />
      <rect x="7" y="13" width="2" height="1" fill="#D91B42" />
    </svg>
  );
}

function Coins({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="5" y="2" width="6" height="1" fill="#FFF3B0" />
      <rect x="3" y="3" width="10" height="2" fill="#FFC83D" />
      <rect x="2" y="5" width="12" height="6" fill="#FFC83D" />
      <rect x="3" y="11" width="10" height="2" fill="#D99B16" />
      <rect x="5" y="13" width="6" height="1" fill="#9E6B00" />
      <rect x="4" y="4" width="2" height="2" fill="#FFF3B0" />
      <rect x="7" y="5" width="2" height="6" fill="#9E6B00" />
      <rect x="7" y="5" width="1" height="5" fill="#FFF3B0" />
    </svg>
  );
}

function Snowflake({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="7" y="1" width="2" height="14" fill="#38B6FF" />
      <rect x="1" y="7" width="14" height="2" fill="#38B6FF" />
      <rect x="3" y="3" width="2" height="2" fill="#9EE0FF" />
      <rect x="11" y="3" width="2" height="2" fill="#9EE0FF" />
      <rect x="3" y="11" width="2" height="2" fill="#9EE0FF" />
      <rect x="11" y="11" width="2" height="2" fill="#9EE0FF" />
      <rect x="5" y="5" width="6" height="6" fill="#38B6FF" />
      <rect x="6" y="6" width="4" height="4" fill="#FFFFFF" />
    </svg>
  );
}

function Zap({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="8" y="1" width="4" height="2" fill="#FFF3B0" />
      <rect x="6" y="3" width="5" height="2" fill="#FFC83D" />
      <rect x="4" y="5" width="6" height="2" fill="#FFC83D" />
      <rect x="3" y="7" width="10" height="2" fill="#FFF3B0" />
      <rect x="7" y="9" width="5" height="2" fill="#FFC83D" />
      <rect x="5" y="11" width="5" height="2" fill="#FFC83D" />
      <rect x="4" y="13" width="4" height="2" fill="#D99B16" />
    </svg>
  );
}

function Share2({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="10" y="2" width="4" height="4" fill="#2DE08A" />
      <rect x="11" y="3" width="2" height="2" fill="#B5F8D6" />
      <rect x="2" y="6" width="4" height="4" fill="#2DE08A" />
      <rect x="3" y="7" width="2" height="2" fill="#B5F8D6" />
      <rect x="10" y="10" width="4" height="4" fill="#2DE08A" />
      <rect x="11" y="11" width="2" height="2" fill="#B5F8D6" />
      <rect x="6" y="5" width="2" height="2" fill="#2DE08A" />
      <rect x="8" y="4" width="2" height="2" fill="#2DE08A" />
      <rect x="6" y="9" width="2" height="2" fill="#2DE08A" />
      <rect x="8" y="10" width="2" height="2" fill="#2DE08A" />
    </svg>
  );
}

function ArrowDown({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="7" y="2" width="2" height="8" fill="currentColor" />
      <rect x="3" y="8" width="10" height="2" fill="currentColor" />
      <rect x="5" y="10" width="6" height="2" fill="currentColor" />
      <rect x="7" y="12" width="2" height="2" fill="currentColor" />
    </svg>
  );
}

function ArrowUp({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="7" y="2" width="2" height="2" fill="currentColor" />
      <rect x="5" y="4" width="6" height="2" fill="currentColor" />
      <rect x="3" y="6" width="10" height="2" fill="currentColor" />
      <rect x="7" y="6" width="2" height="8" fill="currentColor" />
    </svg>
  );
}

function ArrowLeft({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="2" y="7" width="2" height="2" fill="currentColor" />
      <rect x="4" y="5" width="2" height="6" fill="currentColor" />
      <rect x="6" y="3" width="2" height="10" fill="currentColor" />
      <rect x="8" y="7" width="6" height="2" fill="currentColor" />
    </svg>
  );
}

function Gift({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="4" y="2" width="3" height="2" fill="#FFC83D" />
      <rect x="9" y="2" width="3" height="2" fill="#FFC83D" />
      <rect x="2" y="4" width="12" height="3" fill="#FF3B5C" />
      <rect x="3" y="7" width="10" height="7" fill="#D91B42" />
      <rect x="7" y="4" width="2" height="10" fill="#FFC83D" />
      <rect x="3" y="9" width="10" height="2" fill="#FFC83D" />
    </svg>
  );
}

function UserPlus({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="4" y="3" width="4" height="4" fill="#38B6FF" />
      <rect x="2" y="8" width="8" height="5" fill="#38B6FF" />
      <rect x="12" y="5" width="2" height="6" fill="#2DE08A" />
      <rect x="10" y="7" width="6" height="2" fill="#2DE08A" />
    </svg>
  );
}

function Users({ className }: PixelSvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" shapeRendering="crispEdges" aria-hidden="true" className={className}>
      <rect x="3" y="3" width="4" height="4" fill="#38B6FF" />
      <rect x="1" y="8" width="8" height="5" fill="#38B6FF" />
      <rect x="9" y="4" width="4" height="3" fill="#AFC3E8" />
      <rect x="9" y="8" width="6" height="5" fill="#AFC3E8" />
    </svg>
  );
}

const PANEL_DITHER_BG =
  'bg-[radial-gradient(rgba(175,195,232,0.07)_1px,transparent_1px),linear-gradient(180deg,#0B1633_0%,#101F44_100%)] bg-[size:4px_4px,100%_100%]';

export interface CommunityTowerBroadcastHudProps {
  hud: CommunityTowerHudSnapshot;
  isPortrait: boolean;
  isFullscreen: boolean;
  isCameraSplitActive?: boolean;
  livepixPublicAddress: string;
  liveControlButtons?: LiveControlButtonsSettings;
  studioGameLayout?: StudioGameLayoutSettings;
  camera?: LiveCameraController;
  activeUsername?: string;
  liveStatus?: LiveConnectionStatus;
  onQuickSwapGiftRule?: (ruleId: string) => void;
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
      ? 'border-[#FFC83D] bg-[#101F44] text-white'
      : tone === 'rose'
        ? 'border-[#FF3B5C] bg-[#101F44] text-white'
        : tone === 'emerald'
          ? 'border-[#2DE08A] bg-[#101F44] text-white'
          : 'border-[#38B6FF] bg-[#101F44] text-white';

  if (!activeSrc || stage === 'fallback') {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-[2px] border shrink-0 inline-flex items-center justify-center text-[9px] font-mono font-black shadow-[inset_1px_1px_0_rgba(255,255,255,0.28),inset_-1px_-1px_0_rgba(4,8,22,0.85)] ${toneClass}`}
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
      className={`${sizeClass} rounded-[2px] object-cover border shrink-0 bg-[#0B1633] shadow-[inset_1px_1px_0_rgba(255,255,255,0.28),inset_-1px_-1px_0_rgba(4,8,22,0.85)] ${
        tone === 'amber'
          ? 'border-[#FFC83D]'
          : tone === 'rose'
            ? 'border-[#FF3B5C]'
            : tone === 'emerald'
              ? 'border-[#2DE08A]'
              : 'border-[#38B6FF]'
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
            ? 'border-[#2DE08A]/60 bg-[#0B1633] text-[#2DE08A]'
            : tone === 'rose'
              ? 'border-[#FF3B5C]/60 bg-[#0B1633] text-[#FF3B5C]'
              : 'border-[#FFC83D]/60 bg-[#0B1633] text-[#FFC83D]'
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
      className={`${sizeClass} object-contain shrink-0 select-none rounded-sm`}
    />
  );
}

interface AnimatedRankingItem {
  id: string;
  rank: number;
  nickname: string;
  avatarUrl?: string | null;
  score: number;
}

const RANKING_OVERTAKE_HIGHLIGHT_MS = 1800;

/**
 * Sculpted metallic Top-3 ribbon medal (Gold #1, Silver #2, Bronze #3) rendered as crisp inline SVG.
 */
function RankRibbonMedal({ rank, compact }: { rank: number; compact: boolean }) {
  const size = compact ? 16 : 20;
  const palette =
    rank === 1
      ? {
          outline: '#040816',
          ribbon: '#FF3B5C',
          rim: '#FFF3B0',
          face: '#FFC83D',
          bevel: '#B87D00',
          text: '#1C0E00',
        }
      : rank === 2
        ? {
            outline: '#040816',
            ribbon: '#38B6FF',
            rim: '#FFFFFF',
            face: '#C8D6E8',
            bevel: '#6E829E',
            text: '#0B1633',
          }
        : {
            outline: '#040816',
            ribbon: '#9E4718',
            rim: '#FFD4B0',
            face: '#E08B4B',
            bevel: '#8C4616',
            text: '#1C0A00',
          };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="shrink-0"
    >
      {/* 16-bit pixel ribbon tails */}
      <rect x="4" y="11" width="3" height="4" fill={palette.ribbon} />
      <rect x="9" y="11" width="3" height="4" fill={palette.ribbon} />
      {/* 16-bit pixel octagon medal outline */}
      <rect x="4" y="1" width="8" height="11" fill={palette.outline} />
      <rect x="2" y="3" width="12" height="7" fill={palette.outline} />
      {/* 16-bit pixel medal face & top/bottom bevel */}
      <rect x="5" y="2" width="6" height="9" fill={palette.face} />
      <rect x="3" y="4" width="10" height="5" fill={palette.face} />
      <rect x="5" y="10" width="6" height="1" fill={palette.bevel} />
      <rect x="11" y="4" width="2" height="5" fill={palette.bevel} />
      <rect x="5" y="2" width="6" height="1" fill={palette.rim} />
      <rect x="3" y="4" width="2" height="1" fill={palette.rim} />
      <text
        x="8"
        y="9.5"
        textAnchor="middle"
        fill={palette.text}
        fontSize="7.5"
        fontWeight="900"
        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
      >
        {rank}
      </text>
    </svg>
  );
}

/**
 * Top-3 live ranking list with smooth spring layout glides on overtakes,
 * clean enter/exit transitions, sculpted ribbon medals, and brief luminous highlight on rank climb.
 */
function AnimatedRankingList({
  items,
  tone,
  compact,
  emptyLabel,
  testIdPrefix,
}: {
  items: AnimatedRankingItem[];
  tone: 'amber' | 'rose';
  compact: boolean;
  emptyLabel: string;
  testIdPrefix: string;
}) {
  const topThree = useMemo(() => items.slice(0, 3), [items]);
  const topThreeKey = useMemo(
    () => topThree.map((r) => `${r.id}:${r.rank}:${r.score}`).join('|'),
    [topThree],
  );
  const prevSnapshotRef = useRef<Map<string, { rank: number; score: number }>>(new Map());
  const [overtakeMap, setOvertakeMap] = useState<Record<string, number>>({});

  useEffect(() => {
    const snapshots: RankingRowSnapshot[] = topThree.map((r) => ({
      id: r.id,
      rank: r.rank,
      score: r.score,
    }));
    const transitions = computeRankingTransitionMap(prevSnapshotRef.current, snapshots);
    prevSnapshotRef.current = buildRankingSnapshotMap(snapshots);

    const overtakenIds = Object.entries(transitions)
      .filter(([, meta]) => meta.movement === 'overtake')
      .map(([id]) => id);

    if (overtakenIds.length === 0) return;

    const now = Date.now();
    setOvertakeMap((prev) => {
      const next: Record<string, number> = {};
      for (const [k, exp] of Object.entries(prev)) {
        if (exp > now) next[k] = exp;
      }
      for (const id of overtakenIds) {
        next[id] = now + RANKING_OVERTAKE_HIGHLIGHT_MS;
      }
      return next;
    });
  }, [topThreeKey, topThree]);

  useEffect(() => {
    const expiries = Object.values(overtakeMap);
    if (expiries.length === 0) return;
    const nextExpiry = Math.min(...expiries);
    const delayMs = Math.max(40, nextExpiry - Date.now() + 25);
    const timerId = window.setTimeout(() => {
      const cutoff = Date.now();
      setOvertakeMap((prev) => {
        const next: Record<string, number> = {};
        let changed = false;
        for (const [k, exp] of Object.entries(prev)) {
          if (exp > cutoff) {
            next[k] = exp;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, delayMs);
    return () => window.clearTimeout(timerId);
  }, [overtakeMap]);

  const rankBorderAndSurface = (rankNum: number) =>
    rankNum === 1
      ? 'bg-[#13224A] border-[#FFC83D]/80 shadow-[inset_1px_1px_0_rgba(255,200,61,0.35),inset_-1px_-1px_0_rgba(4,8,22,0.85)]'
      : rankNum === 2
        ? 'bg-[#0E1B3D] border-[#C8D6E8]/60 shadow-[inset_1px_1px_0_rgba(200,214,232,0.28),inset_-1px_-1px_0_rgba(4,8,22,0.85)]'
        : 'bg-[#101F44] border-[#E08B4B]/60 shadow-[inset_1px_1px_0_rgba(224,139,75,0.28),inset_-1px_-1px_0_rgba(4,8,22,0.85)]';

  const rankScoreColor = (rankNum: number) =>
    rankNum === 1
      ? 'text-[#FFC83D]'
      : rankNum === 2
        ? 'text-[#E2ECF8]'
        : 'text-[#F3B382]';

  const overtakeSurfaceClass =
    tone === 'amber'
      ? 'bg-[#182B59] border-[#FFC83D] shadow-[inset_1px_1px_0_rgba(255,243,176,0.55),inset_-1px_-1px_0_rgba(4,8,22,0.88)]'
      : 'bg-[#182B59] border-[#FF3B5C] shadow-[inset_1px_1px_0_rgba(255,143,163,0.55),inset_-1px_-1px_0_rgba(4,8,22,0.88)]';

  const podiumSlots = [1, 2, 3] as const;

  return (
    <div className="relative flex-1 min-h-0 min-w-0 flex flex-col">
      <div
        className={`relative flex-1 min-h-0 grid grid-rows-3 ${
          compact ? 'gap-[3px]' : 'gap-1'
        }`}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {podiumSlots.map((slotRank) => {
            const row = topThree.find((r) => r.rank === slotRank) ?? topThree[slotRank - 1] ?? null;
            if (!row) {
              const placeholderSurface = rankBorderAndSurface(slotRank);
              return (
                <motion.div
                  key={`${testIdPrefix}-empty-slot-${slotRank}`}
                  layout="position"
                  data-testid={`${testIdPrefix}-empty-${slotRank}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className={`flex items-center justify-between gap-1.5 rounded-[2px] border ${placeholderSurface} ${
                    compact ? 'px-1.5 py-0.5 text-[9.5px]' : 'px-2 py-0.5 text-[11px]'
                  } leading-none min-w-0 min-h-0 h-full`}
                >
                  <div className="flex items-center gap-1 min-w-0 flex-1">
                    <RankRibbonMedal rank={slotRank} compact={compact} />
                    <span className="truncate font-mono font-bold text-[#AFC3E8] [text-shadow:0_1px_0_#040816]">
                      {slotRank === 1 && topThree.length === 0 ? emptyLabel : '---'}
                    </span>
                  </div>
                  <span
                    className={`font-mono font-black tabular-nums ${
                      compact ? 'text-[10px]' : 'text-xs'
                    } ${rankScoreColor(slotRank)} shrink-0 [text-shadow:0_1px_0_#040816]`}
                  >
                    0
                  </span>
                </motion.div>
              );
            }

            const isOvertaking = Boolean(overtakeMap[row.id]);
            const rowSurfaceClass = isOvertaking
              ? overtakeSurfaceClass
              : rankBorderAndSurface(row.rank);

            return (
              <motion.div
                key={`${testIdPrefix}-${row.id}`}
                layout="position"
                data-testid={`${testIdPrefix}-row-${row.rank}`}
                data-viewer-id={row.id}
                data-overtake={isOvertaking ? 'true' : 'false'}
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{
                  opacity: 0,
                  y: 6,
                  scale: 0.94,
                  transition: { duration: 0.18, ease: 'easeIn' },
                }}
                transition={{
                  layout: { type: 'spring', stiffness: 420, damping: 32, mass: 0.85 },
                  opacity: { duration: 0.2, ease: 'easeOut' },
                  y: { type: 'spring', stiffness: 420, damping: 30 },
                  scale: { duration: 0.2, ease: 'easeOut' },
                }}
                className={`flex items-center justify-between gap-1.5 rounded-[2px] border transition-colors duration-500 ${rowSurfaceClass} ${
                  compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
                } leading-none min-w-0 min-h-0 h-full`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <strong className="font-mono shrink-0 inline-flex items-center gap-0.5">
                    <RankRibbonMedal rank={row.rank} compact={compact} />
                    <AnimatePresence>
                      {isOvertaking && (
                        <motion.span
                          key="up"
                          initial={{ opacity: 0, y: 4, scale: 0.7 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: -3, scale: 0.7 }}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                          aria-hidden="true"
                          className="text-[8.5px] text-[#2DE08A] leading-none"
                        >
                          ▲
                        </motion.span>
                      )}
                    </AnimatePresence>
                  </strong>
                  <HudMiniAvatar
                    avatarUrl={row.avatarUrl}
                    name={row.nickname}
                    tone={tone}
                    sizeClass={compact ? 'w-4 h-4' : 'w-4.5 h-4.5'}
                  />
                  <span className="truncate text-white font-mono font-bold [text-shadow:0_1px_0_#040816]">
                    {row.nickname}
                  </span>
                </div>
                <motion.span
                  key={row.score}
                  initial={{ scale: 1.14, opacity: 0.85 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className={`font-mono font-black tabular-nums ${
                    compact ? 'text-[10.5px]' : 'text-xs'
                  } ${rankScoreColor(row.rank)} shrink-0 [text-shadow:0_1px_0_#040816]`}
                >
                  {row.score.toLocaleString('pt-BR')}
                </motion.span>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </div>
  );
}

/**
 * Live interaction cards displayed in a SINGLE HORIZONTAL ROW aligned to the top of Area 3.
 * Uses AnimatePresence + spring layout transitions so cards enter, reposition, update,
 * and exit cleanly without abruptly popping in or vanishing.
 */
function CenterLiveInteractionStack({
  liveInteractionSlots,
  expandedSlotIds,
  isPortrait,
  isCameraSplitActive,
  suppressAll,
}: {
  liveInteractionSlots?: CommunityLiveSlotsMap;
  expandedSlotIds?: Record<LiveInteractionCategory, string | null>;
  isPortrait: boolean;
  isCameraSplitActive: boolean;
  suppressAll: boolean;
}) {
  const visibleSlots =
    suppressAll || !liveInteractionSlots || !expandedSlotIds
      ? []
      : LIVE_INTERACTION_SLOT_DEFS.filter((slotMeta) => {
          const slotEntry = liveInteractionSlots[slotMeta.category];
          return Boolean(slotEntry) && expandedSlotIds[slotMeta.category] === slotEntry!.item.queueId;
        });

  const compactCard = isPortrait || isCameraSplitActive;

  return (
    <div
      data-testid="ct-center-social-feed"
      aria-label="Interações ao vivo da transmissão"
      className="relative w-full min-w-0 flex flex-row flex-nowrap items-start justify-center gap-1 overflow-hidden"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {visibleSlots.map((slotMeta) => {
          const slotEntry = liveInteractionSlots![slotMeta.category]!;
          const item = slotEntry.item;
          const activeBorderClass =
            slotMeta.category === 'gift'
              ? item.polarity === 'negative'
                ? `border-[#FF3B5C] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(255,143,163,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)]`
                : item.polarity === 'positive'
                  ? `border-[#2DE08A] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(124,243,184,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)]`
                  : `border-[#FFC83D] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(255,243,176,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)]`
              : slotMeta.category === 'like'
                ? `border-[#FF3B5C] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(255,143,163,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)]`
                : slotMeta.category === 'share'
                  ? `border-[#2DE08A] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(124,243,184,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)]`
                  : `border-[#38B6FF] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(158,224,255,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)]`;
          const activeLabelColor =
            slotMeta.category === 'gift'
              ? item.polarity === 'negative'
                ? 'text-[#FF8FA3]'
                : item.polarity === 'positive'
                  ? 'text-[#7CF3B8]'
                  : 'text-[#FFC83D]'
              : slotMeta.category === 'like'
                ? 'text-[#FF8FA3]'
                : slotMeta.category === 'share'
                  ? 'text-[#7CF3B8]'
                  : 'text-[#38B6FF]';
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
            <motion.div
              key={slotMeta.category}
              layout="position"
              data-testid={`ct-interaction-slot-${slotMeta.category}`}
              data-expanded="true"
              title={slotMeta.title}
              initial={{ opacity: 0, y: -10, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{
                opacity: 0,
                y: -8,
                scale: 0.88,
                transition: { duration: 0.24, ease: [0.4, 0, 1, 1] },
              }}
              transition={{
                layout: { type: 'spring', stiffness: 460, damping: 32, mass: 0.8 },
                opacity: { duration: 0.22, ease: 'easeOut' },
                y: { type: 'spring', stiffness: 440, damping: 28 },
                scale: { type: 'spring', stiffness: 440, damping: 28 },
              }}
              className={`pointer-events-auto shrink-0 grow-0 basis-[calc((100%-16px)/5)] w-[calc((100%-16px)/5)] min-w-0 rounded-[2px] border-2 overflow-hidden ${
                compactCard ? 'h-full max-h-[46px] px-1 py-0.5' : 'h-full max-h-[52px] px-2 py-1'
              } flex items-center justify-center ${activeBorderClass}`}
            >
              <motion.div
                key={item.queueId}
                initial={{ opacity: 0.55, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                className={
                  compactCard
                    ? 'w-full flex flex-col items-center justify-center text-center gap-0.5 min-w-0'
                    : 'w-full flex items-center justify-center gap-2 min-w-0'
                }
              >
                <div className="flex items-center justify-center gap-1 shrink-0">
                  <HudMiniAvatar
                    avatarUrl={item.senderAvatarUrl}
                    name={item.senderNickname}
                    tone={avatarTone}
                    sizeClass={compactCard ? 'w-5 h-5' : 'w-7 h-7'}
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
                      sizeClass={compactCard ? 'w-4.5 h-4.5' : 'w-6 h-6'}
                    />
                  ) : (
                    <span className={`shrink-0 ${activeLabelColor}`}>
                      {renderSlotSymbol(compactCard ? 'w-3.5 h-3.5' : 'w-4 h-4')}
                    </span>
                  )}
                </div>
                <div className={`min-w-0 ${compactCard ? 'w-full text-center' : 'flex-1 text-left'}`}>
                  <p
                    className={`${
                      compactCard ? 'text-[8.5px]' : 'text-xs'
                    } font-bold text-white truncate leading-tight [text-shadow:0_1px_0_#040816]`}
                  >
                    {item.senderNickname}
                    {showRepeatBadge ? ` ×${item.repeatCount}` : ''}
                  </p>
                  <p
                    className={`${
                      compactCard ? 'text-[8.5px]' : 'text-[10.5px]'
                    } font-black leading-tight truncate ${activeLabelColor} [text-shadow:0_1px_0_#040816]`}
                  >
                    {item.effectLabel}
                  </p>
                </div>
              </motion.div>
            </motion.div>
          );
        })}
      </AnimatePresence>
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
  studioGameLayout,
  camera,
  activeUsername = '',
  liveStatus = 'idle',
  onQuickSwapGiftRule,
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
  const activeBuilders = builderGiftRules.filter((r) => r.active !== false).slice(0, 5);
  const activeDestroyers = destroyerGiftRules.filter((r) => r.active !== false).slice(0, 5);
  const countFormatted = hud.activeBlocksCount.toLocaleString('pt-BR');
  const totalFormatted = WALL_TOTAL_BLOCKS.toLocaleString('pt-BR');
  const likesTriggerLabel =
    socialRules.likesThreshold <= 1
      ? '1 curtida'
      : `${socialRules.likesThreshold} curtidas`;
  const shareTriggerLabel =
    socialRules.shareThreshold <= 1
      ? '1 compartilhamento'
      : `${socialRules.shareThreshold} compartilhamentos`;

  const coinRankingItems = useMemo<AnimatedRankingItem[]>(
    () =>
      liveCoinRankings.slice(0, 3).map((row) => ({
        id: row.uniqueId || `coin-rank-${row.rank}`,
        rank: row.rank,
        nickname: row.nickname,
        avatarUrl: row.avatarUrl,
        score: row.coins,
      })),
    [liveCoinRankings],
  );

  const likeRankingItems = useMemo<AnimatedRankingItem[]>(
    () =>
      liveLikeRankings.slice(0, 3).map((row) => ({
        id: row.uniqueId || `like-rank-${row.rank}`,
        rank: row.rank,
        nickname: row.nickname,
        avatarUrl: row.avatarUrl,
        score: row.likeCount,
      })),
    [liveLikeRankings],
  );

  const isCompactMode = isPortrait || isCameraSplitActive;

  const progressRatio = Math.max(0, Math.min(100, (hud.activeBlocksCount / WALL_TOTAL_BLOCKS) * 100));

  // TIER 3 — 16-Bit Pixel-Art Leaderboard Plates maximizing Área 2 (2 equal 50% columns, top-aligned & centered)
  const renderInGameRankings = (compact: boolean) => (
    <div
      data-testid="ct-ingame-rankings"
      className={`pointer-events-auto grid grid-cols-2 items-stretch ${compact ? 'gap-1.5' : 'gap-2.5'} w-full h-full`}
    >
      {/* Ranking Moedas (50% largura, 100% altura da Área 2) — Dourado #FFC83D */}
      <div
        data-testid="ct-ingame-gift-ranking"
        className={`w-full h-full flex flex-col ${PANEL_DITHER_BG} border-2 border-[#FFC83D] rounded-[2px] text-white shadow-[inset_2px_2px_0_rgba(255,243,176,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)] min-w-0 overflow-hidden`}
      >
        <div
          className={`shrink-0 flex items-center justify-center gap-1 bg-[#162752] border-b-2 border-[#FFC83D] shadow-[inset_0_1px_0_rgba(255,243,176,0.35)] text-center ${
            compact ? 'px-1.5 py-1' : 'px-3 py-1'
          }`}
        >
          <Coins
            className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`}
            aria-hidden="true"
          />
          <span
            className={`${
              compact ? 'text-[9.5px] sm:text-[10.5px]' : 'text-xs'
            } font-mono font-black uppercase tracking-tight text-white whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
          >
            Ranking Moedas
          </span>
          <span className="text-[8px] font-mono font-black text-[#AFC3E8] uppercase whitespace-nowrap shrink-0 [text-shadow:0_1px_0_#040816]">
            • TOP 3
          </span>
        </div>
        <div className={`flex-1 min-h-0 flex flex-col ${compact ? 'px-1 py-1' : 'px-2 py-1.5'}`}>
          <AnimatedRankingList
            items={coinRankingItems}
            tone="amber"
            compact={compact}
            emptyLabel="Aguardando moedas"
            testIdPrefix="ct-coin"
          />
        </div>
      </div>

      {/* Ranking Curtidas (50% largura, 100% altura da Área 2) — Vermelho #FF3B5C */}
      <div
        data-testid="ct-ingame-like-ranking"
        className={`w-full h-full flex flex-col ${PANEL_DITHER_BG} border-2 border-[#FF3B5C] rounded-[2px] text-white shadow-[inset_2px_2px_0_rgba(255,143,163,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)] min-w-0 overflow-hidden`}
      >
        <div
          className={`shrink-0 flex items-center justify-center gap-1 bg-[#162752] border-b-2 border-[#FF3B5C] shadow-[inset_0_1px_0_rgba(255,143,163,0.35)] text-center ${
            compact ? 'px-1.5 py-1' : 'px-3 py-1'
          }`}
        >
          <Heart
            className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`}
            aria-hidden="true"
          />
          <span
            className={`${
              compact ? 'text-[9.5px] sm:text-[10.5px]' : 'text-xs'
            } font-mono font-black uppercase tracking-tight text-white whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
          >
            Ranking Curtidas
          </span>
          <span className="text-[8px] font-mono font-black text-[#AFC3E8] uppercase whitespace-nowrap shrink-0 [text-shadow:0_1px_0_#040816]">
            • TOP 3
          </span>
        </div>
        <div className={`flex-1 min-h-0 flex flex-col ${compact ? 'px-1 py-1' : 'px-2 py-1.5'}`}>
          <AnimatedRankingList
            items={likeRankingItems}
            tone="rose"
            compact={compact}
            emptyLabel="Aguardando curtidas"
            testIdPrefix="ct-like"
          />
        </div>
      </div>
    </div>
  );

  // TIER 2 (DIREITA — 30%) — Maior Combo em Dourado #FFC83D
  const renderHighestLoveComboWidget = (compact: boolean) => (
    <div
      data-testid="ct-highest-love-combo-card"
      className={`pointer-events-auto relative w-full h-full flex flex-col justify-between text-center overflow-hidden rounded-[2px] border-2 border-[#FFC83D] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(255,243,176,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)]`}
    >
      <div className="shrink-0 flex items-center justify-center gap-1 w-full bg-[#162752] border-b border-[#FFC83D]/85 shadow-[inset_0_1px_0_rgba(255,243,176,0.3)] px-1 py-1">
        <Flame
          className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} shrink-0`}
          aria-hidden="true"
        />
        <span
          className={`${
            compact ? 'text-[8.5px]' : 'text-[10px]'
          } font-mono font-black uppercase tracking-wider text-[#FFC83D] truncate [text-shadow:0_1px_0_#040816]`}
        >
          MAIOR COMBO
        </span>
      </div>

      <div className="flex-1 min-h-0 w-full px-1.5 flex items-center justify-center min-w-0">
        <AnimatePresence mode="wait" initial={false}>
          {liveMaxLoveCombo ? (
            <motion.div
              key={`${liveMaxLoveCombo.uniqueId}:${liveMaxLoveCombo.giftName}:${liveMaxLoveCombo.comboCount}`}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="flex items-center justify-center gap-1 min-w-0 max-w-full"
            >
              <HudMiniAvatar
                avatarUrl={liveMaxLoveCombo.avatarUrl}
                name={liveMaxLoveCombo.nickname}
                tone="amber"
                sizeClass={compact ? 'w-4 h-4' : 'w-5 h-5'}
              />
              <p
                className={`${
                  compact ? 'text-[10px]' : 'text-xs'
                } font-mono font-bold text-white truncate leading-tight [text-shadow:0_1px_0_#040816]`}
              >
                {liveMaxLoveCombo.nickname}
              </p>
              <span
                className={`shrink-0 rounded-[2px] border border-[#FFF3B0] bg-[#FFC83D] ${
                  compact ? 'px-1 py-0.5 text-[10px]' : 'px-1.5 py-0.5 text-xs'
                } font-mono font-black tabular-nums text-[#0B1633] leading-none`}
              >
                ×{(Number(liveMaxLoveCombo.comboCount) || 0).toLocaleString('pt-BR')}
              </span>
            </motion.div>
          ) : (
            <motion.div
              key="combo-empty"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex items-center justify-center gap-1.5 min-w-0"
            >
              <span
                className={`${
                  compact ? 'text-[9.5px]' : 'text-[11px]'
                } font-mono font-bold text-[#AFC3E8] truncate [text-shadow:0_1px_0_#040816]`}
              >
                Aguardando
              </span>
              <span
                className={`font-mono ${
                  compact ? 'text-xs' : 'text-sm'
                } font-black text-[#FFC83D] shrink-0 leading-none [text-shadow:0_1px_0_#040816]`}
              >
                ×0
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );

  // TIER 1 (LINHA 2 DA ÁREA 1 — 100% LARGURA) — Placar Arcade 16-Bit Destruidores (#FF3B5C) vs Construtores (#2DE08A)
  const renderRoundPowerBar = (compact: boolean) => (
    <div
      data-testid="ct-round-power-bar"
      className={`pointer-events-auto w-full h-full max-h-[68px] flex items-center text-white ${
        compact ? 'px-0.5 py-0.5' : 'px-1 py-1'
      }`}
    >
      <div className="flex items-center gap-2 xl:gap-3 w-full">
        {/* Destruidores 16-Bit Pixel Crimson Win Shield (#FF3B5C) */}
        <div
          data-testid="ct-destroyers-score-wrap"
          title={`Placar de rodadas dos Destruidores: ${hud.destroyersRoundWins}`}
          className={`shrink-0 ${
            compact
              ? 'min-w-[40px] h-11 px-1.5'
              : 'min-w-[46px] xl:min-w-[50px] h-11 xl:h-12 px-2'
          } rounded-[2px] ${PANEL_DITHER_BG} border-2 border-[#FF3B5C] shadow-[inset_2px_2px_0_rgba(255,143,163,0.5),inset_-2px_-2px_0_rgba(4,8,22,0.88)] flex items-center justify-center`}
        >
          <span
            data-testid="ct-destroyers-score"
            className={`font-mono ${
              compact ? 'text-lg' : 'text-xl'
            } font-black tabular-nums text-white leading-none [text-shadow:0_1px_0_#040816]`}
          >
            {hud.destroyersRoundWins}
          </span>
        </div>

        {/* Center Labels + Rectangular 16-Bit Pixel Tug-of-War Battle Bar */}
        <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
          <div
            className={`flex items-center justify-between gap-1 font-mono font-black uppercase tracking-tight whitespace-nowrap [text-shadow:0_1px_0_#040816] ${
              compact ? 'text-[8.5px] sm:text-[9.5px]' : 'text-[10.5px] xl:text-[11px]'
            }`}
          >
            <span className="inline-flex items-center gap-0.5 text-[#FF3B5C] min-w-0">
              <ArrowDown
                className={`${
                  compact ? 'w-2.5 h-2.5' : 'w-3 h-3'
                } text-[#FF3B5C] shrink-0`}
                aria-hidden="true"
              />
              <span className="shrink-0">DESTRUIDORES</span>
            </span>

            <span
              data-testid="ct-round-scoreboard"
              className={`${
                compact ? 'text-[8.5px] sm:text-[9.5px] px-2.5 py-[1px]' : 'text-[10px] px-3 py-0.5'
              } rounded-[2px] ${PANEL_DITHER_BG} border-2 border-[#FFC83D] font-mono font-black uppercase tracking-wider text-[#FFC83D] shrink-0 leading-tight shadow-[inset_1px_1px_0_rgba(255,243,176,0.5),inset_-1px_-1px_0_rgba(4,8,22,0.88)]`}
            >
              Rodada {hud.roundNumber}
            </span>

            <span className="inline-flex items-center justify-end gap-0.5 text-[#2DE08A] min-w-0">
              <span className="shrink-0">CONSTRUTORES</span>
              <ArrowUp
                className={`${
                  compact ? 'w-2.5 h-2.5' : 'w-3 h-3'
                } text-[#2DE08A] shrink-0`}
                aria-hidden="true"
              />
            </span>
          </div>

          <div className="p-[2px] rounded-[2px] bg-[#0B1633] border-2 border-[#AFC3E8] shadow-[inset_1px_1px_0_rgba(255,255,255,0.28),inset_-1px_-1px_0_rgba(4,8,22,0.9)]">
            <div className="relative h-5 sm:h-5.5 xl:h-5.5 w-full rounded-[1px] overflow-hidden bg-[#060C1E] flex shadow-[inset_0_2px_0_rgba(4,8,22,0.75)]">
              <div
                data-testid="ct-power-fill-destroyers"
                className="h-full bg-[#FF3B5C] bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.16)_0px,rgba(255,255,255,0.16)_2px,transparent_2px,transparent_6px)] shadow-[inset_0_2px_0_rgba(255,255,255,0.35),inset_0_-2px_0_rgba(120,10,34,0.7)] transition-all duration-300"
                style={{ width: `${hud.destroyersPct}%` }}
              />
              <div
                data-testid="ct-power-fill-builders"
                className="h-full bg-[#2DE08A] bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.18)_0px,rgba(255,255,255,0.18)_2px,transparent_2px,transparent_6px)] shadow-[inset_0_2px_0_rgba(255,255,255,0.38),inset_0_-2px_0_rgba(6,95,58,0.7)] transition-all duration-300"
                style={{ width: `${hud.buildersPct}%` }}
              />
              {/* 16-bit top pixel specular highlight strip + dark inner frame */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 shadow-[inset_0_2px_0_rgba(255,255,255,0.32),inset_0_-2px_0_rgba(4,8,22,0.72),inset_2px_0_0_rgba(4,8,22,0.65),inset_-2px_0_0_rgba(4,8,22,0.65)]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 bottom-0 w-[4px] -translate-x-1/2 bg-[#FFC83D] border-x border-[#040816] transition-all duration-300"
                style={{ left: `${hud.destroyersPct}%` }}
              />
              <div
                className={`pointer-events-none absolute inset-0 flex items-center justify-between px-2 font-mono font-black tabular-nums text-white [text-shadow:0_1px_0_#040816] ${
                  compact ? 'text-[9.5px]' : 'text-[11px]'
                }`}
              >
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span data-testid="ct-destroyers-power-pct">{hud.destroyersPct}%</span>
                  <span
                    data-testid="ct-destroyers-power-val"
                    className="text-white font-extrabold"
                  >
                    ({hud.totalDestroyedBricks.toLocaleString('pt-BR')})
                  </span>
                </span>
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    data-testid="ct-builders-power-val"
                    className="text-white font-extrabold"
                  >
                    ({hud.totalBuiltBricks.toLocaleString('pt-BR')})
                  </span>
                  <span data-testid="ct-builders-power-pct">{hud.buildersPct}%</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Construtores 16-Bit Pixel Emerald Win Shield (#2DE08A) */}
        <div
          data-testid="ct-builders-score-wrap"
          title={`Placar de rodadas dos Construtores: ${hud.buildersRoundWins}`}
          className={`shrink-0 ${
            compact
              ? 'min-w-[40px] h-11 px-1.5'
              : 'min-w-[46px] xl:min-w-[50px] h-11 xl:h-12 px-2'
          } rounded-[2px] ${PANEL_DITHER_BG} border-2 border-[#2DE08A] shadow-[inset_2px_2px_0_rgba(124,243,184,0.5),inset_-2px_-2px_0_rgba(4,8,22,0.88)] flex items-center justify-center`}
        >
          <span
            data-testid="ct-builders-score"
            className={`font-mono ${
              compact ? 'text-lg' : 'text-xl'
            } font-black tabular-nums text-white leading-none [text-shadow:0_1px_0_#040816]`}
          >
            {hud.buildersRoundWins}
          </span>
        </div>
      </div>
    </div>
  );

  const renderClickableDestroyerRows = (compactRows: boolean) =>
    activeDestroyers.map((rule, idx) => {
      const fullName = rule.selectedGiftName || rule.label || 'Bomba';
      const qtySuffix = rule.requiredQuantity > 1 ? ` (${rule.requiredQuantity}×)` : '';
      const isTopTier = idx === activeDestroyers.length - 1;
      const canSwap = Boolean(onQuickSwapGiftRule);

      return (
        <button
          key={rule.id}
          type="button"
          data-testid={`ct-hud-rule-${rule.id}`}
          onClick={() => onQuickSwapGiftRule?.(rule.id)}
          title={`Destruidores: ${fullName}${qtySuffix} (-${rule.blockAmount.toLocaleString('pt-BR')})${canSwap ? ' · Clique para trocar presente' : ''}`}
          aria-label={`Destruidores: ${fullName} -${rule.blockAmount.toLocaleString('pt-BR')}`}
          className={`w-full text-left flex items-center justify-between gap-1 min-w-0 transition-all ${
            canSwap ? 'cursor-pointer hover:brightness-125 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFC83D]' : 'cursor-default'
          } ${
            compactRows
              ? isTopTier
                ? 'px-1.5 py-0 bg-[#1B223D] shadow-[inset_0_0_8px_rgba(255,200,61,0.38),inset_0_1px_0_rgba(255,200,61,0.55)]'
                : 'px-1.5 py-0 odd:bg-[#0B1633] even:bg-[#101F44]'
              : isTopTier
                ? 'px-1.5 py-0.5 rounded-[2px] bg-[#1B223D] border border-[#FFC83D] shadow-[inset_0_0_8px_rgba(255,200,61,0.38)]'
                : 'px-1.5 py-0.5 rounded-[2px] odd:bg-[#0B1633] even:bg-[#101F44]'
          }`}
        >
          <div className="flex items-center gap-0.5 min-w-0 shrink-0">
            <HudGiftIcon
              imageUrl={rule.selectedGiftImageUrl}
              alt={fullName}
              tone="rose"
              sizeClass={compactRows ? 'w-4.5 h-4.5' : 'w-5 h-5'}
            />
            {rule.requiredQuantity > 1 && (
              <span className="text-[7px] font-mono font-bold text-[#AFC3E8] leading-none">
                {rule.requiredQuantity}×
              </span>
            )}
          </div>
          <span
            className={`font-mono font-black tabular-nums whitespace-nowrap leading-none [text-shadow:0_1px_0_#040816] ${
              isTopTier ? 'text-[#FFC83D]' : 'text-[#FF8FA3]'
            } ${compactRows ? 'text-[10.5px]' : 'text-[11px]'}`}
          >
            -{rule.blockAmount.toLocaleString('pt-BR')}
          </span>
        </button>
      );
    });

  const renderClickableBuilderRows = (compactRows: boolean) =>
    activeBuilders.map((rule, idx) => {
      const fullName = rule.selectedGiftName || rule.label || 'Drone';
      const qtySuffix = rule.requiredQuantity > 1 ? ` (${rule.requiredQuantity}×)` : '';
      const isTopTier = idx === activeBuilders.length - 1;
      const canSwap = Boolean(onQuickSwapGiftRule);

      return (
        <button
          key={rule.id}
          type="button"
          data-testid={`ct-hud-rule-${rule.id}`}
          onClick={() => onQuickSwapGiftRule?.(rule.id)}
          title={`Construtores: ${fullName}${qtySuffix} (+${rule.blockAmount.toLocaleString('pt-BR')})${canSwap ? ' · Clique para trocar presente' : ''}`}
          aria-label={`Construtores: ${fullName} +${rule.blockAmount.toLocaleString('pt-BR')}`}
          className={`w-full text-left flex items-center justify-between gap-1 min-w-0 transition-all ${
            canSwap ? 'cursor-pointer hover:brightness-125 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFC83D]' : 'cursor-default'
          } ${
            compactRows
              ? isTopTier
                ? 'px-1.5 py-0 bg-[#1B223D] shadow-[inset_0_0_8px_rgba(255,200,61,0.38),inset_0_1px_0_rgba(255,200,61,0.55)]'
                : 'px-1.5 py-0 odd:bg-[#0B1633] even:bg-[#101F44]'
              : isTopTier
                ? 'px-1.5 py-0.5 rounded-[2px] bg-[#1B223D] border border-[#FFC83D] shadow-[inset_0_0_8px_rgba(255,200,61,0.38)]'
                : 'px-1.5 py-0.5 rounded-[2px] odd:bg-[#0B1633] even:bg-[#101F44]'
          }`}
        >
          <div className="flex items-center gap-0.5 min-w-0 shrink-0">
            <HudGiftIcon
              imageUrl={rule.selectedGiftImageUrl}
              alt={fullName}
              tone="emerald"
              sizeClass={compactRows ? 'w-4.5 h-4.5' : 'w-5 h-5'}
            />
            {rule.requiredQuantity > 1 && (
              <span className="text-[7px] font-mono font-bold text-[#AFC3E8] leading-none">
                {rule.requiredQuantity}×
              </span>
            )}
          </div>
          <span
            className={`font-mono font-black tabular-nums whitespace-nowrap leading-none [text-shadow:0_1px_0_#040816] ${
              isTopTier ? 'text-[#FFC83D]' : 'text-[#7CF3B8]'
            } ${compactRows ? 'text-[10.5px]' : 'text-[11px]'}`}
          >
            +{rule.blockAmount.toLocaleString('pt-BR')}
          </span>
        </button>
      );
    });

  if (studioGameLayout?.enabled) {
    return (
      <div
        data-testid="ct-broadcast-hud"
        data-layout="studio-free-5pct-safe"
        className="pointer-events-none absolute inset-0 z-30 overflow-hidden select-none"
      >
        {/* TOPO FIXO 5% — Botões de controle */}
        <StudioFixedHeaderBar testId="ct-margin-top">
          <div className="flex items-center gap-1.5 min-w-0">
            {isFullscreen && onExitFullscreen && (
              <button
                type="button"
                onClick={onExitFullscreen}
                className="pointer-events-auto shrink-0 inline-flex items-center gap-1 min-h-[38px] sm:min-h-[26px] bg-[radial-gradient(rgba(255,200,61,0.08)_1px,transparent_1px),linear-gradient(180deg,#0B1633_0%,#101F44_100%)] bg-[size:4px_4px,100%_100%] border-2 border-[#FFC83D] rounded-[2px] px-3 sm:px-2.5 py-1 sm:py-0.5 text-[11px] sm:text-[10.5px] font-mono font-black text-white cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0 text-[#FFC83D]" aria-hidden="true" />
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
        </StudioFixedHeaderBar>

        {/* PLACAR LIVRE (5%–95%) */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="community" elementId="scoreboard">
          <div className="w-full h-full flex flex-col justify-start gap-0.5 p-0.5">
            <div
              data-testid="ct-hud-progress-card"
              className={`shrink-0 w-full overflow-hidden ${PANEL_DITHER_BG} border-2 border-[#38B6FF] rounded-[2px] text-white flex flex-col justify-between text-center`}
            >
              <div className="bg-[#162752] border-b border-[#38B6FF] px-1.5 py-0.5">
                <span className="font-mono text-[8.5px] font-black uppercase tracking-wider text-white">
                  PONTUAÇÃO ATUAL · {countFormatted}/{totalFormatted}
                </span>
              </div>
              <div className="px-1.5 py-0.5">
                <div className="w-full h-[6px] rounded-[1px] bg-[#060C1E] border border-[#38B6FF] p-[1px] overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#38B6FF] to-[#5CE1E6] transition-all duration-300"
                    style={{ width: `${Math.max(progressRatio > 0 ? 8 : 0, progressRatio)}%` }}
                  />
                </div>
              </div>
            </div>
            <div className="w-full flex-1 min-h-0 flex items-center">{renderRoundPowerBar(true)}</div>
          </div>
        </StudioFreeElementSlot>

        {/* RANKINGS LIVRE (5%–95%) */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="community" elementId="ranking">
          <div className="w-full h-full min-h-0 p-0.5">{renderInGameRankings(true)}</div>
        </StudioFreeElementSlot>

        {/* CRONÔMETRO / COMBO / VITÓRIAS LIVRE (5%–95%) */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="community" elementId="timer">
          <div className="w-full h-full flex items-center gap-1.5 p-0.5">
            <div
              data-testid="ct-hud-victories-card"
              className={`h-full flex-1 ${PANEL_DITHER_BG} border-2 border-[#FFC83D] rounded-[2px] text-white flex flex-col justify-between text-center overflow-hidden`}
            >
              <div className="bg-[#162752] border-b border-[#FFC83D]/85 px-1 py-0.5 flex items-center justify-center gap-1">
                <Trophy className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span className="font-mono text-[8px] font-black uppercase text-[#FFC83D]">VITÓRIAS</span>
              </div>
              <div className="flex-1 flex items-center justify-center font-mono text-lg font-black tabular-nums">
                {hud.victoryCount}
              </div>
            </div>
            <div className="h-full flex-[1.5] min-w-0">{renderHighestLoveComboWidget(true)}</div>
          </div>
        </StudioFreeElementSlot>

        {/* PAINEL DE PRESENTES LIVRE (5%–95%) — Clique em qualquer presente para trocar na hora */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="community" elementId="gifts">
          <div className="w-full h-full grid grid-cols-2 gap-1 p-0.5 min-h-0">
            <aside
              data-testid="ct-hud-destroyers-panel"
              className={`w-full h-full min-w-0 min-h-0 flex flex-col rounded-[2px] border-2 border-[#FF3B5C] ${PANEL_DITHER_BG} text-white overflow-hidden`}
            >
              <header className="shrink-0 flex items-center justify-center gap-0.5 px-1 py-1 border-b border-[#FF3B5C] bg-[#FF3B5C]">
                <ArrowDown className="w-2.5 h-2.5 text-white shrink-0" aria-hidden="true" />
                <span className="text-[7.5px] font-mono font-black uppercase text-white">DESTRUIDORES</span>
              </header>
              <div className="flex-1 min-h-0 grid grid-rows-5 divide-y divide-[#AFC3E8]/15 bg-[#0B1633] overflow-hidden">
                {renderClickableDestroyerRows(true)}
              </div>
            </aside>
            <aside
              data-testid="ct-hud-builders-panel"
              className={`w-full h-full min-w-0 min-h-0 flex flex-col rounded-[2px] border-2 border-[#2DE08A] ${PANEL_DITHER_BG} text-white overflow-hidden`}
            >
              <header className="shrink-0 flex items-center justify-center gap-0.5 px-1 py-1 border-b border-[#2DE08A] bg-[#169C5E]">
                <ArrowUp className="w-2.5 h-2.5 text-white shrink-0" aria-hidden="true" />
                <span className="text-[7.5px] font-mono font-black uppercase text-white">CONSTRUTORES</span>
              </header>
              <div className="flex-1 min-h-0 grid grid-rows-5 divide-y divide-[#AFC3E8]/15 bg-[#0B1633] overflow-hidden">
                {renderClickableBuilderRows(true)}
              </div>
            </aside>
          </div>
        </StudioFreeElementSlot>

        {/* CÂMERA FLUTUANTE LIVRE (5%–95%) */}
        <StudioFloatingCameraOverlay
          layout={studioGameLayout}
          gameId="community"
          camera={camera}
          username={activeUsername}
          liveStatus={liveStatus}
        />

        {/* OVERLAYS DE CONTAGEM E VITÓRIA CENTRALIZADOS */}
        {hud.matchPhase === 'countdown' && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 flex justify-center px-3">
            <div className={`${PANEL_DITHER_BG} border-2 border-[#FFC83D] rounded-[2px] px-4 py-2 text-white text-center w-full max-w-[260px]`}>
              <p className="font-mono text-[9.5px] font-black uppercase tracking-wider text-[#FFC83D]">
                TOPO COMPLETO • DEFENDA A TORRE!
              </p>
              <div className="mt-1 text-3xl font-black font-mono text-[#FFC83D] tabular-nums">
                {hud.topCountdownDisplaySec}s
              </div>
            </div>
          </div>
        )}
        {hud.matchPhase === 'victory' && (
          <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-30 flex justify-center px-3">
            <div
              data-testid="ct-victory-modal"
              className={`${PANEL_DITHER_BG} border-2 border-[#FFC83D] rounded-[2px] px-4 py-3 text-white text-center w-full max-w-[280px]`}
            >
              <h3 className="font-mono text-sm font-black uppercase tracking-wider text-[#FFC83D]">
                Vitória no Topo!
              </h3>
              <p className="text-xs text-[#AFC3E8] mt-1">
                Rodada {hud.roundNumber} · {hud.destroyersRoundWins} × {hud.buildersRoundWins}
              </p>
            </div>
          </div>
        )}

        {/* RODAPÉ FIXO 5% — Logo oficial da marca */}
        <StudioFixedFooterBar
          testId="ct-margin-bottom"
          watermarkTestId="ct-site-watermark"
          livePixAddress={livepixPublicAddress}
          compact={isCompactMode}
        />
      </div>
    );
  }

  return (
    <div
      data-testid="ct-broadcast-hud"
      data-layout="margins-5pct-areas-18-15-10-22-25"
      className="pointer-events-none absolute inset-0 z-10 grid grid-cols-1 grid-rows-[5%_18%_15%_10%_22%_25%_5%] overflow-hidden select-none"
    >
      {/* ==================== MARGEM SUPERIOR — 5% ==================== */}
      <div
        data-testid="ct-margin-top"
        className={`relative min-h-0 min-w-0 w-full flex items-center justify-start px-1.5 z-30 ${
          isFullscreen ? 'overflow-visible' : 'overflow-hidden'
        }`}
      >
        {!isCameraSplitActive && isFullscreen && (
          <div className="flex flex-wrap items-center justify-start gap-1.5">
            {onExitFullscreen && (
              <button
                type="button"
                onClick={onExitFullscreen}
                className="pointer-events-auto shrink-0 inline-flex items-center gap-1 min-h-[38px] sm:min-h-[28px] bg-[radial-gradient(rgba(255,200,61,0.08)_1px,transparent_1px),linear-gradient(180deg,#0B1633_0%,#101F44_100%)] bg-[size:4px_4px,100%_100%] border-2 border-[#FFC83D] rounded-[2px] px-3 sm:px-2.5 py-1 sm:py-0.5 text-[11px] sm:text-[10.5px] font-mono font-black text-white shadow-[inset_2px_2px_0_rgba(255,238,170,0.6),inset_-2px_-2px_0_rgba(92,58,0,0.88),inset_0_0_8px_rgba(255,200,61,0.26)] [text-shadow:0_1px_0_#040816] cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0 text-[#FFC83D]" aria-hidden="true" />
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
      </div>

      {/* ==================== ÁREA 1 (18%) – PLACAR E COMBO ==================== */}
      <div
        data-testid="ct-div-1-scoreboard"
        aria-label="Placar e maior combo"
        className={`relative min-h-0 min-w-0 w-full h-full overflow-hidden z-20 ${
          isCompactMode ? 'px-1.5' : 'px-2.5'
        }`}
      >
        <footer
          data-testid="ct-footer-scoreboard"
          className="grid grid-rows-2 h-full w-full min-h-0"
        >
          {/* LINHA 1 (50% da Área 1) — 30% Vitórias (Dourado #FFC83D) | 40% Pontuação atual e meta (Azul #38B6FF) | 30% Maior combo (Dourado #FFC83D) */}
          <div
            data-testid="ct-area1-row1"
            className={`min-h-0 min-w-0 w-full h-full grid grid-cols-[3fr_4fr_3fr] items-end ${
              isCompactMode ? 'gap-1.5 pb-1' : 'gap-2.5 pb-1'
            }`}
          >
            {/* Coluna 1 (30%) — VITÓRIAS (Dourado #FFC83D) */}
            <div
              data-testid="ct-hud-victories-card"
              className={`pointer-events-auto relative w-full h-full ${
                isCompactMode ? 'max-h-[66px]' : 'max-h-[68px]'
              } ${PANEL_DITHER_BG} border-2 border-[#FFC83D] rounded-[2px] text-white shadow-[inset_2px_2px_0_rgba(255,243,176,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)] flex flex-col justify-between text-center min-w-0 overflow-hidden`}
            >
              <div className="shrink-0 flex items-center justify-center gap-1 w-full bg-[#162752] border-b border-[#FFC83D]/85 shadow-[inset_0_1px_0_rgba(255,243,176,0.3)] px-1 py-1">
                <Trophy
                  className={`${
                    isCompactMode ? 'w-3 h-3' : 'w-3.5 h-3.5'
                  } shrink-0`}
                  aria-hidden="true"
                />
                <span
                  className={`font-mono ${
                    isCompactMode ? 'text-[8.5px]' : 'text-[10px]'
                  } font-black uppercase tracking-wider text-[#FFC83D] truncate [text-shadow:0_1px_0_#040816]`}
                >
                  VITÓRIAS
                </span>
              </div>
              <div className="flex-1 min-h-0 flex items-center justify-center">
                <span
                  className={`${
                    isCompactMode ? 'text-2xl' : 'text-2xl'
                  } font-black font-mono tabular-nums text-white leading-none [text-shadow:0_1px_0_#040816]`}
                >
                  {hud.victoryCount}
                </span>
              </div>
            </div>

            {/* Coluna 2 (40% CENTRAL) — PONTUAÇÃO ATUAL (Azul #38B6FF) */}
            <div
              data-testid="ct-hud-progress-card"
              title={`${countFormatted} de ${totalFormatted}`}
              className={`pointer-events-auto relative w-full h-full ${
                isCompactMode ? 'max-h-[68px]' : 'max-h-[70px]'
              } overflow-hidden ${PANEL_DITHER_BG} border-2 border-[#38B6FF] rounded-[2px] text-white shadow-[inset_2px_2px_0_rgba(158,224,255,0.55),inset_-2px_-2px_0_rgba(4,8,22,0.88)] flex flex-col justify-between text-center min-w-0`}
            >
              <div className="shrink-0 flex items-center justify-center gap-1 w-full bg-[#162752] border-b-2 border-[#38B6FF] shadow-[inset_0_1px_0_rgba(158,224,255,0.4)] px-1.5 py-0.5">
                <span
                  className={`font-mono ${
                    isCompactMode ? 'text-[8.5px]' : 'text-[10px]'
                  } font-black uppercase tracking-wider text-white leading-none truncate max-w-full [text-shadow:0_1px_0_#040816]`}
                >
                  PONTUAÇÃO ATUAL
                </span>
              </div>
              <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-1.5 py-0.5">
                <p
                  className={`${
                    isCompactMode ? 'text-[17px]' : 'text-lg'
                  } font-black font-mono tabular-nums text-white leading-none whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
                >
                  {countFormatted}
                  <span className={`${isCompactMode ? 'text-[10.5px]' : 'text-xs'} font-black text-[#AFC3E8]`}>
                    /{totalFormatted}
                  </span>
                </p>
                <div
                  aria-hidden="true"
                  className="mt-1 w-[94%] max-w-[124px] h-[8px] rounded-[1px] bg-[#060C1E] border-2 border-[#38B6FF] p-[1px] overflow-hidden shadow-[inset_1px_1px_0_rgba(4,8,22,0.85)]"
                >
                  <div
                    className="h-full bg-[repeating-linear-gradient(135deg,rgba(255,255,255,0.32)_0px,rgba(255,255,255,0.32)_2px,transparent_2px,transparent_5px),linear-gradient(90deg,#38B6FF_0%,#5CE1E6_100%)] transition-all duration-300"
                    style={{ width: `${Math.max(progressRatio > 0 ? 8 : 0, progressRatio)}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Coluna 3 (30%) — MAIOR COMBO (Dourado #FFC83D) */}
            <div className={`min-w-0 w-full h-full ${isCompactMode ? 'max-h-[66px]' : 'max-h-[68px]'}`}>
              {renderHighestLoveComboWidget(isCompactMode)}
            </div>
          </div>

          {/* LINHA 2 (50% da Área 1) — PLACAR 100% DA LARGURA */}
          <div
            data-testid="ct-area1-row2"
            className="min-h-0 min-w-0 w-full h-full flex items-center justify-center pt-0.5 pb-1"
          >
            {renderRoundPowerBar(isCompactMode)}
          </div>
        </footer>
      </div>

      {/* ==================== ÁREA 2 (15%) – RANKINGS (2 colunas de 50%, alinhamento superior, centralizado horizontalmente) ==================== */}
      <header
        data-testid="ct-header-rankings"
        aria-label="Rankings da live"
        className={`min-h-0 min-w-0 w-full h-full flex flex-col items-center justify-start overflow-hidden z-20 ${
          isCompactMode ? 'px-1.5 pt-0.5 pb-0.5' : 'px-2.5 pt-0.5 pb-0.5'
        }`}
      >
        <div className="w-full h-full min-h-0 min-w-0">{renderInGameRankings(isCompactMode)}</div>
      </header>

      {/* ==================== ÁREA 3 (10%) – INTERAÇÕES DA LIVE: 1ª LINHA 6% (5 cards de 20%) + 2ª LINHA 4% (Habilidades Ativadas 100%) ==================== */}
      <div
        data-testid="ct-div-3-interactions"
        className={`min-h-0 min-w-0 w-full h-full grid grid-rows-[60%_40%] overflow-hidden z-20 ${
          isCompactMode ? 'px-1.5' : 'px-2.5'
        }`}
      >
        {/* 1ª LINHA (6% da tela) — 5 cards de 20% na mesma linha, centralizados horizontalmente e alinhados ao topo */}
        <div
          data-testid="ct-area3-row1"
          className="pointer-events-none min-h-0 min-w-0 w-full h-full flex items-start justify-center overflow-hidden pt-0.5"
        >
          <CenterLiveInteractionStack
            liveInteractionSlots={liveInteractionSlots}
            expandedSlotIds={expandedSlotIds}
            isPortrait={isCompactMode}
            isCameraSplitActive={isCameraSplitActive}
            suppressAll={hud.matchPhase === 'victory'}
          />
        </div>

        {/* 2ª LINHA (4% da tela) — HABILIDADES ATIVADAS (100% da largura) */}
        <div
          data-testid="ct-area3-row2"
          aria-label="Habilidades ativadas"
          className="pointer-events-none min-h-0 min-w-0 w-full h-full flex items-center justify-center overflow-hidden py-0.5"
        >
          <div
            data-testid="ct-live-interaction-rail"
            className="w-full h-full min-w-0 flex flex-row flex-nowrap items-center justify-center gap-1.5 overflow-hidden"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              {hud.iceSlowRemainingSec > 0 && (
                <motion.span
                  key="ice-slow-badge"
                  layout="position"
                  data-testid="ct-ice-slow-badge"
                  initial={{ opacity: 0, y: -5, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -5, scale: 0.92 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-[2px] ${PANEL_DITHER_BG} border-2 border-[#38B6FF] font-mono text-[9.5px] font-black uppercase tracking-wider text-white tabular-nums shadow-[inset_2px_2px_0_rgba(158,224,255,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)] [text-shadow:0_1px_0_#040816] leading-tight text-center`}
                >
                  <Snowflake className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Lentidão -50% • {hud.iceSlowDisplay}s</span>
                </motion.span>
              )}
              {hud.energyBoostRemainingSec > 0 && (
                <motion.span
                  key="energy-boost-badge"
                  layout="position"
                  data-testid="ct-energy-boost-badge"
                  initial={{ opacity: 0, y: -5, scale: 0.92 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -5, scale: 0.92 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className={`shrink-0 inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 rounded-[2px] ${PANEL_DITHER_BG} border-2 border-[#2DE08A] font-mono text-[9.5px] font-black uppercase tracking-wider text-white tabular-nums shadow-[inset_2px_2px_0_rgba(124,243,184,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)] [text-shadow:0_1px_0_#040816] leading-tight text-center`}
                >
                  <Zap className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Velocidade +50% • {hud.energyBoostDisplay}s</span>
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* ==================== ÁREA 4 (22%) – JOGO: 1ª LINHA 6% (Espaço Superior) + 2ª LINHA 10% (Boneco + Jogo centralizados no meio da linha 2) + 3ª LINHA 6% (Espaço Inferior) ==================== */}
      <div
        data-testid="ct-center-game-area"
        className="relative min-h-0 min-w-0 w-full h-full grid grid-rows-[6fr_10fr_6fr] overflow-hidden pointer-events-none z-20"
      >
        <div data-testid="ct-area4-row1" aria-hidden="true" className="min-h-0 min-w-0 w-full h-full" />
        <div
          data-testid="ct-area4-row2"
          className="relative min-h-0 min-w-0 w-full h-full flex flex-col items-center justify-center"
        >
        {hud.matchPhase === 'countdown' && (
          <div className="pointer-events-none z-30 flex justify-center px-3 w-full">
            <div className={`${PANEL_DITHER_BG} border-2 border-[#FFC83D] rounded-[2px] px-4 py-2 text-white shadow-[inset_2px_2px_0_rgba(255,243,176,0.55),inset_-2px_-2px_0_rgba(4,8,22,0.88)] text-center w-full max-w-[260px]`}>
              <p className="font-mono text-[9.5px] font-black uppercase tracking-wider text-[#FFC83D] leading-tight [text-shadow:0_1px_0_#040816]">
                TOPO COMPLETO • DEFENDA A TORRE!
              </p>
              <div className="mt-1 flex items-baseline justify-center gap-1.5 leading-none">
                <span className="text-3xl font-black font-mono text-[#FFC83D] tabular-nums [text-shadow:0_1px_0_#040816]">
                  {hud.topCountdownDisplaySec}
                </span>
                <span className="font-mono text-xs font-black uppercase tracking-wide text-[#AFC3E8]">
                  segundos
                </span>
              </div>
              <div className="mt-1.5 h-2.5 w-full rounded-[1px] bg-[#060C1E] border-2 border-[#FFC83D] overflow-hidden">
                <div
                  className="h-full bg-[#FFC83D] transition-all duration-100"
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
          <div className="pointer-events-none z-30 flex justify-center px-3 w-full">
            <div
              data-testid="ct-victory-modal"
              className={`${PANEL_DITHER_BG} border-2 border-[#FFC83D] rounded-[2px] px-4 py-3 text-white shadow-[inset_2px_2px_0_rgba(255,243,176,0.55),inset_-2px_-2px_0_rgba(4,8,22,0.88)] text-center w-full max-w-[280px]`}
            >
              <div className="inline-flex items-center justify-center w-9 h-9 rounded-[2px] bg-[#162752] border-2 border-[#FFC83D] text-[#FFC83D] shadow-[inset_1px_1px_0_rgba(255,243,176,0.45),inset_-1px_-1px_0_rgba(4,8,22,0.85)] mb-1">
                <Trophy className="w-4.5 h-4.5" aria-hidden="true" />
              </div>
              <h3 className="font-mono text-sm sm:text-base font-black uppercase tracking-wider text-[#FFC83D] [text-shadow:0_1px_0_#040816]">
                Vitória no Topo!
              </h3>
              <p className="text-xs text-[#AFC3E8] mt-1">
                Rodada {hud.roundNumber} concluída! Placar: Destruidores {hud.destroyersRoundWins}{' '}
                × {hud.buildersRoundWins} Construtores.
              </p>
              <p className="font-mono text-[10.5px] font-bold text-[#FFC83D] mt-1.5 tabular-nums">
                Próxima partida automática em {hud.victoryCelebrationDisplaySec} segundos...
              </p>
            </div>
          </div>
        )}
        </div>
        <div data-testid="ct-area4-row3" aria-hidden="true" className="min-h-0 min-w-0 w-full h-full" />
      </div>

      {/* ==================== ÁREA 5 (25%) – PRESENTES: 4 COLUNAS IGUAIS DE 25% (Vazio | Vazio | Destruidores | Construtores) ==================== */}
      <section
        data-testid="ct-third-gifts"
        aria-label="Cards de Destruidores e Construtores"
        className={`relative min-h-0 min-w-0 w-full h-full grid grid-cols-4 items-center justify-items-center overflow-hidden z-20 ${
          isCompactMode ? 'gap-0.5 px-1 py-0.5' : 'gap-1.5 px-2.5 py-1'
        }`}
      >
        {/* COLUNA 1: VAZIA (25%) */}
        <div data-testid="ct-col-empty-1" aria-hidden="true" className="min-w-0 w-full h-full pointer-events-none" />

        {/* COLUNA 2: VAZIA (25%) */}
        <div data-testid="ct-col-empty-2" aria-hidden="true" className="min-w-0 w-full h-full pointer-events-none" />

        {/* COLUNA 3: DESTRUIDORES (25%, centralizado horizontal e verticalmente) — Vermelho #FF3B5C */}
        <div className="min-w-0 min-h-0 w-full h-full flex items-center justify-center">
          <aside
            data-testid="ct-hud-destroyers-panel"
            aria-label="Card Destruidores"
            className={`pointer-events-auto w-full h-full max-h-full min-w-0 min-h-0 flex flex-col rounded-[2px] border-2 border-[#FF3B5C] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(255,143,163,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)] overflow-hidden`}
          >
          <header className="shrink-0 flex items-center justify-center gap-0.5 px-1 py-1.5 border-b-2 border-[#FF3B5C] bg-[#FF3B5C] shadow-[inset_0_2px_0_rgba(255,255,255,0.32),inset_0_-2px_0_rgba(120,10,34,0.75)] text-center">
            <ArrowDown
              className={`${isCompactMode ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-white shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${
                isCompactMode ? 'text-[8px]' : 'text-[10px]'
              } font-mono font-black uppercase tracking-tight text-white leading-none whitespace-nowrap truncate max-w-full [text-shadow:0_1px_0_#040816]`}
            >
              DESTRUIDORES
            </span>
          </header>

          <div
            className={`flex-1 min-h-0 flex flex-col justify-between ${
              isCompactMode ? 'p-1 gap-1' : 'p-1.5 gap-1'
            }`}
          >
            {/* Regra Social: 100 Curtidas Individuais */}
            <div
              data-testid="ct-hud-social-likes"
              title={`Destruidores: ${likesTriggerLabel} individuais ativa velocidade -50% e -${socialRules.likesBlocks} blocos`}
              className={`shrink-0 flex ${
                isCompactMode
                  ? 'flex-col gap-[2px] px-1 py-1'
                  : 'items-center justify-between gap-1 px-2 py-1'
              } bg-[#0B1633] border border-[#FF3B5C]/75 shadow-[inset_1px_1px_0_rgba(255,143,163,0.28),inset_-1px_-1px_0_rgba(4,8,22,0.85)] rounded-[2px]`}
            >
              <div className="flex items-center justify-center gap-0.5 min-w-0">
                <Heart
                  className={`${isCompactMode ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0`}
                  aria-hidden="true"
                />
                <span
                  className={`font-mono font-black text-white ${
                    isCompactMode ? 'text-[7.5px]' : 'text-[8.5px]'
                  } leading-none whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
                >
                  {socialRules.likesThreshold}{' '}
                  {socialRules.likesThreshold === 1 ? 'Curtida' : 'Curtidas'}
                </span>
              </div>
              <div
                className={`flex ${
                  isCompactMode
                    ? 'flex-col items-center border-t border-[#FF3B5C]/40 pt-[2px] gap-[1px]'
                    : 'items-center gap-1.5'
                } text-center`}
              >
                <span
                  className={`font-mono font-black text-[#FF8FA3] ${
                    isCompactMode ? 'text-[7px]' : 'text-[8.5px]'
                  } leading-none whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
                >
                  -{socialRules.likesBlocks} blocos
                </span>
                <span
                  className={`inline-flex items-center justify-center gap-0.5 font-mono font-bold text-[#AFC3E8] ${
                    isCompactMode ? 'text-[6.8px]' : 'text-[8.5px]'
                  } leading-none whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
                >
                  <Snowflake
                    className={`${isCompactMode ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0`}
                    aria-hidden="true"
                  />
                  <span>Velocidade -50%</span>
                </span>
              </div>
            </div>

            {/* 5 Categorias Fixas de Presentes dos Destruidores (Clique para trocar no jogo) */}
            <div
              className={`flex-1 min-h-0 rounded-[2px] bg-[#0B1633] border border-[#FF3B5C]/55 overflow-hidden ${
                isCompactMode
                  ? 'grid grid-rows-5 divide-y divide-[#AFC3E8]/15'
                  : 'grid grid-cols-2 gap-1 p-1 content-center'
              }`}
            >
              {renderClickableDestroyerRows(isCompactMode)}
            </div>
          </div>
        </aside>
        </div>

        {/* COLUNA 4: CONSTRUTORES (25%, centralizado horizontal e verticalmente) — Verde #2DE08A */}
        <div className="min-w-0 min-h-0 w-full h-full flex items-center justify-center">
          <aside
            data-testid="ct-hud-builders-panel"
            aria-label="Card Construtores"
            className={`pointer-events-auto w-full h-full max-h-full min-w-0 min-h-0 flex flex-col rounded-[2px] border-2 border-[#2DE08A] ${PANEL_DITHER_BG} text-white shadow-[inset_2px_2px_0_rgba(124,243,184,0.45),inset_-2px_-2px_0_rgba(4,8,22,0.88)] overflow-hidden`}
          >
          <header className="shrink-0 flex items-center justify-center gap-0.5 px-1 py-1.5 border-b-2 border-[#2DE08A] bg-[#169C5E] shadow-[inset_0_2px_0_rgba(255,255,255,0.32),inset_0_-2px_0_rgba(6,78,46,0.75)] text-center">
            <ArrowUp
              className={`${isCompactMode ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-white shrink-0`}
              aria-hidden="true"
            />
            <span
              className={`${
                isCompactMode ? 'text-[8px]' : 'text-[10px]'
              } font-mono font-black uppercase tracking-tight text-white leading-none whitespace-nowrap truncate max-w-full [text-shadow:0_1px_0_#040816]`}
            >
              CONSTRUTORES
            </span>
          </header>

          <div
            className={`flex-1 min-h-0 flex flex-col justify-between ${
              isCompactMode ? 'p-1 gap-1' : 'p-1.5 gap-1'
            }`}
          >
            {/* Regra Social: 5 Compartilhamentos Individuais */}
            <div
              data-testid="ct-hud-social-shares"
              title={`Construtores: ${shareTriggerLabel} individuais ativa velocidade +50% e +${socialRules.shareBlocks} blocos`}
              className={`shrink-0 flex ${
                isCompactMode
                  ? 'flex-col gap-[2px] px-0.5 py-1'
                  : 'items-center justify-between gap-1 px-2 py-1'
              } bg-[#0B1633] border border-[#2DE08A]/75 shadow-[inset_1px_1px_0_rgba(124,243,184,0.28),inset_-1px_-1px_0_rgba(4,8,22,0.85)] rounded-[2px]`}
            >
              <div className="flex items-center justify-center gap-[2px] min-w-0">
                <Share2
                  className={`${isCompactMode ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0`}
                  aria-hidden="true"
                />
                <span
                  className={`font-mono font-black text-white ${
                    isCompactMode ? 'text-[6px] tracking-tighter' : 'text-[8.5px]'
                  } leading-none whitespace-nowrap truncate max-w-full [text-shadow:0_1px_0_#040816]`}
                >
                  {socialRules.shareThreshold}{' '}
                  {socialRules.shareThreshold === 1 ? 'Compartilhamento' : 'Compartilhamentos'}
                </span>
              </div>
              <div
                className={`flex ${
                  isCompactMode
                    ? 'flex-col items-center border-t border-[#2DE08A]/40 pt-[2px] gap-[1px]'
                    : 'items-center gap-1.5'
                } text-center`}
              >
                <span
                  className={`font-mono font-black text-[#7CF3B8] ${
                    isCompactMode ? 'text-[7px]' : 'text-[8.5px]'
                  } leading-none whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
                >
                  +{socialRules.shareBlocks} blocos
                </span>
                <span
                  className={`inline-flex items-center justify-center gap-0.5 font-mono font-bold text-[#AFC3E8] ${
                    isCompactMode ? 'text-[6.8px]' : 'text-[8.5px]'
                  } leading-none whitespace-nowrap [text-shadow:0_1px_0_#040816]`}
                >
                  <Zap
                    className={`${isCompactMode ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0`}
                    aria-hidden="true"
                  />
                  <span>Velocidade +50%</span>
                </span>
              </div>
            </div>

            {/* 5 Categorias Fixas de Presentes dos Construtores (Clique para trocar no jogo) */}
            <div
              className={`flex-1 min-h-0 rounded-[2px] bg-[#0B1633] border border-[#2DE08A]/55 overflow-hidden ${
                isCompactMode
                  ? 'grid grid-rows-5 divide-y divide-[#AFC3E8]/15'
                  : 'grid grid-cols-2 gap-1 p-1 content-center'
              }`}
            >
              {renderClickableBuilderRows(isCompactMode)}
            </div>
          </div>
        </aside>
        </div>
      </section>

      {/* ==================== MARGEM INFERIOR — 5% (Marca d'água Level Up Live centralizada e ampliada) ==================== */}
      <div
        data-testid="ct-margin-bottom"
        className="min-h-0 min-w-0 w-full h-full flex items-center justify-center px-2 pb-[env(safe-area-inset-bottom,0px)] overflow-hidden pointer-events-none z-20"
      >
        <GameFooterWatermark
          tone="dark"
          testId="ct-site-watermark"
          livePixAddress={livepixPublicAddress}
          compact={isCompactMode}
        />
      </div>
    </div>
  );
}
