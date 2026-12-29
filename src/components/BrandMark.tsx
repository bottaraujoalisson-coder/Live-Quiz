export const BRAND_LOGO_SRC = '/assets/aistudio/logo-levelup-live.webp';
export const BRAND_NAME = 'Level Up Live';
export const SITE_DOMAIN = 'leveluplive.com.br';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  tone?: 'light' | 'dark';
  compactTextOnMobile?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<
  NonNullable<BrandMarkProps['size']>,
  { box: string; px: number; title: string; badge: string }
> = {
  sm: {
    box: 'w-8 h-8 rounded-lg',
    px: 32,
    title: 'text-sm',
    badge: 'text-[9px] px-1.5 py-0.5',
  },
  md: {
    box: 'w-9 h-9 sm:w-10 sm:h-10 rounded-xl',
    px: 40,
    title: 'text-base sm:text-lg',
    badge: 'text-[10px] px-1.5 py-0.5',
  },
  lg: {
    box: 'w-11 h-11 rounded-xl',
    px: 44,
    title: 'text-lg sm:text-xl',
    badge: 'text-[10px] px-2 py-0.5',
  },
};

export function BrandMark({
  size = 'md',
  subtitle,
  tone = 'light',
  compactTextOnMobile = false,
  className = '',
}: BrandMarkProps) {
  const styles = SIZE_CLASSES[size];
  const isDark = tone === 'dark';

  return (
    <span
      className={`inline-flex items-center ${
        compactTextOnMobile ? 'gap-2 sm:gap-2.5 min-w-0 shrink' : 'gap-2.5 min-w-0 shrink-0'
      } ${className}`}
    >
      <span
        className={`${
          compactTextOnMobile && size === 'md' ? 'w-8 h-8 sm:w-10 sm:h-10 rounded-xl' : styles.box
        } bg-[#121726] overflow-hidden shrink-0 flex items-center justify-center ring-1 ${
          isDark ? 'ring-[#00D8FF]/25 shadow-md shadow-[#00D8FF]/10' : 'ring-slate-900/10 shadow-xs'
        }`}
      >
        <img
          src={BRAND_LOGO_SRC}
          alt=""
          aria-hidden="true"
          width={styles.px}
          height={styles.px}
          className="w-full h-full object-contain p-0.5"
          loading="eager"
          decoding="async"
        />
      </span>
      <span className="min-w-0 flex flex-col leading-none">
        <span
          className={`${styles.title} font-black tracking-tight flex items-center gap-1 sm:gap-1.5 whitespace-nowrap ${
            compactTextOnMobile ? 'text-sm sm:text-base' : ''
          }`}
        >
          <span className={isDark ? 'text-white' : 'text-slate-950'}>
            Level{' '}
            <span className="bg-gradient-to-r from-[#00E5FF] via-[#38BDF8] to-[#8B5CF6] bg-clip-text text-transparent">
              Up
            </span>
          </span>
          <span
            className={`${styles.badge} inline-flex items-center gap-1 rounded-full bg-[#FF1E56] text-white font-extrabold uppercase tracking-wider leading-none shadow-xs shadow-[#FF1E56]/40`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-white" aria-hidden="true" />
            Live
          </span>
        </span>
        {subtitle && (
          <span
            className={`mt-0.5 text-[10px] font-semibold uppercase tracking-wider truncate ${
              isDark ? 'text-slate-400' : 'text-slate-500'
            }`}
          >
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );
}

interface GameFooterWatermarkProps {
  tone?: 'dark' | 'light';
  testId?: string;
  className?: string;
  livePixAddress?: string | null;
  compact?: boolean;
  variant?: 'pixel' | 'esports';
}

export function GameFooterWatermark({
  tone = 'dark',
  testId = 'game-site-watermark',
  className = '',
  livePixAddress = null,
  compact = false,
  variant = 'pixel',
}: GameFooterWatermarkProps) {
  const isDark = tone === 'dark';
  const cleanLivePix = typeof livePixAddress === 'string' ? livePixAddress.trim() : '';

  if (variant === 'esports') {
    return (
      <div
        data-testid={testId}
        aria-label={
          cleanLivePix
            ? `Marca d'água: ${SITE_DOMAIN} e LivePix ${cleanLivePix}`
            : `Marca d'água: ${SITE_DOMAIN}`
        }
        className={`pointer-events-none select-none relative overflow-hidden inline-flex items-center bg-gradient-to-r from-[#F59E0B]/70 via-slate-300/65 to-[#00E5FF]/70 p-[1px] btt-chamfer-sm shadow-[0_6px_22px_rgba(0,0,0,0.65),0_0_16px_rgba(0,212,255,0.16)] max-w-full ${className}`}
      >
        <span aria-hidden="true" className="btt-border-beam opacity-60" />
        <div className="relative z-10 btt-chamfer-sm bg-gradient-to-b from-[#0E172E]/95 to-[#060B18]/98 backdrop-blur-md px-2 sm:px-3.5 py-1 flex items-center gap-1.5 sm:gap-2.5 min-w-0 max-w-full overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]">
          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-md border border-[#FFC83D]/55 bg-[#091229] p-0.5 flex items-center justify-center shrink-0 shadow-[inset_0_0_8px_rgba(245,158,11,0.28)]">
            <img
              src={BRAND_LOGO_SRC}
              alt=""
              aria-hidden="true"
              width={20}
              height={20}
              className="w-full h-full object-contain"
              loading="eager"
              decoding="async"
            />
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span
              data-testid="game-site-domain"
              className="font-display text-[10px] sm:text-[12px] font-black tracking-[0.06em] sm:tracking-[0.18em] leading-none whitespace-nowrap text-white [text-shadow:0_0_10px_rgba(56,189,248,0.45)]"
            >
              {SITE_DOMAIN}
            </span>
          </div>
          {cleanLivePix && (
            <>
              <span aria-hidden="true" className="h-3.5 w-[1px] shrink-0 bg-cyan-400/40" />
              <span
                data-testid="game-livepix-address"
                className="font-mono text-[10px] sm:text-[11px] min-w-0 max-w-[92px] sm:max-w-[140px] font-bold tracking-tight leading-none whitespace-nowrap truncate text-[#22FF88]"
              >
                {cleanLivePix}
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      aria-label={
        cleanLivePix
          ? `Marca d'água: ${SITE_DOMAIN} e LivePix ${cleanLivePix}`
          : `Marca d'água: ${SITE_DOMAIN}`
      }
      className={`pointer-events-none select-none relative overflow-hidden inline-flex items-center ${
        compact ? 'gap-1.5 sm:gap-2.5 px-2.5 sm:px-4 py-1' : 'gap-2 sm:gap-3 px-3 sm:px-5 py-1.5'
      } rounded-[2px] border-2 max-w-full ${
        isDark
          ? 'bg-[radial-gradient(rgba(255,200,61,0.08)_1px,transparent_1px),linear-gradient(180deg,#0B1633_0%,#101F44_100%)] bg-[size:4px_4px,100%_100%] border-[#FFC83D] text-white shadow-[inset_2px_2px_0_rgba(255,238,170,0.6),inset_-2px_-2px_0_rgba(92,58,0,0.88),inset_0_0_10px_rgba(255,200,61,0.28)]'
          : 'bg-white/95 border-slate-900/30 text-slate-900 shadow-sm'
      } ${className}`}
    >
      {isDark && (
        <>
          <span aria-hidden="true" className="absolute top-0.5 left-0.5 w-1 h-1 bg-[#FFF3B0]" />
          <span aria-hidden="true" className="absolute top-0.5 right-0.5 w-1 h-1 bg-[#FFF3B0]" />
          <span aria-hidden="true" className="absolute bottom-0.5 left-0.5 w-1 h-1 bg-[#FFC83D]" />
          <span aria-hidden="true" className="absolute bottom-0.5 right-0.5 w-1 h-1 bg-[#FFC83D]" />
        </>
      )}
      <img
        src={BRAND_LOGO_SRC}
        alt=""
        aria-hidden="true"
        width={compact ? 24 : 28}
        height={compact ? 24 : 28}
        className={`${
          compact ? 'w-4.5 h-4.5 sm:w-5.5 sm:h-5.5' : 'w-5 h-5 sm:w-6.5 sm:h-6.5'
        } rounded-[2px] object-contain bg-[#0B1633] p-0.5 shrink-0 border border-[#FFC83D] shadow-[inset_1px_1px_0_rgba(255,238,170,0.45),inset_-1px_-1px_0_rgba(4,8,22,0.85)]`}
        loading="eager"
        decoding="async"
      />
      <span
        data-testid="game-site-domain"
        className={`${
          compact ? 'text-[11px] sm:text-[13px]' : 'text-[12px] sm:text-[15px]'
        } font-mono font-black tracking-normal sm:tracking-wider leading-none whitespace-nowrap shrink-0 text-[#FFFFFF] [text-shadow:0_1px_0_#040816]`}
      >
        {SITE_DOMAIN}
      </span>
      {cleanLivePix && (
        <>
          <span
            aria-hidden="true"
            className={`${compact ? 'h-3.5 sm:h-4' : 'h-4 sm:h-4.5'} w-[2px] shrink-0 ${
              isDark ? 'bg-[#FFC83D]/70' : 'bg-slate-900/20'
            }`}
          />
          <span
            data-testid="game-livepix-address"
            className={`${
              compact
                ? 'text-[11px] sm:text-xs max-w-[96px] sm:max-w-[155px]'
                : 'text-xs sm:text-sm max-w-[120px] sm:max-w-[380px]'
            } min-w-0 font-mono font-black tracking-tight leading-none whitespace-nowrap truncate ${
              isDark ? 'text-[#2DE08A] [text-shadow:0_1px_0_#040816]' : 'text-emerald-700'
            }`}
          >
            {cleanLivePix}
          </span>
        </>
      )}
    </div>
  );
}

