import { useEffect, useRef, useState } from 'react';
import { User } from 'lucide-react';
import type { BattleTikTokChampionFrameKind } from '../../game/battleTikTok/types';

export function formatScorePtBr(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString('pt-BR');
}

export function CountUpScore({ value }: { value: number }) {
  const [displayValue, setDisplayValue] = useState<number>(value);
  const currentRef = useRef<number>(value);

  useEffect(() => {
    const start = currentRef.current;
    const end = value;
    if (start === end) return;
    if (end === 0 || end < start) {
      currentRef.current = end;
      setDisplayValue(end);
      return;
    }

    let rafId = 0;
    const durationMs = 340;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startedAt) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(start + (end - start) * eased);
      currentRef.current = next;
      setDisplayValue(next);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = end;
        setDisplayValue(end);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value]);

  return <>{formatScorePtBr(displayValue)}</>;
}

export function HudTrophyIcon({ variant }: { variant: 'gold' | 'crimson' }) {
  const isGold = variant === 'gold';
  const mainFill = isGold ? '#FFC83D' : '#FF4D6D';
  const hiFill = isGold ? '#FFF3B0' : '#FFE4E6';
  const shadeFill = isGold ? '#B45309' : '#9333EA';
  const glowClass = isGold
    ? 'drop-shadow-[0_0_8px_rgba(255,200,61,0.8)]'
    : 'drop-shadow-[0_0_8px_rgba(255,42,84,0.8)]';

  return (
    <svg
      viewBox="0 0 24 24"
      className={`w-4 h-4 shrink-0 ${glowClass}`}
      aria-hidden="true"
    >
      <path d="M6 3h12v5c0 3.3-2.7 6-6 6s-6-2.7-6-6V3z" fill={mainFill} />
      <path d="M8 4h3v7c-1.8-.6-3-2.2-3-4V4z" fill={hiFill} opacity="0.75" />
      <path
        d="M6 5H3v2c0 2.2 1.3 4 3 4.5V9.3c-.9-.4-1.5-1.3-1.5-2.3V6.5H6V5zm12 0h3v2c0 2.2-1.3 4-3 4.5V9.3c.9-.4 1.5-1.3 1.5-2.3V6.5H18V5z"
        fill={shadeFill}
      />
      <rect x="10.5" y="13.5" width="3" height="4" fill={shadeFill} />
      <path d="M7.5 18h9l1 3h-11l1-3z" fill={mainFill} />
      <rect x="7" y="20" width="10" height="1.5" rx="0.5" fill={hiFill} />
    </svg>
  );
}

export function HudCoinEmblem() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-3.5 h-3.5 shrink-0 drop-shadow-[0_0_6px_rgba(255,200,61,0.85)]"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" fill="#F59E0B" stroke="#FEF08A" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="6.5" fill="#92400E" />
      <path
        d="M12 7.5v9M14.2 9.5c0-.9-1-1.5-2.2-1.5s-2.2.6-2.2 1.5c0 2.1 4.4 1.3 4.4 3.5 0 .9-1 1.5-2.2 1.5s-2.2-.6-2.2-1.5"
        stroke="#FEF3C7"
        strokeWidth="1.5"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

export function HudHeartEmblem() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-3.5 h-3.5 shrink-0 drop-shadow-[0_0_6px_rgba(255,42,84,0.85)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="bttHeartGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FF2A54" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
      </defs>
      <path
        d="M12 20.5l-1.4-1.3C5.4 14.5 2 11.4 2 7.6 2 4.6 4.4 2.2 7.4 2.2c1.7 0 3.3.8 4.6 2.1 1.3-1.3 2.9-2.1 4.6-2.1 3 0 5.4 2.4 5.4 5.4 0 3.8-3.4 6.9-8.6 11.6L12 20.5z"
        fill="url(#bttHeartGrad)"
        stroke="#FFE4E6"
        strokeWidth="1.1"
      />
    </svg>
  );
}

