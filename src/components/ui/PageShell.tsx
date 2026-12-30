import type { ReactNode } from 'react';
import { BookOpen } from 'lucide-react';
import { cn } from '../../lib/utils';

export type StatusPillTone = 'live' | 'connecting' | 'info' | 'warning' | 'danger' | 'neutral';

const STATUS_PILL_STYLES: Record<StatusPillTone, { box: string; dot: string }> = {
  live: {
    box: 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300',
    dot: 'bg-emerald-400',
  },
  connecting: {
    box: 'border-amber-400/35 bg-amber-500/10 text-amber-300',
    dot: 'bg-amber-400 animate-pulse',
  },
  info: {
    box: 'border-[#00D8FF]/30 bg-[#00D8FF]/10 text-[#7CEBFF]',
    dot: 'bg-[#00D8FF]',
  },
  warning: {
    box: 'border-amber-400/35 bg-amber-500/10 text-amber-300',
    dot: 'bg-amber-400',
  },
  danger: {
    box: 'border-[#FF1E56]/40 bg-[#FF1E56]/12 text-rose-200',
    dot: 'bg-[#FF1E56]',
  },
  neutral: {
    box: 'border-white/12 bg-white/[0.04] text-slate-300',
    dot: 'bg-slate-400',
  },
};

export interface StatusPillProps {
  tone?: StatusPillTone;
  showDot?: boolean;
  children: ReactNode;
  className?: string;
  testId?: string;
}

export function StatusPill({
  tone = 'neutral',
  showDot = false,
  children,
  className,
  testId,
}: StatusPillProps) {
  const style = STATUS_PILL_STYLES[tone];
  return (
    <span
      data-testid={testId}
      className={cn(
        'inline-flex items-center gap-1.5 max-w-full rounded-full border px-2.5 py-1 text-[11px] font-bold tracking-wide whitespace-nowrap overflow-hidden',
        style.box,
        className,
      )}
    >
      {showDot && <span aria-hidden="true" className={cn('w-1.5 h-1.5 rounded-full shrink-0', style.dot)} />}
      <span className="inline-flex items-center gap-1 min-w-0 truncate">{children}</span>
    </span>
  );
}

export interface StudioPageHeaderProps {
  eyebrow: string;
  title: string;
  description?: string;
  statusBadge?: ReactNode;
  actions?: ReactNode;
  onOpenTutorial?: () => void;
  tutorialLabel?: string;
  className?: string;
  testId?: string;
}

export function StudioPageHeader({
  eyebrow,
  title,
  description,
  statusBadge,
  actions,
  onOpenTutorial,
  tutorialLabel = 'Como usar',
  className,
  testId,
}: StudioPageHeaderProps) {
  return (
    <header
      data-testid={testId}
      className={cn(
        'flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-white/10 pb-4 sm:pb-5',
        className,
      )}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
            {eyebrow}
          </p>
          {statusBadge}
        </div>
        <h1 className="font-display text-xl sm:text-3xl font-black tracking-tight text-white leading-tight">
          {title}
        </h1>
        {description && (
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-2xl">
            {description}
          </p>
        )}
      </div>

      {(onOpenTutorial || actions) && (
        <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto sm:shrink-0">
          {onOpenTutorial && (
            <button
              type="button"
              onClick={onOpenTutorial}
              data-testid="page-header-tutorial-btn"
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[38px] px-3.5 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-xs font-bold text-[#7CEBFF] transition-all cursor-pointer touch-manipulation active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF] whitespace-nowrap"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{tutorialLabel}</span>
            </button>
          )}
          {actions}
        </div>
      )}
    </header>
  );
}

export interface SurfaceCardProps {
  title?: string;
  description?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  testId?: string;
}

export function SurfaceCard({
  title,
  description,
  icon,
  badge,
  actions,
  children,
  className,
  bodyClassName,
  testId,
}: SurfaceCardProps) {
  const hasHeader = Boolean(title || description || icon || badge || actions);
  return (
    <section
      data-testid={testId}
      className={cn(
        'rounded-2xl border border-white/10 bg-[#121726] shadow-lg shadow-black/25 overflow-hidden',
        className,
      )}
    >
      {hasHeader && (
        <div className="px-4 sm:px-6 py-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {icon && (
              <div className="w-9 h-9 rounded-xl border border-[#00D8FF]/25 bg-[#00D8FF]/10 text-[#00D8FF] flex items-center justify-center shrink-0">
                {icon}
              </div>
            )}
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                {title && (
                  <h2 className="font-display text-base sm:text-lg font-bold tracking-tight text-white">
                    {title}
                  </h2>
                )}
                {badge}
              </div>
              {description && (
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{description}</p>
              )}
            </div>
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto sm:shrink-0">
              {actions}
            </div>
          )}
        </div>
      )}
      <div className={cn('p-4 sm:p-6', bodyClassName)}>{children}</div>
    </section>
  );
}

export function SurfaceWell({
  children,
  className,
  testId,
}: {
  children: ReactNode;
  className?: string;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={cn('rounded-xl border border-white/10 bg-[#090C15]/85 p-3.5 sm:p-4', className)}
    >
      {children}
    </div>
  );
}
