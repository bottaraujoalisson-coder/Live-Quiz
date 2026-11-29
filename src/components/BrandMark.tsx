export const BRAND_LOGO_SRC = '/assets/aistudio/677651081_1795917674155991_42aedbd6.png';
export const BRAND_NAME = 'Level Up Live';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  subtitle?: string;
  tone?: 'light' | 'dark';
  compactTextOnMobile?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandMarkProps['size']>, { box: string; title: string; badge: string }> = {
  sm: {
    box: 'w-8 h-8 rounded-lg',
    title: 'text-sm',
    badge: 'text-[9px] px-1.5 py-0.5',
  },
  md: {
    box: 'w-9 h-9 sm:w-10 sm:h-10 rounded-xl',
    title: 'text-base sm:text-lg',
    badge: 'text-[10px] px-1.5 py-0.5',
  },
  lg: {
    box: 'w-11 h-11 rounded-xl',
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
          alt={BRAND_NAME}
          className="w-full h-full object-cover"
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