export function RankMedalBadge({
  rank,
  accent,
  sizeClass = 'w-4 h-4',
}: {
  rank: number;
  accent: 'gold' | 'crimson';
  sizeClass?: string;
}) {
  if (rank === 1) {
    return (
      <span
        className={`inline-flex items-center justify-center ${sizeClass} shrink-0 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]`}
      >
        <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="bttMedalGold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFF7C2" />
              <stop offset="48%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <path d="M5 18l-2-5 4 1.5L9 19l-4-1zm14 0l2-5-4 1.5L15 19l4-1z" fill="#D97706" opacity="0.9" />
          <path d="M7.5 2h3l1.5 5H9L7.5 2zm9 0h-3L12 7h3l1.5-5z" fill="#DC2626" />
          <polygon
            points="12,4.8 19,9.2 17.2,17.8 12,21.4 6.8,17.8 5,9.2"
            fill="url(#bttMedalGold)"
            stroke="#FFFBEB"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <text
            x="12"
            y="16.4"
            textAnchor="middle"
            fontSize="9.5"
            fontWeight="900"
            fill="#170B01"
          >
            1
          </text>
        </svg>
      </span>
    );
  }

  if (rank === 2) {
    return (
      <span
        className={`inline-flex items-center justify-center ${sizeClass} shrink-0 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]`}
      >
        <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="bttMedalSilver" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="50%" stopColor="#CBD5E1" />
              <stop offset="100%" stopColor="#64748B" />
            </linearGradient>
          </defs>
          <path d="M7.5 2h3L12 6.5H9L7.5 2zm9 0h-3L12 6.5h3L16.5 2z" fill="#0284C7" />
          <path
            d="M6.2 7.2h11.6v6.4c0 3.3-2.5 5.9-5.8 7.5-3.3-1.6-5.8-4.2-5.8-7.5V7.2z"
            fill="url(#bttMedalSilver)"
            stroke="#FFFFFF"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <text
            x="12"
            y="16.4"
            textAnchor="middle"
            fontSize="9.2"
            fontWeight="900"
            fill="#090D16"
          >
            2
          </text>
        </svg>
      </span>
    );
  }

  if (rank === 3) {
    return (
      <span
        className={`inline-flex items-center justify-center ${sizeClass} shrink-0 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]`}
      >
        <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
          <defs>
            <linearGradient id="bttMedalBronze" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FED7AA" />
              <stop offset="52%" stopColor="#EA580C" />
              <stop offset="100%" stopColor="#7C2D12" />
            </linearGradient>
          </defs>
          <path d="M8 2h2.8l1.2 4.5H9.2L8 2zm8 0h-2.8L12 6.5h2.8L16 2z" fill="#B91C1C" />
          <polygon
            points="12,5.8 18.4,9.6 18.4,16.6 12,20.5 5.6,16.6 5.6,9.6"
            fill="url(#bttMedalBronze)"
            stroke="#FFEDD5"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <text
            x="12"
            y="16.2"
            textAnchor="middle"
            fontSize="9"
            fontWeight="900"
            fill="#1A0801"
          >
            3
          </text>
        </svg>
      </span>
    );
  }

  // 4º e 5º: Placa de aço escovado / grafite metálico com chanfros técnicos da mesma família artística
  return (
    <span
      className={`inline-flex items-center justify-center ${sizeClass} shrink-0 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]`}
    >
      <svg viewBox="0 0 24 24" className="w-full h-full" aria-hidden="true">
        <defs>
          <linearGradient id="bttMedalSteel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#64748B" />
            <stop offset="50%" stopColor="#334155" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
        </defs>
        <polygon
          points="7,4 17,4 20.5,8.5 20.5,15.5 17,20 7,20 3.5,15.5 3.5,8.5"
          fill="url(#bttMedalSteel)"
          stroke={accent === 'gold' ? '#94A3B8' : '#CBD5E1'}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        <text
          x="12"
          y="15.4"
          textAnchor="middle"
          fontSize="9.2"
          fontWeight="900"
          fill="#F8FAFC"
        >
          {rank}
        </text>
      </svg>
    </span>
  );
}

