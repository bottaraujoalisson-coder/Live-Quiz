import { memo, useEffect, useRef } from 'react';
import {
  setTowerCameraViewport,
  stepTower2DWorld,
  type StepTowerWorldCallbacks,
  type Tower2DWorldState,
} from '../../game/communityTower/physicsEngine';
import { renderCommunityTower2D } from '../../game/communityTower/renderer2d';
import { CommunityTowerSpriteBank } from '../../game/communityTower/sprites2d';

export interface CommunityTowerCanvas2DProps {
  worldRef: React.MutableRefObject<Tower2DWorldState>;
  isPaused: boolean;
  liveGateBlocked: boolean;
  isPortrait: boolean;
  buildSpeedMultiplier: number;
  callbacksRef: React.MutableRefObject<StepTowerWorldCallbacks>;
  onFrameTick?: () => void;
}

export const CommunityTowerCanvas2D = memo(function CommunityTowerCanvas2D({
  worldRef,
  isPaused,
  liveGateBlocked,
  isPortrait,
  buildSpeedMultiplier,
  callbacksRef,
  onFrameTick,
}: CommunityTowerCanvas2DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spriteBankRef = useRef<CommunityTowerSpriteBank | null>(null);

  const isPausedRef = useRef(isPaused);
  const liveGateBlockedRef = useRef(liveGateBlocked);
  const speedRef = useRef(buildSpeedMultiplier);
  const frameTickRef = useRef(onFrameTick);

  isPausedRef.current = isPaused;
  liveGateBlockedRef.current = liveGateBlocked;
  speedRef.current = buildSpeedMultiplier;
  frameTickRef.current = onFrameTick;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    if (!spriteBankRef.current) {
      spriteBankRef.current = new CommunityTowerSpriteBank();
    }
    const sprites = spriteBankRef.current;
    void sprites.loadAll();

    let logicalW = Math.max(200, container.clientWidth || 640);
    let logicalH = Math.max(120, container.clientHeight || 480);

    const syncCanvasSize = () => {
      const rect = container.getBoundingClientRect();
      logicalW = Math.max(200, Math.round(container.clientWidth || rect.width || 640));
      logicalH = Math.max(120, Math.round(container.clientHeight || rect.height || 480));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = Math.round(logicalW * dpr);
      const targetH = Math.round(logicalH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      setTowerCameraViewport(worldRef.current, logicalW, logicalH);
    };

    syncCanvasSize();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
    resizeObserver?.observe(container);
    window.addEventListener('resize', syncCanvasSize);

    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const world = worldRef.current;
      if (!isPausedRef.current && !liveGateBlockedRef.current) {
        stepTower2DWorld(world, dt, {
          ...callbacksRef.current,
          buildSpeedMultiplier: speedRef.current,
        });
      }

      renderCommunityTower2D(ctx, world, sprites, logicalW, logicalH);
      frameTickRef.current?.();
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
    };
  }, [worldRef, callbacksRef, isPortrait]);

  return (
    <div
      ref={containerRef}
      data-testid="ct-canvas-2d-wrapper"
      className="relative w-full h-full overflow-hidden bg-[#3D8FD6]"
    >
      <canvas
        ref={canvasRef}
        data-testid="ct-canvas-2d"
        className="block w-full h-full"
      />
    </div>
  );
});
