import React, { useEffect, useRef } from 'react';
import {
  VAULT_BIOME_PALETTES,
  VAULT_MAX_RENDERED_DIVERS,
  resolveDiverRank,
} from '../../game/abyssalVault/vaultConfig';
import type { VaultState } from '../../game/abyssalVault/types';

export interface AbyssalCanvas2DProps {
  vaultState: VaultState;
  cleanLiveMode?: boolean;
}

interface Particle {
  active: boolean;
  kind: 'bubble' | 'spark' | 'confetti' | 'debris' | 'ring';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  rotation: number;
  vRot: number;
}

const POOL_SIZE = 240;

function createParticlePool(): Particle[] {
  const pool: Particle[] = new Array(POOL_SIZE);
  for (let i = 0; i < POOL_SIZE; i += 1) {
    pool[i] = {
      active: false,
      kind: 'bubble',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 3,
      alpha: 0,
      life: 0,
      maxLife: 1,
      color: '#bae6fd',
      rotation: 0,
      vRot: 0,
    };
  }
  return pool;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpColor(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(ar + (br - ar) * clamped);
  const g = Math.round(ag + (bg - ag) * clamped);
  const bl = Math.round(ab + (bb - ab) * clamped);
  return `rgb(${r}, ${g}, ${bl})`;
}

export const AbyssalCanvas2D: React.FC<AbyssalCanvas2DProps> = ({
  vaultState,
  cleanLiveMode = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<VaultState>(vaultState);
  const cleanLiveRef = useRef<boolean>(cleanLiveMode);

  stateRef.current = vaultState;
  cleanLiveRef.current = cleanLiveMode;

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const pool = createParticlePool();
    let poolCursor = 0;

    let cssWidth = Math.max(300, container.clientWidth);
    let cssHeight = Math.max(520, container.clientHeight);
    let dpr = Math.min(2, window.devicePixelRatio || 1);

    const resize = () => {
      cssWidth = Math.max(300, container.clientWidth);
      cssHeight = Math.max(520, container.clientHeight);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const spawnParticle = (
      kind: Particle['kind'],
      x: number,
      y: number,
      vx: number,
      vy: number,
      size: number,
      maxLife: number,
      color: string,
    ) => {
      const p = pool[poolCursor];
      poolCursor = (poolCursor + 1) % POOL_SIZE;
      p.active = true;
      p.kind = kind;
      p.x = x;
      p.y = y;
      p.vx = vx;
      p.vy = vy;
      p.size = size;
      p.alpha = 1;
      p.life = 0;
      p.maxLife = maxLife;
      p.color = color;
      p.rotation = Math.random() * Math.PI * 2;
      p.vRot = (Math.random() - 0.5) * 6;
    };

    // Seed ambient initial bubbles so first frame feels alive
    for (let i = 0; i < 24; i += 1) {
      spawnParticle(
        'bubble',
        Math.random() * cssWidth,
        Math.random() * cssHeight,
        (Math.random() - 0.5) * 14,
        -22 - Math.random() * 34,
        2 + Math.random() * 5,
        2.5 + Math.random() * 3,
        'rgba(186, 230, 253, 0.55)',
      );
    }

    let animTime = 0;
    let smoothDepthMeters = stateRef.current.depthMeters;
    let smoothHull = stateRef.current.hull;
    let lastObservedHull = stateRef.current.hull;
    let lastObservedDepth = stateRef.current.depthLevel;
    let lastImplodedAt = stateRef.current.implodedAt;
    let lastVictoryRound = 0;
    let trauma = 0;
    let hitFlashAlpha = 0;
    let weldFlashAlpha = 0;
    let bubbleSpawnAcc = 0;
    let rafId = 0;
    let lastFrameMs = performance.now();

    const avatarCache = new Map<string, HTMLImageElement>();
    const getAvatarImage = (url: string | null): HTMLImageElement | null => {
      if (!url) return null;
      const existing = avatarCache.get(url);
      if (existing) return existing.complete && existing.naturalWidth > 0 ? existing : null;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
      img.src = url;
      avatarCache.set(url, img);
      return null;
    };

    const draw = (nowMs: number) => {
      const rawDt = (nowMs - lastFrameMs) / 1000;
      lastFrameMs = nowMs;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      animTime += dt;

      const s = stateRef.current;
      const w = cssWidth;
      const h = cssHeight;

      // Detect events cleanly for weight-scaled visual juice
      if (s.hull < lastObservedHull && s.hull > 0) {
        trauma = Math.min(1, trauma + 0.58);
        hitFlashAlpha = 0.55;
        for (let i = 0; i < 16; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 70 + Math.random() * 140;
          spawnParticle(
            'spark',
            w * 0.52 + (Math.random() - 0.5) * 90,
            h * 0.44 + (Math.random() - 0.5) * 60,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            2.5 + Math.random() * 3,
            0.45 + Math.random() * 0.4,
            '#fb923c',
          );
        }
      } else if (s.hull > lastObservedHull && s.depthLevel > 0) {
        weldFlashAlpha = 0.45;
        for (let i = 0; i < 14; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 45 + Math.random() * 90;
          spawnParticle(
            'spark',
            w * 0.52 + (Math.random() - 0.5) * 80,
            h * 0.44 + (Math.random() - 0.5) * 70,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            2.4 + Math.random() * 2.5,
            0.5 + Math.random() * 0.35,
            '#34d399',
          );
        }
      }
      lastObservedHull = s.hull;

      if (s.depthLevel !== lastObservedDepth) {
        if (s.depthLevel > lastObservedDepth) {
          trauma = Math.min(1, trauma + 0.25);
        }
        lastObservedDepth = s.depthLevel;
      }

      if (s.implodedAt && s.implodedAt !== lastImplodedAt) {
        lastImplodedAt = s.implodedAt;
        trauma = 1.0;
        hitFlashAlpha = 0.85;
        spawnParticle('ring', w * 0.53, h * 0.45, 0, 0, 26, 0.9, '#fb7185');
        for (let i = 0; i < 32; i += 1) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 90 + Math.random() * 240;
          spawnParticle(
            i % 3 === 0 ? 'debris' : 'spark',
            w * 0.53,
            h * 0.45,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            3.5 + Math.random() * 5,
            0.85 + Math.random() * 0.65,
            i % 2 === 0 ? '#fbbf24' : '#f43f5e',
          );
        }
      } else if (!s.implodedAt) {
        lastImplodedAt = null;
      }

      if (s.podium?.outcome === 'victory_1000m' && lastVictoryRound !== s.roundNumber) {
        lastVictoryRound = s.roundNumber;
        for (let i = 0; i < 36; i += 1) {
          spawnParticle(
            'confetti',
            w * (0.2 + Math.random() * 0.65),
            h * 0.36 + (Math.random() - 0.5) * 40,
            (Math.random() - 0.5) * 160,
            -90 - Math.random() * 140,
            4 + Math.random() * 4,
            1.6 + Math.random() * 0.8,
            i % 2 === 0 ? '#fbbf24' : '#34d399',
          );
        }
      }

      smoothDepthMeters += (s.depthMeters - smoothDepthMeters) * Math.min(1, dt * 4.5);
      smoothHull += (s.hull - smoothHull) * Math.min(1, dt * 6);
      trauma = Math.max(0, trauma - dt * 1.9);
      hitFlashAlpha = Math.max(0, hitFlashAlpha - dt * 2.2);
      weldFlashAlpha = Math.max(0, weldFlashAlpha - dt * 2.0);

      // Ambient bubble emission
      bubbleSpawnAcc += dt * (s.phase === 'descent' ? 28 : 11);
      while (bubbleSpawnAcc >= 1) {
        bubbleSpawnAcc -= 1;
        const fromThruster = Math.random() < 0.45;
        spawnParticle(
          'bubble',
          fromThruster ? w * 0.53 + (Math.random() > 0.5 ? 1 : -1) * w * 0.24 : Math.random() * w,
          fromThruster ? h * 0.45 + (Math.random() - 0.5) * 24 : h + 12,
          (Math.random() - 0.5) * 18,
          s.phase === 'descent' ? -130 - Math.random() * 110 : -38 - Math.random() * 48,
          1.8 + Math.random() * 4.2,
          2.1 + Math.random() * 2.2,
          s.biome === 'bioluminescente'
            ? 'rgba(192, 132, 252, 0.58)'
            : s.biome === 'fossa'
              ? 'rgba(253, 224, 71, 0.58)'
              : 'rgba(186, 230, 253, 0.55)',
        );
      }

      // Tick particles
      for (let i = 0; i < POOL_SIZE; i += 1) {
        const p = pool[i];
        if (!p.active) continue;
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          continue;
        }
        const t = p.life / p.maxLife;
        if (p.kind === 'ring') {
          p.size += dt * 320;
          p.alpha = 1 - t;
        } else {
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          if (p.kind === 'confetti') {
            p.vy += 210 * dt;
            p.vx *= 0.99;
          } else if (p.kind === 'debris') {
            p.vy += 120 * dt;
          }
          p.rotation += p.vRot * dt;
          p.alpha = 1 - t * t;
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      // Camera shake offset
      const shakeMag = trauma * trauma * 11;
      if (shakeMag > 0.2) {
        ctx.translate(
          (Math.random() - 0.5) * 2 * shakeMag,
          (Math.random() - 0.5) * 2 * shakeMag,
        );
      }

      // Smooth Biome Gradient Background
      const biomePalette = VAULT_BIOME_PALETTES[s.biome];
      const depthNorm = Math.max(0, Math.min(1, smoothDepthMeters / 1000));
      const topC = lerpColor(biomePalette.topColor, '#090405', depthNorm * 0.25);
      const midC = biomePalette.midColor;
      const botC = biomePalette.bottomColor;

      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, topC);
      bgGrad.addColorStop(0.55, midC);
      bgGrad.addColorStop(1, botC);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(-20, -20, w + 40, h + 40);

      // Surface sunrays in Turquoise Zone (0-350m)
      if (smoothDepthMeters <= 380) {
        const rayAlpha = Math.max(0, 1 - smoothDepthMeters / 380) * 0.2;
        ctx.save();
        for (let r = 0; r < 5; r += 1) {
          const baseX = w * (0.14 + r * 0.2) + Math.sin(animTime * 0.45 + r) * 24;
          const rayGrad = ctx.createLinearGradient(baseX, 0, baseX + 45, h * 0.72);
          rayGrad.addColorStop(0, `rgba(103, 232, 249, ${rayAlpha})`);
          rayGrad.addColorStop(1, 'rgba(103, 232, 249, 0)');
          ctx.fillStyle = rayGrad;
          ctx.beginPath();
          ctx.moveTo(baseX - 24, 0);
          ctx.lineTo(baseX + 26, 0);
          ctx.lineTo(baseX + 100, h * 0.75);
          ctx.lineTo(baseX - 18, h * 0.75);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Chained Naval Depth Mines in Twilight & Bioluminescent Zones (350m-920m)
      if (smoothDepthMeters >= 300 && smoothDepthMeters <= 950) {
        const minePositions = [
          { x: w * 0.16, y: h * 0.28, r: 15, phase: 0.2 },
          { x: w * 0.87, y: h * 0.34, r: 18, phase: 1.5 },
          { x: w * 0.84, y: h * 0.62, r: 14, phase: 2.8 },
        ];
        ctx.save();
        for (const m of minePositions) {
          const my = m.y + Math.sin(animTime * 1.4 + m.phase) * 8;
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(m.x, my + m.r);
          ctx.lineTo(m.x, h);
          ctx.stroke();

          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.arc(m.x, my, m.r, 0, Math.PI * 2);
          ctx.fill();

          for (let sp = 0; sp < 8; sp += 1) {
            const a = (sp / 8) * Math.PI * 2 + animTime * 0.15;
            ctx.beginPath();
            ctx.moveTo(m.x + Math.cos(a) * m.r * 0.85, my + Math.sin(a) * m.r * 0.85);
            ctx.lineTo(m.x + Math.cos(a) * (m.r + 5), my + Math.sin(a) * (m.r + 5));
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 2.5;
            ctx.stroke();
          }

          const blink = 0.4 + 0.6 * Math.abs(Math.sin(animTime * 3.2 + m.phase));
          ctx.fillStyle = `rgba(244, 63, 94, ${blink})`;
          ctx.beginPath();
          ctx.arc(m.x, my, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Bioluminescent Jellyfish & Giant Leviathan Silhouette (650m-950m or when summoned)
      if (smoothDepthMeters >= 620 || s.leviathanActive) {
        ctx.save();
        const jellies = [
          { x: w * 0.2, y: h * 0.56, r: 14, hue: '#e879f9', phase: 0.4 },
          { x: w * 0.86, y: h * 0.48, r: 17, hue: '#38bdf8', phase: 2.1 },
        ];
        for (const j of jellies) {
          const jy = j.y + Math.sin(animTime * 1.2 + j.phase) * 14;
          ctx.globalAlpha = 0.55;
          ctx.fillStyle = j.hue;
          ctx.beginPath();
          ctx.arc(j.x, jy, j.r, Math.PI, 0);
          ctx.fill();
          ctx.strokeStyle = j.hue;
          ctx.lineWidth = 1.6;
          for (let t = -2; t <= 2; t += 1) {
            ctx.beginPath();
            ctx.moveTo(j.x + t * 4, jy);
            ctx.quadraticCurveTo(
              j.x + t * 5 + Math.sin(animTime * 3 + t) * 5,
              jy + 14,
              j.x + t * 4,
              jy + 26,
            );
            ctx.stroke();
          }
        }
        ctx.restore();

        // Leviathan shadow silhouette
        const leviScale = s.leviathanActive ? 1.15 : 0.9;
        const leviAlpha = s.leviathanActive ? 0.5 : 0.24;
        const sweepX = ((animTime * (s.leviathanActive ? 55 : 22)) % (w + 260)) - 130;
        const sweepY = h * 0.3;
        ctx.save();
        ctx.globalAlpha = leviAlpha;
        ctx.fillStyle = s.leviathanActive ? '#581c87' : '#020617';
        ctx.beginPath();
        ctx.ellipse(sweepX, sweepY, 110 * leviScale, 32 * leviScale, -0.08, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = s.leviathanActive ? '#f43f5e' : '#c084fc';
        ctx.beginPath();
        ctx.arc(sweepX + 64 * leviScale, sweepY - 4, s.leviathanActive ? 5.5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Fossa do Cofre (900m-1000m): Volcanic gold glow, sunken pillars & treasure floor
      if (smoothDepthMeters >= 850) {
        const floorAlpha = Math.min(1, (smoothDepthMeters - 850) / 150);
        ctx.save();
        ctx.globalAlpha = floorAlpha;
        const floorY = h * 0.72;
        const lavaGrad = ctx.createLinearGradient(0, floorY, 0, h);
        lavaGrad.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
        lavaGrad.addColorStop(1, 'rgba(120, 53, 15, 0.85)');
        ctx.fillStyle = lavaGrad;
        ctx.fillRect(0, floorY, w, h - floorY);

        // Ancient sunken temple columns
        ctx.fillStyle = 'rgba(41, 24, 18, 0.85)';
        ctx.fillRect(w * 0.14, h * 0.56, 22, h * 0.2);
        ctx.fillRect(w * 0.84, h * 0.58, 24, h * 0.2);
        ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
        for (let c = 0; c < 18; c += 1) {
          const cx = w * 0.18 + ((c * 37) % (w * 0.68));
          const cy = floorY + 10 + ((c * 19) % 45);
          ctx.beginPath();
          ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Bifurcation visual directional beams behind submarine
      if (s.bifurcation.active) {
        ctx.save();
        const beamGradL = ctx.createLinearGradient(w * 0.34, h * 0.45, w * 0.18, h * 0.72);
        beamGradL.addColorStop(0, 'rgba(34, 211, 238, 0.25)');
        beamGradL.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = beamGradL;
        ctx.beginPath();
        ctx.moveTo(w * 0.48, h * 0.46);
        ctx.lineTo(w * 0.12, h * 0.72);
        ctx.lineTo(w * 0.35, h * 0.72);
        ctx.closePath();
        ctx.fill();

        const beamGradR = ctx.createLinearGradient(w * 0.66, h * 0.45, w * 0.88, h * 0.72);
        beamGradR.addColorStop(0, 'rgba(251, 191, 36, 0.28)');
        beamGradR.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = beamGradR;
        ctx.beginPath();
        ctx.moveTo(w * 0.58, h * 0.46);
        ctx.lineTo(w * 0.95, h * 0.72);
        ctx.lineTo(w * 0.72, h * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // Left Vertical Depth Ruler (100m - 1000m)
      const rulerX = 20;
      const rulerTop = h * 0.2;
      const rulerBot = h * 0.61;
      const rulerSpan = rulerBot - rulerTop;
      ctx.save();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.36)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(rulerX, rulerTop);
      ctx.lineTo(rulerX, rulerBot);
      ctx.stroke();

      for (let lvl = 1; lvl <= 10; lvl += 1) {
        const y = rulerTop + (lvl / 10) * rulerSpan;
        const reached = lvl <= s.depthLevel;
        ctx.strokeStyle = reached ? '#fbbf24' : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = reached ? 2.5 : 1.2;
        ctx.beginPath();
        ctx.moveTo(rulerX - 4, y);
        ctx.lineTo(rulerX + (lvl % 2 === 0 ? 7 : 4), y);
        ctx.stroke();

        if (lvl === 3 || lvl === 6 || lvl === 10) {
          ctx.font = '700 9px "JetBrains Mono", monospace';
          ctx.fillStyle = reached ? '#fde68a' : 'rgba(203, 213, 225, 0.55)';
          ctx.textAlign = 'left';
          ctx.fillText(`${lvl * 100}m`, rulerX + 10, y + 3);
        }
      }

      const pointerY = rulerTop + (Math.min(1000, smoothDepthMeters) / 1000) * rulerSpan;
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(rulerX + 2, pointerY);
      ctx.lineTo(rulerX - 7, pointerY - 5);
      ctx.lineTo(rulerX - 7, pointerY + 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Golden Oxygen Bubble floating toward the bathyscaphe
      if (s.oxygenBubbleActive) {
        const oxX = w * 0.78 + Math.sin(animTime * 2.3) * 10;
        const oxY = h * 0.32 + Math.cos(animTime * 1.9) * 8;
        ctx.save();
        const oxGrad = ctx.createRadialGradient(oxX - 6, oxY - 6, 2, oxX, oxY, 22);
        oxGrad.addColorStop(0, '#fef08a');
        oxGrad.addColorStop(0.55, 'rgba(245, 158, 11, 0.85)');
        oxGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        ctx.fillStyle = oxGrad;
        ctx.beginPath();
        ctx.arc(oxX, oxY, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '800 10px "Outfit", sans-serif';
        ctx.fillStyle = '#1e1b4b';
        ctx.textAlign = 'center';
        ctx.fillText('O₂ 2x', oxX, oxY + 3.5);
        ctx.restore();
      }

      // Sonar Pulse Rings & Next Level Indicator
      const subCenterX = w * 0.54;
      const subBobY = Math.sin(animTime * 1.9) * (s.phase === 'descent' ? 3 : 6);
      const subCenterY = h * 0.44 + subBobY;
      const subScale = s.podium?.outcome === 'implosion' ? 0.82 : 1;

      if (s.sonar.active) {
        const pulse = (animTime * 1.6) % 1;
        ctx.save();
        ctx.strokeStyle =
          s.sonar.revealedOutcome === 'extreme'
            ? `rgba(244, 63, 94, ${1 - pulse})`
            : s.sonar.revealedOutcome === 'treasure_chest'
              ? `rgba(251, 191, 36, ${1 - pulse})`
              : `rgba(34, 211, 238, ${1 - pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(subCenterX, subCenterY, 95 + pulse * 95, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Draw Central Brass & Glass Bathyscaphe
      const shellR = Math.min(w * 0.29, h * 0.175) * subScale;
      const glassR = shellR * 0.83;

      ctx.save();
      ctx.translate(subCenterX, subCenterY);

      // Searchlight cone downward
      const coneGrad = ctx.createLinearGradient(0, shellR * 0.65, 0, shellR * 2.2);
      coneGrad.addColorStop(0, 'rgba(253, 224, 71, 0.22)');
      coneGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(-shellR * 0.45, shellR * 0.8);
      ctx.lineTo(shellR * 0.45, shellR * 0.8);
      ctx.lineTo(shellR * 1.15, shellR * 2.2);
      ctx.lineTo(-shellR * 1.15, shellR * 2.2);
      ctx.closePath();
      ctx.fill();

      // Side hydro-thrusters + top spinning propeller
      ctx.fillStyle = '#b45309';
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      // Left thruster pod
      ctx.beginPath();
      ctx.roundRect(-shellR * 1.18, -18, 22, 36, 7);
      ctx.fill();
      ctx.stroke();
      // Right thruster pod
      ctx.beginPath();
      ctx.roundRect(shellR * 1.18 - 22, -18, 22, 36, 7);
      ctx.fill();
      ctx.stroke();

      // Top propeller mast & spinning blades
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-10, -shellR - 14, 20, 16);
      const bladeSpan = 26 * Math.abs(Math.cos(animTime * (s.phase === 'descent' ? 16 : 6)));
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(-bladeSpan, -shellR - 16, bladeSpan * 2, 5);

      // Bottom landing skids
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(-shellR * 0.55, shellR * 0.85);
      ctx.lineTo(-shellR * 0.72, shellR * 1.1);
      ctx.lineTo(shellR * 0.72, shellR * 1.1);
      ctx.lineTo(shellR * 0.55, shellR * 0.85);
      ctx.stroke();

      // Outer brass & steel pressure hull ring
      const hullGrad = ctx.createLinearGradient(-shellR, -shellR, shellR, shellR);
      hullGrad.addColorStop(0, '#f59e0b');
      hullGrad.addColorStop(0.5, '#b45309');
      hullGrad.addColorStop(1, '#451a03');
      ctx.fillStyle = hullGrad;
      ctx.beginPath();
      ctx.arc(0, 0, shellR, 0, Math.PI * 2);
      ctx.fill();

      // Hull rivets
      ctx.fillStyle = '#fef3c7';
      for (let rv = 0; rv < 16; rv += 1) {
        const a = (rv / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (shellR * 0.915), Math.sin(a) * (shellR * 0.915), 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // Interior bathyscaphe glass cabin
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, glassR, 0, Math.PI * 2);
      ctx.clip();

      const cabinGrad = ctx.createRadialGradient(0, -glassR * 0.2, 10, 0, 0, glassR);
      cabinGrad.addColorStop(0, s.abyssalTensionActive ? '#4c0519' : '#1e3a5f');
      cabinGrad.addColorStop(1, '#091526');
      ctx.fillStyle = cabinGrad;
      ctx.fillRect(-glassR, -glassR, glassR * 2, glassR * 2);

      // Gold coins treasure mound at bottom of cabin floor
      const coinFillRatio = Math.min(1, s.depthLevel / 8);
      if (coinFillRatio > 0) {
        ctx.fillStyle = '#d97706';
        ctx.beginPath();
        ctx.ellipse(0, glassR * 0.92, glassR * 0.9, glassR * (0.2 + coinFillRatio * 0.14), 0, Math.PI, 0);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        for (let c = 0; c < 10; c += 1) {
          const cx = -glassR * 0.58 + c * (glassR * 0.13);
          const cy = glassR * 0.78 + (c % 2) * 4;
          ctx.beginPath();
          ctx.arc(cx, cy, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw up to 30 live divers inside cabin
      const aboard = s.crew.filter((m) => m.status === 'aboard');
      const renderedCrew = aboard.slice(-VAULT_MAX_RENDERED_DIVERS);
      const count = renderedCrew.length;
      const showNames = count <= 8;

      if (count > 0) {
        const cols = count <= 2 ? count : count <= 6 ? 3 : count <= 12 ? 4 : 6;
        const rows = Math.ceil(count / cols);
        const radius = count <= 6 ? 15 : count <= 12 ? 12.5 : count <= 20 ? 10.5 : 8.5;
        const spacingX = Math.min(radius * 3.1, (glassR * 1.58) / Math.max(1, cols));
        const spacingY = Math.min(radius * 3.0, (glassR * 1.26) / Math.max(1, rows));

        for (let i = 0; i < count; i += 1) {
          const m = renderedCrew[i];
          const row = Math.floor(i / cols);
          const col = i % cols;
          const rowCols = row === rows - 1 ? count - row * cols : cols;
          const bx = (col - (rowCols - 1) / 2) * spacingX;
          const by =
            (row - (rows - 1) / 2) * spacingY -
            glassR * 0.08 +
            Math.sin(animTime * 2.5 + i * 0.9) * 1.8;

          // Diver wetsuit shoulders
          ctx.fillStyle = `hsl(${m.colorSeed}, 55%, 28%)`;
          ctx.beginPath();
          ctx.ellipse(bx, by + radius * 0.95, radius * 0.82, radius * 0.52, 0, Math.PI, 0);
          ctx.fill();

          // Diver helmet ring (Rank color or Golden Helmet)
          const rankSpec = resolveDiverRank(s.profiles[m.userId]?.totalSavedGold ?? 0);
          ctx.strokeStyle = m.hasGoldenHelmet ? '#fbbf24' : rankSpec.ringColor;
          ctx.lineWidth = m.hasGoldenHelmet ? 3 : 2;
          ctx.beginPath();
          ctx.arc(bx, by, radius + 1.5, 0, Math.PI * 2);
          ctx.stroke();

          if (m.hasArmoredCapsule) {
            ctx.strokeStyle = '#22d3ee';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 2]);
            ctx.beginPath();
            ctx.arc(bx, by, radius + 4.5, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          // Diver avatar image or colored monogram badge
          const img = getAvatarImage(m.avatarUrl);
          ctx.save();
          ctx.beginPath();
          ctx.arc(bx, by, radius, 0, Math.PI * 2);
          ctx.clip();
          if (img) {
            ctx.drawImage(img, bx - radius, by - radius, radius * 2, radius * 2);
          } else {
            ctx.fillStyle = `hsl(${m.colorSeed}, 68%, 44%)`;
            ctx.fillRect(bx - radius, by - radius, radius * 2, radius * 2);
            ctx.font = `800 ${Math.max(8, Math.round(radius * 0.95))}px "Outfit", sans-serif`;
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(m.username.slice(0, 2).toUpperCase(), bx, by + 0.5);
          }
          ctx.restore();

          // Nameplate below diver (only when <= 8 divers so plates never collide)
          if (showNames && !cleanLiveRef.current) {
            const label = `@${m.username.slice(0, 7)}`;
            ctx.font = '700 8px "Plus Jakarta Sans", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
            const tw = Math.min(46, ctx.measureText(label).width + 6);
            ctx.fillRect(bx - tw / 2, by + radius + 3, tw, 10);
            ctx.fillStyle = '#e2e8f0';
            ctx.fillText(label, bx, by + radius + 10.5);
          }

          // Taunt comic bubble ("DESCER!")
          if (m.tauntText && m.tauntUntil > Date.now()) {
            ctx.font = '800 8px "Outfit", sans-serif';
            const txt = m.tauntText.slice(0, 14);
            const bw = Math.min(76, ctx.measureText(txt).width + 10);
            ctx.fillStyle = '#fef08a';
            ctx.strokeStyle = '#78350f';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.roundRect(bx - bw / 2, by - radius - 18, bw, 13, 5);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#451a03';
            ctx.textAlign = 'center';
            ctx.fillText(txt, bx, by - radius - 9);
          }
        }
      } else if (s.screenState !== 'title') {
        ctx.font = '700 12px "Outfit", sans-serif';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.textAlign = 'center';
        ctx.fillText(
          s.podium?.outcome === 'implosion' ? 'CASCO IMPLODIDO' : 'AGUARDANDO TRIPULAÇÃO',
          0,
          4,
        );
      }

      // Cracks on glass when hull is critical (<35%)
      if (smoothHull < 38) {
        const crackAlpha = Math.min(0.85, (38 - smoothHull) / 38);
        ctx.strokeStyle = `rgba(248, 250, 252, ${crackAlpha})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-glassR * 0.75, -glassR * 0.35);
        ctx.lineTo(-glassR * 0.35, -glassR * 0.18);
        ctx.lineTo(-glassR * 0.15, -glassR * 0.42);
        ctx.moveTo(glassR * 0.65, glassR * 0.25);
        ctx.lineTo(glassR * 0.28, glassR * 0.12);
        ctx.lineTo(glassR * 0.1, glassR * 0.35);
        ctx.stroke();
      }

      // Subtle upper-rim specular arc (never obscures diver faces in center)
      const rimGrad = ctx.createLinearGradient(0, -glassR, 0, -glassR * 0.38);
      rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
      rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.ellipse(0, -glassR * 0.66, glassR * 0.68, glassR * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore(); // end glass clip

      // Titanium Shield barrier ring
      if (s.shieldActiveForNextDescent) {
        ctx.strokeStyle = `rgba(34, 211, 238, ${0.55 + 0.35 * Math.sin(animTime * 6)})`;
        ctx.lineWidth = 4;
        ctx.setLineDash([12, 6]);
        ctx.beginPath();
        ctx.arc(0, 0, shellR + 12, animTime, animTime + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Hit / Weld flash over sub
      if (hitFlashAlpha > 0.01) {
        ctx.fillStyle = `rgba(244, 63, 94, ${hitFlashAlpha * 0.5})`;
        ctx.beginPath();
        ctx.arc(0, 0, shellR, 0, Math.PI * 2);
        ctx.fill();
      } else if (weldFlashAlpha > 0.01) {
        ctx.fillStyle = `rgba(52, 211, 153, ${weldFlashAlpha * 0.45})`;
        ctx.beginPath();
        ctx.arc(0, 0, shellR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore(); // end sub transform

      // Escape Pods launching upward along left/right channels
      const nowEpoch = Date.now();
      for (const pod of s.escapePods) {
        const elapsed = Math.max(0, nowEpoch - pod.createdAt);
        const t = Math.min(1, elapsed / Math.max(800, pod.durationMs));
        const ease = 1 - Math.pow(1 - t, 2.2);
        const podX = subCenterX + pod.side * (42 + ease * (w * 0.22));
        const podY = subCenterY - ease * (h * 0.36);
        const alpha = t < 0.78 ? 1 : Math.max(0, (1 - t) / 0.22);

        ctx.save();
        ctx.globalAlpha = alpha;
        // Bubble exhaust wake
        ctx.fillStyle = 'rgba(103, 232, 249, 0.55)';
        ctx.beginPath();
        ctx.arc(podX, podY + 18, 4.5, 0, Math.PI * 2);
        ctx.arc(podX - pod.side * 3, podY + 27, 3, 0, Math.PI * 2);
        ctx.fill();

        // Brass escape capsule body
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(podX, podY, 13, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Floating gold extraction popup
        const tag = `@${pod.username.slice(0, 10)} +${pod.goldSaved.toLocaleString('pt-BR')}`;
        ctx.font = '800 10px "JetBrains Mono", monospace';
        const tw = ctx.measureText(tag).width + 12;
        ctx.fillStyle = 'rgba(2, 6, 23, 0.86)';
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.roundRect(podX - tw / 2, podY - 34, tw, 17, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#6ee7b7';
        ctx.textAlign = 'center';
        ctx.fillText(tag, podX, podY - 22);
        ctx.restore();
      }

      // Render Pooled Particles
      for (let i = 0; i < POOL_SIZE; i += 1) {
        const p = pool[i];
        if (!p.active) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
        if (p.kind === 'bubble') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'ring') {
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 3.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.stroke();
        } else if (p.kind === 'confetti' || p.kind === 'debris') {
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size * 0.5, -p.size * 0.35, p.size, p.size * 0.7);
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Peripheral Abyssal Tension crimson pulse when <20% hull at >=700m
      if (s.abyssalTensionActive && s.screenState === 'playing') {
        const pulse = 0.14 + 0.14 * Math.abs(Math.sin(animTime * 4.5));
        ctx.strokeStyle = `rgba(244, 63, 94, ${pulse * 2.2})`;
        ctx.lineWidth = 16;
        ctx.strokeRect(8, 8, w - 16, h - 16);
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, []);

  return (
    <div ref={containerRef} className="absolute inset-0 w-full h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        data-testid="abyssal-vault-canvas"
        className="block w-full h-full"
      />
    </div>
  );
};
