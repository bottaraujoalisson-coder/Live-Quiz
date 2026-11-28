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
  spotlightColor = 'rgba(225, 29, 72, 0.065)',
  as: Component = 'div',
  ...props
}: SpotlightCardProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [position, setPosition] = React.useState({ x: 0, y: 0 });
  const [opacity, setOpacity] = React.useState(0);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    setPosition({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  return (
    <Component
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setOpacity(1)}
      onMouseLeave={() => setOpacity(0)}
      className={cn(
        'relative overflow-hidden rounded-xl border border-slate-200/90 bg-white transition-colors duration-200',
        className,
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-px transition-opacity duration-300"
        style={{
          opacity,
          background: `radial-gradient(520px circle at ${position.x}px ${position.y}px, ${spotlightColor}, transparent 45%)`,
        }}
      />
      <div className="relative">{children}</div>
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
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)]',
        className,
      )}
    >
      <svg className="h-full w-full stroke-slate-200/75" aria-hidden="true">
        <defs>
          <pattern
            id="linear-grid-pattern"
            width="36"
            height="36"
            patternUnits="userSpaceOnUse"
            x="-1"
            y="-1"
          >
            <path d="M.5 36V.5H36" fill="none" strokeDasharray="0" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" strokeWidth="0" fill="url(#linear-grid-pattern)" />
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
        'pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-rose-500/50 to-transparent',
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
    <div key={keyId} className={className}>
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
        'bg-gradient-to-r from-slate-950 via-rose-600 to-slate-900 bg-clip-text text-transparent',
        className,
      )}
    >
      {children}
    </span>
  );
}
