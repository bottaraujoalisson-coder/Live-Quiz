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

    useImperativeHandle(
      ref,
      () => ({
        burst: (color: string, count = 28) => {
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
        const w = Math.max(320, Math.round(parent.clientWidth));
        const h = Math.max(240, Math.round(parent.clientHeight));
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

      if (!active) {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
        return () => ro?.disconnect();
      }

      let rafId = 0;
      let lastTs = performance.now();

      const tick = (now: number) => {
        const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
        lastTs = now;

        const ctx = canvas.getContext('2d');
        if (ctx && hasActiveRef.current) {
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
        }
        rafId = window.requestAnimationFrame(tick);
      };

      rafId = window.requestAnimationFrame(tick);
      return () => {
        window.cancelAnimationFrame(rafId);
        ro?.disconnect();
      };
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
