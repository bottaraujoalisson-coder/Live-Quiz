import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Maximize2, Minimize2, RotateCcw } from 'lucide-react';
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
import type { CommunityTowerGiftRule } from '../../game/communityTower/types';
import {
  HERO_DEFENSE_COUNTDOWN_SECONDS,
  INITIAL_EGGS,
  type FarmHudSnapshot,
  type FarmSocialRules,
} from '../../game/farmFury/types';
import type { LiveControlButtonsSettings } from '../../types/account';
import type {
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
} from '../../types/tiktok';
import { buildGiftImageProxyUrl } from '../../utils/giftCatalogHelpers';
import {
  FIXED_FOOTER_HEIGHT_PCT,
  type StudioGameLayoutSettings,
} from '../../utils/gameLayoutHelpers';
import { BRAND_LOGO_SRC, SITE_DOMAIN } from '../BrandMark';
import { LiveGameHeaderControls } from '../LiveGameHeaderControls';
import {
  StudioFixedHeaderBar,
  StudioFreeElementSlot,
} from '../game/StudioFreeElementSlot';

// ==================== RUSTIC FARM / BARN WOOD SURFACE TOKENS ====================
// Pure layered CSS wood-grain surfaces (zero backdrop-filter over WebGL, crisp at any DPI)
const WOOD_PLANK_BG =
  'bg-[repeating-linear-gradient(180deg,rgba(255,214,153,0.06)_0px,rgba(255,214,153,0.06)_2px,rgba(20,9,3,0.16)_2px,rgba(20,9,3,0.16)_5px),linear-gradient(180deg,#6E3F22_0%,#522D16_48%,#3D1F0E_100%)]';

const WOOD_DARK_HEADER_BG =
  'bg-[repeating-linear-gradient(90deg,rgba(255,220,168,0.04)_0px,rgba(255,220,168,0.04)_6px,transparent_6px,transparent_14px),linear-gradient(180deg,#4A2612_0%,#31180A_100%)]';

const WOOD_INSET_BG =
  'bg-[linear-gradient(180deg,#251208_0%,#1C0D06_100%)]';

const WOOD_BUTTON_BG =
  'bg-[repeating-linear-gradient(180deg,rgba(255,222,168,0.08)_0px,rgba(255,222,168,0.08)_2px,rgba(20,9,3,0.14)_2px,rgba(20,9,3,0.14)_4px),linear-gradient(180deg,#7B4827_0%,#573018_60%,#42220F_100%)]';

const WOOD_VILLAIN_HEADER_BG =
  'bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.07)_0px,rgba(255,255,255,0.07)_5px,transparent_5px,transparent_12px),linear-gradient(180deg,#E11D48_0%,#BE123C_55%,#881337_100%)]';

const WOOD_HERO_HEADER_BG =
  'bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.08)_0px,rgba(255,255,255,0.08)_5px,transparent_5px,transparent_12px),linear-gradient(180deg,#22C55E_0%,#16A34A_55%,#14532D_100%)]';

const WOOD_PANEL_SHADOW =
  'shadow-[0_3px_10px_rgba(12,5,2,0.72),inset_0_1.5px_0_rgba(255,224,166,0.38),inset_0_-2px_0_rgba(22,10,4,0.85)]';

interface SvgIconProps {
  className?: string;
  'aria-hidden'?: boolean | 'true' | 'false';
}

// ==================== RUSTIC FARM DECORATIVE MOTIFS ====================

function WoodCornerNails({ compact = false }: { compact?: boolean }) {
  const offset = compact ? 'top-[2px] left-[2px]' : 'top-[3px] left-[3px]';
  const offsetTR = compact ? 'top-[2px] right-[2px]' : 'top-[3px] right-[3px]';
  const offsetBL = compact ? 'bottom-[2px] left-[2px]' : 'bottom-[3px] left-[3px]';
  const offsetBR = compact ? 'bottom-[2px] right-[2px]' : 'bottom-[3px] right-[3px]';
  const size = compact ? 'w-[3.5px] h-[3.5px]' : 'w-[4.5px] h-[4.5px]';
  const nailClass = `pointer-events-none absolute ${size} rounded-full bg-[radial-gradient(circle_at_35%_30%,#E7D5BF_0%,#7C6B5C_55%,#271D16_100%)] shadow-[0_1px_1px_rgba(0,0,0,0.85)] z-20`;
  return (
    <>
      <span aria-hidden="true" className={`${nailClass} ${offset}`} />
      <span aria-hidden="true" className={`${nailClass} ${offsetTR}`} />
      <span aria-hidden="true" className={`${nailClass} ${offsetBL}`} />
      <span aria-hidden="true" className={`${nailClass} ${offsetBR}`} />
    </>
  );
}

function StrawCornerTuft({ position }: { position: 'tl' | 'tr' | 'bl' | 'br' }) {
  const posClass =
    position === 'tl'
      ? 'top-0 left-0'
      : position === 'tr'
        ? 'top-0 right-0 scale-x-[-1]'
        : position === 'bl'
          ? 'bottom-0 left-0 scale-y-[-1]'
          : 'bottom-0 right-0 scale-[-1]';

  return (
    <svg
      viewBox="0 0 22 18"
      fill="none"
      aria-hidden="true"
      className={`pointer-events-none absolute ${posClass} w-4 h-3.5 z-20 drop-shadow-[0_1px_1px_rgba(20,9,3,0.8)]`}
    >
      <path d="M1 12 L10 3" stroke="#F4C44E" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M2 7 L14 2" stroke="#D99B26" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M4 14 L15 7" stroke="#FDE073" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M1 4 L8 1" stroke="#B7791F" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function CenterSignRopesAndEggs() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -top-[12px] inset-x-0 flex items-end justify-between px-3 z-30"
    >
      {/* Left braided hemp rope */}
      <svg viewBox="0 0 12 16" className="w-2.5 h-3.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
        <path
          d="M6 0 L6 13"
          stroke="#C89B5B"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M4.5 2 L7.5 4.5 M4.5 6 L7.5 8.5 M4.5 10 L7.5 12"
          stroke="#7A5226"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <circle cx="6" cy="13.5" r="2.2" fill="#9A8978" stroke="#241208" strokeWidth="0.9" />
      </svg>

      {/* Nest straw + 3 natural farm eggs peeking on top of the main barn sign */}
      <svg
        viewBox="0 0 56 18"
        className="w-12 h-4 -mb-[2px] drop-shadow-[0_1px_2px_rgba(12,5,2,0.85)]"
      >
        {/* Straw base wisps */}
        <path d="M4 15 Q28 11 52 15" stroke="#D99B26" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <path d="M9 16 L18 11 M38 11 L47 16 M20 15 L36 14" stroke="#F4C44E" strokeWidth="1.5" strokeLinecap="round" />
        {/* Left cream egg */}
        <ellipse cx="18" cy="10" rx="5.2" ry="6.6" transform="rotate(-14 18 10)" fill="#F7EFE1" stroke="#4A2612" strokeWidth="1.2" />
        <ellipse cx="16.5" cy="8" rx="1.2" ry="2.2" transform="rotate(-14 16.5 8)" fill="#FFFFFF" opacity="0.75" />
        {/* Right speckled brown egg */}
        <ellipse cx="38" cy="10.2" rx="5.2" ry="6.5" transform="rotate(14 38 10.2)" fill="#D9A066" stroke="#4A2612" strokeWidth="1.2" />
        <ellipse cx="36.8" cy="8.2" rx="1.2" ry="2" transform="rotate(14 36.8 8.2)" fill="#F7DFC2" opacity="0.65" />
        {/* Center golden-white hero egg */}
        <ellipse cx="28" cy="8.8" rx="5.8" ry="7.4" fill="#FFF8E7" stroke="#4A2612" strokeWidth="1.25" />
        <ellipse cx="26.2" cy="6.6" rx="1.4" ry="2.6" fill="#FFFFFF" opacity="0.85" />
        {/* Front golden straw strands */}
        <path d="M10 15.5 Q28 13.2 46 15.5" stroke="#FDE073" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      </svg>

      {/* Right braided hemp rope */}
      <svg viewBox="0 0 12 16" className="w-2.5 h-3.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
        <path
          d="M6 0 L6 13"
          stroke="#C89B5B"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M4.5 2 L7.5 4.5 M4.5 6 L7.5 8.5 M4.5 10 L7.5 12"
          stroke="#7A5226"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <circle cx="6" cy="13.5" r="2.2" fill="#9A8978" stroke="#241208" strokeWidth="0.9" />
      </svg>
    </div>
  );
}

// ==================== CUSTOM RUSTIC FARM ICONS ====================

function TrophyIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M5.5 3.5H14.5V8C14.5 10.6 12.5 12.5 10 12.5C7.5 12.5 5.5 10.6 5.5 8V3.5Z"
        fill="#FACC15"
        stroke="#451A03"
        strokeWidth="1.4"
      />
      <path
        d="M5.5 5H3.2C3.2 7.5 4.1 9 5.8 9.4M14.5 5H16.8C16.8 7.5 15.9 9 14.2 9.4"
        stroke="#FDE047"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M10 12.5V15.5" stroke="#D97706" strokeWidth="2.2" />
      <rect x="6.5" y="15.2" width="7" height="2.4" rx="0.8" fill="#B45309" stroke="#451A03" strokeWidth="1" />
      <path d="M7.8 5.4V8.5" stroke="#FEF9C3" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function CornFlameIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      {/* Outer warm flame */}
      <path
        d="M10 1.8C10 1.8 14.8 5.8 14.8 10.8C14.8 14.2 12.7 17 10 17C7.3 17 5.2 14.2 5.2 10.8C5.2 8.7 6.3 6.8 7.3 5.5C7.3 5.5 7.4 7.3 8.4 7.6C8.1 5.1 10 1.8 10 1.8Z"
        fill="#F97316"
        stroke="#431407"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      {/* Golden corn cob inner glow */}
      <ellipse cx="10" cy="11.6" rx="2.6" ry="3.8" fill="#FACC15" />
      <path d="M8.5 10.2H11.5M8.3 12.2H11.7M10 8.6V14.4" stroke="#B45309" strokeWidth="0.85" />
      {/* Green husk leaves at base */}
      <path d="M6.2 14.6C7.2 16.5 9 17.5 10 17.5C11 17.5 12.8 16.5 13.8 14.6" stroke="#4ADE80" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function CoinSackIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M7.2 3.2L8.4 5.5H11.6L12.8 3.2L10 4L7.2 3.2Z"
        fill="#EAB308"
        stroke="#451A03"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M7.8 5.6H12.2C14.8 7.2 16 10 15.5 13.2C15 16 12.9 17.4 10 17.4C7.1 17.4 5 16 4.5 13.2C4 10 5.2 7.2 7.8 5.6Z"
        fill="#D97706"
        stroke="#451A03"
        strokeWidth="1.2"
      />
      <path d="M7.4 6.2H12.6" stroke="#FEF08A" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="10" cy="11.8" r="2.7" fill="#FDE047" stroke="#78350F" strokeWidth="0.9" />
      <text
        x="10"
        y="13.4"
        textAnchor="middle"
        fill="#78350F"
        fontSize="4.8"
        fontWeight="900"
        fontFamily="system-ui, sans-serif"
      >
        $
      </text>
    </svg>
  );
}

function HeartIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" className={className}>
      <path
        d="M10 17.2C10 17.2 3 12.6 3 7.4C3 5 4.9 3.2 7.2 3.2C8.6 3.2 9.5 3.9 10 4.8C10.5 3.9 11.4 3.2 12.8 3.2C15.1 3.2 17 5 17 7.4C17 12.6 10 17.2 10 17.2Z"
        fill="#FB7185"
        stroke="#4C0519"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M5.8 6.4C6.1 5.4 7 4.9 7.8 5" stroke="#FFE4E6" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

function SnowflakeIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 1.5V14.5M1.5 8H14.5M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5"
        stroke="#7DD3FC"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <circle cx="8" cy="8" r="2" fill="#E0F2FE" />
    </svg>
  );
}

function ZapIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M9.4 1.5L3.4 9H7.8L6.6 14.5L12.6 7H8.2L9.4 1.5Z"
        fill="#FDE047"
        stroke="#451A03"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShareIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path d="M5.5 7.2L10.5 4.4M5.5 8.8L10.5 11.6" stroke="#86EFAC" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="11.5" cy="3.8" r="2.1" fill="#4ADE80" stroke="#052E16" strokeWidth="1" />
      <circle cx="4.2" cy="8" r="2.1" fill="#4ADE80" stroke="#052E16" strokeWidth="1" />
      <circle cx="11.5" cy="12.2" r="2.1" fill="#4ADE80" stroke="#052E16" strokeWidth="1" />
    </svg>
  );
}

function ArrowUpIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 2.5L13 7.5H9.8V13.5H6.2V7.5H3L8 2.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ArrowDownIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 13.5L13 8.5H9.8V2.5H6.2V8.5H3L8 13.5Z"
        fill="currentColor"
      />
    </svg>
  );
}

function GiftIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <rect x="2.2" y="5" width="11.6" height="2.8" rx="0.7" fill="#FB7185" stroke="#451A03" strokeWidth="1" />
      <rect x="3.2" y="7.8" width="9.6" height="6.2" rx="0.7" fill="#E11D48" stroke="#451A03" strokeWidth="1" />
      <rect x="7.1" y="5" width="1.8" height="9" fill="#FDE047" />
      <path d="M5.5 5C4.5 3.6 5.6 2.2 7.2 3.4L8 4.4L8.8 3.4C10.4 2.2 11.5 3.6 10.5 5" stroke="#FDE047" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function UserPlusIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="6.2" cy="5.2" r="2.4" fill="#FDE047" />
      <path d="M2.2 13C2.5 10.4 4.2 9.2 6.2 9.2C8.2 9.2 9.9 10.4 10.2 13" fill="#FACC15" />
      <path d="M12.5 5.2V10M10.1 7.6H14.9" stroke="#4ADE80" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function UsersIcon({ className }: SvgIconProps) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className={className}>
      <circle cx="5.8" cy="5.5" r="2.2" fill="#FDE047" />
      <path d="M2 13C2.3 10.5 3.9 9.4 5.8 9.4C7.7 9.4 9.3 10.5 9.6 13" fill="#F59E0B" />
      <circle cx="11.2" cy="6.2" r="1.8" fill="#FDE68A" />
      <path d="M9.8 13C10 11 11.2 10 12.6 10C13.6 10 14.3 10.8 14.6 13" fill="#D97706" />
    </svg>
  );
}

