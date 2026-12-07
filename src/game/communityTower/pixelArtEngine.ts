import {
  TOWER_STAGES,
  type BuilderState,
  type CommunityTowerSpriteKey,
} from './types';

function px(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  u: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(
    Math.round(x * u),
    Math.round(y * u),
    Math.max(1, Math.ceil(w * u)),
    Math.max(1, Math.ceil(h * u)),
  );
}

/**
 * Generates crisp procedural 2D nighttime-popping pixel-art brick canvas for any of the 8 color bands (0..7),
 * matching the 62x24 10-column brick aspect ratio with top-left directional lighting, multi-step specular bevels,
 * stage-specific pixel motifs (masonry, crystal facets, bolted armor, royal filigree), and chamfered corners.
 */
export function buildProceduralBrickCanvas(stageIndex: number): HTMLCanvasElement {
  const safeIdx =
    ((stageIndex % TOWER_STAGES.length) + TOWER_STAGES.length) % TOWER_STAGES.length;
  const stage = TOWER_STAGES[safeIdx];
  const w = 62;
  const h = 24;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.imageSmoothingEnabled = false;

  // 1. Deep midnight ink outer border with 1px chamfered pixel corners
  ctx.fillStyle = '#050712';
  ctx.fillRect(1, 0, w - 2, h);
  ctx.fillRect(0, 1, w, h - 2);

  // 2. Main vibrant luminous pigment core
  ctx.fillStyle = stage.primaryColor;
  ctx.fillRect(2, 2, w - 4, h - 4);

  // 3. Inner upper radiant band (top-left light source per 2D Pixel Art guidelines)
  ctx.fillStyle = stage.borderColor;
  ctx.fillRect(3, 3, w - 6, 5);

  // 4. Crisp top & left neon-specular bevel
  ctx.fillStyle = stage.accentColor;
  ctx.fillRect(2, 2, w - 5, 2);
  ctx.fillRect(2, 2, 2, h - 5);

  // 5. Rich bottom & right shadow bevel for tactile 2D pixel relief
  ctx.fillStyle = stage.secondaryColor;
  ctx.fillRect(3, h - 5, w - 5, 3);
  ctx.fillRect(w - 5, 3, 3, h - 5);

  // 6. Deep inner recessed shadow line
  ctx.fillStyle = 'rgba(5, 8, 18, 0.54)';
  ctx.fillRect(4, h - 3, w - 6, 1);
  ctx.fillRect(w - 3, 4, 1, h - 6);

  // 7. Recessed inner panel frame
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.fillRect(7, 7, w - 14, h - 14);
  ctx.fillStyle = stage.primaryColor;
  ctx.fillRect(8, 8, w - 16, h - 16);

  // 8. Stage-specific pixel-art motif inside the brick face
  switch (safeIdx) {
    case 0: // Laranja Solar — Ashlar Masonry & Corner Rivets
      ctx.fillStyle = stage.secondaryColor;
      ctx.fillRect(20, 8, 2, h - 16);
      ctx.fillRect(40, 8, 2, h - 16);
      ctx.fillStyle = stage.accentColor;
      ctx.fillRect(10, 9, 2, 2);
      ctx.fillRect(w - 12, 9, 2, 2);
      break;
    case 1: // Âmbar Dourado — Carved Sandstone Relief Band
      ctx.fillStyle = stage.borderColor;
      ctx.fillRect(12, 11, w - 24, 2);
      ctx.fillStyle = stage.secondaryColor;
      ctx.fillRect(12, 13, w - 24, 1);
      break;
    case 2: // Verde Esmeralda — Faceted Crystal Gem Core
      ctx.fillStyle = stage.accentColor;
      ctx.fillRect(28, 9, 6, 6);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(29, 10, 2, 2);
      ctx.fillStyle = stage.borderColor;
      ctx.fillRect(14, 11, 8, 2);
      ctx.fillRect(w - 22, 11, 8, 2);
      break;
    case 3: // Rosa Rubi — Luminous Plasma Conduit
      ctx.fillStyle = stage.accentColor;
      ctx.fillRect(14, 11, w - 28, 2);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(24, 11, 14, 1);
      break;
    case 4: // Roxo Ametista — Arcane Runic Chevrons
      ctx.fillStyle = stage.accentColor;
      ctx.fillRect(18, 10, 4, 2);
      ctx.fillRect(22, 12, 4, 2);
      ctx.fillRect(36, 12, 4, 2);
      ctx.fillRect(40, 10, 4, 2);
      break;
    case 5: // Azul Safira — Bolted Titanium Armor Plate
      ctx.fillStyle = '#E0F2FE';
      for (const rx of [10, 22, 38, 50]) {
        ctx.fillRect(rx, 9, 2, 2);
        ctx.fillRect(rx, h - 11, 2, 2);
      }
      break;
    case 6: // Vermelho Carmim — Glowing Magma Core Vein
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(16, 11, 12, 2);
      ctx.fillRect(28, 10, 10, 2);
      ctx.fillRect(38, 12, 8, 2);
      break;
    case 7: // Ouro Imperial — Royal Filigree & Crown Jewel
    default:
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(29, 9, 4, 6);
      ctx.fillRect(27, 11, 8, 2);
      ctx.fillStyle = stage.accentColor;
      ctx.fillRect(13, 11, 10, 2);
      ctx.fillRect(w - 23, 11, 10, 2);
      break;
  }

  // 9. Glossy top-left moonlight specular glints
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(3, 3, 6, 1);
  ctx.fillRect(3, 4, 1, 3);
  ctx.fillRect(11, 3, 2, 1);

  return canvas;
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = lerpChannel((a >> 16) & 255, (b >> 16) & 255, c);
  const g = lerpChannel((a >> 8) & 255, (b >> 8) & 255, c);
  const bl = lerpChannel(a & 255, b & 255, c);
  return `rgb(${r}, ${g}, ${bl})`;
}

function sampleSkyPalette(skyRatio: number): [string, string, string, string] {
  // 0.00: Terra (céu azul diurno natural), 0.30: Estratosfera, 0.60: Termosfera/Aurora, 0.88..1.0: Espaço Sideral
  const stops: Array<{ at: number; colors: [string, string, string, string] }> = [
    { at: 0.0, colors: ['#1D78D8', '#38BDF8', '#7DD3FC', '#E0F2FE'] },
    { at: 0.28, colors: ['#0B3B8C', '#1D63C6', '#389AE8', '#93C5FD'] },
    { at: 0.56, colors: ['#040C28', '#0A1E52', '#17377A', '#2B5EA8'] },
    { at: 0.82, colors: ['#01030C', '#05091E', '#0D1036', '#18144B'] },
    { at: 1.0, colors: ['#000106', '#020410', '#06071C', '#0C0A29'] },
  ];
  const r = Math.max(0, Math.min(1, skyRatio));
  for (let i = 0; i < stops.length - 1; i += 1) {
    const cur = stops[i];
    const next = stops[i + 1];
    if (r <= next.at) {
      const localT = (r - cur.at) / Math.max(0.0001, next.at - cur.at);
      return [
        lerpHexColor(cur.colors[0], next.colors[0], localT),
        lerpHexColor(cur.colors[1], next.colors[1], localT),
        lerpHexColor(cur.colors[2], next.colors[2], localT),
        lerpHexColor(cur.colors[3], next.colors[3], localT),
      ];
    }
  }
  return stops[stops.length - 1].colors;
}

/**
 * Draws a natural, continuously evolving 2D pixel-art ascent from Earth into Outer Space:
 * - 0.00..0.28 (Terra): bright natural blue daytime sky, sunlit puffy clouds, lush green hills, trees & city skyline
 * - 0.28..0.56 (Estratosfera): deepening azure-cobalt atmosphere, high wispy clouds, first stars emerging
 * - 0.56..0.82 (Termosfera & Aurora): deep space-indigo sky, shimmering Aurora Borealis, curved Earth atmospheric limb below
 * - 0.82..1.00 (Espaço Sideral): pitch-black cosmos, dense twinkling starfields, nebulae, Moon, ringed planet & distant galaxies
 */
