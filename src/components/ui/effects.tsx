import * as React from 'react';
import { cn } from '../../lib/utils';

/* ==========================================================================
   Aceternity UI / React Bits — Spotlight Interactive Surface Card
   Follows cursor with a subtle radial glow while maintaining a single
   1px hairline border elevation.
   ========================================================================== */

interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  spotlightColor?: string;
  as?: 'div' | 'section' | 'article';
}

export function SpotlightCard({
  children,
  className,
  spotlightColor = 'rgba(0, 216, 255, 0.12)',
  as: Component = 'div',
  ...props
}: SpotlightCardProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const glowRef = React.useRef<HTMLDivElement>(null);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !containerRef.current || !glowRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    glowRef.current.style.background = `radial-gradient(520px circle at ${x}px ${y}px, ${spotlightColor}, transparent 45%)`;
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !glowRef.current) return;
    glowRef.current.style.opacity = '1';
  };

  const handlePointerLeave = () => {
    if (!glowRef.current) return;
    glowRef.current.style.opacity = '0';
  };

  return (
    <Component
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className={cn(
        'relative overflow-clip rounded-2xl border border-white/10 bg-[#121726]/95 transition-colors duration-200',
        className,
      )}
      {...props}
    >
      <div
        ref={glowRef}
        aria-hidden="true"
        className="pointer-events-none hidden [@media(hover:hover)_and_(pointer:fine)]:block absolute -inset-px opacity-0 transition-opacity duration-300"
      />
      <div className="relative w-full min-w-0">{children}</div>
    </Component>
  );
}

/* ==========================================================================
   Magic UI / Aceternity UI — Subtle Architectural Grid Background
   ========================================================================== */

interface GridPatternBackgroundProps {
  className?: string;
}

export const GridPatternBackground = React.memo(function GridPatternBackground({
  className,
}: GridPatternBackgroundProps) {
  const patternId = React.useId();

  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]',
        className,
      )}
    >
      <svg className="h-full w-full stroke-white/[0.045]" aria-hidden="true">
        <defs>
          <pattern
            id={patternId}
            width="36"
            height="36"
            patternUnits="userSpaceOnUse"
            x="-1"
            y="-1"
          >
            <path d="M.5 36V.5H36" fill="none" strokeDasharray="0" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" strokeWidth="0" fill={`url(#${patternId})`} />
      </svg>
    </div>
  );
});

/* ==========================================================================
   Magic UI — Subtle Border Beam Accent (for Hero / Primary Containers)
   ========================================================================== */

export function SubtleTopBeam({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-[#00D8FF]/45 via-[#8B5CF6]/55 to-[#FF1E56]/50',
        className,
      )}
    />
  );
}

/* ==========================================================================
   Motion / React Bits — Fast Compositor Page & Tab Transition (<= 180ms)
   ========================================================================== */

interface FadeSlideInProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  keyId?: string;
}

export function FadeSlideIn({
  children,
  className,
  keyId,
}: FadeSlideInProps) {
  return (
    <div key={keyId} className={cn('ui-fade-up', className)}>
      {children}
    </div>
  );
}

/* ==========================================================================
   Magic UI / React Bits — Animated Gradient Headline Span
   ========================================================================== */

export function GradientText({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'bg-gradient-to-r from-[#00E5FF] via-[#8B5CF6] to-[#FF1E56] bg-clip-text text-transparent',
        className,
      )}
    >
      {children}
    </span>
  );
}
