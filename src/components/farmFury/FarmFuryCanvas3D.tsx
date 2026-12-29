import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Compass, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { getPlayerSpeedMultiplier, stepFarmFuryWorld } from '../../game/farmFury/engine';
import {
  FarmFuryScene3D,
  type SceneProjectionFrame,
} from '../../game/farmFury/scene3d/FarmFuryScene3D';
import type { FarmCameraMode, FarmFuryWorldState, FarmWinner } from '../../game/farmFury/types';
import { VirtualFpsJoystick } from './VirtualFpsJoystick';

export interface FarmFuryCanvas3DProps {
  worldRef: { current: FarmFuryWorldState };
  captureMode?: boolean;
  isPlaying: boolean;
  cameraMode?: FarmCameraMode;
  muted?: boolean;
  recenterNonce?: number;
  pointerLockNonce?: number;
  onHudTick: () => void;
  onPointerLockChange?: (locked: boolean) => void;
  onBasketCollected?: (collectedCount: number, winnerTriggered: FarmWinner | null) => void;
  onPlayerFootstep?: () => void;
  onVictoryTriggered?: (winner: FarmWinner) => void;
  onToggleCameraMode?: () => void;
  onRecenterCamera?: () => void;
  onToggleMute?: () => void;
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

export const FarmFuryCanvas3D = memo(function FarmFuryCanvas3D({
  worldRef,
  captureMode = false,
  isPlaying,
  cameraMode = 'free',
  muted = false,
  recenterNonce = 0,
  pointerLockNonce = 0,
  onHudTick,
  onPointerLockChange,
  onBasketCollected,
  onPlayerFootstep,
  onVictoryTriggered,
  onToggleCameraMode,
  onRecenterCamera,
  onToggleMute,
}: FarmFuryCanvas3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<FarmFuryScene3D | null>(null);
  const flashOverlayRef = useRef<HTMLDivElement | null>(null);
  const speedAuraRef = useRef<HTMLDivElement | null>(null);

  const onHudTickRef = useRef(onHudTick);
  const onPointerLockChangeRef = useRef(onPointerLockChange);
  const onBasketCollectedRef = useRef(onBasketCollected);
  const onPlayerFootstepRef = useRef(onPlayerFootstep);
  const onVictoryTriggeredRef = useRef(onVictoryTriggered);

  onHudTickRef.current = onHudTick;
  onPointerLockChangeRef.current = onPointerLockChange;
  onBasketCollectedRef.current = onBasketCollected;
  onPlayerFootstepRef.current = onPlayerFootstep;
  onVictoryTriggeredRef.current = onVictoryTriggered;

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
        captureMode,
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
    let didInitialDatasetSync = false;
    let lastSyncedEggCount = worldRef.current.eggCount;
    let lastSyncedBasketCount = worldRef.current.basketCollectedEggs;
    let lastSyncedPlayerPos = `${worldRef.current.player.x.toFixed(2)},${worldRef.current.player.z.toFixed(2)}`;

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
      // Real wall-clock movement dt (capped at 0.25s and sub-stepped safely in <= 0.04s chunks)
      // so phones and lower-FPS GPUs ALWAYS walk at the exact same meters/second as a 60fps PC!
      const movementDt = Math.min(rawDt, 0.25);
      const wallNow = Date.now();

      const world = worldRef.current;
      const prevEgg = world.eggCount;
      const prevPhase = world.phase;
      const prevCountdown = Math.ceil(world.victoryCountdownSec);
      const prevHeroCountdown = Math.ceil(world.heroVictoryCountdownSec);
      const prevActiveChickens = world.coopChickens.filter((c) => c.behavior !== 'sheltered').length;
      const prevActiveFarmers = world.activeFarmers.length;
      const prevSlowTenths = Math.ceil(world.slowEffectTimerSec * 10);
      const prevBoostTenths = Math.ceil(world.speedBoostTimerSec * 10);

      stepFarmFuryWorld(world, rawDt, wallNow);
      if (prevPhase !== 'victory' && world.phase === 'victory' && world.winner) {
        onVictoryTriggeredRef.current?.(world.winner);
      }
      const shouldProject = nowPerf - lastProjSyncMs >= 85;
      const projFrame = scene3d.renderFrame(clampedDt, movementDt, shouldProject);

      const activeChickens = world.coopChickens.filter((c) => c.behavior !== 'sheltered').length;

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
      if (shouldProject && projFrame) {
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

      // Sync HUD immediately on major discrete transitions (phase, gifts, timers, actors),
      // and throttle progressive vacuum pickups / movement telemetry to ~11Hz without 60Hz re-render spam.
      const urgentChanged =
        (Math.abs(world.eggCount - prevEgg) > 1 && world.activeFarmers.length === 0) ||
        world.phase !== prevPhase ||
        Math.ceil(world.victoryCountdownSec) !== prevCountdown ||
        Math.ceil(world.heroVictoryCountdownSec) !== prevHeroCountdown ||
        activeChickens !== prevActiveChickens ||
        world.activeFarmers.length !== prevActiveFarmers ||
        Math.ceil(world.slowEffectTimerSec * 10) !== prevSlowTenths ||
        Math.ceil(world.speedBoostTimerSec * 10) !== prevBoostTenths;

      const curPlayerPos = `${world.player.x.toFixed(2)},${world.player.z.toFixed(2)}`;
      const hasComboCountdown =
        (world.villainCombo.streak > 0 && world.villainCombo.expiresAtMs > wallNow) ||
        (world.heroCombo.streak > 0 && world.heroCombo.expiresAtMs > wallNow);
      const incrementalChanged =
        world.eggCount !== lastSyncedEggCount ||
        world.basketCollectedEggs !== lastSyncedBasketCount ||
        curPlayerPos !== lastSyncedPlayerPos ||
        hasComboCountdown;

      if (!didInitialDatasetSync || urgentChanged || (incrementalChanged && nowPerf - lastHudSyncMs >= 90)) {
        const shouldNotifyHud = didInitialDatasetSync;
        didInitialDatasetSync = true;
        lastHudSyncMs = nowPerf;
        lastSyncedEggCount = world.eggCount;
        lastSyncedBasketCount = world.basketCollectedEggs;
        lastSyncedPlayerPos = curPlayerPos;
        const speedMult = getPlayerSpeedMultiplier(world);
        container.dataset.visibleEggs = String(scene3d.getVisibleFloorEggCount());
        container.dataset.activeChickens = String(activeChickens);
        container.dataset.activeFarmers = String(world.activeFarmers.length);
        container.dataset.basketCollected = String(world.basketCollectedEggs);
        container.dataset.playerPos = curPlayerPos;
        container.dataset.speedMult = speedMult.toFixed(2);
        container.dataset.slowTimer = world.slowEffectTimerSec.toFixed(2);
        container.dataset.boostTimer = world.speedBoostTimerSec.toFixed(2);
        if (shouldNotifyHud) {
          onHudTickRef.current();
        }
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
  }, [worldRef, captureMode]);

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
          const stageW = mountRef.current?.clientWidth ?? 0;
          const clampedX =
            stageW > 152 ? Math.max(76, Math.min(stageW - 76, marker.screenX)) : marker.screenX;
          return (
            <div
              key={`chicken-donor-${marker.chickenId}`}
              data-testid="farm-3d-villain-donor"
              style={{
                transform: `translate3d(${clampedX}px, ${marker.screenY}px, 0) translate(-50%, -100%)`,
              }}
              className="absolute left-0 top-0 flex flex-col items-center gap-1"
            >
              <div className="relative flex items-center gap-1.5 rounded-full border-2 border-rose-400 bg-[#2B0C12]/95 pl-1 pr-2 py-0.5 max-w-[152px] shadow-[0_6px_14px_rgba(0,0,0,0.65)]">
                {safeAvatarSrc ? (
                  <img
                    src={safeAvatarSrc}
                    alt={d.username}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover border-2 border-amber-300 shrink-0"
                  />
                ) : (
                  <span className="w-7 h-7 rounded-full bg-rose-600 border-2 border-amber-300 flex items-center justify-center text-[10px] font-black text-white shrink-0">
                    {getInitials(d.username)}
                  </span>
                )}
                <div className="min-w-0 leading-tight">
                  <p className="text-[10px] font-black text-white truncate max-w-[98px]">
                    @{d.username}
                  </p>
                  <p className="text-[9.5px] font-black uppercase text-amber-300 truncate max-w-[98px]">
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
          const stageW = mountRef.current?.clientWidth ?? 0;
          const clampedX =
            stageW > 152 ? Math.max(76, Math.min(stageW - 76, marker.screenX)) : marker.screenX;
          return (
            <div
              key={`farmer-donor-${marker.farmerId}`}
              data-testid="farm-3d-hero-farmer-donor"
              style={{
                transform: `translate3d(${clampedX}px, ${marker.screenY}px, 0) translate(-50%, -100%)`,
              }}
              className="absolute left-0 top-0 flex flex-col items-center gap-1"
            >
              <div className="relative flex items-center gap-1.5 rounded-full border-2 border-emerald-300 bg-[#052E21]/95 pl-1 pr-2 py-0.5 max-w-[152px] shadow-[0_6px_14px_rgba(0,0,0,0.65)]">
                {safeAvatarSrc ? (
                  <img
                    src={safeAvatarSrc}
                    alt={d.username}
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-full object-cover border-2 border-amber-300 shrink-0"
                  />
                ) : (
                  <span className="w-7 h-7 rounded-full bg-emerald-600 border-2 border-amber-300 flex items-center justify-center text-[10px] font-black text-white shrink-0">
                    {getInitials(d.username)}
                  </span>
                )}
                <div className="min-w-0 leading-tight">
                  <p className="text-[10px] font-black text-white truncate max-w-[98px]">
                    @{d.username}
                  </p>
                  <p className="text-[9.5px] font-black uppercase text-emerald-200 truncate max-w-[98px]">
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
              ? Math.max(stageH * 0.58, Math.min(stageH * 0.84, c.screenY))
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

      {/* Virtual Wooden Wheel Joystick (ergonomic thumb size on mobile, bottom-left of gameplay area) */}
      {!captureMode && isPlaying && (
        <div className="pointer-events-none absolute left-[3%] bottom-[6.5%] w-[24%] min-w-[84px] max-w-[112px] aspect-square z-25">
          <VirtualFpsJoystick onMove={handleJoystickMove} />
        </div>
      )}

      {/* Quick Mobile Thumb Controls (bottom-right, symmetric to joystick, 44x44px touch targets) */}
      {!captureMode && isPlaying && (
        <div
          data-testid="farm-mobile-quick-controls"
          className="pointer-events-auto absolute right-[3%] bottom-[7%] z-25 flex flex-col gap-2.5"
        >
          {onToggleCameraMode && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleCameraMode}
              aria-label={cameraMode === 'auto' ? 'Trocar para câmera livre' : 'Ativar auto-foco 3D'}
              title={cameraMode === 'auto' ? 'Auto-Foco ativo (toque para Livre)' : 'Câmera Livre (toque para Auto-Foco)'}
              className={`w-11 h-11 rounded-full border-2 flex items-center justify-center shadow-[0_4px_12px_rgba(12,5,2,0.8)] active:scale-95 transition-transform cursor-pointer ${
                cameraMode === 'auto'
                  ? 'border-[#FDE047] bg-[#6E3F22]/95 text-[#FDE047]'
                  : 'border-[#C58C52] bg-[#3B1F0F]/90 text-[#FFF8E7]'
              }`}
            >
              <Compass className="w-4.5 h-4.5" aria-hidden="true" />
            </button>
          )}
          {onRecenterCamera && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onRecenterCamera}
              aria-label="Recentralizar câmera"
              title="Recentralizar câmera"
              className="w-11 h-11 rounded-full border-2 border-[#C58C52] bg-[#3B1F0F]/90 text-[#FFF8E7] flex items-center justify-center shadow-[0_4px_12px_rgba(12,5,2,0.8)] active:scale-95 transition-transform cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          {onToggleMute && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onToggleMute}
              aria-label={muted ? 'Ativar som' : 'Silenciar som'}
              title={muted ? 'Ativar som' : 'Silenciar som'}
              className={`w-11 h-11 rounded-full border-2 flex items-center justify-center shadow-[0_4px_12px_rgba(12,5,2,0.8)] active:scale-95 transition-transform cursor-pointer ${
                muted
                  ? 'border-[#FB7185] bg-[#3B1219]/90 text-[#FDA4AF]'
                  : 'border-[#C58C52] bg-[#3B1F0F]/90 text-[#FFF8E7]'
              }`}
            >
              {muted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
});
