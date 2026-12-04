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
}

export function GameFooterWatermark({
  tone = 'dark',
  testId = 'game-site-watermark',
  className = '',
  livePixAddress = null,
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
      className={`pointer-events-none select-none inline-flex items-center gap-2 sm:gap-2.5 px-3 sm:px-3.5 py-1.5 rounded-full border max-w-full ${
        isDark
          ? 'bg-slate-950/90 border-white/30 text-white shadow-lg'
          : 'bg-white/92 border-slate-900/15 text-slate-900 shadow-xs'
      } ${className}`}
    >
      <img
        src={BRAND_LOGO_SRC}
        alt=""
        aria-hidden="true"
        width={24}
        height={24}
        className="w-5 h-5 sm:w-6 sm:h-6 rounded-md object-contain bg-[#0d111a] p-px shrink-0 ring-1 ring-white/20"
        loading="eager"
        decoding="async"
      />
      <span
        data-testid="game-site-domain"
        className="text-xs sm:text-sm font-black tracking-tight leading-none whitespace-nowrap"
      >
        {SITE_DOMAIN}
      </span>
      {cleanLivePix && (
        <>
          <span
            aria-hidden="true"
            className={`h-3.5 w-px shrink-0 ${isDark ? 'bg-white/25' : 'bg-slate-900/20'}`}
          />
          <span
            data-testid="game-livepix-address"
            className={`text-xs sm:text-sm font-extrabold tracking-tight leading-none whitespace-nowrap truncate max-w-[230px] sm:max-w-[360px] ${
              isDark ? 'text-emerald-300' : 'text-emerald-700'
            }`}
          >
            {cleanLivePix}
          </span>
        </>
      )}
    </div>
  );
}