export function drawRecreatedScenicBackground(
  ctx: CanvasRenderingContext2D,
  groundScreenY: number,
  camX: number,
  skyHeightRatio: number,
  worldTime: number,
  width: number,
  height: number,
  zoom: number,
): void {
  const clampedSky = Math.max(0, Math.min(1, skyHeightRatio));
  const spaceBlend = Math.max(0, Math.min(1, (clampedSky - 0.16) / 0.55));
  const deepSpaceBlend = Math.max(0, Math.min(1, (clampedSky - 0.52) / 0.4));
  const earthDayBlend = Math.max(0, Math.min(1, 1 - clampedSky / 0.42));

  // 1. Continuous Altitude-Interpolated Sky Gradient (Terra -> Estratosfera -> Termosfera -> Espaço)
  const [c0, c1, c2, c3] = sampleSkyPalette(clampedSky);
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0, c0);
  skyGrad.addColorStop(0.36, c1);
  skyGrad.addColorStop(0.74, c2);
  skyGrad.addColorStop(1, c3);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // Warm sunlit atmospheric glow near the Earth surface (fades naturally as we climb into space)
  if (earthDayBlend > 0.02) {
    ctx.save();
    const sunX = Math.round(width * 0.78 - camX * 0.02);
    const sunY = Math.round(height * 0.21 + clampedSky * 140);
    const sunR = Math.max(18, Math.round(28 * Math.max(0.7, zoom)));
    const sunGlow = ctx.createRadialGradient(sunX, sunY, sunR * 0.3, sunX, sunY, sunR * 4.8);
    sunGlow.addColorStop(0, `rgba(254, 249, 195, ${(0.72 * earthDayBlend).toFixed(3)})`);
    sunGlow.addColorStop(0.35, `rgba(253, 224, 71, ${(0.28 * earthDayBlend).toFixed(3)})`);
    sunGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = sunGlow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 4.8, 0, Math.PI * 2);
    ctx.fill();

    // Crisp pixel sun disc
    ctx.globalAlpha = earthDayBlend;
    ctx.fillStyle = '#FEF9C3';
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(sunX - sunR * 0.2, sunY - sunR * 0.2, sunR * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Curved luminous blue Earth atmospheric limb at bottom when entering upper atmosphere / space
  if (clampedSky > 0.34) {
    const limbAlpha = Math.min(0.68, (clampedSky - 0.34) * 1.15) * (1 - deepSpaceBlend * 0.35);
    const curveR = Math.max(width * 1.45, height * 1.85);
    const limbCenterY = height + curveR - height * (0.14 - deepSpaceBlend * 0.06);
    ctx.save();
    const limbGrad = ctx.createRadialGradient(
      width * 0.5,
      limbCenterY,
      curveR - 46,
      width * 0.5,
      limbCenterY,
      curveR + 38,
    );
    limbGrad.addColorStop(0, `rgba(14, 165, 233, ${(limbAlpha * 0.65).toFixed(3)})`);
    limbGrad.addColorStop(0.45, `rgba(56, 189, 248, ${(limbAlpha * 0.45).toFixed(3)})`);
    limbGrad.addColorStop(0.75, `rgba(125, 211, 252, ${(limbAlpha * 0.18).toFixed(3)})`);
    limbGrad.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = limbGrad;
    ctx.fillRect(0, height * 0.55, width, height * 0.45);
    ctx.restore();
  }

  // 2. Cosmic Nebulae, Distant Galaxy & Ringed Pixel Planet (emerge smoothly in upper atmosphere & deep space)
  if (clampedSky > 0.35) {
    ctx.save();
    const nebulaAlpha = Math.min(0.32, (clampedSky - 0.35) * 0.52);
    const nebGrad = ctx.createRadialGradient(
      width * 0.24 - camX * 0.02,
      height * 0.28,
      10,
      width * 0.24 - camX * 0.02,
      height * 0.28,
      Math.min(width, height) * 0.42,
    );
    nebGrad.addColorStop(0, `rgba(192, 132, 252, ${nebulaAlpha.toFixed(3)})`);
    nebGrad.addColorStop(0.48, `rgba(56, 189, 248, ${(nebulaAlpha * 0.62).toFixed(3)})`);
    nebGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = nebGrad;
    ctx.fillRect(0, 0, width, height);

    if (deepSpaceBlend > 0.05) {
      const neb2Grad = ctx.createRadialGradient(
        width * 0.76 - camX * 0.015,
        height * 0.56,
        8,
        width * 0.76 - camX * 0.015,
        height * 0.56,
        Math.min(width, height) * 0.36,
      );
      neb2Grad.addColorStop(0, `rgba(244, 114, 182, ${(deepSpaceBlend * 0.22).toFixed(3)})`);
      neb2Grad.addColorStop(0.52, `rgba(99, 102, 241, ${(deepSpaceBlend * 0.14).toFixed(3)})`);
      neb2Grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
      ctx.fillStyle = neb2Grad;
      ctx.fillRect(0, 0, width, height);
    }

    // Distant ringed cosmic pixel planet
    if (clampedSky > 0.48) {
      const pAlpha = Math.min(0.95, (clampedSky - 0.48) * 2.2);
      const pxPos = Math.round(width * 0.22 - camX * 0.025);
      const pyPos = Math.round(height * 0.26 - (clampedSky - 0.48) * 28);
      const pu = Math.max(2, Math.round(2.8 * Math.max(0.75, zoom)));
      ctx.globalAlpha = pAlpha;
      // Back ring
      ctx.fillStyle = '#A78BFA';
      ctx.fillRect(pxPos - 10 * pu, pyPos - pu, 20 * pu, 2 * pu);
      // Planet disc
      ctx.fillStyle = '#4C1D95';
      ctx.fillRect(pxPos - 4 * pu, pyPos - 4 * pu, 8 * pu, 8 * pu);
      ctx.fillStyle = '#7C3AED';
      ctx.fillRect(pxPos - 4 * pu, pyPos - 3 * pu, 6 * pu, 5 * pu);
      ctx.fillStyle = '#DDD6FE';
      ctx.fillRect(pxPos - 3 * pu, pyPos - 3 * pu, 3 * pu, 2 * pu);
      // Front ring highlight
      ctx.fillStyle = '#FDE68A';
      ctx.fillRect(pxPos - 9 * pu, pyPos, 18 * pu, pu);
    }

    // Distant luminous spiral galaxy in deep space
    if (deepSpaceBlend > 0.25) {
      const gAlpha = Math.min(0.82, (deepSpaceBlend - 0.25) * 1.2);
      const gx = Math.round(width * 0.68 - camX * 0.015);
      const gy = Math.round(height * 0.44);
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(-0.34);
      ctx.globalAlpha = gAlpha;
      const gRad = Math.max(18, Math.round(26 * Math.max(0.7, zoom)));
      const galGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, gRad);
      galGrad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      galGrad.addColorStop(0.38, 'rgba(167, 139, 250, 0.55)');
      galGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = galGrad;
      ctx.scale(1.9, 0.65);
      ctx.beginPath();
      ctx.arc(0, 0, gRad, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // 3. Shimmering Pixel Aurora Borealis in Thermosphere / Stratosphere transition
  if (clampedSky > 0.32 && clampedSky < 0.94) {
    ctx.save();
    const auroraPeak = Math.sin(Math.max(0, Math.min(1, (clampedSky - 0.32) / 0.62)) * Math.PI);
    const auroraAlpha = 0.22 * auroraPeak;
    const colStep = Math.max(6, Math.round(10 * Math.max(0.7, zoom)));
    for (let x = 0; x < width; x += colStep) {
      const waveA =
        Math.sin(x * 0.009 + worldTime * 0.72) * 24 +
        Math.cos(x * 0.018 - worldTime * 0.45) * 12;
      const bandY = Math.round(height * 0.22 + waveA - clampedSky * 18);
      const bandH = Math.round(54 + Math.sin(x * 0.014 + worldTime * 0.9) * 22);
      const shimmer = 0.7 + 0.3 * Math.sin(x * 0.035 - worldTime * 1.8);
      const a = auroraAlpha * shimmer;
      const g = ctx.createLinearGradient(0, bandY, 0, bandY + bandH);
      g.addColorStop(0, 'rgba(16, 232, 138, 0)');
      g.addColorStop(0.35, `rgba(16, 232, 138, ${a.toFixed(3)})`);
      g.addColorStop(0.68, `rgba(56, 189, 248, ${(a * 0.85).toFixed(3)})`);
      g.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, bandY, colStep - 1, bandH);
    }
    ctx.restore();
  }

  // 4. Multi-Layer Twinkling Pixel Stars & Staggered Shooting Stars (fade in smoothly as we leave Earth's atmosphere)
  if (spaceBlend > 0.02) {
    ctx.save();
    const starCount = deepSpaceBlend > 0.2 ? 128 : 88;
    for (let i = 0; i < starCount; i += 1) {
      const parallax = i % 3 === 0 ? 0.03 : i % 2 === 0 ? 0.06 : 0.09;
      const rawX = (((i * 211 + 47) % 1000) / 1000) * (width + 140) - camX * parallax;
      const sx = Math.round(((rawX % (width + 140)) + (width + 140)) % (width + 140) - 70);
      const sy = Math.round((((i * 317 + 29) % 1000) / 1000) * (height * 0.92));
      if (groundScreenY < height && sy > groundScreenY - 18) continue;

      const twinkle =
        (0.28 + 0.72 * (0.5 + 0.5 * Math.sin(worldTime * (1.7 + (i % 6) * 0.5) + i * 1.9))) *
        spaceBlend;
      const tint =
        i % 7 === 0
          ? `rgba(254, 240, 138, ${twinkle.toFixed(2)})`
          : i % 5 === 0
            ? `rgba(125, 211, 252, ${twinkle.toFixed(2)})`
            : i % 11 === 0
              ? `rgba(244, 114, 182, ${twinkle.toFixed(2)})`
              : `rgba(241, 245, 249, ${twinkle.toFixed(2)})`;
      ctx.fillStyle = tint;

      if (i % 9 === 0 && twinkle > 0.58) {
        ctx.fillRect(sx - 2, sy, 5, 1);
        ctx.fillRect(sx, sy - 2, 1, 5);
        ctx.fillStyle = `rgba(255, 255, 255, ${twinkle.toFixed(2)})`;
        ctx.fillRect(sx, sy, 1, 1);
      } else {
        const sz = i % 5 === 0 ? 3 : 2;
        ctx.fillRect(sx, sy, sz, sz);
      }
    }

    // Two staggered Pixel Shooting Stars / Comets streaking smoothly across upper sky & deep space
    for (let m = 0; m < 2; m += 1) {
      const period = m === 0 ? 5.2 : 7.8;
      const offset = m === 0 ? 0.6 : 3.4;
      const cycle = (worldTime + offset) % period;
      if (cycle < 0.85) {
        const sp = cycle / 0.85;
        const startX = m === 0 ? width * 0.82 : width * 0.34;
        const startY = m === 0 ? height * 0.14 : height * 0.22;
        const dirX = m === 0 ? -1 : 1;
        const curX = startX + dirX * sp * (width * 0.36);
        const curY = startY + sp * (height * 0.17);
        const tailAlpha = Math.sin(sp * Math.PI) * spaceBlend;
        for (let t = 0; t < 9; t += 1) {
          const tx = Math.round(curX - dirX * t * 7.5);
          const ty = Math.round(curY - t * 3.5);
          ctx.fillStyle =
            t === 0
              ? `rgba(255, 255, 255, ${tailAlpha.toFixed(2)})`
              : `rgba(186, 230, 253, ${(tailAlpha * (1 - t / 9) * 0.88).toFixed(2)})`;
          const s = t === 0 ? 3 : t < 3 ? 2 : 1.5;
          ctx.fillRect(tx, ty, s, s);
        }
      }
    }
    ctx.restore();
  }

  // 5. Crisp Pixel-Art Luminous Moon (rises into view as we ascend into stratosphere & space)
  if (clampedSky > 0.24) {
    const moonAlpha = Math.min(1, (clampedSky - 0.24) * 2.4);
    const moonX = Math.round(width * 0.77 - camX * 0.028);
    const moonY = Math.round(height * 0.24 - (clampedSky - 0.24) * 32);
    const moonR = Math.max(15, Math.round(25 * Math.max(0.75, zoom)));
    ctx.save();
    ctx.globalAlpha = moonAlpha;
    const haloGrad = ctx.createRadialGradient(
      moonX,
      moonY,
      moonR * 0.4,
      moonX,
      moonY,
      moonR * 3.5,
    );
    haloGrad.addColorStop(0, 'rgba(254, 249, 195, 0.38)');
    haloGrad.addColorStop(0.4, 'rgba(186, 230, 253, 0.14)');
    haloGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.5, 0, Math.PI * 2);
    ctx.fill();

    const mUnit = Math.max(2, Math.round(moonR / 7));
    const moonRows = [
      [-3, 3],
      [-5, 5],
      [-6, 6],
      [-6, 6],
      [-7, 7],
      [-7, 7],
      [-7, 7],
      [-7, 7],
      [-6, 6],
      [-6, 6],
      [-5, 5],
      [-3, 3],
    ];
    for (let r = 0; r < moonRows.length; r += 1) {
      const [cMin, cMax] = moonRows[r];
      const py = moonY + (r - 6) * mUnit;
      ctx.fillStyle = '#FEF9C3';
      ctx.fillRect(moonX + cMin * mUnit, py, (cMax - cMin) * mUnit, mUnit);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(moonX + (cMax - 2) * mUnit, py, 2 * mUnit, mUnit);
    }
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(moonX - 3 * mUnit, moonY - 2 * mUnit, 2 * mUnit, 2 * mUnit);
    ctx.fillRect(moonX + 1 * mUnit, moonY + 1 * mUnit, 3 * mUnit, 2 * mUnit);
    ctx.fillRect(moonX - 2 * mUnit, moonY + 3 * mUnit, 2 * mUnit, 1 * mUnit);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(moonX - 4 * mUnit, moonY - 4 * mUnit, 2 * mUnit, 1 * mUnit);
    ctx.restore();
  }

  // 6. Sunlit Puffy Pixel Clouds on Earth -> Wispy Stratosphere Clouds (thin out cleanly as we reach space)
  const cloudPresence = Math.max(0, Math.min(1, 1 - (clampedSky - 0.14) / 0.44));
  if (cloudPresence > 0.02) {
    ctx.save();
    for (let i = 0; i < 10; i += 1) {
      const isLow = i < 5;
      const baseY = isLow
        ? groundScreenY - (140 + (i % 3) * 58) * Math.max(0.65, zoom)
        : groundScreenY - (390 + (i - 5) * 195) * Math.max(0.65, zoom);
      if (baseY < -80 || baseY > height + 60) continue;

      const speed = isLow ? 9 + (i % 2) * 4 : 13 + (i % 3) * 5;
      const loopW = width + 280;
      const cx =
        (((i * 255 + worldTime * speed - camX * (isLow ? 0.14 : 0.2)) % loopW) + loopW) % loopW -
        140;
      const cw = (isLow ? 98 : 114) * Math.max(0.7, zoom);
      const ch = cw * 0.28;

      ctx.globalAlpha = cloudPresence * (isLow ? 0.94 : 0.65);
      // Bright sunlit top puffs
      ctx.fillStyle = earthDayBlend > 0.35 ? '#FFFFFF' : '#E0F2FE';
      ctx.fillRect(
        Math.round(cx + cw * 0.34),
        Math.round(baseY - ch * 0.86),
        Math.round(cw * 0.32),
        Math.round(ch * 0.48),
      );
      ctx.fillRect(
        Math.round(cx + cw * 0.14),
        Math.round(baseY - ch * 0.54),
        Math.round(cw * 0.62),
        Math.round(ch * 0.62),
      );
      ctx.fillRect(Math.round(cx), Math.round(baseY), Math.round(cw), Math.round(ch));

      // Soft sky-blue cloud underside
      ctx.fillStyle = earthDayBlend > 0.35 ? '#BAE6FD' : '#93C5FD';
      ctx.fillRect(
        Math.round(cx + 4),
        Math.round(baseY + ch * 0.66),
        Math.round(cw - 8),
        Math.round(ch * 0.34),
      );
    }
    ctx.restore();
  }

  // 7. Earth Ground Horizon: Sunlit Metropolis Skyline, Shimmering Lake, Green Hills, Pine Trees & Lush Meadow
  if (groundScreenY > -200 && groundScreenY < height + 180) {
    const horizonParallaxCity = -camX * zoom * 0.1;
    const horizonParallaxFar = -camX * zoom * 0.18;
    const horizonParallaxMid = -camX * zoom * 0.28;
    const pxUnit = Math.max(2, Math.round(3.5 * Math.max(0.65, zoom)));

    ctx.save();

    // 7a. Distant Pixel-Art City Skyline on the Earth Horizon
    const buildingStep = 54;
    const startIdx = -4;
    const endIdx = Math.ceil(width / buildingStep) + 4;
    const lakeBandY = Math.round(groundScreenY - 18 * Math.max(0.7, zoom));

    for (let i = startIdx; i <= endIdx; i += 1) {
      const bx = Math.round(i * buildingStep + (horizonParallaxCity % buildingStep));
      const hash = Math.abs((i * 73 + 19) % 13);
      const bw = Math.round((32 + (hash % 3) * 10) * Math.max(0.74, zoom));
      const bh = Math.round((56 + (hash % 5) * 24) * Math.max(0.7, zoom));
      const by = Math.round(lakeBandY - bh);

      ctx.fillStyle = lerpHexColor('#3B6998', '#0F1B3A', spaceBlend);
      ctx.fillRect(bx, by, bw, bh + 6);
      ctx.fillStyle = lerpHexColor('#60A5FA', '#1E3A5F', spaceBlend);
      ctx.fillRect(bx + 2, by + 2, 3, bh);

      // Antenna + aviation light on taller towers
      if (hash % 3 === 0) {
        ctx.fillStyle = '#64748B';
        ctx.fillRect(bx + Math.round(bw / 2), by - 12, 2, 12);
        const blinkOn = Math.sin(worldTime * 3.4 + i * 1.3) > 0.15;
        if (blinkOn) {
          ctx.fillStyle = '#FB7185';
          ctx.fillRect(bx + Math.round(bw / 2) - 1, by - 14, 4, 3);
        }
      }

      // Crisp pixel windows
      const winStepX = Math.max(6, Math.round(8 * Math.max(0.74, zoom)));
      const winStepY = Math.max(7, Math.round(9 * Math.max(0.74, zoom)));
      for (let wy = by + 8; wy < lakeBandY - 8; wy += winStepY) {
        for (let wx = bx + 5; wx < bx + bw - 7; wx += winStepX) {
          const baseHash = Math.abs(i * 31 + wy * 7 + wx * 13) % 12;
          if (baseHash < 5) {
            ctx.fillStyle =
              baseHash % 2 === 0
                ? lerpHexColor('#E0F2FE', '#38BDF8', spaceBlend)
                : lerpHexColor('#FEF9C3', '#F59E0B', spaceBlend);
            ctx.fillRect(wx, wy, 3, 4);
          }
        }
      }
    }

    // 7b. Distant Bridge with Moving Traffic
    const bridgeY = Math.round(lakeBandY - 2);
    ctx.fillStyle = lerpHexColor('#334155', '#0D1836', spaceBlend);
    ctx.fillRect(0, bridgeY, width, Math.max(4, Math.round(5 * Math.max(0.7, zoom))));
    for (let c = 0; c < 10; c += 1) {
      const goingRight = c % 2 === 0;
      const spd = 28 + (c % 4) * 11;
      const rawCarX = goingRight
        ? ((c * 145 + worldTime * spd) % (width + 60)) - 30
        : width + 30 - ((c * 165 + worldTime * spd) % (width + 60));
      const carX = Math.round(rawCarX);
      ctx.fillStyle = goingRight ? '#FEF9C3' : '#FB7185';
      ctx.fillRect(carX, bridgeY + 1, 4, 2);
    }

    // 7c. Shimmering Blue Earth Lake
    const lakeH = Math.max(12, Math.round(20 * Math.max(0.7, zoom)));
    const lakeGrad = ctx.createLinearGradient(0, lakeBandY + 3, 0, lakeBandY + lakeH);
    lakeGrad.addColorStop(0, lerpHexColor('#0284C7', '#091A3A', spaceBlend));
    lakeGrad.addColorStop(1, lerpHexColor('#0369A1', '#06122A', spaceBlend));
    ctx.fillStyle = lakeGrad;
    ctx.fillRect(0, lakeBandY + 3, width, lakeH);

    for (let r = 0; r < 18; r += 1) {
      const rx = (((r * 89 + Math.sin(worldTime * 1.4 + r) * 14) % width) + width) % width;
      const ry = lakeBandY + 5 + (r % 4) * 3;
      const rw = 8 + Math.round(Math.sin(worldTime * 2.8 + r * 1.7) * 4);
      ctx.fillStyle = 'rgba(224, 242, 254, 0.35)';
      ctx.fillRect(Math.round(rx), Math.round(ry), Math.max(4, rw), 2);
    }

    // 7d. Far & Mid Lush Green Earth Hills
    ctx.fillStyle = lerpHexColor('#15803D', '#0F233F', spaceBlend);
    for (let i = -2; i <= Math.ceil(width / 160) + 2; i += 1) {
      const hx = i * 160 + (horizonParallaxFar % 160);
      const hh = (38 + (Math.abs(i) % 3) * 14) * Math.max(0.68, zoom);
      ctx.beginPath();
      ctx.arc(hx + 80, groundScreenY + 2, hh * 1.45, Math.PI, 0);
      ctx.fill();
    }

    ctx.fillStyle = lerpHexColor('#16A34A', '#0B2834', spaceBlend);
    for (let i = -2; i <= Math.ceil(width / 130) + 2; i += 1) {
      const hx = i * 130 + (horizonParallaxMid % 130);
      const hh = (28 + (Math.abs(i + 1) % 3) * 11) * Math.max(0.68, zoom);
      ctx.beginPath();
      ctx.arc(hx + 65, groundScreenY + 5, hh * 1.35, Math.PI, 0);
      ctx.fill();
    }

    // 7e. Pixel Pine Trees swaying gently in the breeze
    const treeOffsets = [-540, -475, -415, 415, 475, 540];
    for (let t = 0; t < treeOffsets.length; t += 1) {
      const tx = width / 2 + treeOffsets[t] * zoom + horizonParallaxMid * 0.55;
      if (tx < -40 || tx > width + 40) continue;
      const sway = Math.sin(worldTime * 1.7 + t * 1.4) * 2.1 * zoom;
      const th = (38 + (t % 2) * 12) * Math.max(0.7, zoom);

      ctx.fillStyle = '#5C3A21';
      ctx.fillRect(
        Math.round(tx - 2.5 * zoom),
        Math.round(groundScreenY - th * 0.38),
        Math.ceil(5 * zoom),
        Math.ceil(th * 0.42),
      );
      ctx.fillStyle = '#14532D';
      ctx.fillRect(
        Math.round(tx - 13 * zoom + sway * 0.5),
        Math.round(groundScreenY - th * 0.65),
        Math.ceil(26 * zoom),
        Math.ceil(th * 0.34),
      );
      ctx.fillStyle = '#15803D';
      ctx.fillRect(
        Math.round(tx - 10 * zoom + sway * 0.8),
        Math.round(groundScreenY - th * 0.88),
        Math.ceil(20 * zoom),
        Math.ceil(th * 0.3),
      );
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(
        Math.round(tx - 6 * zoom + sway),
        Math.round(groundScreenY - th * 1.06),
        Math.ceil(12 * zoom),
        Math.ceil(th * 0.22),
      );
    }

    // 7f. Foreground Vibrant Green Earth Meadow & Soil Base below Row 0
    if (groundScreenY < height + 24) {
      const earthTop = Math.round(groundScreenY);
      const earthH = Math.ceil(height - earthTop + 20);

      ctx.fillStyle = '#15803D';
      ctx.fillRect(0, earthTop, width, Math.max(10, Math.round(14 * Math.max(0.7, zoom))));
      ctx.fillStyle = '#22C55E';
      ctx.fillRect(0, earthTop, width, Math.max(3, pxUnit));

      // Swaying green grass tips
      ctx.fillStyle = '#4ADE80';
      for (let gx = 0; gx < width; gx += pxUnit * 6) {
        const swayTip = Math.sin(worldTime * 2.6 + gx * 0.05) > 0.3 ? -pxUnit : 0;
        ctx.fillRect(gx, earthTop + swayTip, pxUnit, Math.max(2, Math.round(pxUnit * 0.8)));
      }

      const soilGrad = ctx.createLinearGradient(0, earthTop + 12, 0, height);
      soilGrad.addColorStop(0, '#451A03');
      soilGrad.addColorStop(1, '#1C0D05');
      ctx.fillStyle = soilGrad;
      ctx.fillRect(0, earthTop + Math.max(10, Math.round(13 * Math.max(0.7, zoom))), width, earthH);

      ctx.fillStyle = '#78350F';
      for (let sx = 12; sx < width; sx += 44) {
        ctx.fillRect(sx, earthTop + Math.round(22 * Math.max(0.7, zoom)), pxUnit * 2, pxUnit);
        ctx.fillRect(sx + 20, earthTop + Math.round(33 * Math.max(0.7, zoom)), pxUnit * 3, pxUnit);
      }
    }

    ctx.restore();
  }
}