export function ParticipantAvatar({
  avatarUrl,
  alt,
  sizeClass = 'w-7 h-7',
  iconSizeClass = 'w-4 h-4',
  ringClass = 'border-white/25',
}: {
  avatarUrl: string | null;
  alt: string;
  sizeClass?: string;
  iconSizeClass?: string;
  ringClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [avatarUrl]);

  if (avatarUrl && !failed) {
    return (
      <img
        src={avatarUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} rounded-full object-cover border-2 ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-[#101624] border-2 ${ringClass} flex items-center justify-center text-slate-200 shrink-0`}
      aria-hidden="true"
    >
      <User className={iconSizeClass} />
    </span>
  );
}

/**
 * Moldura de Aço Escovado / Grafite Metálico com chanfros limpos e sóbrios,
 * pertencente à mesma família artística dos brasões de 1º, 2º e 3º lugares.
 */
export function BrushedSteelAvatarFrame({
  avatarUrl,
  alt,
  frameSizeClass = 'w-[28px] h-[28px]',
  iconSizeClass = 'w-3 h-3',
  testId,
}: {
  avatarUrl: string | null;
  alt: string;
  frameSizeClass?: string;
  iconSizeClass?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      data-champion-frame="brushed_steel"
      className={`relative inline-flex items-center justify-center shrink-0 ${frameSizeClass}`}
    >
      <svg
        viewBox="0 0 48 48"
        className="pointer-events-none absolute inset-0 z-10 w-full h-full drop-shadow-[0_2px_6px_rgba(0,0,0,0.88)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="bttSteelBezelOuter" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E2E8F0" />
            <stop offset="35%" stopColor="#94A3B8" />
            <stop offset="70%" stopColor="#475569" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
          <linearGradient id="bttSteelBezelInner" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="50%" stopColor="#94A3B8" />
            <stop offset="100%" stopColor="#CBD5E1" />
          </linearGradient>
        </defs>
        {/* Chanfros laterais técnicos sóbrios */}
        <polygon
          points="24,1.5 39.5,6.5 46,20 43.5,35.5 34,44.5 24,46.5 14,44.5 4.5,35.5 2,20 8.5,6.5"
          fill="none"
          stroke="url(#bttSteelBezelOuter)"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Aletas chanfradas superiores/inferiores */}
        <path
          d="M16 3.5 L24 1 L32 3.5 M16 44.5 L24 47 L32 44.5 M3.5 17 L1.2 24 L3.5 31 M44.5 17 L46.8 24 L44.5 31"
          fill="none"
          stroke="#E2E8F0"
          strokeWidth="1.3"
          strokeLinecap="round"
        />
        <circle
          cx="24"
          cy="24"
          r="17.5"
          fill="none"
          stroke="url(#bttSteelBezelInner)"
          strokeWidth="1.6"
        />
      </svg>
      <div className="relative z-0 w-[72%] h-[72%] rounded-full overflow-hidden flex items-center justify-center bg-[#0A0E18]">
        <ParticipantAvatar
          avatarUrl={avatarUrl}
          alt={alt}
          sizeClass="w-full h-full"
          iconSizeClass={iconSizeClass}
          ringClass="border-transparent"
        />
      </div>
    </div>
  );
}

export const GRAND_COINS_FRAME_SRC = '/assets/aistudio/1796841394255_bb971186.png';
export const GRAND_LIKES_FRAME_SRC = '/assets/aistudio/1796845227215_b6c41cfa.png';
export const COINS_WINNER_FRAME_SRC = '/assets/aistudio/1796789288008_d2528cad.png';
export const LIKES_WINNER_FRAME_SRC = '/assets/aistudio/1796789300014_2db873f3.png';
export const WEEKLY_COINS_FRAME_SRC = '/assets/aistudio/1796789311535_11c9f776.png';
export const WEEKLY_LIKES_FRAME_SRC = '/assets/aistudio/1796789347661_ecc0e3cd.png';

export function isGrandChampionFrame(
  variant: BattleTikTokChampionFrameKind | 'coins' | 'likes' | null | undefined,
): boolean {
  return (
    variant === 'grand_coins' ||
    variant === 'grand_likes' ||
    variant === 'weekly_coins' ||
    variant === 'weekly_likes'
  );
}

const FRAME_VARIANT_CONFIG: Record<
  BattleTikTokChampionFrameKind,
  { src: string; innerPhotoClass: string; auraClass: string }
> = {
  // Molduras de Maior Campeão (coroa + moedas de ouro / coroa rubi-roxa com asas)
  grand_coins: {
    src: GRAND_COINS_FRAME_SRC,
    innerPhotoClass: 'left-1/2 top-[53.1%] -translate-x-1/2 -translate-y-1/2 w-[55%] h-[55%]',
    auraClass: 'bg-[radial-gradient(circle_closest-side,rgba(255,200,61,0.34)_0%,rgba(245,158,11,0.12)_58%,transparent_100%)]',
  },
  grand_likes: {
    src: GRAND_LIKES_FRAME_SRC,
    innerPhotoClass: 'left-1/2 top-[53.1%] -translate-x-1/2 -translate-y-1/2 w-[55%] h-[55%]',
    auraClass: 'bg-[radial-gradient(circle_closest-side,rgba(244,63,94,0.34)_0%,rgba(168,85,247,0.14)_58%,transparent_100%)]',
  },
  // Molduras de Campeão da Rodada
  round_coins: {
    src: COINS_WINNER_FRAME_SRC,
    innerPhotoClass: 'left-1/2 top-[50.5%] -translate-x-1/2 -translate-y-1/2 w-[67%] h-[67%]',
    auraClass: 'bg-[radial-gradient(circle_closest-side,rgba(255,200,61,0.28)_0%,rgba(245,158,11,0.08)_58%,transparent_100%)]',
  },
  round_likes: {
    src: LIKES_WINNER_FRAME_SRC,
    innerPhotoClass: 'left-1/2 top-[51%] -translate-x-1/2 -translate-y-1/2 w-[67%] h-[67%]',
    auraClass: 'bg-[radial-gradient(circle_closest-side,rgba(192,132,252,0.3)_0%,rgba(244,63,94,0.09)_58%,transparent_100%)]',
  },
  // Molduras do Top da Semana (Vencedor moedas / Vencedor curtidas)
  weekly_coins: {
    src: WEEKLY_COINS_FRAME_SRC,
    innerPhotoClass: 'left-1/2 top-[50%] -translate-x-1/2 -translate-y-1/2 w-[50%] h-[50%]',
    auraClass: 'bg-[radial-gradient(circle_closest-side,rgba(255,200,61,0.3)_0%,rgba(245,158,11,0.1)_58%,transparent_100%)]',
  },
  weekly_likes: {
    src: WEEKLY_LIKES_FRAME_SRC,
    innerPhotoClass: 'left-1/2 top-[50%] -translate-x-1/2 -translate-y-1/2 w-[50%] h-[50%]',
    auraClass: 'bg-[radial-gradient(circle_closest-side,rgba(244,63,94,0.3)_0%,rgba(190,18,60,0.1)_58%,transparent_100%)]',
  },
};

export function WinnerFramedAvatar({
  variant,
  avatarUrl,
  alt,
  frameSizeClass,
  photoSizeClass,
  iconSizeClass = 'w-4 h-4',
  testId,
}: {
  variant: BattleTikTokChampionFrameKind | 'coins' | 'likes';
  avatarUrl: string | null;
  alt: string;
  /** Full outer bounding box of the decorative frame (prevents wings/crown from bleeding onto adjacent elements). */
  frameSizeClass?: string;
  /** Legacy fallback if frameSizeClass is not provided. */
  photoSizeClass?: string;
  iconSizeClass?: string;
  testId?: string;
  withIdleSheen?: boolean;
  withSteelCrestBacking?: boolean;
}) {
  const normalizedVariant: BattleTikTokChampionFrameKind =
    variant === 'coins'
      ? 'round_coins'
      : variant === 'likes'
        ? 'round_likes'
        : variant;

  // Self-contained framing: the outer container reserves the full footprint of the ornamental frame
  // (wings + crown), and the circular participant photo sits precisely inside the PNG's inner aperture.
  const config = FRAME_VARIANT_CONFIG[normalizedVariant];

  const resolvedOuterSizeClass = frameSizeClass || photoSizeClass || 'w-9 h-9';

  return (
    <div
      data-testid={testId}
      data-champion-frame={normalizedVariant}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${resolvedOuterSizeClass}`}
    >
      {/* Aura estritamente circular (radial closest-side) atrás da moldura — zero brilho quadrado */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-0 rounded-full ${config.auraClass}`}
      />
      {/* Foto circular centralizada exatamente na abertura interna da moldura */}
      <div
        className={`absolute z-[1] rounded-full overflow-hidden flex items-center justify-center bg-[#090F22] ${config.innerPhotoClass}`}
      >
        <ParticipantAvatar
          avatarUrl={avatarUrl}
          alt={alt}
          sizeClass="w-full h-full"
          iconSizeClass={iconSizeClass}
          ringClass="border-transparent"
        />
      </div>
      {/* Moldura artística limpa (sem filter drop-shadow retangular) */}
      <img
        src={config.src}
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none select-none absolute inset-0 z-10 w-full h-full object-contain"
      />
    </div>
  );
}

