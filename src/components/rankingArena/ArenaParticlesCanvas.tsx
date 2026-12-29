import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

const POOL_SIZE = 96;

export interface ArenaParticlesHandle {
  burst: (color: string, count?: number) => void;
}

interface ArenaParticlesCanvasProps {
  active: boolean;
}

export const ArenaParticlesCanvas = forwardRef<ArenaParticlesHandle, ArenaParticlesCanvasProps>(
  function ArenaParticlesCanvas({ active }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const poolRef = useRef<ParticleSlot[]>(
      Array.from({ length: POOL_SIZE }, () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        life: 0,
        maxLife: 1,
        color: '#FBBF24',
      })),
    );
    const cursorRef = useRef(0);
    const hasActiveRef = useRef(false);
    const activeRef = useRef(active);
    activeRef.current = active;
    const rafIdRef = useRef(0);
    const lastTsRef = useRef(0);

    const tickRef = useRef<(now: number) => void>(() => {});
    tickRef.current = (now: number) => {
      rafIdRef.current = 0;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (!activeRef.current || !hasActiveRef.current) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        hasActiveRef.current = false;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTsRef.current) / 1000));
      lastTsRef.current = now;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let anyLeft = false;
      const pool = poolRef.current;
      for (let i = 0; i < POOL_SIZE; i += 1) {
        const p = pool[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }
        anyLeft = true;
        p.vy += 320 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size * 0.65);
      }
      ctx.globalAlpha = 1;
      hasActiveRef.current = anyLeft;

      if (anyLeft && activeRef.current) {
        rafIdRef.current = window.requestAnimationFrame((ts) => tickRef.current(ts));
      }
    };

    useImperativeHandle(
      ref,
      () => ({
        burst: (color: string, count = 28) => {
          if (!activeRef.current) return;
          if (
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
          ) {
            return;
          }
          const canvas = canvasRef.current;
          const width = canvas?.width || 960;
          const height = canvas?.height || 540;
          const pool = poolRef.current;
          const safeCount = Math.min(POOL_SIZE, Math.max(6, count));

          for (let i = 0; i < safeCount; i += 1) {
            const slot = pool[cursorRef.current];
            cursorRef.current = (cursorRef.current + 1) % POOL_SIZE;
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.1;
            const speed = 130 + Math.random() * 260;
            slot.active = true;
            slot.x = width * (0.2 + Math.random() * 0.6);
            slot.y = height * (0.22 + Math.random() * 0.3);
            slot.vx = Math.cos(angle) * speed;
            slot.vy = Math.sin(angle) * speed;
            slot.size = 3 + Math.random() * 5;
            slot.maxLife = 0.8 + Math.random() * 0.7;
            slot.life = slot.maxLife;
            slot.color = color;
          }
          hasActiveRef.current = true;

          if (rafIdRef.current === 0) {
            lastTsRef.current = performance.now();
            rafIdRef.current = window.requestAnimationFrame((ts) => tickRef.current(ts));
          }
        },
      }),
      [],
    );

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const resize = () => {
        const parent = canvas.parentElement;
        if (!parent) return;
        const w = Math.max(160, Math.round(parent.clientWidth));
        const h = Math.max(160, Math.round(parent.clientHeight));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
      };
      resize();
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
      if (ro && canvas.parentElement) {
        ro.observe(canvas.parentElement);
      }

      return () => {
        if (rafIdRef.current !== 0) {
          window.cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = 0;
        }
        ro?.disconnect();
      };
    }, []);

    useEffect(() => {
      if (!active) {
        if (rafIdRef.current !== 0) {
          window.cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = 0;
        }
        hasActiveRef.current = false;
        const pool = poolRef.current;
        for (let i = 0; i < POOL_SIZE; i += 1) {
          pool[i].active = false;
        }
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
    }, [active]);

    return (
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 w-full h-full"
      />
    );
  },
);