export interface FarmFuryHudProps {
  hud: FarmHudSnapshot;
  isFullscreen: boolean;
  isCameraSplitActive?: boolean;
  captureMode?: boolean;
  livepixPublicAddress?: string;
  liveControlButtons?: LiveControlButtonsSettings;
  studioGameLayout?: StudioGameLayoutSettings;
  onQuickSwapGiftRule?: (ruleId: string) => void;
  liveLikeRankings?: LikeRankingEntry[];
  liveCoinRankings?: CoinRankingEntry[];
  liveMaxLoveCombo?: HighestLoveComboRecord | null;
  villainGiftRules: CommunityTowerGiftRule[];
  heroGiftRules: CommunityTowerGiftRule[];
  socialRules: FarmSocialRules;
  liveInteractionSlots?: CommunityLiveSlotsMap;
  expandedSlotIds?: Record<LiveInteractionCategory, string | null>;
  highlightedRuleId?: string | null;
  highlightedSocialKind?: 'likes' | 'shares' | null;
  onStartMatch: () => void;
  onTogglePause: () => void;
  onResetRound: () => void;
  onSkipAlert?: () => void;
  onToggleFullscreen?: () => void;
  onBackToGames?: () => void;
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
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>('direct');
  const trimmedUrl = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
  const isDataUri = trimmedUrl.startsWith('data:image/');
  const proxyUrl = useMemo(
    () => (trimmedUrl && !isDataUri ? buildGiftImageProxyUrl(trimmedUrl) : null),
    [trimmedUrl, isDataUri],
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
    setStage(directSafeUrl ? 'direct' : proxyUrl ? 'proxy' : 'fallback');
  }, [proxyUrl, directSafeUrl]);

  const activeSrc =
    stage === 'direct' && directSafeUrl
      ? directSafeUrl
      : stage === 'proxy' && proxyUrl
        ? proxyUrl
        : null;

  const initial = (name || '?').replace(/^@+/, '').trim().slice(0, 1).toUpperCase() || 'U';
  const borderClass =
    tone === 'amber'
      ? 'border-[#FACC15]'
      : tone === 'rose'
        ? 'border-[#FB7185]'
        : tone === 'emerald'
          ? 'border-[#4ADE80]'
          : 'border-[#FDE047]';

  if (!activeSrc || stage === 'fallback') {
    return (
      <span
        aria-hidden="true"
        className={`${sizeClass} rounded-full border ${borderClass} bg-[#3B1F0F] text-[#FEF3C7] shrink-0 inline-flex items-center justify-center text-[8px] font-black shadow-sm`}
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
        if (stage === 'direct' && proxyUrl && proxyUrl !== directSafeUrl) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className={`${sizeClass} rounded-full object-cover border ${borderClass} shrink-0 bg-[#251208]`}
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
      activeSrc = trimmed;
    } else if (stage === 'proxy') {
      activeSrc = proxyUrl ?? null;
    }
  } else if (trimmed.startsWith('/')) {
    activeSrc = trimmed;
  }

  if (!activeSrc || stage === 'fallback') {
    return (
      <span
        className={`${sizeClass} rounded border inline-flex items-center justify-center shrink-0 ${
          tone === 'emerald'
            ? 'border-[#4ADE80]/60 bg-[#1B1008] text-[#4ADE80]'
            : tone === 'rose'
              ? 'border-[#FB7185]/60 bg-[#1B1008] text-[#FB7185]'
              : 'border-[#FACC15]/60 bg-[#1B1008] text-[#FACC15]'
        }`}
        title={alt}
      >
        <GiftIcon className="w-3/4 h-3/4" aria-hidden="true" />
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
        if (stage === 'primary' && proxyUrl) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className={`${sizeClass} object-contain shrink-0 select-none drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]`}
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

function RankMedalBadge({ rank }: { rank: number }) {
  const palette =
    rank === 1
      ? {
          ribbon: '#E11D48',
          ring: '#FEF08A',
          face: '#FACC15',
          rim: '#A16207',
          text: '#451A03',
        }
      : rank === 2
        ? {
            ribbon: '#2563EB',
            ring: '#F8FAFC',
            face: '#CBD5E1',
            rim: '#64748B',
            text: '#121726',
          }
        : {
            ribbon: '#9A3412',
            ring: '#FED7AA',
            face: '#EA580C',
            rim: '#7C2D12',
            text: '#FFF7ED',
          };

  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className="w-3.5 h-3.5 shrink-0 drop-shadow-[0_1px_1px_rgba(0,0,0,0.75)]"
    >
      <path d="M4.5 10.5L3.5 15L6.5 13.6L7.5 11" fill={palette.ribbon} />
      <path d="M11.5 10.5L12.5 15L9.5 13.6L8.5 11" fill={palette.ribbon} />
      <circle cx="8" cy="6.8" r="5.3" fill={palette.face} stroke={palette.rim} strokeWidth="1.2" />
      <circle cx="8" cy="6.8" r="4.1" stroke={palette.ring} strokeWidth="0.7" opacity="0.8" />
      <text
        x="8"
        y="9.2"
        textAnchor="middle"
        fill={palette.text}
        fontSize="7"
        fontWeight="900"
        fontFamily="system-ui, sans-serif"
      >
        {rank}
      </text>
    </svg>
  );
}

function RusticRankingList({
  items,
  tone,
  emptyLabel,
  testIdPrefix,
}: {
  items: AnimatedRankingItem[];
  tone: 'amber' | 'rose';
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

  const rowSurface = (rankNum: number) =>
    rankNum === 1
      ? 'bg-[#361D0D] border-[#FACC15]/70 shadow-[inset_0_1px_0_rgba(254,240,138,0.22)]'
      : rankNum === 2
        ? 'bg-[#2B160A] border-[#D6B892]/45 shadow-[inset_0_1px_0_rgba(255,235,205,0.12)]'
        : 'bg-[#261308] border-[#C2783C]/50 shadow-[inset_0_1px_0_rgba(253,186,116,0.12)]';

  const scoreColor = (rankNum: number) =>
    rankNum === 1
      ? 'text-[#FDE047]'
      : rankNum === 2
        ? 'text-[#FDE68A]'
        : 'text-[#FDBA74]';

  const overtakeClass =
    tone === 'amber'
      ? 'bg-[#4C290F] border-[#FDE047]'
      : 'bg-[#4C1724] border-[#FB7185]';

  const podiumSlots = [1, 2, 3] as const;

  return (
    <div className="relative flex-1 min-h-0 min-w-0 grid grid-rows-3 gap-[3px]">
      <AnimatePresence mode="popLayout" initial={false}>
        {podiumSlots.map((slotRank) => {
          const row = topThree.find((r) => r.rank === slotRank) ?? topThree[slotRank - 1] ?? null;
          if (!row) {
            return (
              <motion.div
                key={`${testIdPrefix}-empty-slot-${slotRank}`}
                layout="position"
                data-testid={`${testIdPrefix}-empty-${slotRank}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className={`flex items-center justify-between gap-1 rounded-[4px] border ${rowSurface(slotRank)} px-1.5 py-0 min-w-0 min-h-0 h-full overflow-hidden`}
              >
                <div className="flex items-center gap-1 min-w-0 flex-1">
                  <RankMedalBadge rank={slotRank} />
                  <span className="truncate font-bold text-[#E7C9A5]/85 text-[clamp(8.5px,2.2cqw,10px)] leading-none [text-shadow:0_1px_1px_#140803]">
                    {slotRank === 1 && topThree.length === 0 ? emptyLabel : '---'}
                  </span>
                </div>
                <span
                  className={`font-extrabold tabular-nums text-[clamp(8.5px,2.25cqw,10px)] ${scoreColor(slotRank)} shrink-0 leading-none [text-shadow:0_1px_1px_#140803]`}
                >
                  0
                </span>
              </motion.div>
            );
          }

          const isOvertaking = Boolean(overtakeMap[row.id]);
          const cls = isOvertaking ? overtakeClass : rowSurface(row.rank);

          return (
            <motion.div
              key={`${testIdPrefix}-${row.id}`}
              layout="position"
              data-testid={`${testIdPrefix}-row-${row.rank}`}
              data-viewer-id={row.id}
              data-overtake={isOvertaking ? 'true' : 'false'}
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.94, transition: { duration: 0.16 } }}
              transition={{
                layout: { type: 'spring', stiffness: 420, damping: 32, mass: 0.85 },
                opacity: { duration: 0.18 },
              }}
              className={`flex items-center justify-between gap-1 rounded-[4px] border transition-colors duration-300 ${cls} px-1.5 py-0 min-w-0 min-h-0 h-full overflow-hidden`}
            >
              <div className="flex items-center gap-1 min-w-0 flex-1">
                <RankMedalBadge rank={row.rank} />
                <HudMiniAvatar
                  avatarUrl={row.avatarUrl}
                  name={row.nickname}
                  tone={tone}
                  sizeClass="w-3.5 h-3.5"
                />
                <span className="truncate text-[#FFFBEB] font-bold text-[clamp(8.5px,2.2cqw,10px)] leading-none [text-shadow:0_1px_1px_#140803]">
                  {row.nickname}
                </span>
              </div>
              <motion.span
                key={row.score}
                initial={{ scale: 1.15 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.18 }}
                className={`font-black tabular-nums text-[clamp(8.5px,2.25cqw,10.5px)] ${scoreColor(row.rank)} shrink-0 leading-none [text-shadow:0_1px_1px_#140803]`}
              >
                {row.score.toLocaleString('pt-BR')}
              </motion.span>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

function RusticLiveInteractionFeed({
  liveInteractionSlots,
  expandedSlotIds,
  suppressAll,
}: {
  liveInteractionSlots?: CommunityLiveSlotsMap;
  expandedSlotIds?: Record<LiveInteractionCategory, string | null>;
  suppressAll: boolean;
}) {
  const visibleSlots =
    suppressAll || !liveInteractionSlots || !expandedSlotIds
      ? []
      : LIVE_INTERACTION_SLOT_DEFS.filter((slotMeta) => {
          const slotEntry = liveInteractionSlots[slotMeta.category];
          return Boolean(slotEntry) && expandedSlotIds[slotMeta.category] === slotEntry!.item.queueId;
        });

  if (visibleSlots.length === 0) {
    return null;
  }

  const isSingle = visibleSlots.length === 1;
  const gridColsClass = isSingle ? 'grid-cols-1 max-w-[210px]' : 'grid-cols-2 max-w-[97%]';

  return (
    <div
      data-testid="farm-center-social-feed"
      aria-label="Interações ao vivo da transmissão"
      className={`pointer-events-none relative mx-auto w-full ${gridColsClass} grid gap-1 px-1.5 pt-1`}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {visibleSlots.map((slotMeta, idx) => {
          const slotEntry = liveInteractionSlots![slotMeta.category]!;
          const item = slotEntry.item;
          const isOrphanLast = !isSingle && visibleSlots.length % 2 === 1 && idx === visibleSlots.length - 1;
          const borderAccent =
            slotMeta.category === 'gift'
              ? item.polarity === 'negative'
                ? 'border-[#FB7185]'
                : item.polarity === 'positive'
                  ? 'border-[#4ADE80]'
                  : 'border-[#FACC15]'
              : slotMeta.category === 'like'
                ? 'border-[#FB7185]'
                : slotMeta.category === 'share'
                  ? 'border-[#4ADE80]'
                  : slotMeta.category === 'member'
                    ? 'border-[#38BDF8]'
                    : 'border-[#FACC15]';

          const labelColor =
            slotMeta.category === 'gift'
              ? item.polarity === 'negative'
                ? 'text-[#FDA4AF]'
                : item.polarity === 'positive'
                  ? 'text-[#86EFAC]'
                  : 'text-[#FDE047]'
              : slotMeta.category === 'like'
                ? 'text-[#FDA4AF]'
                : slotMeta.category === 'share'
                  ? 'text-[#86EFAC]'
                  : slotMeta.category === 'member'
                    ? 'text-[#7DD3FC]'
                    : 'text-[#FDE68A]';

          const showRepeatBadge = slotMeta.category === 'gift' && item.repeatCount > 1;
          const avatarTone =
            slotMeta.category === 'gift'
              ? item.polarity === 'negative'
                ? ('rose' as const)
                : item.polarity === 'positive'
                  ? ('emerald' as const)
                  : ('amber' as const)
              : slotMeta.avatarTone;

          const renderSymbol = (sizeClass: string) => {
            switch (slotMeta.category) {
              case 'follower':
                return <UserPlusIcon className={sizeClass} aria-hidden="true" />;
              case 'like':
                return <HeartIcon className={sizeClass} aria-hidden="true" />;
              case 'gift':
                return <GiftIcon className={sizeClass} aria-hidden="true" />;
              case 'share':
                return <ShareIcon className={sizeClass} aria-hidden="true" />;
              case 'member':
                return <UsersIcon className={sizeClass} aria-hidden="true" />;
            }
          };

          return (
            <motion.div
              key={slotMeta.category}
              layout="position"
              data-testid={`farm-interaction-slot-${slotMeta.category}`}
              data-expanded="true"
              title={slotMeta.title}
              initial={{ opacity: 0, y: -8, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.92, transition: { duration: 0.18 } }}
              transition={{
                layout: { type: 'spring', stiffness: 460, damping: 32 },
                opacity: { duration: 0.18 },
              }}
              className={`pointer-events-auto relative h-[32px] min-w-0 w-full rounded-[7px] border-[1.5px] ${borderAccent} ${WOOD_PLANK_BG} shadow-[0_4px_12px_rgba(10,4,1,0.82),inset_0_1px_0_rgba(255,224,166,0.34)] overflow-hidden px-1.5 py-0.5 flex items-center gap-1.5 text-left ${
                isOrphanLast ? 'col-span-2 max-w-[52%] justify-self-center' : ''
              }`}
            >
              <div className="relative flex items-center justify-center shrink-0">
                <HudMiniAvatar
                  avatarUrl={item.senderAvatarUrl}
                  name={item.senderNickname}
                  tone={avatarTone}
                  sizeClass="w-5 h-5"
                />
                {slotMeta.category === 'gift' && item.giftImageUrl ? (
                  <span className="absolute -right-1 -bottom-1 rounded-full bg-[#1C0D06] p-[1px] border border-[#E0A653]/80 shadow-sm">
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
                      sizeClass="w-3 h-3"
                    />
                  </span>
                ) : (
                  <span className="absolute -right-1 -bottom-1 rounded-full bg-[#1C0D06] p-[1px] border border-[#E0A653]/80 shadow-sm">
                    {renderSymbol('w-2.5 h-2.5')}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 flex flex-col justify-center leading-tight">
                <p className="w-full text-[clamp(8.5px,2.35cqw,10px)] font-extrabold text-[#FFFBEB] truncate [text-shadow:0_1px_1px_#140803]">
                  {item.senderNickname}
                  {showRepeatBadge ? ` ×${item.repeatCount}` : ''}
                </p>
                <p
                  className={`w-full text-[clamp(8.5px,2.15cqw,9.5px)] font-black truncate ${labelColor} [text-shadow:0_1px_1px_#140803]`}
                >
                  {item.effectLabel}
                </p>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/**
 * Rustic Barn / Farm 9:16 Broadcast HUD for "Ovos no Celeiro" (Fúria na Granja).
 * Strict 6-band vertical layout summing to exactly 100% height (zero scroll, overflow-hidden):
 * 1. Margem Superior (5% | Y: 0%–5%): Rustic wooden `+ Voltar` (left) & Fullscreen (right)
 * 2. Área dos Placares (10% | Y: 5%–15%): VITÓRIAS | OVOS NO CELEIRO (ropes + eggs + golden bar) | MAIOR COMBO
 * 3. Barra de Progresso / Cabo de Guerra (10% | Y: 15%–25%): [0] VILÕES | RODADA N | HERÓIS [0]
 * 4. Rankings & Cards de Presentes (20% | Y: 25%–45%): 4 equal 25% columns [↑ VILÕES | MOEDAS TOP 3 | CURTIDAS TOP 3 | ↓ HERÓIS]
 * 5. Área do Jogo / Gameplay (50% | Y: 45%–95%): 100% unobstructed 3D barn + rustic wooden wheel joystick (bottom-left)
 * 6. Margem Inferior (5% | Y: 95%–100%): Centered rustic wooden plaque with official Level Up Live logo & domain
 */
export const FarmFuryHud = memo(function FarmFuryHud({
  hud,
  isFullscreen,
  isCameraSplitActive = false,
  captureMode = false,
  livepixPublicAddress = '',
  liveControlButtons,
  studioGameLayout,
  onQuickSwapGiftRule,
  liveCoinRankings = [],
  liveMaxLoveCombo = null,
  villainGiftRules,
  heroGiftRules,
  socialRules,
  liveInteractionSlots,
  expandedSlotIds,
  highlightedRuleId = null,
  highlightedSocialKind = null,
  onStartMatch,
  onTogglePause,
  onResetRound,
  onSkipAlert,
  onToggleFullscreen,
  onBackToGames,
}: FarmFuryHudProps) {
  const isTitlePhase = hud.phase === 'title';
  const isTouchDevice = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return (
      (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches) ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')
    );
  }, []);
  const activeVillains = villainGiftRules.filter((r) => r.active !== false).slice(0, 6);
  const activeHeroes = heroGiftRules.filter((r) => r.active !== false).slice(0, 6);

  const isOverInitialLimit = hud.eggCount > INITIAL_EGGS;
  const countFormatted = isOverInitialLimit
    ? `-${hud.eggCount.toLocaleString('pt-BR')}`
    : hud.eggCount.toLocaleString('pt-BR');
  const totalFormatted = INITIAL_EGGS.toLocaleString('pt-BR');
  const progressRatio = isOverInitialLimit
    ? 100
    : Math.max(0, Math.min(100, (hud.eggCount / INITIAL_EGGS) * 100));
  const villainBarFill =
    hud.villainInteractionPoints <= 0
      ? 0
      : Math.max(4, Math.min(100, (hud.villainInteractionPoints / INITIAL_EGGS) * 100));
  const heroBarFill =
    hud.heroInteractionPoints <= 0
      ? 0
      : Math.max(4, Math.min(100, (hud.heroInteractionPoints / INITIAL_EGGS) * 100));
  const cleanLivePix = typeof livepixPublicAddress === 'string' ? livepixPublicAddress.trim() : '';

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

  const effectiveCombo = useMemo(() => {
    if (liveMaxLoveCombo && Number(liveMaxLoveCombo.comboCount) > 0) {
      return {
        id: liveMaxLoveCombo.uniqueId,
        nickname: liveMaxLoveCombo.nickname,
        avatarUrl: liveMaxLoveCombo.avatarUrl,
        giftName: liveMaxLoveCombo.giftName,
        comboCount: Number(liveMaxLoveCombo.comboCount) || 0,
      };
    }
    if (hud.maxSessionCombo && hud.maxSessionCombo.comboCount > 0) {
      return {
        id: hud.maxSessionCombo.viewerId,
        nickname: hud.maxSessionCombo.displayName || hud.maxSessionCombo.username,
        avatarUrl: hud.maxSessionCombo.avatarUrl,
        giftName: hud.maxSessionCombo.giftName,
        comboCount: hud.maxSessionCombo.comboCount,
      };
    }
    return null;
  }, [liveMaxLoveCombo, hud.maxSessionCombo]);

  const handleBackAction = () => {
    if (isFullscreen && onToggleFullscreen) {
      onToggleFullscreen();
      return;
    }
    if (onBackToGames) {
      onBackToGames();
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
    }
  };

  const canQuickSwap = Boolean(onQuickSwapGiftRule && !captureMode);

  if (studioGameLayout?.enabled && !isTitlePhase) {
    return (
      <div
        data-testid="farm-broadcast-hud"
        data-layout="studio-free-5pct-safe"
        style={{ containerType: 'inline-size' }}
        className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none font-sans"
      >
        {/* TOPO FIXO 5% — Botões de controle */}
        <StudioFixedHeaderBar testId="farm-margin-top">
          <div className="flex items-center gap-1 min-w-0">
            {!captureMode && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="farm-back-button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleBackAction();
                }}
                className={`pointer-events-auto relative after:content-[''] after:absolute after:-inset-2 shrink-0 inline-flex items-center gap-1 h-[26px] px-2.5 rounded-[6px] border border-[#C58C52] ${WOOD_BUTTON_BG} text-[#FFF8E7] text-[10px] font-extrabold cursor-pointer`}
              >
                <span className="text-[#FDE047] font-black leading-none">+</span>
                <span className="leading-none">Voltar</span>
              </button>
            )}
          </div>
          {isFullscreen && (
            <div className="pointer-events-auto flex items-center justify-center min-w-0">
              <LiveGameHeaderControls
                controls={liveControlButtons}
                isPaused={hud.phase === 'paused'}
                onTogglePause={onTogglePause}
                onSkipAlert={onSkipAlert ?? (() => {})}
                compact
              />
            </div>
          )}
          <div className="flex items-center justify-end min-w-[28px] shrink-0">
            {!captureMode && onToggleFullscreen && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="farm-minimize-button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleFullscreen();
                }}
                aria-label={isFullscreen ? 'Minimizar tela' : 'Tela cheia'}
                className={`pointer-events-auto relative after:content-[''] after:absolute after:-inset-2 w-[28px] h-[26px] inline-flex items-center justify-center rounded-[6px] border border-[#C58C52] ${WOOD_BUTTON_BG} text-[#FDE047] cursor-pointer`}
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>
        </StudioFixedHeaderBar>

        {/* PLACAR LIVRE (5%–95%) */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="farm-fury" elementId="scoreboard">
          <div className={`w-full h-full rounded-[7px] border-2 border-[#E0A653] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} flex flex-col justify-between overflow-hidden`}>
            <div className={`px-2 py-1 border-b border-[#D49746]/80 ${WOOD_DARK_HEADER_BG} flex items-center justify-between text-[9px] font-black text-[#FEF3C7]`}>
              <span>OVOS NO CELEIRO</span>
              <span className="text-[#FDE047]">RODADA {hud.roundNumber}</span>
            </div>
            <div className="flex-1 flex flex-col items-center justify-center px-2 py-1 gap-1">
              <div className="text-sm font-black tabular-nums text-[#FFFBEB]">
                <span data-testid="farm-egg-counter">{countFormatted}</span>
                <span className="text-[10px] text-[#F5D7A4]">/{totalFormatted}</span>
              </div>
              <div className={`w-full h-[7px] rounded-full ${WOOD_INSET_BG} border border-[#C58C42] p-[1px] overflow-hidden`}>
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#FEF08A_0%,#FACC15_50%,#D97706_100%)]"
                  style={{ width: `${Math.max(progressRatio > 0 ? 4 : 0, progressRatio)}%` }}
                />
              </div>
              <div className="w-full flex items-center justify-between text-[9px] font-black">
                <span className="text-[#FDA4AF]">VILÕES {hud.villainRoundWins}</span>
                <span className="text-[#86EFAC]">HERÓIS {hud.heroRoundWins}</span>
              </div>
            </div>
          </div>
        </StudioFreeElementSlot>

        {/* RANKING LIVRE (5%–95%) */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="farm-fury" elementId="ranking">
          <div
            data-testid="farm-coin-ranking"
            className={`w-full h-full flex flex-col rounded-[8px] border-2 border-[#E0A653] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} overflow-hidden`}
          >
            <div className={`shrink-0 flex items-center justify-center gap-1 px-1.5 py-1 border-b border-[#E0A653]/75 ${WOOD_DARK_HEADER_BG}`}>
              <CoinSackIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="text-[8.5px] font-black uppercase tracking-wide text-[#FDE047]">
                RANKING MOEDAS • TOP 3
              </span>
            </div>
            <div className="flex-1 min-h-0 flex flex-col p-1 overflow-hidden">
              <RusticRankingList
                items={coinRankingItems}
                tone="amber"
                emptyLabel="Aguardando presentes"
                testIdPrefix="farm-coin"
              />
            </div>
          </div>
        </StudioFreeElementSlot>

        {/* COMBO / VITÓRIAS LIVRE (5%–95%) */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="farm-fury" elementId="timer">
          <div className="w-full h-full grid grid-cols-2 gap-1">
            <div className={`rounded-[6px] border-2 border-[#B87D44] ${WOOD_PLANK_BG} flex flex-col overflow-hidden text-center`}>
              <div className={`px-1 py-0.5 border-b border-[#A16833]/70 ${WOOD_DARK_HEADER_BG} text-[8px] font-black text-[#FDE047]`}>
                VITÓRIAS
              </div>
              <div className="flex-1 flex items-center justify-center text-sm font-black text-[#FFFBEB] tabular-nums">
                {hud.victoryCount}
              </div>
            </div>
            <div className={`rounded-[6px] border-2 border-[#B87D44] ${WOOD_PLANK_BG} flex flex-col overflow-hidden text-center`}>
              <div className={`px-1 py-0.5 border-b border-[#A16833]/70 ${WOOD_DARK_HEADER_BG} text-[8px] font-black text-[#FDE047]`}>
                MAIOR COMBO
              </div>
              <div className="flex-1 flex items-center justify-center px-1 text-[9px] font-black text-[#FFFBEB] truncate">
                {effectiveCombo ? `${effectiveCombo.nickname} ×${effectiveCombo.comboCount}` : '×0'}
              </div>
            </div>
          </div>
        </StudioFreeElementSlot>

        {/* PRESENTES LIVRE (5%–95%) — Clique para trocar no jogo */}
        <StudioFreeElementSlot layout={studioGameLayout} gameId="farm-fury" elementId="gifts">
          <div className="w-full h-full grid grid-cols-2 gap-1 min-h-0">
            <aside className={`w-full h-full flex flex-col rounded-[8px] border-2 border-[#FB7185] ${WOOD_PLANK_BG} overflow-hidden`}>
              <header className={`shrink-0 flex items-center justify-center gap-1 py-1 border-b border-[#FDA4AF]/60 ${WOOD_VILLAIN_HEADER_BG}`}>
                <span className="text-[8.5px] font-black uppercase text-[#FFFBEB]">VILÕES</span>
              </header>
              <div className={`flex-1 min-h-0 ${WOOD_INSET_BG} grid grid-rows-6 divide-y divide-[#9A6338]/30 overflow-hidden`}>
                {activeVillains.map((rule) => {
                  const fullName = rule.selectedGiftName || rule.label || 'Vilão';
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      data-testid={`farm-hud-rule-${rule.id}`}
                      onClick={() => onQuickSwapGiftRule?.(rule.id)}
                      title={`Vilões: ${fullName} (+${rule.blockAmount}) · Clique para trocar presente`}
                      className="w-full text-left flex items-center justify-between gap-1 px-1.5 odd:bg-[#231107] even:bg-[#2D170B] hover:brightness-125 cursor-pointer"
                    >
                      <HudGiftIcon imageUrl={rule.selectedGiftImageUrl} alt={fullName} tone="rose" sizeClass="w-4 h-4" />
                      <span className="font-black tabular-nums text-[9.5px] text-[#FDA4AF]">+{rule.blockAmount}</span>
                    </button>
                  );
                })}
              </div>
            </aside>
            <aside className={`w-full h-full flex flex-col rounded-[8px] border-2 border-[#4ADE80] ${WOOD_PLANK_BG} overflow-hidden`}>
              <header className={`shrink-0 flex items-center justify-center gap-1 py-1 border-b border-[#86EFAC]/60 ${WOOD_HERO_HEADER_BG}`}>
                <span className="text-[8.5px] font-black uppercase text-[#FFFBEB]">HERÓIS</span>
              </header>
              <div className={`flex-1 min-h-0 ${WOOD_INSET_BG} grid grid-rows-6 divide-y divide-[#9A6338]/30 overflow-hidden`}>
                {activeHeroes.map((rule) => {
                  const fullName = rule.selectedGiftName || rule.label || 'Herói';
                  return (
                    <button
                      key={rule.id}
                      type="button"
                      data-testid={`farm-hud-rule-${rule.id}`}
                      onClick={() => onQuickSwapGiftRule?.(rule.id)}
                      title={`Heróis: ${fullName} (-${rule.blockAmount}) · Clique para trocar presente`}
                      className="w-full text-left flex items-center justify-between gap-1 px-1.5 odd:bg-[#231107] even:bg-[#2D170B] hover:brightness-125 cursor-pointer"
                    >
                      <HudGiftIcon imageUrl={rule.selectedGiftImageUrl} alt={fullName} tone="emerald" sizeClass="w-4 h-4" />
                      <span className="font-black tabular-nums text-[9.5px] text-[#86EFAC]">-{rule.blockAmount}</span>
                    </button>
                  );
                })}
              </div>
            </aside>
          </div>
        </StudioFreeElementSlot>

        {/* RODAPÉ FIXO 5% — Logo oficial da marca */}
        <footer
          data-testid="farm-margin-bottom"
          data-fixed-zone="footer-5pct"
          style={{ height: `${FIXED_FOOTER_HEIGHT_PCT}%` }}
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30 min-h-[24px] flex items-center justify-center px-2 overflow-hidden"
        >
          <div
            data-testid="farm-site-watermark"
            className={`relative inline-flex items-center justify-center gap-1.5 px-3 py-[3px] rounded-[6px] border-2 border-[#C58C52] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW}`}
          >
            <img
              src={BRAND_LOGO_SRC}
              alt=""
              aria-hidden="true"
              width={18}
              height={18}
              className="w-4 h-4 rounded-[4px] object-contain bg-[#241208] p-[1px] shrink-0 border border-[#E0A653]/80"
            />
            <span data-testid="game-site-domain" className="text-[11px] font-extrabold tracking-wide leading-none text-[#FFFBEB]">
              {SITE_DOMAIN}
            </span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div
      data-testid="farm-broadcast-hud"
      data-layout="rustic-barn-6bands-5-7.5-6.5-25-51-5"
      style={{ containerType: 'inline-size' }}
      className="pointer-events-none absolute inset-0 z-20 grid grid-cols-1 grid-rows-[5%_7.5%_6.5%_25%_51%_5%] overflow-hidden select-none font-sans"
    >
      {/* ==================== FAIXA 1: TOPO / CONTROLES — 5,5% (Y: 0% a 5,5%) ==================== */}
      <div
        data-testid="farm-margin-top"
        className="relative min-h-0 min-w-0 w-full h-full flex items-center justify-between px-[1.5%] overflow-visible z-30"
      >
        {/* Canto superior esquerdo: Placa de madeira "+ Voltar" (alvo touch >= 44px via pseudo-elemento) */}
        <div className="flex items-center gap-1 min-w-0">
          {!captureMode && !isCameraSplitActive && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="farm-back-button"
              onClick={(e) => {
                e.currentTarget.blur();
                handleBackAction();
              }}
              aria-label="Voltar"
              title="Voltar"
              className={`pointer-events-auto relative after:content-[''] after:absolute after:-inset-2 shrink-0 inline-flex items-center gap-1 h-[30px] px-3 rounded-[6px] border-[1.5px] border-[#C58C52] ${WOOD_BUTTON_BG} ${WOOD_PANEL_SHADOW} text-[#FFF8E7] text-[clamp(9.5px,2.5cqw,11px)] font-extrabold tracking-wide whitespace-nowrap [text-shadow:0_1px_2px_#140803] hover:brightness-110 active:translate-y-[1px] transition-all cursor-pointer`}
            >
              <WoodCornerNails compact />
              <span className="text-[#FDE047] font-black leading-none">+</span>
              <span className="leading-none">Voltar</span>
            </button>
          )}
        </div>

        {/* Controles compactos opcionais em modo tela cheia */}
        {!isCameraSplitActive && isFullscreen && (
          <div className="pointer-events-auto flex items-center justify-center min-w-0">
            <LiveGameHeaderControls
              controls={liveControlButtons}
              isPaused={hud.phase === 'paused'}
              onTogglePause={onTogglePause}
              onSkipAlert={onSkipAlert ?? (() => {})}
              compact
            />
          </div>
        )}

        {/* Canto superior direito: Botão Tela Cheia (alvo touch >= 44px via pseudo-elemento) */}
        <div className="flex items-center justify-end min-w-[34px] shrink-0">
          {!captureMode && !isCameraSplitActive && onToggleFullscreen && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="farm-minimize-button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFullscreen();
              }}
              aria-label={isFullscreen ? 'Minimizar tela' : 'Tela cheia'}
              title={isFullscreen ? 'Minimizar tela' : 'Tela cheia'}
              className={`pointer-events-auto relative after:content-[''] after:absolute after:-inset-2 w-[34px] h-[30px] inline-flex items-center justify-center rounded-[6px] border-[1.5px] border-[#C58C52] ${WOOD_BUTTON_BG} ${WOOD_PANEL_SHADOW} text-[#FDE047] hover:brightness-110 active:translate-y-[1px] transition-all cursor-pointer`}
            >
              <WoodCornerNails compact />
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5 relative z-10 drop-shadow-[0_1px_1px_#140803]" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5 relative z-10 drop-shadow-[0_1px_1px_#140803]" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* ==================== FAIXA 2: PLACARES SUPERIORES — 7% (Y: 5,5% a 12,5%) ==================== */}
      {/* Divisão Horizontal: 25,5% Vitórias | 43% Ovos no Celeiro | 25,5% Maior Combo */}
      <div
        data-testid="farm-div-1-scoreboard"
        aria-label="Placares superiores"
        className="relative min-h-0 min-w-0 w-full h-full px-[1.5%] py-[2px] z-30 overflow-visible"
      >
        {!isTitlePhase && (
          <div
            data-testid="farm-area1-row1"
            className="w-full h-full min-h-0 grid grid-cols-[25.5fr_43fr_25.5fr] items-stretch gap-[1.5%]"
          >
            {/* ESQUERDA (25,5% L): Card VITÓRIAS */}
            <div
              data-testid="farm-hud-victories-card"
              className={`pointer-events-auto relative w-full h-full min-w-0 min-h-0 rounded-[6px] border-2 border-[#B87D44] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} flex flex-col overflow-hidden`}
            >
              <WoodCornerNails compact />
              <StrawCornerTuft position="tl" />
              <div
                className={`shrink-0 flex items-center justify-center gap-0.5 px-1 py-[2px] border-b border-[#A16833]/70 ${WOOD_DARK_HEADER_BG}`}
              >
                <TrophyIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span className="text-[clamp(8.5px,2.1cqw,9.5px)] font-black uppercase tracking-wide text-[#FDE047] truncate leading-none [text-shadow:0_1px_1px_#140803]">
                  VITÓRIAS
                </span>
              </div>
              <div className="flex-1 min-h-0 flex items-center justify-center px-1">
                <span
                  data-testid="farm-victories-count"
                  className="text-[clamp(14px,4.4cqw,22px)] font-black tabular-nums text-[#FFFBEB] leading-none [text-shadow:0_1.5px_2px_#140803]"
                >
                  {hud.victoryCount}
                </span>
              </div>
            </div>

            {/* CENTRO (43% L — DESTAQUE PRINCIPAL): Placa OVOS NO CELEIRO 10.000/10.000 (vermelho negativo se > 10.000) */}
            <div
              data-testid="farm-hud-progress-card"
              data-over-limit={isOverInitialLimit ? 'true' : 'false'}
              title={
                isOverInitialLimit
                  ? `${countFormatted} / ${totalFormatted} ovos (excedeu 10.000 em +${(hud.eggCount - INITIAL_EGGS).toLocaleString('pt-BR')} ovos)`
                  : `${countFormatted} de ${totalFormatted} ovos`
              }
              className="pointer-events-auto relative w-full h-full min-w-0 min-h-0 flex flex-col"
            >
              <CenterSignRopesAndEggs />
              <div
                className={`relative w-full h-full min-w-0 min-h-0 rounded-[7px] border-2 ${
                  isOverInitialLimit
                    ? 'border-[#FF3B5C] shadow-[0_4px_14px_rgba(255,30,86,0.5),inset_0_2px_0_rgba(255,164,185,0.45),inset_0_-2px_0_rgba(26,11,4,0.9)]'
                    : 'border-[#E0A653] shadow-[0_4px_12px_rgba(12,5,2,0.82),inset_0_2px_0_rgba(255,232,174,0.48),inset_0_-2px_0_rgba(26,11,4,0.9)]'
                } ${WOOD_PLANK_BG} flex flex-col overflow-hidden transition-colors duration-200`}
              >
                <WoodCornerNails compact />
                <div
                  className={`shrink-0 flex items-center justify-center px-1.5 py-[2px] border-b ${
                    isOverInitialLimit ? 'border-[#FF3B5C]/75' : 'border-[#D49746]/80'
                  } ${WOOD_DARK_HEADER_BG}`}
                >
                  <span
                    className={`text-[clamp(8.5px,2.2cqw,10px)] font-black uppercase tracking-wider leading-none truncate [text-shadow:0_1px_2px_#140803] ${
                      isOverInitialLimit ? 'text-[#FF8FA3]' : 'text-[#FEF3C7]'
                    }`}
                  >
                    OVOS NO CELEIRO
                  </span>
                </div>
                <div className="flex-1 min-h-0 flex flex-col items-center justify-center px-1.5 py-[1px] gap-[2px]">
                  <p
                    className={`font-black tabular-nums leading-none whitespace-nowrap [text-shadow:0_1.5px_2px_#140803] text-[clamp(11px,3.4cqw,16px)] ${
                      isOverInitialLimit ? 'text-[#FF3B5C]' : 'text-[#FFFBEB]'
                    }`}
                  >
                    <span data-testid="farm-egg-counter">{countFormatted}</span>
                    <span
                      className={`text-[clamp(8.5px,2.25cqw,10.5px)] font-extrabold ${
                        isOverInitialLimit ? 'text-[#FDA4AF]' : 'text-[#F5D7A4]'
                      }`}
                    >
                      /{totalFormatted}
                    </span>
                  </p>
                  {/* Barra de progresso interna (dourada até 10.000, vermelha de alerta acima de 10.000) */}
                  <div
                    aria-hidden="true"
                    className={`w-[92%] h-[7px] rounded-full ${WOOD_INSET_BG} border ${
                      isOverInitialLimit ? 'border-[#FF3B5C]' : 'border-[#C58C42]'
                    } p-[1px] overflow-hidden shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)]`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${
                        isOverInitialLimit
                          ? 'bg-[linear-gradient(180deg,#FF6B8B_0%,#FF1E56_48%,#9F1239_100%)] shadow-[0_0_8px_rgba(255,30,86,0.75)]'
                          : 'bg-[linear-gradient(180deg,#FEF08A_0%,#FACC15_45%,#D97706_100%)] shadow-[0_0_6px_rgba(250,204,21,0.55)]'
                      }`}
                      style={{ width: `${Math.max(progressRatio > 0 ? 4 : 0, progressRatio)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* DIREITA (25,5% L): Card MAIOR COMBO */}
            <div
              data-testid="farm-highest-combo-card"
              className={`pointer-events-auto relative w-full h-full min-w-0 min-h-0 rounded-[6px] border-2 border-[#B87D44] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} flex flex-col overflow-hidden`}
            >
              <WoodCornerNails compact />
              <StrawCornerTuft position="tr" />
              <div
                className={`shrink-0 flex items-center justify-center gap-0.5 px-1 py-[2px] border-b border-[#A16833]/70 ${WOOD_DARK_HEADER_BG}`}
              >
                <CornFlameIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span className="text-[clamp(8.5px,2.1cqw,9.5px)] font-black uppercase tracking-[0.04em] [word-spacing:2px] text-[#FDE047] truncate leading-none [text-shadow:0_1px_1px_#140803]">
                  MAIOR COMBO
                </span>
              </div>
              <div className="flex-1 min-h-0 w-full px-1 flex items-center justify-center min-w-0">
                <AnimatePresence mode="wait" initial={false}>
                  {effectiveCombo ? (
                    <motion.div
                      key={`${effectiveCombo.id}:${effectiveCombo.giftName}:${effectiveCombo.comboCount}`}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.2 }}
                      className="flex items-center justify-center gap-1 min-w-0 max-w-full"
                    >
                      <HudMiniAvatar
                        avatarUrl={effectiveCombo.avatarUrl}
                        name={effectiveCombo.nickname}
                        tone="amber"
                        sizeClass="w-3.5 h-3.5"
                      />
                      <p className="text-[clamp(8.5px,2.15cqw,10px)] font-bold text-[#FFFBEB] truncate leading-tight [text-shadow:0_1px_1px_#140803]">
                        {effectiveCombo.nickname}
                      </p>
                      <span className="shrink-0 rounded-[3px] border border-[#FEF08A] bg-[#F59E0B] px-1 py-[1px] text-[clamp(8.5px,2.15cqw,10px)] font-black tabular-nums text-[#291306] leading-none">
                        ×{effectiveCombo.comboCount.toLocaleString('pt-BR')}
                      </span>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="combo-empty"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.16 }}
                      className="flex items-center justify-center gap-1 leading-none min-w-0"
                    >
                      <span className="text-[clamp(8.5px,2.1cqw,9.5px)] font-bold text-[#E7C9A5] truncate [text-shadow:0_1px_1px_#140803]">
                        Aguardando
                      </span>
                      <span className="text-[clamp(8.5px,2.3cqw,10.5px)] font-black text-[#FDE047] shrink-0 leading-none [text-shadow:0_1px_1px_#140803]">
                        ×0
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ==================== FAIXA 3: BARRA DE DISPUTA & RODADA — 7,5% (Y: 12,5% a 20%) ==================== */}
      {/* Divisão Horizontal: 11% Vilões | 78% Barra Central & Rodada 1 | 11% Heróis */}
      <div
        data-testid="farm-area1-row2"
        aria-label="Barra de disputa e rodada entre Vilões e Heróis"
        className="relative min-h-0 min-w-0 w-full h-full px-[1.5%] py-[2px] flex items-center justify-center z-20 overflow-hidden"
      >
        {!isTitlePhase && (
          <div
            data-testid="farm-scoreboard"
            className="pointer-events-auto w-full h-full min-h-0 grid grid-cols-[11fr_78fr_11fr] items-center gap-[1.5%]"
          >
            {/* Extremo Esquerdo (11% L): Caixa de madeira contador de Vilões */}
            <div
              data-testid="farm-villains-score-wrap"
              title={`Vitórias de rodada dos Vilões: ${hud.villainRoundWins}`}
              className={`relative w-full h-[86%] max-h-[42px] rounded-[6px] border-2 border-[#FB7185] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} flex items-center justify-center`}
            >
              <WoodCornerNails compact />
              <span
                data-testid="farm-villain-score"
                className="text-[clamp(14px,4.1cqw,20px)] font-black tabular-nums text-[#FFFBEB] leading-none [text-shadow:0_1.5px_2px_#140803]"
              >
                {hud.villainRoundWins}
              </span>
            </div>

            {/* Centro (78% L): Rótulos VILÕES | Placa RODADA N | HERÓIS + Barra Cabo de Guerra */}
            <div className="w-full min-w-0 h-full flex flex-col justify-center gap-[2px]">
              <div className="flex items-end justify-between gap-1 px-0.5">
                <span className="inline-flex items-center gap-0.5 text-[clamp(8.5px,2.25cqw,10px)] font-black uppercase tracking-wide text-[#FDA4AF] leading-none [text-shadow:0_1.5px_2px_#140803]">
                  <ArrowUpIcon className="w-2.5 h-2.5 text-[#FB7185] shrink-0" aria-hidden="true" />
                  <span>VILÕES</span>
                </span>

                {/* Placa rústica RODADA N centralizada acima da divisória */}
                <div
                  data-testid="farm-round-badge"
                  className={`relative px-2 py-[1.5px] rounded-[4px] border-[1.5px] border-[#E0A653] ${WOOD_DARK_HEADER_BG} shadow-[0_2px_4px_rgba(12,5,2,0.75),inset_0_1px_0_rgba(255,230,170,0.35)] text-[clamp(8.5px,2.2cqw,10px)] font-black uppercase tracking-wider text-[#FDE047] leading-none whitespace-nowrap [text-shadow:0_1px_1px_#140803]`}
                >
                  Rodada {hud.roundNumber}
                </div>

                <span className="inline-flex items-center justify-end gap-0.5 text-[clamp(8.5px,2.25cqw,10px)] font-black uppercase tracking-wide text-[#86EFAC] leading-none [text-shadow:0_1.5px_2px_#140803]">
                  <span>HERÓIS</span>
                  <ArrowDownIcon className="w-2.5 h-2.5 text-[#4ADE80] shrink-0" aria-hidden="true" />
                </span>
              </div>

              {/* Moldura de madeira: duas barras independentes que sobem SOMENTE com interações de cada lado */}
              <div
                className={`p-[2px] rounded-[5px] ${WOOD_PLANK_BG} border-[1.5px] border-[#B87D44] shadow-[0_2px_6px_rgba(12,5,2,0.75),inset_0_1px_0_rgba(255,222,168,0.38)]`}
              >
                <div className="relative h-[clamp(16px,4.4cqw,21px)] w-full rounded-[3px] overflow-hidden bg-[#1B0D06] grid grid-cols-2 shadow-[inset_0_2px_3px_rgba(0,0,0,0.85)]">
                  {/* Metade esquerda: Barra exclusiva de interações dos Vilões (0% sem interação) */}
                  <div className="relative h-full w-full overflow-hidden flex justify-start">
                    <div
                      data-testid="farm-power-fill-villains"
                      className="h-full bg-[linear-gradient(180deg,#FB7185_0%,#E11D48_52%,#9F1239_100%)] shadow-[inset_0_1.5px_0_rgba(255,228,230,0.45)] transition-all duration-300"
                      style={{ width: `${villainBarFill}%` }}
                    />
                  </div>
                  {/* Metade direita: Barra exclusiva de interações dos Heróis (0% sem interação) */}
                  <div className="relative h-full w-full overflow-hidden flex justify-end">
                    <div
                      data-testid="farm-power-fill-heroes"
                      className="h-full bg-[linear-gradient(180deg,#4ADE80_0%,#16A34A_52%,#14532D_100%)] shadow-[inset_0_1.5px_0_rgba(220,252,231,0.45)] transition-all duration-300"
                      style={{ width: `${heroBarFill}%` }}
                    />
                  </div>
                  {/* Divisória central fixa */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-[3px] -translate-x-1/2 bg-[linear-gradient(180deg,#FEF08A_0%,#F59E0B_50%,#78350F_100%)] border-x border-[#251208] shadow-[0_0_5px_rgba(250,204,21,0.75)]"
                  />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-between px-1.5 font-black tabular-nums text-[#FFFBEB] [text-shadow:0_1.5px_2px_#140803] text-[clamp(8.5px,2.3cqw,10.5px)] leading-none">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span data-testid="farm-villain-pct">{hud.villainInteractionPct}%</span>
                      <span
                        data-testid="farm-villain-points"
                        className="font-extrabold text-[#FDA4AF]"
                      >
                        ({hud.villainInteractionPoints.toLocaleString('pt-BR')})
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span
                        data-testid="farm-hero-points"
                        className="font-extrabold text-[#86EFAC]"
                      >
                        ({hud.heroInteractionPoints.toLocaleString('pt-BR')})
                      </span>
                      <span data-testid="farm-hero-pct">{hud.heroInteractionPct}%</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Extremo Direito (11% L): Caixa de madeira contador de Heróis */}
            <div
              data-testid="farm-heroes-score-wrap"
              title={`Vitórias de rodada dos Heróis: ${hud.heroRoundWins}`}
              className={`relative w-full h-[86%] max-h-[42px] rounded-[6px] border-2 border-[#4ADE80] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} flex items-center justify-center`}
            >
              <WoodCornerNails compact />
              <span
                data-testid="farm-hero-score"
                className="text-[clamp(14px,4.1cqw,20px)] font-black tabular-nums text-[#FFFBEB] leading-none [text-shadow:0_1.5px_2px_#140803]"
              >
                {hud.heroRoundWins}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* ==================== FAIXA 4: RANKING DE MOEDAS & CARDS DE PRESENTES — 23,5% ==================== */}
      {/* Divisão Horizontal balanceada: 29% Vilões | 42% Ranking Moedas TOP 3 + Badges | 29% Heróis */}
      <section
        data-testid="farm-gift-lists"
        aria-label="Ranking de moedas e cards de presentes de Vilões e Heróis"
        className="relative min-h-0 min-w-0 w-full h-full grid grid-cols-[29fr_42fr_29fr] items-stretch gap-[1.5%] px-[1.5%] py-[3px] overflow-hidden z-20"
      >
        {!isTitlePhase && (
          <>
            {/* COLUNA 1 (29% L): Card ↑ VILÕES */}
            <aside
              data-testid="farm-hud-villains-panel"
              aria-label="Card Presentes Vilões"
              className={`pointer-events-auto relative w-full h-full max-h-full min-w-0 min-h-0 flex flex-col rounded-[8px] border-2 border-[#FB7185] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} overflow-hidden`}
            >
              <WoodCornerNails compact />
              <header
                className={`shrink-0 flex items-center justify-center gap-1 px-1.5 py-[3.5px] border-b border-[#FDA4AF]/60 ${WOOD_VILLAIN_HEADER_BG}`}
              >
                <ArrowUpIcon className="w-3 h-3 text-[#FFFBEB] shrink-0" aria-hidden="true" />
                <span className="text-[clamp(9px,2.35cqw,10.5px)] font-black uppercase tracking-tight text-[#FFFBEB] leading-none whitespace-nowrap [text-shadow:0_1px_1px_#4C0519]">
                  VILÕES
                </span>
              </header>

              <div className="flex-1 min-h-0 flex flex-col p-[3px] gap-[3px] overflow-hidden">
                {/* Bloco de engajamento: +100 Curtidas -> +5 ovos, Vel. -50% */}
                <div
                  data-testid="farm-hud-social-likes"
                  title={`Vilões: +${socialRules.likesThreshold} curtidas dá +${socialRules.likesEggs} ovos e Velocidade -50% por ${socialRules.likesSlowDurationSec}s`}
                  className={`shrink-0 flex flex-col items-center justify-center rounded-[5px] ${WOOD_INSET_BG} border px-1 py-[3px] text-center leading-tight gap-[1.5px] transition-all duration-200 ${
                    highlightedSocialKind === 'likes'
                      ? 'border-[#7DD3FC] bg-[#16364D] scale-[1.03] shadow-[0_0_12px_rgba(56,182,255,0.65)]'
                      : 'border-[#FB7185]/60'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1 min-w-0 max-w-full">
                    <HeartIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    <span className="font-extrabold text-[#FFFBEB] text-[clamp(8.5px,2.2cqw,10px)] tracking-normal whitespace-nowrap [text-shadow:0_1px_1px_#140803]">
                      +{socialRules.likesThreshold} Curt.
                    </span>
                    <span className="font-black text-[#FDA4AF] text-[clamp(8.5px,2.2cqw,10px)] whitespace-nowrap">
                      +{socialRules.likesEggs}
                    </span>
                  </div>
                  <span className="inline-flex items-center justify-center gap-0.5 font-bold text-[#BAE6FD] text-[clamp(8.5px,2.05cqw,9.5px)] tracking-normal whitespace-nowrap">
                    <SnowflakeIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    <span>Vel. -50%</span>
                  </span>
                </div>

                {/* Lista de presentes dos Vilões (6 tiers: 1 a 500 moedas) */}
                <div
                  className={`flex-1 min-h-0 rounded-[5px] ${WOOD_INSET_BG} border border-[#FB7185]/45 overflow-hidden grid ${
                    activeVillains.length >= 6 ? 'grid-rows-6' : 'grid-rows-5'
                  } divide-y divide-[#9A6338]/30`}
                >
                  {activeVillains.map((rule, idx) => {
                    const fullName = rule.selectedGiftName || rule.label || 'Vilão';
                    const isTopTier = idx === activeVillains.length - 1;
                    const isHighlighted = highlightedRuleId === rule.id;
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        data-testid={`farm-hud-rule-${rule.id}`}
                        data-highlighted={isHighlighted ? 'true' : 'false'}
                        onClick={() => canQuickSwap && onQuickSwapGiftRule?.(rule.id)}
                        title={`Vilões: ${fullName} (${rule.minDiamonds} moedas · +${rule.blockAmount.toLocaleString('pt-BR')} ovos)${canQuickSwap ? ' · Clique para trocar presente' : ''}`}
                        aria-label={`Vilões: ${fullName} +${rule.blockAmount.toLocaleString('pt-BR')} ovos`}
                        className={`w-full text-left flex items-center justify-between gap-1 min-w-0 min-h-0 px-1.5 transition-all duration-200 ${
                          canQuickSwap ? 'cursor-pointer hover:brightness-125' : 'cursor-default'
                        } ${
                          isHighlighted
                            ? 'bg-[#881337] ring-1 ring-inset ring-[#FDE047] brightness-125 shadow-[inset_0_0_12px_rgba(251,113,133,0.75)]'
                            : isTopTier
                              ? 'bg-[#4C2412] shadow-[inset_0_0_6px_rgba(250,204,21,0.35)]'
                              : 'odd:bg-[#231107] even:bg-[#2D170B]'
                        }`}
                      >
                        <HudGiftIcon
                          imageUrl={rule.selectedGiftImageUrl}
                          alt={fullName}
                          tone="rose"
                          sizeClass="w-[clamp(15px,4.1cqw,20px)] h-[clamp(15px,4.1cqw,20px)]"
                        />
                        <span
                          className={`font-black tabular-nums whitespace-nowrap leading-none [text-shadow:0_1px_1px_#140803] text-[clamp(9px,2.4cqw,11px)] ${
                            isTopTier ? 'text-[#FDE047]' : 'text-[#FDA4AF]'
                          }`}
                        >
                          +{rule.blockAmount.toLocaleString('pt-BR')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>

            {/* COLUNA 2 (42% L CENTRO): RANKING DE MOEDAS TOP 3 espaçoso + badges de status ativos */}
            <div className="min-w-0 min-h-0 w-full h-full flex flex-col justify-start gap-1.5 overflow-hidden">
              <div className="w-full h-[64%] min-h-0 flex items-stretch justify-center shrink-0">
                <div
                  data-testid="farm-coin-ranking"
                  className={`pointer-events-auto relative w-full h-full min-w-0 min-h-0 flex flex-col rounded-[8px] border-2 border-[#E0A653] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} overflow-hidden transition-opacity duration-300 ${
                    coinRankingItems.length === 0 ? 'opacity-88' : 'opacity-100'
                  }`}
                >
                  <WoodCornerNails compact />
                  <StrawCornerTuft position="tl" />
                  <StrawCornerTuft position="tr" />
                  <div
                    className={`shrink-0 flex items-center justify-center gap-1 px-1.5 py-[3.5px] border-b border-[#E0A653]/75 ${WOOD_DARK_HEADER_BG} text-center`}
                  >
                    <CoinSackIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="text-[clamp(8.5px,2.25cqw,10px)] font-black uppercase tracking-wide text-[#FDE047] leading-none truncate [text-shadow:0_1px_1px_#140803]">
                      RANKING MOEDAS • TOP 3
                    </span>
                  </div>
                  <div className="flex-1 min-h-0 flex flex-col p-[3.5px] overflow-hidden">
                    <RusticRankingList
                      items={coinRankingItems}
                      tone="amber"
                      emptyLabel="Aguardando presentes"
                      testIdPrefix="farm-coin"
                    />
                  </div>
                </div>
              </div>

              {/* Espaço central dedicado exclusivamente a badges de status (Combo, TOP 1, Lentidão/Velocidade) */}
              <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-start overflow-hidden pointer-events-none">
                <div
                  data-testid="farm-live-interaction-rail"
                  className="w-full flex flex-row flex-wrap items-center justify-center content-start gap-1"
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    {hud.villainCombo.multiplier > 1 && hud.villainCombo.remainingMs > 0 && (
                      <motion.span
                        key={`farm-villain-combo-${hud.villainCombo.streak}`}
                        layout="position"
                        data-testid="farm-villain-combo-badge"
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ duration: 0.18 }}
                        className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-[2.5px] rounded-[5px] ${WOOD_VILLAIN_HEADER_BG} border border-[#FDE047] text-[clamp(8.5px,2.1cqw,9.5px)] font-black uppercase tracking-wide text-[#FFFBEB] tabular-nums ${WOOD_PANEL_SHADOW} [text-shadow:0_1px_1px_#4C0519] leading-none`}
                      >
                        <CornFlameIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>VILÕES ×{hud.villainCombo.multiplier}</span>
                      </motion.span>
                    )}
                    {hud.heroCombo.multiplier > 1 && hud.heroCombo.remainingMs > 0 && (
                      <motion.span
                        key={`farm-hero-combo-${hud.heroCombo.streak}`}
                        layout="position"
                        data-testid="farm-hero-combo-badge"
                        initial={{ opacity: 0, scale: 0.85 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.85 }}
                        transition={{ duration: 0.18 }}
                        className={`shrink-0 inline-flex items-center gap-1 px-1.5 py-[2.5px] rounded-[5px] ${WOOD_HERO_HEADER_BG} border border-[#FDE047] text-[clamp(8.5px,2.1cqw,9.5px)] font-black uppercase tracking-wide text-[#FFFBEB] tabular-nums ${WOOD_PANEL_SHADOW} [text-shadow:0_1px_1px_#052E16] leading-none`}
                      >
                        <ZapIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>HERÓIS ×{hud.heroCombo.multiplier}</span>
                      </motion.span>
                    )}
                    {hud.topOneAlert && (hud.phase === 'playing' || hud.phase === 'hero_countdown') && (
                      <motion.span
                        key={`farm-top-one-${hud.topOneAlert.id}`}
                        layout="position"
                        data-testid="farm-top-one-alert"
                        initial={{ opacity: 0, y: -6, scale: 0.9 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.9 }}
                        transition={{ duration: 0.22 }}
                        className="shrink-0 inline-flex items-center gap-1 px-1.5 py-[2.5px] rounded-[5px] bg-[#221005]/95 border-[1.5px] border-[#FACC15] text-[clamp(8.5px,2.15cqw,9.5px)] font-black text-[#FEF08A] shadow-[0_4px_12px_rgba(0,0,0,0.88)] [text-shadow:0_1px_2px_#000] leading-none max-w-full"
                      >
                        <TrophyIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <HudMiniAvatar
                          avatarUrl={hud.topOneAlert.avatarUrl}
                          name={hud.topOneAlert.displayName || hud.topOneAlert.username}
                          tone={hud.topOneAlert.team === 'villain' ? 'rose' : 'emerald'}
                          sizeClass="w-3.5 h-3.5"
                        />
                        <span className="truncate max-w-[105px] text-[#FFFBEB]">
                          TOP 1: {hud.topOneAlert.displayName || hud.topOneAlert.username}
                        </span>
                      </motion.span>
                    )}
                    {hud.slowRemainingSec > 0 && (
                      <motion.span
                        key="farm-slow-badge"
                        layout="position"
                        data-testid="farm-slow-badge"
                        initial={{ opacity: 0, y: -4, scale: 0.92 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.92 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className={`shrink-0 inline-flex items-center justify-center gap-1 px-1.5 py-[2.5px] rounded-[5px] ${WOOD_PLANK_BG} border-[1.5px] border-[#7DD3FC] text-[clamp(8.5px,2.1cqw,9.5px)] font-black uppercase tracking-wider text-[#FFFBEB] tabular-nums ${WOOD_PANEL_SHADOW} [text-shadow:0_1px_1px_#140803] leading-none`}
                      >
                        <SnowflakeIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>Vel. -50% • {hud.slowDisplay}s</span>
                      </motion.span>
                    )}
                    {hud.speedBoostRemainingSec > 0 && (
                      <motion.span
                        key="farm-boost-badge"
                        layout="position"
                        data-testid="farm-boost-badge"
                        initial={{ opacity: 0, y: -4, scale: 0.92 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -4, scale: 0.92 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className={`shrink-0 inline-flex items-center justify-center gap-1 px-1.5 py-[2.5px] rounded-[5px] ${WOOD_PLANK_BG} border-[1.5px] border-[#4ADE80] text-[clamp(8.5px,2.1cqw,9.5px)] font-black uppercase tracking-wider text-[#FFFBEB] tabular-nums ${WOOD_PANEL_SHADOW} [text-shadow:0_1px_1px_#140803] leading-none`}
                      >
                        <ZapIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span>Vel. +50% • {hud.speedBoostDisplay}s</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                </div>
              </div>
            </div>

            {/* COLUNA 3 (29% L): Card ↓ HERÓIS */}
            <aside
              data-testid="farm-hud-heroes-panel"
              aria-label="Card Presentes Heróis"
              className={`pointer-events-auto relative w-full h-full max-h-full min-w-0 min-h-0 flex flex-col rounded-[8px] border-2 border-[#4ADE80] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} overflow-hidden`}
            >
              <WoodCornerNails compact />
              <header
                className={`shrink-0 flex items-center justify-center gap-1 px-1.5 py-[3.5px] border-b border-[#86EFAC]/60 ${WOOD_HERO_HEADER_BG}`}
              >
                <ArrowDownIcon className="w-3 h-3 text-[#FFFBEB] shrink-0" aria-hidden="true" />
                <span className="text-[clamp(9px,2.35cqw,10.5px)] font-black uppercase tracking-tight text-[#FFFBEB] leading-none whitespace-nowrap [text-shadow:0_1px_1px_#052E16]">
                  HERÓIS
                </span>
              </header>

              <div className="flex-1 min-h-0 flex flex-col p-[3px] gap-[3px] overflow-hidden">
                {/* Bloco de engajamento: 3 Compart. -> -5 ovos, Vel. +50% */}
                <div
                  data-testid="farm-hud-social-shares"
                  title={`Heróis: ${socialRules.shareThreshold} compartilhamentos dá -${socialRules.shareEggs} ovos e Velocidade +50% por ${socialRules.shareBoostDurationSec}s`}
                  className={`shrink-0 flex flex-col items-center justify-center rounded-[5px] ${WOOD_INSET_BG} border px-1 py-[3px] text-center leading-tight gap-[1.5px] transition-all duration-200 ${
                    highlightedSocialKind === 'shares'
                      ? 'border-[#FDE047] bg-[#0B4229] scale-[1.03] shadow-[0_0_12px_rgba(45,224,138,0.65)]'
                      : 'border-[#4ADE80]/60'
                  }`}
                >
                  <div className="flex items-center justify-center gap-1 min-w-0 max-w-full">
                    <ShareIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    <span className="font-extrabold text-[#FFFBEB] text-[clamp(8.5px,2.2cqw,10px)] tracking-normal whitespace-nowrap [text-shadow:0_1px_1px_#140803]">
                      {socialRules.shareThreshold} Comp.
                    </span>
                    <span className="font-black text-[#86EFAC] text-[clamp(8.5px,2.2cqw,10px)] whitespace-nowrap">
                      -{socialRules.shareEggs}
                    </span>
                  </div>
                  <span className="inline-flex items-center justify-center gap-0.5 font-bold text-[#FDE68A] text-[clamp(8.5px,2.05cqw,9.5px)] tracking-normal whitespace-nowrap">
                    <ZapIcon className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    <span>Vel. +50%</span>
                  </span>
                </div>

                {/* Lista de presentes dos Heróis (6 tiers: 1 a 500 moedas) */}
                <div
                  className={`flex-1 min-h-0 rounded-[5px] ${WOOD_INSET_BG} border border-[#4ADE80]/45 overflow-hidden grid ${
                    activeHeroes.length >= 6 ? 'grid-rows-6' : 'grid-rows-5'
                  } divide-y divide-[#9A6338]/30`}
                >
                  {activeHeroes.map((rule, idx) => {
                    const fullName = rule.selectedGiftName || rule.label || 'Herói';
                    const isTopTier = idx === activeHeroes.length - 1;
                    const isHighlighted = highlightedRuleId === rule.id;
                    return (
                      <button
                        key={rule.id}
                        type="button"
                        data-testid={`farm-hud-rule-${rule.id}`}
                        data-highlighted={isHighlighted ? 'true' : 'false'}
                        onClick={() => canQuickSwap && onQuickSwapGiftRule?.(rule.id)}
                        title={`Heróis: ${fullName} (${rule.minDiamonds} moedas · -${rule.blockAmount.toLocaleString('pt-BR')} ovos)${canQuickSwap ? ' · Clique para trocar presente' : ''}`}
                        aria-label={`Heróis: ${fullName} -${rule.blockAmount.toLocaleString('pt-BR')} ovos`}
                        className={`w-full text-left flex items-center justify-between gap-1 min-w-0 min-h-0 px-1.5 transition-all duration-200 ${
                          canQuickSwap ? 'cursor-pointer hover:brightness-125' : 'cursor-default'
                        } ${
                          isHighlighted
                            ? 'bg-[#14532D] ring-1 ring-inset ring-[#FDE047] brightness-125 shadow-[inset_0_0_12px_rgba(74,222,128,0.75)]'
                            : isTopTier
                              ? 'bg-[#3D2A10] shadow-[inset_0_0_6px_rgba(250,204,21,0.35)]'
                              : 'odd:bg-[#231107] even:bg-[#2D170B]'
                        }`}
                      >
                        <HudGiftIcon
                          imageUrl={rule.selectedGiftImageUrl}
                          alt={fullName}
                          tone="emerald"
                          sizeClass="w-[clamp(15px,4.1cqw,20px)] h-[clamp(15px,4.1cqw,20px)]"
                        />
                        <span
                          className={`font-black tabular-nums whitespace-nowrap leading-none [text-shadow:0_1px_1px_#140803] text-[clamp(9px,2.4cqw,11px)] ${
                            isTopTier ? 'text-[#FDE047]' : 'text-[#86EFAC]'
                          }`}
                        >
                          -{rule.blockAmount.toLocaleString('pt-BR')}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </aside>
          </>
        )}
      </section>

      {/* ==================== FAIXA 5: ÁREA DE GAMEPLAY — 52,5% (Y: 42,5% a 95%) ==================== */}
      {/* Topo da faixa exibe a contagem regressiva 10->0 dos Heróis (se ovos=0) e os cards efêmeros de interações ao vivo */}
      <div
        data-testid="farm-center-game-area"
        className="relative min-h-0 min-w-0 w-full h-full flex flex-col items-center justify-start pointer-events-none z-20"
      >
        {!isTitlePhase && (
          <RusticLiveInteractionFeed
            liveInteractionSlots={liveInteractionSlots}
            expandedSlotIds={expandedSlotIds}
            suppressAll={hud.phase === 'victory'}
          />
        )}

        {/* Contagem regressiva 10 -> 0 após coletar todos os ovos (Vitória dos Heróis apenas se nenhum Vilão atacar) */}
        <AnimatePresence>
          {hud.phase === 'hero_countdown' && (
            <motion.div
              key="farm-hero-defense-countdown"
              data-testid="farm-hero-countdown-banner"
              initial={{ opacity: 0, y: -12, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.92 }}
              transition={{ duration: 0.22 }}
              className={`pointer-events-none relative mt-2 w-[84%] max-w-[270px] rounded-xl border-2 border-[#4ADE80] ${WOOD_PLANK_BG} px-3.5 py-2.5 text-center shadow-[0_12px_32px_rgba(0,0,0,0.82),0_0_24px_rgba(74,222,128,0.35),inset_0_1.5px_0_rgba(255,232,174,0.42)]`}
            >
              <WoodCornerNails compact />
              <p className="text-[clamp(8.5px,2.3cqw,10.5px)] font-black uppercase tracking-[0.14em] text-[#86EFAC] [text-shadow:0_1px_2px_#052E16]">
                TODOS OS OVOS COLETADOS!
              </p>
              <p className="text-[clamp(8.5px,2.2cqw,10px)] font-bold text-[#FEF3C7] mt-0.5 leading-snug [text-shadow:0_1px_1px_#140803]">
                Segure sem Vilões para confirmar a vitória
              </p>
              <motion.div
                key={hud.heroVictoryCountdownSec}
                data-testid="farm-hero-countdown-value"
                initial={{ scale: 1.32 }}
                animate={{ scale: 1 }}
                transition={{ duration: 0.2 }}
                className="my-1 font-display text-[clamp(30px,9.5cqw,44px)] font-black tabular-nums leading-none text-[#FDE047] [text-shadow:0_3px_0_#451A03,0_0_14px_rgba(250,204,21,0.65)]"
              >
                {hud.heroVictoryCountdownSec}
              </motion.div>
              <div
                aria-hidden="true"
                className={`w-full h-2 rounded-full ${WOOD_INSET_BG} border border-[#4ADE80]/70 p-[1px] overflow-hidden`}
              >
                <div
                  className="h-full rounded-full bg-[linear-gradient(90deg,#22C55E_0%,#4ADE80_55%,#FDE047_100%)] transition-all duration-100"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.max(
                        0,
                        (hud.heroVictoryCountdownExactSec / HERO_DEFENSE_COUNTDOWN_SECONDS) * 100,
                      ),
                    )}%`,
                  }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ==================== FAIXA 6: RODAPÉ / MARCA — 5% (Y: 95% a 100%) ==================== */}
      {/* Placa de madeira centralizada (~40% da largura) com logotipo oficial e domínio leveluplive.com.br */}
      <div
        data-testid="farm-margin-bottom"
        className="min-h-0 min-w-0 w-full h-full flex items-center justify-center px-2 overflow-hidden pointer-events-none z-20"
      >
        <div
          data-testid="farm-site-watermark"
          aria-label={
            cleanLivePix
              ? `Marca d'água: ${SITE_DOMAIN} e LivePix ${cleanLivePix}`
              : `Marca d'água: ${SITE_DOMAIN}`
          }
          className={`pointer-events-none select-none relative inline-flex items-center justify-center gap-1.5 px-3 py-[3px] rounded-[6px] border-2 border-[#C58C52] ${WOOD_PLANK_BG} ${WOOD_PANEL_SHADOW} ${
            cleanLivePix ? 'min-w-[40%] max-w-[78%]' : 'w-[40%] min-w-[152px] max-w-[52%]'
          }`}
        >
          <WoodCornerNails compact />
          <StrawCornerTuft position="bl" />
          <StrawCornerTuft position="br" />
          <img
            src={BRAND_LOGO_SRC}
            alt=""
            aria-hidden="true"
            width={18}
            height={18}
            className="w-4.5 h-4.5 rounded-[4px] object-contain bg-[#241208] p-[1px] shrink-0 border border-[#E0A653]/80"
            loading="eager"
            decoding="async"
          />
          <span
            data-testid="game-site-domain"
            className="text-[clamp(10px,2.9cqw,13px)] font-extrabold tracking-wide leading-none whitespace-nowrap text-[#FFFBEB] [text-shadow:0_1.5px_2px_#140803]"
          >
            {SITE_DOMAIN}
          </span>
          {cleanLivePix && (
            <>
              <span aria-hidden="true" className="h-3 w-[1.5px] shrink-0 bg-[#E0A653]/70" />
              <span
                data-testid="game-livepix-address"
                className="text-[10.5px] max-w-[130px] font-extrabold tracking-tight leading-none whitespace-nowrap truncate text-[#86EFAC] [text-shadow:0_1px_1px_#140803]"
              >
                {cleanLivePix}
              </span>
            </>
          )}
        </div>
      </div>

      {/* ==================== TITLE OVERLAY (TEMA FAZENDA RÚSTICA) ==================== */}
      {hud.phase === 'title' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex flex-col items-center justify-center px-5 bg-[#120803]/65">
          <div
            className={`relative w-full max-w-[330px] rounded-2xl border-2 border-[#E0A653] ${WOOD_PLANK_BG} p-5 text-center shadow-[0_20px_50px_rgba(0,0,0,0.85),inset_0_2px_0_rgba(255,232,174,0.42)] space-y-4`}
          >
            <WoodCornerNails />
            <StrawCornerTuft position="tl" />
            <StrawCornerTuft position="tr" />
            <div className="mx-auto w-16 h-16 rounded-2xl border-2 border-[#E0A653] bg-gradient-to-b from-[#9A5B2F] to-[#4A2511] flex items-center justify-center shadow-lg">
              <svg viewBox="0 0 64 64" className="w-11 h-11" aria-hidden="true">
                <ellipse
                  cx="32"
                  cy="36"
                  rx="16"
                  ry="21"
                  fill="#FFF8E7"
                  stroke="#3B1F0F"
                  strokeWidth="3.5"
                />
                <ellipse cx="26" cy="27" rx="3.2" ry="6" fill="#FFFFFF" opacity="0.85" />
                <path
                  d="M14 25 L32 10 L50 25"
                  fill="none"
                  stroke="#FDE047"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#FDE047] [text-shadow:0_1px_1px_#140803]">
                DISPUTA AO VIVO 3D · 9:16
              </p>
              <h2 className="font-display text-3xl font-black tracking-tight text-[#FFFBEB] leading-tight [text-shadow:0_2px_3px_#140803]">
                Ovos no Celeiro
              </h2>
              <p className="text-xs font-black uppercase tracking-wider text-[#86EFAC] [text-shadow:0_1px_1px_#140803]">
                Heróis vs. Vilões
              </p>
            </div>
            <p className="text-xs text-[#F5DEC0] leading-relaxed">
              Comece com <strong className="text-[#FDE047]">10.000/10.000 ovos</strong> no celeiro!
              Recolha até <strong className="text-[#86EFAC]">0 ovos (Heróis)</strong> ou deixe passar
              de <strong className="text-[#FF3B5C]">10.000 (vermelho negativo)</strong> até a vitória
              dos Vilões!
            </p>
            <button
              type="button"
              data-start="true"
              data-testid="farm-start-button"
              onClick={onStartMatch}
              className="w-full min-h-[46px] rounded-xl border-2 border-[#86EFAC] bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:brightness-110 text-[#FFFBEB] font-display text-base font-black uppercase tracking-wider shadow-[0_4px_0_#14532D] active:translate-y-0.5 transition-all cursor-pointer [text-shadow:0_1px_2px_#052E16]"
            >
              Entrar no Galinheiro
            </button>
          </div>
          <p className="mt-3 text-[11px] font-bold text-[#F5DEC0] [text-shadow:0_1px_2px_#000] text-center">
            {isTouchDevice
              ? 'Joystick para Andar · Arraste na tela para Olhar'
              : 'WASD / Setas Andar · Mouse Olhar · R Resetar · P Pausar'}
          </p>
        </div>
      )}

      {/* ==================== PAUSE OVERLAY (TEMA FAZENDA RÚSTICA) ==================== */}
      {hud.phase === 'paused' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center px-5 bg-[#120803]/65">
          <div
            className={`relative w-full max-w-[290px] rounded-xl border-2 border-[#E0A653] ${WOOD_PLANK_BG} p-5 text-center shadow-2xl space-y-4`}
          >
            <WoodCornerNails />
            <h3 className="text-lg font-black text-[#FDE047] uppercase tracking-wider [text-shadow:0_1.5px_2px_#140803]">
              Partida Pausada
            </h3>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full min-h-[44px] rounded-lg border-2 border-[#86EFAC] bg-gradient-to-b from-[#22C55E] to-[#15803D] hover:brightness-110 text-[#FFFBEB] font-black uppercase text-xs tracking-wider cursor-pointer shadow-[0_3px_0_#14532D]"
              >
                Retomar
              </button>
              <button
                type="button"
                onClick={onResetRound}
                className={`w-full min-h-[44px] rounded-lg border-2 border-[#C58C52] ${WOOD_DARK_HEADER_BG} hover:brightness-110 text-[#FDE047] font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-2`}
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reiniciar Rodada
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== VICTORY OVERLAY WITH LIVE 10 -> 0 COUNTDOWN (TEMA FAZENDA RÚSTICA) ==================== */}
      {hud.phase === 'victory' && (
        <div
          data-testid="farm-victory-modal"
          className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center px-5 bg-[#120803]/70"
        >
          <div
            className={`relative w-full max-w-[310px] rounded-xl border-2 border-[#E0A653] ${WOOD_PLANK_BG} p-4 text-center shadow-[0_20px_50px_rgba(0,0,0,0.85),inset_0_2px_0_rgba(255,232,174,0.42)] space-y-3.5`}
          >
            <WoodCornerNails />
            <StrawCornerTuft position="tl" />
            <StrawCornerTuft position="tr" />
            <div
              className={`mx-auto w-12 h-12 rounded-lg border-2 border-[#E0A653] ${WOOD_DARK_HEADER_BG} flex items-center justify-center shadow-lg`}
            >
              <TrophyIcon className="w-7 h-7" aria-hidden="true" />
            </div>

            <div className="space-y-1">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#FDE047] [text-shadow:0_1px_1px_#140803]">
                FIM DA RODADA {hud.roundNumber}
              </p>
              <h3 className="text-lg font-black uppercase text-[#FFFBEB] leading-tight [text-shadow:0_1.5px_2px_#140803]">
                {hud.winner === 'villain'
                  ? 'Vitória dos Vilões!'
                  : hud.winner === 'hero'
                    ? 'Vitória dos Heróis!'
                    : 'Empate!'}
              </h3>
              {hud.winReason && (
                <p className="text-xs font-semibold text-[#F5DEC0]">{hud.winReason}</p>
              )}
            </div>

            {/* Contagem regressiva de 10 a 0 na vitória */}
            <div
              data-testid="farm-victory-countdown"
              className={`rounded-lg border-2 border-[#E0A653]/80 ${WOOD_INSET_BG} px-3 py-2 flex items-center justify-between`}
            >
              <span className="text-[10px] font-black uppercase tracking-wider text-[#FDE047]">
                Próxima rodada em
              </span>
              <span
                data-testid="farm-victory-countdown-value"
                className="text-2xl font-black text-[#FDE047] tabular-nums leading-none"
              >
                {hud.victoryCountdownSec}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className={`rounded-lg ${WOOD_INSET_BG} border border-[#FB7185]/70 p-2`}>
                <p className="text-[9.5px] font-black uppercase text-[#FDA4AF]">
                  Vilões ({hud.villainInteractionPct}%)
                </p>
                <p className="text-base font-black text-[#FFFBEB] tabular-nums">
                  {hud.villainInteractionPoints.toLocaleString('pt-BR')}
                </p>
              </div>
              <div className={`rounded-lg ${WOOD_INSET_BG} border border-[#4ADE80]/70 p-2`}>
                <p className="text-[9.5px] font-black uppercase text-[#86EFAC]">
                  Heróis ({hud.heroInteractionPct}%)
                </p>
                <p className="text-base font-black text-[#FFFBEB] tabular-nums">
                  {hud.heroInteractionPoints.toLocaleString('pt-BR')}
                </p>
              </div>
            </div>

            <button
              type="button"
              data-start="true"
              data-testid="farm-restart-button"
              onClick={onResetRound}
              className="w-full min-h-[44px] rounded-lg border-2 border-[#FEF08A] bg-gradient-to-b from-[#FACC15] to-[#D97706] hover:brightness-110 text-[#291306] text-xs font-black uppercase tracking-wider cursor-pointer inline-flex items-center justify-center gap-2 shadow-[0_3px_0_#78350F]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Iniciar Agora
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
