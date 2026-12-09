export function BattleTikTokVsEmblem({
  variant,
  viradaKey = 0,
  viradaTestId,
  isClashZone = false,
}: {
  variant: 'gold' | 'likes';
  viradaKey?: number;
  viradaTestId?: string;
  isClashZone?: boolean;
}) {
  const isGold = variant === 'gold';

  return (
    <div
      data-testid={viradaTestId ? `${viradaTestId}-container` : undefined}
      data-clash-zone={isClashZone ? 'true' : 'false'}
      className={`relative flex items-center justify-center w-24 h-12 shrink-0 ${
        isClashZone ? 'btt-vs-clash-tension' : ''
      }`}
    >
      {/* Feixe/onda luminosa curta e limpa expandindo a partir do VS no evento de VIRADA! */}
      {viradaKey > 0 && (
        <span
          key={`vs-wave-${viradaKey}`}
          aria-hidden="true"
          className={`pointer-events-none absolute left-1/2 top-1/2 w-11 h-11 rounded-full border-2 z-20 btt-vs-virada-wave ${
            isGold
              ? 'border-[#FEF08A] shadow-[0_0_18px_#F59E0B,inset_0_0_12px_#FEF08A]'
              : 'border-white shadow-[0_0_18px_#C084FC,0_0_24px_#FF1E42]'
          }`}
        />
      )}

      <svg
        viewBox="0 0 144 76"
        className={`absolute inset-0 w-full h-full pointer-events-none ${
          isClashZone ? 'brightness-125' : 'btt-energy-pulse'
        }`}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={isGold ? 'bttVsGoldBevel' : 'bttVsLikesBevel'} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={isGold ? '#F97316' : '#FF1E42'} />
            <stop offset="50%" stopColor="#F8FAFC" />
            <stop offset="100%" stopColor={isGold ? '#FDE047' : '#C084FC'} />
          </linearGradient>
          <linearGradient id={isGold ? 'bttVsGoldCoreBg' : 'bttVsLikesCoreBg'} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={isGold ? '#1C160C' : '#181024'} />
            <stop offset="100%" stopColor="#050811" />
          </linearGradient>
          <radialGradient id={isGold ? 'bttVsGoldAura' : 'bttVsLikesAura'} cx="50%" cy="50%" r="50%">
            <stop
              offset="0%"
              stopColor={
                isClashZone
                  ? 'rgba(255,255,255,0.62)'
                  : isGold
                    ? 'rgba(245,158,11,0.48)'
                    : 'rgba(168,85,247,0.46)'
              }
            />
            <stop offset="100%" stopColor="rgba(5,8,17,0)" />
          </radialGradient>
        </defs>

        {/* Aura central */}
        <circle cx="72" cy="38" r="29" fill={`url(#${isGold ? 'bttVsGoldAura' : 'bttVsLikesAura'})`} />

        {/* Conduites de energia esquerda e direita com separação cromática máxima */}
        <g className="btt-arc-flicker" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M40 24 L24 16 L16 21 L4 13" stroke={isGold ? '#EA580C' : '#FF1E42'} strokeWidth="2" />
          <path d="M38 38 L18 37 L12 40 L2 38" stroke={isGold ? '#FDBA74' : '#FDA4AF'} strokeWidth="1.5" opacity="0.92" />
          <path d="M40 52 L24 58 L16 54 L6 63" stroke={isGold ? '#F97316' : '#E11D48'} strokeWidth="1.8" />

          <path d="M104 24 L120 16 L128 21 L140 13" stroke={isGold ? '#FACC15' : '#C084FC'} strokeWidth="2" />
          <path d="M106 38 L126 37 L132 40 L142 38" stroke={isGold ? '#FEF08A' : '#E9D5FF'} strokeWidth="1.5" opacity="0.92" />
          <path d="M104 52 L120 58 L128 54 L138 63" stroke={isGold ? '#EAB308' : '#A855F7'} strokeWidth="1.8" />
        </g>

        {/* Retículo giroscópico interno giratório */}
        <g className="origin-[72px_38px] btt-vs-core-spin" opacity="0.62">
          <circle
            cx="72"
            cy="38"
            r="26"
            fill="none"
            stroke={isGold ? '#FDE047' : '#C084FC'}
            strokeWidth="1.1"
            strokeDasharray="6 8 2 8"
          />
        </g>

        {/* Escudo octogonal metálico de múltiplas camadas */}
        <polygon
          points="72,4 97,15 102,38 97,61 72,72 47,61 42,38 47,15"
          fill={`url(#${isGold ? 'bttVsGoldCoreBg' : 'bttVsLikesCoreBg'})`}
          stroke={`url(#${isGold ? 'bttVsGoldBevel' : 'bttVsLikesBevel'})`}
          strokeWidth={isClashZone ? '2.8' : '2.3'}
        />
        <polygon
          points="72,9.5 92.5,18.5 96.5,38 92.5,57.5 72,66.5 51.5,57.5 47.5,38 51.5,18.5"
          fill="none"
          stroke={isGold ? 'rgba(254,240,138,0.48)' : 'rgba(233,213,255,0.48)'}
          strokeWidth="1"
        />
      </svg>

      <span
        data-testid={viradaTestId ? `${viradaTestId}-vs` : undefined}
        className={`relative z-10 font-display text-[21px] sm:text-[23px] font-black italic tracking-tight bg-clip-text text-transparent transition-all duration-150 ${
          viradaKey > 0 ? 'opacity-0 scale-90' : 'opacity-100 scale-100'
        } ${
          isGold
            ? 'bg-gradient-to-b from-[#FFFFFF] via-[#FEF08A] to-[#F59E0B] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]'
            : 'bg-gradient-to-r from-[#FF4D6D] via-[#FFFFFF] to-[#C084FC] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]'
        }`}
      >
        VS
      </span>

      {viradaKey > 0 && (
        <span className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <span
            key={`virada-${viradaKey}`}
            data-testid={viradaTestId}
            className="px-2.5 py-[2px] rounded-sm border border-white bg-gradient-to-b from-[#FFFFFF] via-[#FEF08A] to-[#F59E0B] font-display text-[9.5px] font-black uppercase tracking-[0.1em] text-[#070A12] whitespace-nowrap shadow-[0_0_22px_rgba(253,224,71,0.95),0_3px_10px_rgba(0,0,0,0.95)] btt-virada-badge"
          >
            VIRADA!
          </span>
        </span>
      )}
    </div>
  );
}
