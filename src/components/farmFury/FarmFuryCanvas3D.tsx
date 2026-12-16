import { useCallback, useEffect, useRef, useState } from 'react';
import { getPlayerSpeedMultiplier, stepFarmFuryWorld } from '../../game/farmFury/engine';
import {
  FarmFuryScene3D,
  type SceneProjectionFrame,
} from '../../game/farmFury/scene3d/FarmFuryScene3D';
import type { FarmFuryWorldState, FarmWinner } from '../../game/farmFury/types';
import { VirtualFpsJoystick } from './VirtualFpsJoystick';

export interface FarmFuryCanvas3DProps {
  worldRef: { current: FarmFuryWorldState };
  captureMode?: boolean;
  isPlaying: boolean;
  recenterNonce?: number;
  pointerLockNonce?: number;
  onHudTick: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onBasketCollected?: (collectedCount: number, winnerTriggered: FarmWinner | null) => void;
  onPlayerFootstep?: () => void;
}

function getInitials(name: string): string {
  const clean = name.replace(/^@+/, '').trim();
  if (!clean) return '??';
  return clean.slice(0, 2).toUpperCase();
}

function sanitizeSafeImageSrc(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|svg\+xml)[;,]/i.test(trimmed)) {
    if (/script|onload|onerror/i.test(trimmed)) return null;
    return trimmed;
  }
  return null;
}

