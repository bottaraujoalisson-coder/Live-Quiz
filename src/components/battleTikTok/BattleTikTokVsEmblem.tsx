import { motion } from 'framer-motion';
import type { TimerTensionTier } from '../../game/battleTikTok/reactiveHud';

const GOLD_SPARKLES = [
  { left: '14%', top: '18%', size: 'w-1.5 h-1.5', color: 'bg-[#FFE27A] shadow-[0_0_8px_#C98A1A]', delay: 0 },
  { left: '84%', top: '20%', size: 'w-1.5 h-1.5', color: 'bg-[#FFE27A] shadow-[0_0_8px_#EAB308]', delay: 0.45 },
  { left: '22%', top: '78%', size: 'w-1 h-1', color: 'bg-[#FDBA74] shadow-[0_0_6px_#C98A1A]', delay: 0.9 },
  { left: '78%', top: '76%', size: 'w-1 h-1', color: 'bg-[#FFFBEB] shadow-[0_0_7px_#FFE27A]', delay: 1.35 },
  { left: '50%', top: '6%', size: 'w-1 h-1', color: 'bg-[#FFE27A] shadow-[0_0_7px_#C98A1A]', delay: 0.25 },
  { left: '50%', top: '90%', size: 'w-1 h-1', color: 'bg-[#FDE047] shadow-[0_0_7px_#C98A1A]', delay: 1.1 },
];

const LIKES_SPARKLES = [
  { left: '14%', top: '18%', size: 'w-1.5 h-1.5', color: 'bg-[#FF2E93] shadow-[0_0_8px_#FF2E93]', delay: 0 },
  { left: '84%', top: '20%', size: 'w-1.5 h-1.5', color: 'bg-[#C084FC] shadow-[0_0_8px_#7B2CBF]', delay: 0.4 },
  { left: '22%', top: '78%', size: 'w-1 h-1', color: 'bg-[#FF5CA8] shadow-[0_0_7px_#FF2E93]', delay: 0.85 },
  { left: '78%', top: '76%', size: 'w-1 h-1', color: 'bg-[#38BDF8] shadow-[0_0_7px_#38BDF8]', delay: 1.25 },
  { left: '50%', top: '6%', size: 'w-1 h-1', color: 'bg-[#F0ABFC] shadow-[0_0_7px_#7B2CBF]', delay: 0.2 },
  { left: '50%', top: '90%', size: 'w-1 h-1', color: 'bg-[#FF2E93] shadow-[0_0_7px_#FF2E93]', delay: 1.05 },
];

