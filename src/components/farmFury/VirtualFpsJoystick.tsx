import { useCallback, useRef, useState } from 'react';

export interface VirtualFpsJoystickProps {
  onMove: (x: number, y: number) => void;
}

/**
 * Handcrafted rustic wooden wagon-wheel / helm directional joystick for free first-person
 * movement in the unobstructed bottom-left of the 50% gameplay area.
 * Features carved timber rim, radial wooden spokes, metallic rivets, directional arrows,
 * and a gleaming beveled golden center knob. Zero backdrop-filter.
 */
export function VirtualFpsJoystick({ onMove }: VirtualFpsJoystickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const [isActive, setIsActive] = useState(false);

  const applyKnobTransform = useCallback((x: number, y: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
  }, []);

  const updateFromClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = baseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const maxRadius = Math.max(16, Math.min(rect.width, rect.height) * 0.3);
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }
      applyKnobTransform(dx, dy);

      // Instant PC-WASD speed parity on mobile:
      // Small 8% deadzone, then reaches full 100% speed (magnitude = 1.0) at just 25% deflection!
      const normDist = Math.min(1, dist / maxRadius);
      const deadzone = 0.08;
      if (normDist <= deadzone || dist <= 0) {
        onMove(0, 0);
        return;
      }
      const rescaled = (normDist - deadzone) / (1 - deadzone);
      const fullSpeedMagnitude = Math.min(1, rescaled / 0.25);
      const dirX = dx / dist;
      const dirY = dy / dist;
      onMove(dirX * fullSpeedMagnitude, dirY * fullSpeedMagnitude);
    },
    [applyKnobTransform, onMove],
  );

  const releaseStick = useCallback(() => {
    activePointerIdRef.current = null;
    setIsActive(false);
    applyKnobTransform(0, 0);
    onMove(0, 0);
  }, [applyKnobTransform, onMove]);

  return (
    <div
      ref={baseRef}
      data-testid="farm-virtual-joystick"
      role="group"
      aria-label="Joystick direcional de roda de madeira"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (activePointerIdRef.current !== null) return;
        activePointerIdRef.current = e.pointerId;
        setIsActive(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore in synthetic pointer events
        }
        try {
          if (e.pointerType === 'touch' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate(8);
          }
        } catch {
          // Ignore when vibration is unavailable
        }
        updateFromClientPoint(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClientPoint(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        releaseStick();
      }}
      onPointerCancel={(e) => {
        if (activePointerIdRef.current !== e.pointerId) return;
        e.stopPropagation();
        releaseStick();
      }}
      className="pointer-events-auto relative w-full h-full rounded-full flex items-center justify-center touch-none select-none cursor-pointer drop-shadow-[0_6px_14px_rgba(12,5,2,0.78)]"
    >
      {/* Carved wooden wagon-wheel / ship's helm SVG base */}
      <svg
        viewBox="0 0 100 100"
        fill="none"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 w-full h-full"
      >
        <defs>
          <radialGradient id="farmWheelWell" cx="50%" cy="45%" r="52%">
            <stop offset="0%" stopColor="#2B150A" stopOpacity="0.88" />
            <stop offset="72%" stopColor="#1B0C05" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#120703" stopOpacity="0.96" />
          </radialGradient>
          <linearGradient id="farmWoodRim" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#9B6135" />
            <stop offset="48%" stopColor="#6B3C1E" />
            <stop offset="100%" stopColor="#3F200E" />
          </linearGradient>
        </defs>

        {/* Outer helm wooden handle nubs at 8 compass points */}
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
          <g key={deg} transform={`rotate(${deg} 50 50)`}>
            <rect
              x="46.5"
              y="1.5"
              width="7"
              height="9"
              rx="2.5"
              fill="#6E3F21"
              stroke="#291306"
              strokeWidth="1.2"
            />
            <rect x="48" y="2.5" width="2" height="5" rx="1" fill="#C48B56" opacity="0.55" />
          </g>
        ))}

        {/* Recessed dark wood well */}
        <circle cx="50" cy="50" r="39" fill="url(#farmWheelWell)" />

        {/* 8 radial wooden spokes */}
        {[0, 45, 90, 135].map((deg) => (
          <g key={`spoke-${deg}`} transform={`rotate(${deg} 50 50)`}>
            <rect x="47.5" y="13" width="5" height="74" fill="#5D3319" opacity="0.85" />
            <rect x="48.5" y="13" width="1.4" height="74" fill="#B57C46" opacity="0.35" />
          </g>
        ))}

        {/* Carved wooden outer ring */}
        <circle
          cx="50"
          cy="50"
          r="40"
          stroke="url(#farmWoodRim)"
          strokeWidth="9.5"
        />
        {/* Outer bevel + dark outline */}
        <circle cx="50" cy="50" r="44.7" stroke="#241106" strokeWidth="1.6" />
        <circle cx="50" cy="50" r="35.3" stroke="#241106" strokeWidth="1.5" />
        <circle cx="50" cy="50" r="42.5" stroke="#E0A96D" strokeWidth="0.9" opacity="0.45" />

        {/* Brass/iron rivets around diagonal rim */}
        {[45, 135, 225, 315].map((deg) => (
          <g key={`rivet-${deg}`} transform={`rotate(${deg} 50 50)`}>
            <circle cx="50" cy="10" r="2.1" fill="#D4A359" stroke="#241106" strokeWidth="0.9" />
            <circle cx="49.4" cy="9.4" r="0.7" fill="#FEF08A" />
          </g>
        ))}

        {/* Directional carved golden arrows (N/S/W/E) */}
        <path d="M50 7.2L53.8 12.6H46.2L50 7.2Z" fill="#FEF08A" stroke="#3B1D0B" strokeWidth="0.8" />
        <path d="M50 92.8L53.8 87.4H46.2L50 92.8Z" fill="#FEF08A" stroke="#3B1D0B" strokeWidth="0.8" />
        <path d="M7.2 50L12.6 46.2V53.8L7.2 50Z" fill="#FEF08A" stroke="#3B1D0B" strokeWidth="0.8" />
        <path d="M92.8 50L87.4 46.2V53.8L92.8 50Z" fill="#FEF08A" stroke="#3B1D0B" strokeWidth="0.8" />
      </svg>

      {/* Movable gleaming golden center knob (direct GPU transform — zero React re-renders during drag) */}
      <div
        ref={knobRef}
        style={{
          transform: 'translate3d(0px, 0px, 0)',
          willChange: 'transform',
        }}
        className={`pointer-events-none relative w-[40%] h-[40%] rounded-full border-2 transition-colors ${
          isActive
            ? 'border-[#FEF9C3] bg-[radial-gradient(circle_at_35%_30%,#FEF9C3_0%,#FACC15_45%,#B45309_100%)] shadow-[0_0_14px_rgba(250,204,21,0.75),inset_0_2px_2px_rgba(255,255,255,0.7)]'
            : 'border-[#FDE047] bg-[radial-gradient(circle_at_35%_30%,#FEF08A_0%,#EAB308_50%,#92400E_100%)] shadow-[0_4px_10px_rgba(12,5,2,0.8),inset_0_2px_2px_rgba(255,255,255,0.65)]'
        }`}
      >
        <span
          aria-hidden="true"
          className="absolute inset-[14%] rounded-full border border-[#78350F]/60 bg-[radial-gradient(circle_at_40%_35%,rgba(255,255,255,0.45)_0%,transparent_70%)]"
        />
      </div>
    </div>
  );
}
