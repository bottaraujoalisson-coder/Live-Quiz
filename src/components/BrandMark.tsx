export const BRAND_LOGO_SRC = '/assets/aistudio/Logo_neon_LEVELUP_com_selo_LIVE_8fae6447.png';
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
    <span className={`inline-flex items-center gap-2.5 min-w-0 shrink-0 ${className}`}>
      <span
        className={`${styles.box} bg-[#0d111a] overflow-hidden shrink-0 flex items-center justify-center ring-1 ${
          isDark ? 'ring-white/15 shadow-md' : 'ring-slate-900/10 shadow-sm'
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
          className={`${styles.title} font-black tracking-tight flex items-center gap-1.5 whitespace-nowrap ${
            compactTextOnMobile ? 'text-sm sm:text-base' : ''
          }`}
        >
          <span className={isDark ? 'text-white' : 'text-slate-950'}>
            Level{' '}
            <span className="bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-500 bg-clip-text text-transparent">
              Up
            </span>
          </span>
          <span
            className={`${styles.badge} inline-flex items-center gap-1 rounded-full bg-rose-600 text-white font-extrabold uppercase tracking-wider leading-none shadow-xs`}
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
}

export function GameFooterWatermark({
  tone = 'dark',
  testId = 'game-site-watermark',
  className = '',
  livePixAddress = null,
  compact = false,
}: GameFooterWatermarkProps) {
  const isDark = tone === 'dark';
  const cleanLivePix = typeof livePixAddress === 'string' ? livePixAddress.trim() : '';

  return (
    <div
      data-testid={testId}
      aria-label={
        cleanLivePix
          ? `Marca d'água: ${SITE_DOMAIN} e LivePix ${cleanLivePix}`
          : `Marca d'água: ${SITE_DOMAIN}`
      }
      className={`pointer-events-none select-none relative inline-flex items-center ${
        compact ? 'gap-2.5 px-4 py-1' : 'gap-3 px-5 py-1.5'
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
          compact ? 'w-5.5 h-5.5' : 'w-6.5 h-6.5'
        } rounded-[2px] object-contain bg-[#0B1633] p-0.5 shrink-0 border border-[#FFC83D] shadow-[inset_1px_1px_0_rgba(255,238,170,0.45),inset_-1px_-1px_0_rgba(4,8,22,0.85)]`}
        loading="eager"
        decoding="async"
      />
      <span
        data-testid="game-site-domain"
        className={`${
          compact ? 'text-[13px]' : 'text-[15px]'
        } font-mono font-black tracking-wider leading-none whitespace-nowrap text-[#FFFFFF] [text-shadow:0_1px_0_#040816]`}
      >
        {SITE_DOMAIN}
      </span>
      {cleanLivePix && (
        <>
          <span
            aria-hidden="true"
            className={`${compact ? 'h-4' : 'h-4.5'} w-[2px] shrink-0 ${
              isDark ? 'bg-[#FFC83D]/70' : 'bg-slate-900/20'
            }`}
          />
          <span
            data-testid="game-livepix-address"
            className={`${
              compact
                ? 'text-xs max-w-[155px]'
                : 'text-sm max-w-[260px] sm:max-w-[380px]'
            } font-mono font-black tracking-tight leading-none whitespace-nowrap truncate ${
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