export function BattleTikTokVsEmblem({
  variant,
  viradaKey = 0,
  viradaTestId,
  isClashZone = false,
  timerTension = 'normal',
}: {
  variant: 'gold' | 'likes';
  viradaKey?: number;
  viradaTestId?: string;
  isClashZone?: boolean;
  timerTension?: TimerTensionTier;
}) {
  const isGold = variant === 'gold';
  const sparkles = isGold ? GOLD_SPARKLES : LIKES_SPARKLES;
  const isFomoWarning = timerTension === 'warning';
  const isFomoCritical = timerTension === 'critical';
  const isFomoActive = isFomoWarning || isFomoCritical;

  const containerMotionClass = isFomoCritical
    ? 'btt-vs-fomo-10'
    : isFomoWarning
      ? 'btt-vs-fomo-30'
      : isClashZone
        ? 'btt-vs-clash-tension'
        : '';

  return (
    <div
      data-testid={viradaTestId ? `${viradaTestId}-container` : undefined}
      data-clash-zone={isClashZone ? 'true' : 'false'}
      data-fomo-tension={timerTension}
      className={`relative flex items-center justify-center w-[84px] sm:w-24 h-11 sm:h-12 max-w-full shrink-0 ${containerMotionClass}`}
    >
      {/* Aura extra de urgência FOMO nos últimos 30s / 10s */}
      {isFomoActive && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute -inset-1.5 rounded-full blur-[9px] z-0 ${
            isFomoCritical
              ? 'bg-[radial-gradient(circle,rgba(255,59,48,0.58)_0%,rgba(255,46,147,0.22)_52%,transparent_75%)]'
              : isGold
                ? 'bg-[radial-gradient(circle,rgba(255,226,122,0.48)_0%,rgba(255,59,48,0.22)_54%,transparent_75%)]'
                : 'bg-[radial-gradient(circle,rgba(255,46,147,0.5)_0%,rgba(255,59,48,0.22)_54%,transparent_75%)]'
          }`}
        />
      )}

      {/* Feixe/onda luminosa curta e limpa expandindo a partir do VS no evento de VIRADA! */}
      {viradaKey > 0 && (
        <span
          key={`vs-wave-${viradaKey}`}
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 w-11 h-11 rounded-full border-2 z-20 btt-vs-virada-wave ${
            isGold
              ? 'border-[#FFE27A] shadow-[0_0_18px_#C98A1A,inset_0_0_12px_#FFE27A]'
              : 'border-[#FF2E93] shadow-[0_0_18px_#FF2E93,0_0_24px_#7B2CBF]'
          }`}
        />
      )}

      {/* Micro-partículas luminosas (sparkles) emanando ao redor do emblema VS */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-visible">
        {sparkles.map((sp, idx) => (
          <motion.span
            key={idx}
            style={{ left: sp.left, top: sp.top }}
            animate={{
              opacity: isFomoActive ? [0.35, 1, 0.35] : [0.15, 1, 0.2],
              scale: isFomoCritical ? [0.75, 1.55, 0.75] : [0.6, 1.35, 0.6],
            }}
            transition={{
              duration: isFomoCritical ? 0.9 : isFomoWarning ? 1.3 : 1.9,
              delay: sp.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
            className={`absolute rounded-full ${sp.size} ${sp.color}`}
          />
        ))}
      </div>

      <svg
        viewBox="0 0 144 76"
        className={`absolute inset-0 w-full h-full pointer-events-none ${
          isFomoCritical
            ? 'brightness-135 drop-shadow-[0_0_14px_rgba(255,59,48,0.8)]'
            : isFomoWarning
              ? 'brightness-125 drop-shadow-[0_0_10px_rgba(255,226,122,0.55)]'
              : isClashZone
                ? 'brightness-125'
                : 'btt-energy-pulse'
        }`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={isGold ? 'bttVsGoldBevel' : 'bttVsLikesBevel'} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={isGold ? '#FFE27A' : '#FF2E93'} />
            <stop offset="50%" stopColor={isGold ? '#FFFBEB' : '#F5D0FE'} />
            <stop offset="100%" stopColor={isGold ? '#C98A1A' : '#7B2CBF'} />
          </linearGradient>
          <linearGradient id={isGold ? 'bttVsGoldCoreBg' : 'bttVsLikesCoreBg'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={isGold ? '#231A0A' : '#210C2E'} />
            <stop offset="100%" stopColor="#060913" />
          </linearGradient>
          <radialGradient id={isGold ? 'bttVsGoldAura' : 'bttVsLikesAura'} cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={
                isFomoCritical
                  ? 'rgba(255,59,48,0.78)'
                  : isClashZone || isFomoWarning
                    ? 'rgba(255,255,255,0.72)'
                    : isGold
                      ? 'rgba(255,226,122,0.52)'
                      : 'rgba(255,46,147,0.5)'
              }
            />
            <stop
              offset="55%"
              stopColor={isGold ? 'rgba(201,138,26,0.26)' : 'rgba(123,44,191,0.28)'}
            />
            <stop offset="100%" stopColor="rgba(6,9,19,0)" />
          </radialGradient>
        </defs>

        {/* Aura central */}
        <circle cx="72" cy="38" r="32" fill={`url(#${isGold ? 'bttVsGoldAura' : 'bttVsLikesAura'})`} />

        {/* Raios elétricos / faíscas esquerda e direita */}
        <g className="btt-arc-flicker" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M40 24 L26 15 L18 22 L4 12" stroke={isGold ? '#C98A1A' : '#FF2E93'} strokeWidth="2.1" />
          <path d="M38 38 L22 35 L15 41 L2 38" stroke={isGold ? '#FFE27A' : '#38BDF8'} strokeWidth="1.6" opacity="0.95" />
          <path d="M40 52 L25 59 L17 53 L6 64" stroke={isGold ? '#FACC15' : '#FF2E93'} strokeWidth="1.9" />

          <path d="M104 24 L118 15 L126 22 L140 12" stroke={isGold ? '#FFE27A' : '#7B2CBF'} strokeWidth="2.1" />
          <path d="M106 38 L122 35 L129 41 L142 38" stroke={isGold ? '#FFFBEB' : '#E879F9'} strokeWidth="1.6" opacity="0.95" />
          <path d="M104 52 L119 59 L127 53 L138 64" stroke={isGold ? '#C98A1A' : '#A855F7'} strokeWidth="1.9" />
        </g>

        {/* Retículo giroscópico interno giratório */}
        <g className="origin-[72px_38px] btt-vs-core-spin" opacity="0.72">
          <circle
            cx="72"
            cy="38"
            r="26.5"
            fill="none"
            stroke={isGold ? '#FFE27A' : '#FF2E93'}
            strokeWidth="1.15"
            strokeDasharray="6 8 2 8"
          />
        </g>

        {/* Escudo octogonal metálico com acabamento neon */}
        <polygon
          points="72,4 97,15 102,38 97,61 72,72 47,61 42,38 47,15"
          fill={`url(#${isGold ? 'bttVsGoldCoreBg' : 'bttVsLikesCoreBg'})`}
          stroke={`url(#${isGold ? 'bttVsGoldBevel' : 'bttVsLikesBevel'})`}
          strokeWidth={isClashZone || isFomoActive ? '3.2' : '2.6'}
        />
        <polygon
          points="72,9.5 92.5,18.5 96.5,38 92.5,57.5 72,66.5 51.5,57.5 47.5,38 51.5,18.5"
          fill="none"
          stroke={isGold ? 'rgba(255,226,122,0.65)' : 'rgba(255,46,147,0.65)'}
          strokeWidth="1.1"
        />
      </svg>

      <span
        data-testid={viradaTestId ? `${viradaTestId}-vs` : undefined}
        className={`relative z-10 btt-font-rajdhani text-[22px] sm:text-[24px] font-bold italic tracking-tight bg-clip-text text-transparent transition-all duration-150 ${
          viradaKey > 0 ? 'opacity-0 scale-90' : 'opacity-100 scale-100'
        } ${
          isGold
            ? isFomoCritical
              ? 'bg-gradient-to-b from-[#FFFFFF] via-[#FFE27A] to-[#FF3B30] drop-shadow-[0_0_14px_rgba(255,59,48,0.95)]'
              : 'bg-gradient-to-b from-[#FFFFFF] via-[#FFE27A] to-[#C98A1A] drop-shadow-[0_2px_10px_rgba(201,138,26,0.85)]'
            : isFomoCritical
              ? 'bg-gradient-to-r from-[#FF3B30] via-[#FFFFFF] to-[#FF2E93] drop-shadow-[0_0_14px_rgba(255,59,48,0.95)]'
              : 'bg-gradient-to-r from-[#FF2E93] via-[#FFFFFF] to-[#C084FC] drop-shadow-[0_2px_10px_rgba(255,46,147,0.85)]'
        }`}
      >
        VS
      </span>

      {viradaKey > 0 && (
        <span className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <span
            key={`virada-${viradaKey}`}
            data-testid={viradaTestId}
            className="px-2 py-[2px] rounded-sm border border-white bg-gradient-to-b from-[#FFFFFF] via-[#FFE27A] to-[#C98A1A] btt-font-rajdhani text-[15px] sm:text-[14px] font-bold uppercase tracking-[0.06em] text-[#060913] whitespace-nowrap leading-none shadow-[0_0_22px_rgba(255,226,122,0.95),0_3px_10px_rgba(0,0,0,0.95)] btt-virada-badge"
          >
            VIRADA!
          </span>
        </span>
      )}
    </div>
  );
}