/**
 * Draws the charismatic animated nighttime 2D pixel-art Builder character:
 * - Volumetric LED helmet headlamp cone illuminating bricks ahead
 * - Expressive blinking eyes, bright safety helmet, reflective vest, toolbelt & articulated steel hammer
 * - Glide parachute canopy when smoothly descending (`state === 'descending'`) after big explosions
 * - Speed afterimages during Cápsula de Energia & frost crystals during Bomba de Gelo
 */
export function drawRecreatedBuilder(
  ctx: CanvasRenderingContext2D,
  sx: number,
  footY: number,
  charH: number,
  facing: 1 | -1,
  state: BuilderState,
  walkPhase: number,
  hammerSwingPhase: number,
  worldTime: number,
  statusEffects?: { iceSlowActive?: boolean; energyBoostActive?: boolean },
): void {
  const u = charH / 28;
  const isWalking = state === 'walking';
  const isJumping = state === 'jumping';
  const isDescending = state === 'descending';
  const isCelebrating = state === 'celebrating';

  const walkBob = isWalking
    ? Math.abs(Math.sin(walkPhase)) * 2.2 * u
    : isCelebrating
      ? Math.abs(Math.sin(walkPhase * 1.4)) * 5.4 * u
      : isJumping
        ? 0
        : isDescending
          ? Math.sin(worldTime * 8) * 1.6 * u
          : Math.sin(worldTime * 3.2) * 0.5 * u;

  const legStride = isWalking
    ? Math.sin(walkPhase) * 2.5
    : isJumping
      ? 2.2
      : isCelebrating
        ? Math.sin(walkPhase) * 1.5
        : isDescending
          ? 1.1
          : 0;
  const isBlink = Math.sin(worldTime * 1.9) > 0.96;

  // Cyan electric speed afterimage trail while Energy Boost is active
  if (statusEffects?.energyBoostActive && (isWalking || hammerSwingPhase > 0)) {
    ctx.save();
    ctx.globalAlpha = 0.28;
    ctx.translate(sx - facing * 8 * u, footY - walkBob);
    ctx.scale(facing, 1);
    px(ctx, -7, -26, 14, 24, u, '#06D6F2');
    ctx.restore();
  }

  ctx.save();
  ctx.translate(sx, footY - walkBob);
  ctx.scale(facing, 1);

  const ox = -11;
  const oy = -28;

  // Glide safety parachute deployed overhead whenever the builder descends after a huge blast
  if (isDescending) {
    ctx.save();
    const sway = Math.sin(worldTime * 7) * 1.4;
    // Canopy cords
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
    ctx.lineWidth = Math.max(1, u * 0.9);
    ctx.beginPath();
    ctx.moveTo((ox + 6) * u, (oy + 12) * u);
    ctx.lineTo((ox + 1 + sway) * u, (oy - 10) * u);
    ctx.moveTo((ox + 16) * u, (oy + 12) * u);
    ctx.lineTo((ox + 21 + sway) * u, (oy - 10) * u);
    ctx.stroke();

    // Bright pixel parachute dome
    px(ctx, ox + 0 + sway, oy - 14, 22, 5, u, '#0EA5E9');
    px(ctx, ox + 2 + sway, oy - 16, 18, 3, u, '#38BDF8');
    px(ctx, ox + 6 + sway, oy - 16, 10, 5, u, '#FACC15');
    px(ctx, ox + 8 + sway, oy - 15, 6, 2, u, '#FEF9C3');
    ctx.restore();
  }

  // Nighttime LED Helmet Headlamp volumetric beam illuminating ahead of the builder
  ctx.save();
  const beamX = (ox + 17) * u;
  const beamY = (oy + 4) * u;
  const beamGrad = ctx.createRadialGradient(
    beamX,
    beamY,
    u * 1.5,
    beamX + 28 * u,
    beamY + 4 * u,
    40 * u,
  );
  beamGrad.addColorStop(0, 'rgba(254, 249, 195, 0.6)');
  beamGrad.addColorStop(0.45, 'rgba(253, 224, 71, 0.18)');
  beamGrad.addColorStop(1, 'rgba(253, 224, 71, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(beamX, beamY - 1.5 * u);
  ctx.lineTo(beamX + 42 * u, beamY - 12 * u);
  ctx.lineTo(beamX + 42 * u, beamY + 16 * u);
  ctx.lineTo(beamX, beamY + 2 * u);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Status shimmer when Cápsula de Energia or Bomba de Gelo is active
  if (statusEffects?.energyBoostActive) {
    ctx.save();
    const glow = 0.28 + 0.18 * Math.sin(worldTime * 18);
    ctx.fillStyle = `rgba(34, 211, 238, ${glow.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(0, -14 * u, 16.5 * u, 0, Math.PI * 2);
    ctx.fill();
    // Crackling pixel lightning flecks
    px(ctx, ox + 1, oy + 4 + Math.sin(worldTime * 22) * 3, 2, 4, u, '#67F3FF');
    px(ctx, ox + 19, oy + 12 + Math.cos(worldTime * 20) * 3, 2, 4, u, '#FFFFFF');
    ctx.restore();
  } else if (statusEffects?.iceSlowActive) {
    ctx.save();
    ctx.fillStyle = 'rgba(125, 211, 252, 0.3)';
    ctx.beginPath();
    ctx.arc(0, -14 * u, 15.5 * u, 0, Math.PI * 2);
    ctx.fill();
    // Frost crystals around boots & helmet
    px(ctx, ox + 2, oy + 23, 3, 4, u, '#BAE6FD');
    px(ctx, ox + 17, oy + 22, 3, 5, u, '#E0F2FE');
    px(ctx, ox + 4, oy + 1, 2, 2, u, '#FFFFFF');
    ctx.restore();
  }

  // Crisp dark pixel silhouette backdrop for nighttime contrast
  px(ctx, ox + 3, oy + 1, 16, 26, u, 'rgba(7, 10, 20, 0.62)');

  // Helmet (vibrant yellow + ridge + glowing LED lamp)
  px(ctx, ox + 5, oy + 0, 12, 2, u, '#0F172A');
  px(ctx, ox + 4, oy + 2, 14, 4, u, '#FACC15');
  px(ctx, ox + 8, oy + 1, 6, 1, u, '#FEF08A');
  px(ctx, ox + 3, oy + 6, 16, 2, u, '#EAB308');
  px(ctx, ox + 5, oy + 2, 2, 2, u, '#FEF9C3');
  // Helmet headlamp fixture + bright LED bulb
  px(ctx, ox + 15, oy + 3, 3, 2, u, '#334155');
  px(ctx, ox + 17, oy + 3, 2, 2, u, '#FFFFFF');

  // Expressive Face
  px(ctx, ox + 5, oy + 8, 12, 6, u, '#FDBA74');
  px(ctx, ox + 4, oy + 9, 1, 3, u, '#FB923C');
  if (isBlink) {
    px(ctx, ox + 8, oy + 10, 2, 1, u, '#0F172A');
    px(ctx, ox + 13, oy + 10, 2, 1, u, '#0F172A');
  } else {
    px(ctx, ox + 8, oy + 9, 2, 2, u, '#0F172A');
    px(ctx, ox + 13, oy + 9, 2, 2, u, '#0F172A');
    px(ctx, ox + 8, oy + 9, 1, 1, u, '#FFFFFF');
    px(ctx, ox + 13, oy + 9, 1, 1, u, '#FFFFFF');
  }
  px(ctx, ox + 6, oy + 11, 2, 1, u, '#F97316');
  px(ctx, ox + 15, oy + 11, 2, 1, u, '#F97316');
  px(ctx, ox + 9, oy + 12, 4, 1, u, '#9A3412');

  // Torso (Royal blue work jacket + high-visibility night reflective vest strips)
  px(ctx, ox + 5, oy + 14, 12, 7, u, '#2563EB');
  px(ctx, ox + 6, oy + 14, 10, 2, u, '#3B82F6');
  px(ctx, ox + 5, oy + 17, 12, 2, u, '#BEF264');
  px(ctx, ox + 6, oy + 17, 10, 1, u, '#F8FAFC');
  // Utility Belt + Gold Buckle + Steel Wrench
  px(ctx, ox + 5, oy + 20, 12, 2, u, '#78350F');
  px(ctx, ox + 10, oy + 20, 3, 2, u, '#FDE047');
  px(ctx, ox + 4, oy + 19, 1, 4, u, '#E2E8F0');

  // Animated Left & Right Legs + Heavy Work Boots
  px(ctx, ox + 6 + legStride * 0.45, oy + 22, 4, 3, u, '#1E40AF');
  px(ctx, ox + 12 - legStride * 0.45, oy + 22, 4, 3, u, '#1E3A8A');
  px(ctx, ox + 6 + legStride * 0.65, oy + 25, 4, 3, u, '#78350F');
  px(ctx, ox + 12 - legStride * 0.65, oy + 25, 5, 3, u, '#B45309');

  // Animated Footstep Dust Puffs while Walking
  if (isWalking && Math.abs(Math.sin(walkPhase)) > 0.72) {
    px(ctx, ox + 1, oy + 26, 3, 2, u, 'rgba(226, 232, 240, 0.55)');
    px(ctx, ox - 2, oy + 25, 2, 2, u, 'rgba(226, 232, 240, 0.35)');
  }

  // Animated Right Arm + Hammer Swing Arc
  const swingAngle =
    hammerSwingPhase > 0
      ? -1.35 + Math.sin(hammerSwingPhase * Math.PI) * 2.25
      : isCelebrating
        ? -0.95 + Math.sin(worldTime * 11) * 0.38
        : isDescending
          ? -0.75
          : -0.22 + Math.sin(worldTime * 3.5) * 0.08;

  ctx.save();
  ctx.translate((ox + 16) * u, (oy + 16) * u);
  ctx.rotate(swingAngle);
  px(ctx, -1, -1, 4, 3, u, '#3B82F6');
  px(ctx, 2, -1, 2, 2, u, '#FDBA74');
  px(ctx, 3, -7, 2, 8, u, '#D97706');
  px(ctx, 1, -10, 6, 3, u, '#94A3B8');
  px(ctx, 1, -10, 5, 1, u, '#FFFFFF');
  px(ctx, 6, -10, 2, 3, u, '#475569');
  ctx.restore();

  ctx.restore();
}

export interface DrawRecreatedSpriteOptions {
  facing?: 1 | -1;
  hoverPhase?: number;
  tiltRad?: number;
}

/**
 * Recreates and animates every visual element (6 Construtores Vehicles, 6 Destruidores Bombs,
 * 2 Social Powerups, Builder, Brick) in rich, crisp nighttime glowing pixel art.
 */
export function drawRecreatedSprite(
  ctx: CanvasRenderingContext2D,
  key: CommunityTowerSpriteKey,
  cx: number,
  cy: number,
  size: number,
  timeSec: number,
  opts: DrawRecreatedSpriteOptions = {},
): void {
  const facing = opts.facing ?? 1;
  const tilt = opts.tiltRad ?? 0;

  if (key === 'builder') {
    drawRecreatedBuilder(
      ctx,
      cx,
      cy + size * 0.45,
      size * 0.9,
      facing,
      'building',
      timeSec * 6,
      (timeSec * 1.4) % 1,
      timeSec,
    );
    return;
  }

  if (key === 'brick') {
    const c = buildProceduralBrickCanvas(0);
    const w = size * 0.95;
    const h = w * 0.5;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(c, cx - w / 2, cy - h / 2, w, h);
    return;
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(tilt);
  if (facing < 0) {
    ctx.scale(-1, 1);
  }

  // Normalize sprite art on a 32x32 virtual pixel grid centered at (0,0)
  const u = size / 32;
  const ox = -16;
  const oy = -16;
  const spinFast = Math.sin(timeSec * 40);
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 9.5);
  const flicker = Math.sin(timeSec * 26) > 0;
  const navStrobe = Math.sin(timeSec * 10) > 0.28;

  switch (key) {
    // ================= 6 CONSTRUTORES (VEÍCULOS VOADORES NOTURNOS ANIMADOS) =================
    case 'vehicle_drone_small': {
      ctx.fillStyle = 'rgba(34, 211, 238, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 2 * u, 14 * u, 0, Math.PI * 2);
      ctx.fill();

      // Quad arms + dark silhouette frame
      px(ctx, ox + 3, oy + 9, 26, 5, u, '#0F172A');
      px(ctx, ox + 4, oy + 10, 24, 3, u, '#334155');
      // Spinning twin rotor blurs + nav LEDs + thruster glow
      const rotW = Math.max(5, Math.round(6 + Math.abs(spinFast) * 5));
      px(ctx, ox + 5 - rotW / 2, oy + 6, rotW, 2, u, '#E0F2FE');
      px(ctx, ox + 27 - rotW / 2, oy + 6, rotW, 2, u, '#E0F2FE');
      px(ctx, ox + 4, oy + 9, 2, 2, u, navStrobe ? '#10E88A' : '#0EA5E9');
      px(ctx, ox + 26, oy + 9, 2, 2, u, navStrobe ? '#FACC15' : '#0EA5E9');
      px(ctx, ox + 4, oy + 13, 2, flicker ? 3 : 2, u, '#38BDF8');
      px(ctx, ox + 26, oy + 13, 2, flicker ? 3 : 2, u, '#38BDF8');
      // Main rounded chassis
      px(ctx, ox + 8, oy + 8, 16, 8, u, '#F8FAFC');
      px(ctx, ox + 9, oy + 14, 14, 2, u, '#94A3B8');
      px(ctx, ox + 11, oy + 10, 10, 3, u, pulse > 0.5 ? '#67E8F9' : '#06D6F2');
      px(ctx, ox + 12, oy + 10, 4, 1, u, '#FFFFFF');
      // Carried luminous brick crate
      px(ctx, ox + 15, oy + 16, 2, 2, u, '#CBD5E1');
      px(ctx, ox + 9, oy + 18, 14, 8, u, '#090B16');
      px(ctx, ox + 10, oy + 19, 12, 6, u, '#FF6B1A');
      px(ctx, ox + 11, oy + 20, 10, 2, u, '#FEF08A');
      px(ctx, ox + 11, oy + 23, 10, 2, u, '#9A2E06');
      break;
    }

    case 'vehicle_drone_cargo': {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
      ctx.beginPath();
      ctx.arc(0, 1 * u, 15 * u, 0, Math.PI * 2);
      ctx.fill();

      // Heavy 4-ducted-thruster futuristic cargo drone
      px(ctx, ox + 1, oy + 7, 30, 6, u, '#0F172A');
      px(ctx, ox + 2, oy + 8, 28, 4, u, '#1E293B');
      for (const tx of [3, 10, 21, 28]) {
        px(ctx, ox + tx - 1, oy + 4, 4, 7, u, '#475569');
        px(ctx, ox + tx - 1, oy + 5, flicker ? 4 : 2, 1, u, '#FFFFFF');
        px(ctx, ox + tx, oy + 11, 2, flicker ? 5 : 3, u, '#38BDF8');
        px(ctx, ox + tx, oy + 11, 1, 2, u, '#FFFFFF');
      }
      // Armored white-orange hull + glowing cyan visor
      px(ctx, ox + 7, oy + 9, 18, 8, u, '#F8FAFC');
      px(ctx, ox + 8, oy + 10, 16, 2, u, '#FF6B1A');
      px(ctx, ox + 11, oy + 12, 10, 3, u, '#06D6F2');
      px(ctx, ox + 12, oy + 12, 5, 1, u, '#FFFFFF');
      px(ctx, ox + 15, oy + 6, 2, 2, u, navStrobe ? '#10E88A' : '#059669');
      // Heavy brick pallet held under steel clamps
      px(ctx, ox + 9, oy + 17, 2, 3, u, '#94A3B8');
      px(ctx, ox + 21, oy + 17, 2, 3, u, '#94A3B8');
      px(ctx, ox + 6, oy + 19, 20, 9, u, '#090B16');
      px(ctx, ox + 7, oy + 20, 18, 7, u, '#FF6B1A');
      px(ctx, ox + 8, oy + 21, 7, 2, u, '#FEF08A');
      px(ctx, ox + 16, oy + 21, 8, 2, u, '#FF9A44');
      px(ctx, ox + 8, oy + 25, 16, 2, u, '#9A2E06');
      break;
    }

    case 'vehicle_heli_small': {
      // Sweeping night searchlight cone ahead of helicopter nose
      ctx.fillStyle = 'rgba(254, 249, 195, 0.28)';
      ctx.beginPath();
      ctx.moveTo((ox + 25) * u, (oy + 15) * u);
      ctx.lineTo((ox + 36) * u, (oy + 11) * u);
      ctx.lineTo((ox + 36) * u, (oy + 23) * u);
      ctx.closePath();
      ctx.fill();

      // Spinning overhead main rotor
      const span = 14 + Math.round(Math.abs(spinFast) * 14);
      px(ctx, ox + 16 - span / 2, oy + 4, span, 2, u, '#F8FAFC');
      px(ctx, ox + 15, oy + 6, 2, 3, u, '#64748B');
      // Tail boom + spinning tail rotor + red beacon
      px(ctx, ox + 2, oy + 13, 9, 3, u, '#F8FAFC');
      px(ctx, ox + 1, oy + (flicker ? 9 : 11), 2, flicker ? 8 : 4, u, '#38BDF8');
      px(ctx, ox + 3, oy + 11, 2, 2, u, navStrobe ? '#FB7185' : '#9F1239');
      // Cabin fuselage + bright cyan night cockpit + orange trim
      px(ctx, ox + 9, oy + 8, 17, 12, u, '#0F172A');
      px(ctx, ox + 10, oy + 9, 15, 10, u, '#F8FAFC');
      px(ctx, ox + 18, oy + 10, 6, 5, u, '#06D6F2');
      px(ctx, ox + 19, oy + 11, 3, 2, u, '#FFFFFF');
      px(ctx, ox + 10, oy + 16, 15, 2, u, '#FF6B1A');
      // Yellow landing skids
      px(ctx, ox + 13, oy + 19, 2, 2, u, '#94A3B8');
      px(ctx, ox + 20, oy + 19, 2, 2, u, '#94A3B8');
      px(ctx, ox + 10, oy + 21, 16, 2, u, '#FACC15');
      // Swaying slung brick crate
      const heliSway = Math.sin(timeSec * 6.5) * 0.9;
      px(ctx, ox + 16, oy + 23, 2, 2, u, '#CBD5E1');
      px(ctx, ox + 11 + heliSway, oy + 24, 12, 6, u, '#090B16');
      px(ctx, ox + 12 + heliSway, oy + 25, 10, 4, u, '#FF6B1A');
      px(ctx, ox + 13 + heliSway, oy + 25, 8, 2, u, '#FEF08A');
      break;
    }

    case 'vehicle_heli_cargo': {
      // Searchlight ahead of heavy nose
      ctx.fillStyle = 'rgba(254, 240, 138, 0.22)';
      ctx.beginPath();
      ctx.moveTo((ox + 28) * u, (oy + 14) * u);
      ctx.lineTo((ox + 38) * u, (oy + 11) * u);
      ctx.lineTo((ox + 38) * u, (oy + 22) * u);
      ctx.closePath();
      ctx.fill();

      // Twin-rotor heavy Chinook/Skycrane night cargo helicopter
      const rotA = 10 + Math.round(Math.abs(spinFast) * 9);
      const rotB = 10 + Math.round(Math.abs(Math.cos(timeSec * 40)) * 9);
      px(ctx, ox + 7 - rotA / 2, oy + 3, rotA, 2, u, '#F8FAFC');
      px(ctx, ox + 25 - rotB / 2, oy + 3, rotB, 2, u, '#F8FAFC');
      px(ctx, ox + 6, oy + 5, 2, 4, u, '#64748B');
      px(ctx, ox + 24, oy + 5, 2, 4, u, '#64748B');
      // Twin-turbine armored fuselage + glowing night windows
      px(ctx, ox + 2, oy + 7, 28, 11, u, '#0F172A');
      px(ctx, ox + 3, oy + 8, 26, 9, u, '#334155');
      px(ctx, ox + 4, oy + 9, 24, 3, u, '#94A3B8');
      px(ctx, ox + 9, oy + 14, 14, 2, u, '#FACC15');
      px(ctx, ox + 23, oy + 10, 5, 4, u, '#06D6F2');
      px(ctx, ox + 24, oy + 11, 2, 2, u, '#FFFFFF');
      px(ctx, ox + 5, oy + 11, 2, 2, u, navStrobe ? '#10E88A' : '#065F46');
      px(ctx, ox + 13, oy + 11, 2, 2, u, '#FEF08A');
      px(ctx, ox + 17, oy + 11, 2, 2, u, '#FEF08A');
      // Swaying steel cables + massive glowing construction container
      const sway = Math.sin(timeSec * 5.2) * 1.25;
      px(ctx, ox + 10, oy + 17, 1, 5, u, '#E2E8F0');
      px(ctx, ox + 22, oy + 17, 1, 5, u, '#E2E8F0');
      px(ctx, ox + 5 + sway, oy + 21, 22, 9, u, '#090B16');
      px(ctx, ox + 6 + sway, oy + 22, 20, 7, u, '#FF6B1A');
      px(ctx, ox + 7 + sway, oy + 23, 18, 2, u, '#FEF08A');
      px(ctx, ox + 11 + sway, oy + 25, 10, 2, u, '#9A2E06');
      break;
    }

    case 'vehicle_plane_cargo': {
      // Giant wide-body night cargo jet with glowing windows, wing strobes & blazing afterburners
      px(ctx, ox + 2, oy + 5, 6, 9, u, '#0284C7');
      px(ctx, ox + 4, oy + 7, 4, 6, u, '#38BDF8');
      px(ctx, ox + 2, oy + 4, 2, 2, u, navStrobe ? '#FB7185' : '#881337');
      // Wide fuselage with crisp silhouette
      px(ctx, ox + 2, oy + 11, 28, 9, u, '#0F172A');
      px(ctx, ox + 3, oy + 12, 26, 7, u, '#F8FAFC');
      px(ctx, ox + 4, oy + 16, 23, 2, u, '#06D6F2');
      // Lit cabin windows
      px(ctx, ox + 9, oy + 13, 2, 2, u, '#FEF08A');
      px(ctx, ox + 13, oy + 13, 2, 2, u, '#FEF08A');
      px(ctx, ox + 17, oy + 13, 2, 2, u, '#FEF08A');
      // Cockpit glass
      px(ctx, ox + 22, oy + 13, 6, 3, u, '#0F172A');
      px(ctx, ox + 23, oy + 13, 4, 2, u, '#67E8F9');
      // Swept wings + heavy jet turbines
      px(ctx, ox + 9, oy + 15, 13, 5, u, '#94A3B8');
      px(ctx, ox + 11, oy + 19, 7, 3, u, '#334155');
      px(ctx, ox + 20, oy + 18, 2, 2, u, navStrobe ? '#10E88A' : '#047857');
      // Blazing animated dual jet afterburner plumes
      const jetLen = flicker ? 9 : 6;
      px(ctx, ox + 11 - jetLen, oy + 20, jetLen, 2, u, '#FF6B1A');
      px(ctx, ox + 12 - jetLen * 0.65, oy + 20, jetLen * 0.65, 1, u, '#FEF08A');
      px(
        ctx,
        ox + 2 - Math.round(jetLen * 0.75),
        oy + 14,
        Math.round(jetLen * 0.75),
        2,
        u,
        '#38BDF8',
      );
      break;
    }

    case 'vehicle_airship_giant': {
      // Monumental futuristic nocturnal airship with pulsing neon plasma ribs & golden cargo bay
      ctx.fillStyle = `rgba(6, 214, 242, ${(0.18 + pulse * 0.1).toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, 16.5 * u, 12 * u, 0, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 1, oy + 5, 30, 15, u, '#090B16');
      px(ctx, ox + 3, oy + 7, 26, 11, u, '#334155');
      px(ctx, ox + 5, oy + 8, 21, 4, u, '#CBD5E1');
      // Glowing cyan plasma ribs & central crystal reactor
      px(ctx, ox + 9, oy + 7, 2, 12, u, '#06D6F2');
      px(ctx, ox + 21, oy + 7, 2, 12, u, '#06D6F2');
      px(ctx, ox + 13, oy + 10, 6, 6, u, pulse > 0.45 ? '#67F3FF' : '#06D6F2');
      px(ctx, ox + 15, oy + 11, 2, 4, u, '#FFFFFF');
      // Top & nose navigation beacons
      px(ctx, ox + 15, oy + 3, 2, 2, u, navStrobe ? '#FACC15' : '#CA8A04');
      px(ctx, ox + 29, oy + 12, 2, 2, u, '#10E88A');
      // Illuminated gondola + golden cargo bay underneath
      px(ctx, ox + 9, oy + 20, 14, 5, u, '#1E293B');
      px(ctx, ox + 11, oy + 21, 10, 2, u, '#67F3FF');
      px(ctx, ox + 7, oy + 25, 18, 4, u, '#FACC15');
      px(ctx, ox + 9, oy + 26, 14, 1, u, '#FEFCE8');
      // Rear spinning plasma propeller + bright thruster exhaust
      px(ctx, ox + 0, oy + (flicker ? 7 : 10), 2, flicker ? 12 : 6, u, '#67F3FF');
      px(ctx, ox - 4, oy + 11, 4, 4, u, '#06D6F2');
      break;
    }

    // ================= 6 DESTRUIDORES (BOMBAS NOTURNAS ANIMADAS) =================
    case 'bomb_small': {
      // Subtle crimson danger glow so dark bomb is unmistakable against night sky
      ctx.fillStyle = 'rgba(251, 113, 133, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 2 * u, 13 * u, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 19, oy + 5, 4, 4, u, '#64748B');
      px(ctx, ox + 21, oy + 2, 3, 3, u, '#FF6B1A');
      // Blazing sputtering fuse sparks
      px(ctx, ox + (flicker ? 24 : 23), oy + 0, 3, 3, u, '#FFFFFF');
      px(ctx, ox + (flicker ? 26 : 24), oy + 3, 2, 2, u, '#FEF08A');
      px(ctx, ox + (flicker ? 22 : 25), oy - 1, 2, 2, u, '#FB7185');
      // Crisp bright moonlight rim around dark iron sphere
      px(ctx, ox + 8, oy + 8, 14, 18, u, '#64748B');
      px(ctx, ox + 6, oy + 10, 18, 14, u, '#64748B');
      px(ctx, ox + 9, oy + 9, 12, 16, u, '#0F172A');
      px(ctx, ox + 7, oy + 11, 16, 12, u, '#1E293B');
      // Glossy specular shine
      px(ctx, ox + 10, oy + 11, 4, 4, u, '#94A3B8');
      px(ctx, ox + 11, oy + 12, 2, 2, u, '#FFFFFF');
      break;
    }

    case 'bomb_dynamite': {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.beginPath();
      ctx.arc(0, 1 * u, 14 * u, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 15, oy + 3, 2, 5, u, '#FDBA74');
      px(ctx, ox + (flicker ? 13 : 16), oy + 0, 4, 3, u, '#FFFFFF');
      px(ctx, ox + (flicker ? 17 : 12), oy + 2, 3, 2, u, '#FF6B1A');
      // 3 vivid crimson sticks with bright highlights
      px(ctx, ox + 8, oy + 8, 5, 19, u, '#EF4444');
      px(ctx, ox + 14, oy + 7, 5, 20, u, '#F87171');
      px(ctx, ox + 20, oy + 8, 5, 19, u, '#DC2626');
      px(ctx, ox + 9, oy + 9, 1, 17, u, '#FCA5A5');
      px(ctx, ox + 15, oy + 8, 1, 18, u, '#FECACA');
      // Black binding straps + luminous cream band
      px(ctx, ox + 7, oy + 12, 19, 2, u, '#090B16');
      px(ctx, ox + 7, oy + 21, 19, 2, u, '#090B16');
      px(ctx, ox + 8, oy + 15, 17, 5, u, '#FEF3C7');
      px(ctx, ox + 10, oy + 17, 13, 1, u, '#B91C1C');
      break;
    }

    case 'bomb_tnt': {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 1 * u, 15 * u, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 15, oy + 2, 2, 5, u, '#FF6B1A');
      px(ctx, ox + (flicker ? 13 : 16), oy + 0, 4, 3, u, '#FEF08A');
      px(ctx, ox + 5, oy + 7, 22, 21, u, '#450A0A');
      px(ctx, ox + 6, oy + 8, 20, 19, u, '#EF4444');
      px(ctx, ox + 6, oy + 8, 20, 2, u, '#FCA5A5');
      px(ctx, ox + 6, oy + 11, 20, 1, u, '#7F1D1D');
      px(ctx, ox + 6, oy + 23, 20, 1, u, '#7F1D1D');
      // Cream center band + pixel TNT lettering
      px(ctx, ox + 6, oy + 13, 20, 8, u, '#FEF9C3');
      px(ctx, ox + 8, oy + 14, 4, 1.5, u, '#18181B');
      px(ctx, ox + 9.5, oy + 14, 1.5, 6, u, '#18181B');
      px(ctx, ox + 13.5, oy + 14, 1.5, 6, u, '#18181B');
      px(ctx, ox + 15, oy + 15.5, 1.5, 2.5, u, '#18181B');
      px(ctx, ox + 16.5, oy + 14, 1.5, 6, u, '#18181B');
      px(ctx, ox + 19.5, oy + 14, 4, 1.5, u, '#18181B');
      px(ctx, ox + 21, oy + 14, 1.5, 6, u, '#18181B');
      break;
    }

    case 'bomb_barrel': {
      ctx.fillStyle = `rgba(255, 107, 26, ${(0.18 + pulse * 0.1).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 1 * u, 15 * u, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 14, oy + 2, 4, 4, u, flicker ? '#FEF08A' : '#FF6B1A');
      px(ctx, ox + 7, oy + 6, 18, 22, u, '#090B16');
      px(ctx, ox + 8, oy + 7, 16, 20, u, '#DC2626');
      px(ctx, ox + 9, oy + 8, 2, 18, u, '#F87171');
      // Gleaming steel rims
      px(ctx, ox + 7, oy + 8, 18, 2, u, '#CBD5E1');
      px(ctx, ox + 7, oy + 16, 18, 2, u, '#94A3B8');
      px(ctx, ox + 7, oy + 24, 18, 2, u, '#CBD5E1');
      // Hazard yellow/dark center band
      px(ctx, ox + 8, oy + 11, 16, 5, u, '#FACC15');
      px(ctx, ox + 10, oy + 11, 2, 5, u, '#0F172A');
      px(ctx, ox + 15, oy + 11, 2, 5, u, '#0F172A');
      px(ctx, ox + 20, oy + 11, 2, 5, u, '#0F172A');
      // Pulsing danger LED
      px(ctx, ox + 14, oy + 20, 4, 3, u, pulse > 0.5 ? '#FFFFFF' : '#FF6B1A');
      break;
    }

    case 'bomb_nuclear': {
      ctx.fillStyle = `rgba(163, 230, 53, ${(0.2 + pulse * 0.16).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 16 * u, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 8, oy + 2, 16, 6, u, '#475569');
      px(ctx, ox + 10, oy + 3, 12, 4, u, '#CBD5E1');
      px(ctx, ox + 7, oy + 8, 18, 16, u, '#0F172A');
      px(ctx, ox + 8, oy + 9, 16, 14, u, '#3F6212');
      px(ctx, ox + 8, oy + 21, 16, 3, u, '#FACC15');
      px(ctx, ox + 10, oy + 24, 12, 3, u, '#1E293B');
      px(ctx, ox + 12, oy + 27, 8, 2, u, '#CBD5E1');
      // Blazing neon-lime radioactive trefoil
      const radCol = pulse > 0.45 ? '#D9F99D' : '#84CC16';
      px(ctx, ox + 14, oy + 14, 4, 4, u, radCol);
      px(ctx, ox + 11, oy + 11, 4, 3, u, radCol);
      px(ctx, ox + 17, oy + 11, 4, 3, u, radCol);
      px(ctx, ox + 14, oy + 17, 4, 3, u, radCol);
      px(ctx, ox + 15, oy + 15, 2, 2, u, '#0F172A');
      break;
    }

    case 'bomb_asteroid': {
      ctx.fillStyle = `rgba(255, 107, 26, ${(0.3 + pulse * 0.18).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 17 * u, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 4, oy + (flicker ? 1 : 3), 24, 24, u, 'rgba(255, 107, 26, 0.78)');
      px(ctx, ox + 2, oy + 5, 28, 20, u, '#EA580C');
      px(ctx, ox + 5, oy + 6, 22, 20, u, '#1C1917');
      px(ctx, ox + 7, oy + 4, 18, 24, u, '#292524');
      px(ctx, ox + 9, oy + 8, 14, 14, u, '#57534E');
      const lava = pulse > 0.5 ? '#FEFCE8' : '#FACC15';
      px(ctx, ox + 10, oy + 9, 3, 7, u, '#FF6B1A');
      px(ctx, ox + 11, oy + 10, 2, 5, u, lava);
      px(ctx, ox + 13, oy + 14, 8, 3, u, '#FF6B1A');
      px(ctx, ox + 14, oy + 15, 6, 2, u, lava);
      px(ctx, ox + 18, oy + 17, 3, 6, u, lava);
      px(ctx, ox + (flicker ? 5 : 8), oy + 1, 3, 3, u, '#FEF08A');
      px(ctx, ox + (flicker ? 23 : 20), oy + 2, 3, 3, u, '#FF9A44');
      break;
    }

    // ================= 2 POWERUPS SOCIAIS (Bomba de Gelo 3s / Cápsula de Energia 3s) =================
    case 'ice_bomb': {
      ctx.fillStyle = `rgba(56, 189, 248, ${(0.25 + pulse * 0.16).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 15.5 * u, 0, Math.PI * 2);
      ctx.fill();

      px(ctx, ox + 14, oy + 2, 4, 28, u, '#E0F2FE');
      px(ctx, ox + 2, oy + 14, 28, 4, u, '#E0F2FE');
      px(ctx, ox + 6, oy + 6, 20, 20, u, '#0284C7');
      px(ctx, ox + 8, oy + 8, 16, 16, u, '#38BDF8');
      px(ctx, ox + 11, oy + 11, 10, 10, u, pulse > 0.5 ? '#FFFFFF' : '#BAE6FD');
      px(ctx, ox + 13, oy + 13, 6, 6, u, '#FFFFFF');
      const orbX = Math.cos(timeSec * 6.5) * 11;
      const orbY = Math.sin(timeSec * 6.5) * 11;
      px(ctx, 16 + ox + orbX - 1.5, 16 + oy + orbY - 1.5, 3, 3, u, '#FFFFFF');
      px(ctx, 16 + ox - orbX - 1.5, 16 + oy - orbY - 1.5, 3, 3, u, '#BAE6FD');
      break;
    }

    case 'energy_capsule': {
      ctx.fillStyle = `rgba(6, 214, 242, ${(0.26 + pulse * 0.18).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, 0, 15.5 * u, 0, Math.PI * 2);
      ctx.fill();

      const wake = flicker ? 8 : 5;
      px(ctx, ox + 3 - wake, oy + 13, wake + 2, 6, u, '#06D6F2');
      px(ctx, ox + 4 - wake * 0.6, oy + 14, wake * 0.6, 4, u, '#FFFFFF');
      px(ctx, ox + 6, oy + 7, 10, 18, u, '#0284C7');
      px(ctx, ox + 5, oy + 10, 22, 12, u, '#F8FAFC');
      px(ctx, ox + 7, oy + 11, 18, 10, u, '#0F172A');
      px(ctx, ox + 9, oy + 13, 14, 6, u, pulse > 0.45 ? '#67F3FF' : '#06D6F2');
      px(ctx, ox + 11, oy + 14, 10, 4, u, '#FFFFFF');
      px(ctx, ox + 25, oy + 12, 4, 8, u, '#38BDF8');
      px(ctx, ox + 28, oy + 14, 2, 4, u, '#E0F2FE');
      break;
    }

    default: {
      px(ctx, ox + 8, oy + 8, 16, 16, u, '#38BDF8');
    }
  }

  ctx.restore();
}