export function FarmFuryCanvas3D({
  worldRef,
  captureMode = false,
  isPlaying,
  recenterNonce = 0,
  pointerLockNonce = 0,
  onHudTick,
  onPointerLockChange,
  onBasketCollected,
  onPlayerFootstep,
}: FarmFuryCanvas3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FarmFuryScene3D | null>(null);
  const flashOverlayRef = useRef<HTMLDivElement | null>(null);
  const speedAuraRef = useRef<HTMLDivElement | null>(null);

  const onHudTickRef = useRef(onHudTick);
  const onPointerLockChangeRef = useRef(onPointerLockChange);
  const onBasketCollectedRef = useRef(onBasketCollected);
  const onPlayerFootstepRef = useRef(onPlayerFootstep);

  onHudTickRef.current = onHudTick;
  onPointerLockChangeRef.current = onPointerLockChange;
  onBasketCollectedRef.current = onBasketCollected;
  onPlayerFootstepRef.current = onPlayerFootstep;

  const [webglError, setWebglError] = useState(false);
  const [projection, setProjection] = useState<SceneProjectionFrame>({
    chickenDonors: [],
    farmerDonors: [],
    callouts: [],
  });

  useEffect(() => {
    if (recenterNonce > 0) {
      sceneRef.current?.recenterCamera();
    }
  }, [recenterNonce]);

  useEffect(() => {
    if (pointerLockNonce > 0) {
      const scene = sceneRef.current;
      if (!scene) return;
      if (scene.isPointerLocked()) {
        scene.exitPointerLock();
      } else {
        scene.requestPointerLock();
      }
    }
  }, [pointerLockNonce]);

  const handleJoystickMove = useCallback((x: number, y: number) => {
    sceneRef.current?.setVirtualJoystick(x, y);
  }, []);

  // Mount WebGLRenderer & 3D enclosed barn scene exactly ONCE
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let scene3d: FarmFuryScene3D;
    try {
      scene3d = new FarmFuryScene3D({
        container,
        worldRef,
        onBasketCollected: (count, winner) => onBasketCollectedRef.current?.(count, winner),
        onPlayerFootstep: () => onPlayerFootstepRef.current?.(),
        onPointerLockChange: (locked) => onPointerLockChangeRef.current?.(locked),
        onWebglContextLost: () => setWebglError(true),
      });
    } catch {
      setWebglError(true);
      return;
    }

    sceneRef.current = scene3d;
    const renderer = scene3d.getRenderer();
    const isSoftwareGl = scene3d.isSoftwareGl;

    let disposed = false;
    let rafId = 0;
    let timeoutId = 0;
    let lastTs = performance.now();
    let lastHudSyncMs = 0;
    let lastProjSyncMs = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            timeoutId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            timeoutId = window.setTimeout(cb, 80);
          }
        };
        timeoutId = window.setTimeout(poll, 5);
      } else {
        timeoutId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;

      const nowPerf = performance.now();
      const rawDt = Math.max(0.001, (nowPerf - lastTs) / 1000);
      lastTs = nowPerf;
      const clampedDt = Math.min(rawDt, 0.05);
      const wallNow = Date.now();

      const world = worldRef.current;
      const prevEgg = world.eggCount;
      const prevPhase = world.phase;
      const prevCountdown = Math.ceil(world.victoryCountdownSec);
      const prevActiveChickens = world.coopChickens.filter((c) => c.behavior !== 'sheltered').length;
      const prevActiveFarmers = world.activeFarmers.length;
      const prevBasket = world.basketCollectedEggs;
      const prevSlowTenths = Math.ceil(world.slowEffectTimerSec * 10);
      const prevBoostTenths = Math.ceil(world.speedBoostTimerSec * 10);

      stepFarmFuryWorld(world, rawDt, wallNow);
      const projFrame = scene3d.renderFrame(clampedDt);

      const activeChickens = world.coopChickens.filter((c) => c.behavior !== 'sheltered').length;
      const speedMult = getPlayerSpeedMultiplier(world);

      // Expose lightweight testable DOM telemetry on the isolated mount div (zero React re-renders)
      container.dataset.visibleEggs = String(scene3d.getVisibleFloorEggCount());
      container.dataset.activeChickens = String(activeChickens);
      container.dataset.activeFarmers = String(world.activeFarmers.length);
      container.dataset.basketCollected = String(world.basketCollectedEggs);
      container.dataset.playerPos = `${world.player.x.toFixed(2)},${world.player.z.toFixed(2)}`;
      container.dataset.speedMult = speedMult.toFixed(2);
      container.dataset.slowTimer = world.slowEffectTimerSec.toFixed(2);
      container.dataset.boostTimer = world.speedBoostTimerSec.toFixed(2);

      if (flashOverlayRef.current) {
        if (world.screenFlashAlpha > 0.01) {
          flashOverlayRef.current.style.opacity = String(world.screenFlashAlpha);
          flashOverlayRef.current.style.backgroundColor = world.screenFlashColor;
        } else {
          flashOverlayRef.current.style.opacity = '0';
        }
      }

      if (speedAuraRef.current) {
        if (world.speedBoostTimerSec > 0) {
          speedAuraRef.current.style.opacity = '1';
          speedAuraRef.current.style.boxShadow = 'inset 0 0 64px rgba(45, 224, 138, 0.34)';
        } else if (world.slowEffectTimerSec > 0) {
          speedAuraRef.current.style.opacity = '1';
          speedAuraRef.current.style.boxShadow = 'inset 0 0 68px rgba(56, 182, 255, 0.36)';
        } else {
          speedAuraRef.current.style.opacity = '0';
        }
      }

      // Throttle projected 3D donor markers & callouts to <= 12Hz
      if (nowPerf - lastProjSyncMs >= 85) {
        lastProjSyncMs = nowPerf;
        setProjection((prev) => {
          if (
            prev.chickenDonors.length === 0 &&
            projFrame.chickenDonors.length === 0 &&
            prev.farmerDonors.length === 0 &&
            projFrame.farmerDonors.length === 0 &&
            prev.callouts.length === 0 &&
            projFrame.callouts.length === 0
          ) {
            return prev;
          }
          return projFrame;
        });
      }

      // Throttle HUD snapshots to ~8Hz or immediately on discrete transitions
      const discreteChanged =
        world.eggCount !== prevEgg ||
        world.phase !== prevPhase ||
        Math.ceil(world.victoryCountdownSec) !== prevCountdown ||
        activeChickens !== prevActiveChickens ||
        world.activeFarmers.length !== prevActiveFarmers ||
        world.basketCollectedEggs !== prevBasket ||
        Math.ceil(world.slowEffectTimerSec * 10) !== prevSlowTenths ||
        Math.ceil(world.speedBoostTimerSec * 10) !== prevBoostTenths;

      if (discreteChanged || nowPerf - lastHudSyncMs >= 130) {
        lastHudSyncMs = nowPerf;
        onHudTickRef.current();
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      scene3d.dispose();
      sceneRef.current = null;
    };
  }, [worldRef]);

  if (webglError) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-b from-[#3B2415] via-[#26160C] to-[#170D07] p-6 text-center text-white">
        <p className="font-display text-lg font-black">WebGL 3D indisponível</p>
        <p className="text-xs text-white/85 mt-1">
          Ative a aceleração gráfica do navegador para renderizar a granja 3D.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated WebGL mount container — never re-rendered by HUD state changes */}
      <div
        ref={mountRef}
        data-testid="farm-webgl-mount"
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none"
      />

      {/* Lightweight impact screen flash overlay */}
      <div
        ref={flashOverlayRef}
        className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-75"
      />

      {/* Zero-blur speed modifier radial edge aura (blue for -50% slow, emerald for +50% boost) */}
      <div
        ref={speedAuraRef}
        className="pointer-events-none absolute inset-0 z-10 opacity-0 transition-opacity duration-200"
      />

      {/* 3D-to-2D Projected Dynamic Donor Avatars (Villain Chickens + Simultaneous Hero Farmers) & Callouts */}
      <div className="pointer-events-none absolute inset-0 z-15 overflow-hidden select-none">
        {projection.chickenDonors.map((marker) => {
          if (!marker.visible) return null;
          const d = marker.donor;
          const safeAvatarSrc = sanitizeSafeImageSrc(d.avatarUrl);
          return (
            <div
              key={`chicken-donor-${marker.chickenId}`}
              data-testid="farm-3d-villain-donor"
              style={{
                transform: `translate3d(${marker.screenX}px, ${marker.screenY}px, 0) translate(-50%, -100%)`,
              }}
              className="absolute left-0 top-0 flex flex-col items-center gap-1"
            >
              <div className="relative flex items-center gap-1.5 rounded-full border-2 border-rose-400 bg-[#2B0C12]/95 pl-1 pr-2.5 py-0.5 shadow-[0_6px_14px_rgba(0,0,0,0.6)]">
                {safeAvatarSrc ? (
                  <img
                    src={safeAvatarSrc}
                    alt={d.username}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border-2 border-amber-300 shrink-0"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-rose-600 border-2 border-amber-300 flex items-center justify-center text-[11px] font-black text-white shrink-0">
                    {getInitials(d.username)}
                  </span>
                )}
                <div className="min-w-0 leading-tight">
                  <p className="text-[11px] font-black text-white truncate max-w-[116px]">
                    @{d.username}
                  </p>
                  <p className="text-[9px] font-black uppercase text-amber-300 truncate max-w-[116px]">
                    {d.giftName}
                    {d.comboMultiplier > 1 ? ` · x${d.comboMultiplier}` : ''}
                  </p>
                </div>
              </div>
            </div>
          );
        })}

        {projection.farmerDonors.map((marker) => {
          if (!marker.visible) return null;
          const d = marker.donor;
          const safeAvatarSrc = sanitizeSafeImageSrc(d.avatarUrl);
          return (
            <div
              key={`farmer-donor-${marker.farmerId}`}
              data-testid="farm-3d-hero-farmer-donor"
              style={{
                transform: `translate3d(${marker.screenX}px, ${marker.screenY}px, 0) translate(-50%, -100%)`,
              }}
              className="absolute left-0 top-0 flex flex-col items-center gap-1"
            >
              <div className="relative flex items-center gap-1.5 rounded-full border-2 border-emerald-300 bg-[#052E21]/95 pl-1 pr-2.5 py-0.5 shadow-[0_6px_14px_rgba(0,0,0,0.62)]">
                {safeAvatarSrc ? (
                  <img
                    src={safeAvatarSrc}
                    alt={d.username}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border-2 border-amber-300 shrink-0"
                  />
                ) : (
                  <span className="w-8 h-8 rounded-full bg-emerald-600 border-2 border-amber-300 flex items-center justify-center text-[11px] font-black text-white shrink-0">
                    {getInitials(d.username)}
                  </span>
                )}
                <div className="min-w-0 leading-tight">
                  <p className="text-[11px] font-black text-white truncate max-w-[118px]">
                    @{d.username}
                  </p>
                  <p className="text-[9px] font-black uppercase text-emerald-200 truncate max-w-[118px]">
                    {d.giftName} · -{d.eggsDelta.toLocaleString('pt-BR')}
                    {d.comboMultiplier > 1 ? ` · x${d.comboMultiplier}` : ''}
                  </p>
                </div>
              </div>
            </div>
          );
        })}

        {projection.callouts.map((c) => {
          const stageH = mountRef.current?.clientHeight ?? 0;
          const clampedY =
            stageH > 0
              ? Math.max(stageH * 0.52, Math.min(stageH * 0.86, c.screenY))
              : c.screenY;
          return (
            <div
              key={`callout-${c.id}`}
              style={{
                transform: `translate3d(${c.screenX}px, ${clampedY}px, 0) translate(-50%, -50%)`,
                opacity: Math.min(1, c.alpha * 1.4),
              }}
              className="absolute left-0 top-0 text-center whitespace-nowrap flex flex-col items-center gap-0.5"
            >
              <p
                style={{ color: c.color }}
                className="font-display text-xl font-black tracking-tight [text-shadow:0_2px_0_#140803,0_0_8px_rgba(20,8,3,0.95)]"
              >
                {c.text}
              </p>
              {c.subtext && (
                <p className="px-2 py-0.5 rounded-[4px] bg-[#1B0D06]/90 border border-[#C58C52]/65 text-[10px] font-black uppercase tracking-wider text-[#FFF8E7] [text-shadow:0_1px_2px_#000]">
                  {c.subtext}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Virtual Wooden Wheel Joystick (~20% W × 11% H on 9:16, bottom-left of 50% gameplay area) */}
      {!captureMode && isPlaying && (
        <div className="pointer-events-none absolute left-[3%] bottom-[7.5%] w-[20%] aspect-square z-25">
          <VirtualFpsJoystick onMove={handleJoystickMove} />
        </div>
      )}
    </div>
  );
}