export function RankMovementLabel({ delta }: { delta: number }) {
  if (delta > 0) {
    return (
      <span className="inline-flex items-center justify-end gap-[2px] whitespace-nowrap text-[#22FF88] font-black tabular-nums leading-none drop-shadow-[0_0_5px_rgba(34,255,136,0.65)]">
        <span aria-hidden="true">▲</span>
        <span>{delta}</span>
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="inline-flex items-center justify-end gap-[2px] whitespace-nowrap text-[#FF5C7A] font-black tabular-nums leading-none drop-shadow-[0_0_5px_rgba(255,92,122,0.6)]">
        <span aria-hidden="true">▼</span>
        <span>{Math.abs(delta)}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-end whitespace-nowrap text-slate-500/75 font-semibold leading-none">
      –
    </span>
  );
}

export function ArenaCrownBadge({
  variant,
}: {
  variant: 'gold' | 'amber' | 'crimson' | 'cyan' | 'purple';
}) {
  const fill =
    variant === 'gold'
      ? '#FDE047'
      : variant === 'amber'
        ? '#FB923C'
        : variant === 'crimson'
          ? '#FF2A54'
          : variant === 'cyan'
            ? '#38BDF8'
            : '#C084FC';
  const stroke =
    variant === 'gold'
      ? '#FFFBEB'
      : variant === 'amber'
        ? '#FFEDD5'
        : variant === 'crimson'
          ? '#FFE4E6'
          : variant === 'cyan'
            ? '#E0F2FE'
            : '#F3E8FF';
  const glow =
    variant === 'gold'
      ? 'drop-shadow-[0_0_8px_rgba(250,204,21,0.95)]'
      : variant === 'amber'
        ? 'drop-shadow-[0_0_8px_rgba(249,115,22,0.95)]'
        : variant === 'crimson'
          ? 'drop-shadow-[0_0_8px_rgba(255,42,84,0.95)]'
          : variant === 'cyan'
            ? 'drop-shadow-[0_0_8px_rgba(56,189,248,0.95)]'
            : 'drop-shadow-[0_0_8px_rgba(168,85,247,0.95)]';

  return (
    <svg
      viewBox="0 0 24 16"
      className={`w-4.5 h-3 btt-crown-float ${glow}`}
      aria-hidden="true"
    >
      <path
        d="M2.5 13.5L1 4.5L7 8.5L12 2L17 8.5L23 4.5L21.5 13.5H2.5Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="1.8" r="1.3" fill={stroke} />
    </svg>
  );
}

