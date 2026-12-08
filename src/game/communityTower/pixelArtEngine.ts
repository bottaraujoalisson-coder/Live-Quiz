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

function pxOctagon(
  ctx: CanvasRenderingContext2D,
  cxU: number,
  cyU: number,
  rU: number,
  u: number,
  color: string,
): void {
  const rad = Math.max(2, Math.round(rU));
  ctx.fillStyle = color;
  for (let row = -rad; row <= rad; row += 1) {
    const absR = Math.abs(row);
    const halfSpan =
      absR === rad
        ? Math.max(1, Math.floor(rad * 0.42))
        : absR === rad - 1
          ? Math.max(1, Math.floor(rad * 0.72))
          : absR === rad - 2
            ? Math.max(1, Math.floor(rad * 0.88))
            : rad;
    px(ctx, cxU - halfSpan, cyU + row, halfSpan * 2 + 1, 1, u, color);
  }
}

/**
 * Generates crisp 16-bit retro pixel-art masonry brick canvases for all 8 color bands (0..7).
 * Matches the classic arcade beveled brick aesthetic in 1796741641349_85038c9c.jpg.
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

  // 1. Crisp deep obsidian outer masonry outline (2px architectural relief)
  ctx.fillStyle = '#070912';
  ctx.fillRect(0, 0, w, h);

  // 2. Stepped 16-bit pixel pigment bands
  ctx.fillStyle = stage.borderColor;
  ctx.fillRect(2, 2, w - 4, 4);
  ctx.fillStyle = stage.primaryColor;
  ctx.fillRect(2, 6, w - 4, h - 11);
  ctx.fillStyle = stage.secondaryColor;
  ctx.fillRect(2, h - 5, w - 4, 3);

  // 3. Bright sunlit top rim + crisp left highlight bevel
  ctx.fillStyle = stage.accentColor;
  ctx.fillRect(2, 2, w - 4, 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.fillRect(2, 2, w - 4, 1);
  ctx.fillStyle = stage.borderColor;
  ctx.fillRect(2, 4, 2, h - 7);

  // 4. Deep bottom & right shadow bevel + subtle pixel dither shading for tactile 16-bit relief
  ctx.fillStyle = stage.secondaryColor;
  ctx.fillRect(2, h - 5, w - 4, 3);
  ctx.fillRect(w - 4, 4, 2, h - 6);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.48)';
  ctx.fillRect(2, h - 3, w - 4, 1);
  // Subtle pixel dither shading along lower inner edge
  ctx.fillStyle = 'rgba(7, 9, 18, 0.24)';
  for (let dx = 6; dx < w - 6; dx += 4) {
    ctx.fillRect(dx, h - 6, 2, 1);
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  for (let dx = 8; dx < w - 6; dx += 6) {
    ctx.fillRect(dx, 4, 2, 1);
  }

  // 5. Recessed inner architectural panel + crisp vertical ashlar mortar joints
  ctx.fillStyle = 'rgba(7, 9, 18, 0.28)';
  ctx.fillRect(5, 6, w - 10, h - 12);
  ctx.fillStyle = stage.primaryColor;
  ctx.fillRect(6, 7, w - 12, h - 14);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.fillRect(6, 7, w - 12, 1);
  ctx.fillStyle = 'rgba(7, 9, 18, 0.28)';
  ctx.fillRect(6, h - 8, w - 12, 1);

  // Crisp twin vertical stone joints framing the center keystone
  ctx.fillStyle = 'rgba(7, 9, 18, 0.46)';
  ctx.fillRect(19, 6, 2, h - 12);
  ctx.fillRect(41, 6, 2, h - 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.30)';
  ctx.fillRect(21, 7, 1, h - 14);
  ctx.fillRect(43, 7, 1, h - 14);

  // 6. Signature luminous centered square keystone stud
  ctx.fillStyle = 'rgba(7, 9, 18, 0.55)';
  ctx.fillRect(28, 9, 6, 6);
  ctx.fillStyle = stage.accentColor;
  ctx.fillRect(29, 10, 4, 4);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(29, 10, 3, 2);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(3, 2, 8, 1);
  ctx.fillRect(w - 10, 2, 5, 1);

  return canvas;
}

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function toHexByte(v: number): string {
  return Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, '0');
}

function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const cleanA = hexA.startsWith('#') ? hexA.slice(1) : '08142c';
  const cleanB = hexB.startsWith('#') ? hexB.slice(1) : '163468';
  const a = parseInt(cleanA, 16);
  const b = parseInt(cleanB, 16);
  const r = lerpChannel((a >> 16) & 255, (b >> 16) & 255, c);
  const g = lerpChannel((a >> 8) & 255, (b >> 8) & 255, c);
  const bl = lerpChannel(a & 255, b & 255, c);
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(bl)}`;
}

function sampleSkyPalette(
  skyRatio: number,
): [string, string, string, string, string, string, string] {
  const stops: Array<{
    at: number;
    colors: [string, string, string, string, string, string, string];
  }> = [
    {
      at: 0.0,
      colors: ['#060D24', '#0A1638', '#112150', '#1A2D66', '#263478', '#373884', '#4A3A8A'],
    },
    {
      at: 0.35,
      colors: ['#050A1E', '#081230', '#0E1C44', '#162658', '#202D6A', '#2E3176', '#3E337C'],
    },
    {
      at: 0.68,
      colors: ['#040818', '#070F26', '#0B1738', '#12204A', '#1A265A', '#252A66', '#332C6C'],
    },
    {
      at: 1.0,
      colors: ['#020510', '#050A1C', '#09112C', '#0E183C', '#151E4C', '#1E2258', '#292460'],
    },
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
        lerpHexColor(cur.colors[4], next.colors[4], localT),
        lerpHexColor(cur.colors[5], next.colors[5], localT),
        lerpHexColor(cur.colors[6], next.colors[6], localT),
      ];
    }
  }
  return stops[stops.length - 1].colors;
}

/**
 * Draws a 100% Complete, Mature 16-Bit Retro Pixel-Art Night Sky & Multi-Layered Horizon World:
 * - 7 continuous stepped midnight-to-cobalt pixel sky bands with Bayer checkerboard pixel dithering
 *   spanning cleanly from y=0 all the way down to groundScreenY (ZERO black holes or missing gaps!).
 * - Drifting 16-bit pixel-art night clouds with stepped highlights & shadows.
 * - Crisp 16-bit pixel starfield + stepped octagonal pale-gold pixel moon with lunar craters.
 * - Multi-layered 16-bit pixel horizon: far pixel mountain ridge, mid retro pixel cityscape with
 *   lit pixel windows & antenna beacons, and near pixel industrial battlements.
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
  const spaceBlend = Math.max(0, Math.min(1, (clampedSky - 0.18) / 0.54));
  const deepSpaceBlend = Math.max(0, Math.min(1, (clampedSky - 0.52) / 0.42));
  const ditherPx = Math.max(3, Math.round(4 * Math.max(0.75, zoom)));

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // 1. Continuous 7-Band Stepped 16-Bit Pixel Sky from y=0 down to horizon (or screen bottom)
  const skyBottomY = Math.max(Math.min(height, Math.ceil(groundScreenY + 12)), Math.ceil(height * 0.68));
  const skyBands = sampleSkyPalette(clampedSky);
  const bandRatios = [0, 0.14, 0.28, 0.43, 0.58, 0.73, 0.87, 1.0];

  // Fill entire canvas with bottom sky band first so zero unrendered black pixels ever appear
  ctx.fillStyle = skyBands[skyBands.length - 1];
  ctx.fillRect(0, 0, width, height);

  for (let b = 0; b < skyBands.length; b += 1) {
    const y0 = Math.floor(skyBottomY * bandRatios[b]);
    const y1 =
      b === skyBands.length - 1
        ? height
        : Math.ceil(skyBottomY * bandRatios[b + 1]);
    ctx.fillStyle = skyBands[b];
    ctx.fillRect(0, y0, width, Math.max(1, y1 - y0 + 1));

    // Classic 16-bit checkerboard pixel dithering across every band transition
    if (b > 0) {
      ctx.fillStyle = skyBands[b - 1];
      for (let dx = 0; dx < width; dx += ditherPx * 2) {
        ctx.fillRect(dx, y0, ditherPx, ditherPx);
        ctx.fillRect(dx + ditherPx, y0 - ditherPx, ditherPx, ditherPx);
      }
      ctx.fillStyle = skyBands[b];
      for (let dx = ditherPx; dx < width; dx += ditherPx * 4) {
        ctx.fillRect(dx, y0 - ditherPx * 2, ditherPx, ditherPx);
      }
    }
  }

  // 2. Crisp 16-Bit Pixel Starfield across the sky
  {
    const starCount = deepSpaceBlend > 0.2 ? 96 : spaceBlend > 0.25 ? 72 : 56;
    const starUnit = Math.max(2, Math.round(2 * Math.max(0.75, zoom)));
    for (let i = 0; i < starCount; i += 1) {
      const parallax = i % 3 === 0 ? 0.02 : i % 2 === 0 ? 0.04 : 0.065;
      const rawX = (((i * 211 + 47) % 1000) / 1000) * (width + 120) - camX * parallax;
      const sx = Math.round(((rawX % (width + 120)) + (width + 120)) % (width + 120) - 60);
      const maxStarY = groundScreenY < height ? Math.max(height * 0.45, groundScreenY - 24) : height * 0.92;
      const sy = Math.round((((i * 317 + 29) % 1000) / 1000) * maxStarY);

      const twinkleWave = 0.5 + 0.5 * Math.sin(worldTime * (1.8 + (i % 5) * 0.45) + i * 1.7);
      if (twinkleWave < 0.16 && i % 4 === 0) continue;

      ctx.fillStyle =
        i % 6 === 0
          ? '#FFC83D'
          : i % 4 === 0
            ? '#38B6FF'
            : i % 5 === 0
              ? '#C4B5FD'
              : '#FFFFFF';

      if (i % 10 === 0 && twinkleWave > 0.68) {
        ctx.fillRect(sx - starUnit, sy, starUnit * 3, starUnit);
        ctx.fillRect(sx, sy - starUnit, starUnit, starUnit * 3);
      } else {
        ctx.fillRect(sx, sy, starUnit, starUnit);
      }
    }
  }

  // 3. Stepped 16-Bit Pixel-Art Night Clouds drifting across the sky
  if (deepSpaceBlend < 0.75) {
    const cPx = Math.max(3, Math.round(3.5 * Math.max(0.75, zoom)));
    const cloudDefs = [
      { xSeed: 0.14, yRatio: 0.38, wU: 18, speed: 3.2 },
      { xSeed: 0.52, yRatio: 0.44, wU: 22, speed: 2.4 },
      { xSeed: 0.84, yRatio: 0.35, wU: 16, speed: 2.9 },
      { xSeed: 0.28, yRatio: 0.51, wU: 20, speed: 2.1 },
    ];
    for (let cIdx = 0; cIdx < cloudDefs.length; cIdx += 1) {
      const cd = cloudDefs[cIdx];
      const spanW = width + 180;
      const rawCx = ((cd.xSeed * spanW + worldTime * cd.speed - camX * 0.05) % spanW + spanW) % spanW - 90;
      const cx = Math.round(rawCx);
      const cy = Math.round(skyBottomY * cd.yRatio);
      if (groundScreenY < height && cy > groundScreenY - 58) continue;

      const wU = cd.wU;
      // Cloud dark pixel base shadow
      ctx.fillStyle = '#0F1A3F';
      ctx.fillRect(cx - Math.round((wU * cPx) / 2), cy + cPx * 2, wU * cPx, cPx);
      // Cloud main pixel body (stepped 3-tier pyramid)
      ctx.fillStyle = '#1D2C5E';
      ctx.fillRect(cx - Math.round((wU * cPx) / 2), cy + cPx, wU * cPx, cPx);
      ctx.fillRect(cx - Math.round(((wU - 4) * cPx) / 2), cy, (wU - 4) * cPx, cPx);
      ctx.fillRect(cx - Math.round(((wU - 10) * cPx) / 2), cy - cPx, (wU - 10) * cPx, cPx);
      // Cloud moonlight top pixel rim highlight
      ctx.fillStyle = '#3B4C88';
      ctx.fillRect(cx - Math.round(((wU - 10) * cPx) / 2), cy - cPx, (wU - 10) * cPx, Math.max(2, Math.round(cPx * 0.5)));
      ctx.fillRect(cx - Math.round(((wU - 4) * cPx) / 2), cy, cPx * 2, Math.max(2, Math.round(cPx * 0.5)));
    }
  }

  // 4. Pale-Gold Stepped 16-Bit Pixel Moon with multi-ring Lunar Halo & Craters
  {
    const moonX = Math.round(width * 0.76 - camX * 0.02);
    const moonY = Math.round(Math.min(height * 0.49, Math.max(height * 0.44, groundScreenY - 118 * Math.max(0.65, zoom))));
    const mPx = Math.max(2, Math.round(2.6 * Math.max(0.75, zoom)));

    pxOctagon(ctx, moonX / mPx, moonY / mPx, 19, mPx, 'rgba(175, 195, 232, 0.05)');
    pxOctagon(ctx, moonX / mPx, moonY / mPx, 15, mPx, 'rgba(255, 200, 61, 0.09)');
    pxOctagon(ctx, moonX / mPx, moonY / mPx, 11, mPx, 'rgba(255, 243, 176, 0.18)');
    pxOctagon(ctx, moonX / mPx, moonY / mPx, 7, mPx, '#C8C6A7');
    pxOctagon(ctx, (moonX - mPx) / mPx, (moonY - mPx) / mPx, 6, mPx, '#ECE8C4');
    pxOctagon(ctx, (moonX - mPx * 1.5) / mPx, (moonY - mPx * 1.5) / mPx, 4, mPx, '#FEFCE8');

    ctx.fillStyle = 'rgba(132, 140, 116, 0.55)';
    ctx.fillRect(moonX + mPx, moonY + mPx, mPx * 3, mPx * 2);
    ctx.fillRect(moonX - mPx * 3, moonY + mPx * 2, mPx * 2, mPx * 2);
  }

  // 5. Multi-Layered 16-Bit Pixel-Art Horizon (Mountains + Retro Cityscape + Pixel Battlements)
  if (groundScreenY > -160 && groundScreenY < height + 240) {
    const horizonParallaxFar = -camX * zoom * 0.05;
    const horizonParallaxMid = -camX * zoom * 0.09;
    const horizonParallaxNear = -camX * zoom * 0.14;
    const scaleZ = Math.max(0.72, zoom);
    const baseLineY = Math.round(groundScreenY);

    // Layer A: Far Stepped 16-Bit Pixel Mountain Range spanning 100% width
    const mtnStepW = Math.max(10, Math.round(14 * scaleZ));
    const mtnStepH = Math.max(6, Math.round(9 * scaleZ));
    for (let x = -mtnStepW; x <= width + mtnStepW; x += mtnStepW) {
      const idx = Math.floor((x - horizonParallaxFar) / mtnStepW);
      const cycle = ((idx % 12) + 12) % 12;
      const peakSteps = cycle <= 6 ? cycle : 12 - cycle;
      const secondary = Math.abs((idx * 7 + 3) % 3);
      const totalSteps = 3 + peakSteps + secondary;
      const mH = totalSteps * mtnStepH;
      const my = baseLineY - mH;

      ctx.fillStyle = '#181E4A';
      ctx.fillRect(x, my, mtnStepW + 1, mH + 8);
      // Stepped moonlight pixel ridge highlight
      ctx.fillStyle = '#383B7C';
      ctx.fillRect(x, my, mtnStepW + 1, Math.max(2, Math.round(2.5 * scaleZ)));
      // Inner pixel ridge shading
      ctx.fillStyle = '#252B60';
      ctx.fillRect(x, my + Math.max(2, Math.round(2.5 * scaleZ)), mtnStepW + 1, Math.max(3, Math.round(4 * scaleZ)));
    }

    // Layer B: Mid 16-Bit Retro Pixel Cityscape Silhouette with Multi-Colored Blinking Windows & Pulsing Antenna Beacons
    const buildingStep = Math.max(30, Math.round(38 * scaleZ));
    const startIdx = -2;
    const endIdx = Math.ceil(width / buildingStep) + 2;
    for (let i = startIdx; i <= endIdx; i += 1) {
      const bx = Math.round(i * buildingStep + (horizonParallaxMid % buildingStep));
      const hash = Math.abs((i * 73 + 19) % 13);
      const bw = Math.round((24 + (hash % 4) * 6) * scaleZ);
      const bh = Math.round((34 + (hash % 5) * 14) * scaleZ);
      const by = Math.round(baseLineY - bh);

      // 2px crisp dark pixel outline
      ctx.fillStyle = '#040816';
      ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 6);
      // Main building pixel facade
      ctx.fillStyle = hash % 2 === 0 ? '#0B1633' : '#101F44';
      ctx.fillRect(bx, by, bw, bh + 4);
      // Stepped rooftop pixel tower & pulsing red pixel beacon on tall buildings
      if (hash % 3 === 0) {
        const roofW = Math.round(bw * 0.54);
        const roofH = Math.round(8 * scaleZ);
        const roofX = bx + Math.round((bw - roofW) / 2);
        ctx.fillStyle = '#040816';
        ctx.fillRect(roofX - 1, by - roofH - 1, roofW + 2, roofH + 1);
        ctx.fillStyle = '#152754';
        ctx.fillRect(roofX, by - roofH, roofW, roofH);
        const spireX = roofX + Math.round(roofW / 2) - 1;
        const spireH = Math.round(10 * scaleZ);
        ctx.fillStyle = '#38B6FF';
        ctx.fillRect(spireX, by - roofH - spireH, 2, spireH);
        const beaconPulse = 0.5 + 0.5 * Math.sin(worldTime * 3.4 + i * 1.9);
        if (beaconPulse > 0.45) {
          ctx.fillStyle = 'rgba(255, 59, 92, 0.28)';
          ctx.fillRect(spireX - 3, by - roofH - spireH - 4, 8, 7);
        }
        ctx.fillStyle = beaconPulse > 0.65 ? '#FF8FA3' : beaconPulse > 0.3 ? '#FF3B5C' : '#7A1228';
        ctx.fillRect(spireX - 1, by - roofH - spireH - 2, 4, 3);
      }
      // Top pixel cornice highlight
      ctx.fillStyle = '#38B6FF';
      ctx.fillRect(bx, by, bw, Math.max(2, Math.round(2 * scaleZ)));
      // Left pixel edge highlight
      ctx.fillStyle = '#203A70';
      ctx.fillRect(bx, by, Math.max(2, Math.round(2 * scaleZ)), bh);

      // Crisp 16-bit pixel lit window grid with varied colors gently blinking
      const winStepX = Math.max(5, Math.round(6.5 * scaleZ));
      const winStepY = Math.max(6, Math.round(7.5 * scaleZ));
      const winW = Math.max(2, Math.round(2.4 * scaleZ));
      const winH = Math.max(2, Math.round(3.2 * scaleZ));
      for (let wy = by + Math.round(6 * scaleZ); wy < baseLineY - 6; wy += winStepY) {
        for (let wx = bx + 4; wx < bx + bw - 5; wx += winStepX) {
          const hVal = Math.abs(i * 31 + wy * 7 + wx * 13) % 11;
          if (hVal < 6) {
            const slowBlink = Math.floor(worldTime * 0.85 + ((i * 19 + wy * 5 + wx * 11) % 17)) % 9;
            if (slowBlink === 0 && hVal % 2 === 1) continue;
            ctx.fillStyle =
              hVal === 0
                ? '#FFC83D'
                : hVal === 1
                  ? '#38B6FF'
                  : hVal === 2
                    ? '#C4B5FD'
                    : hVal === 3
                      ? '#2DE08A'
                      : hVal === 4
                        ? '#FF8FA3'
                        : '#AFC3E8';
            ctx.fillRect(wx, wy, winW, winH);
          }
        }
      }
    }

    // Layer C: Near 16-Bit Pixel Fortress Battlement Wall along the Horizon Line
    const crenelW = Math.max(10, Math.round(14 * scaleZ));
    const wallH = Math.max(8, Math.round(11 * scaleZ));
    ctx.fillStyle = '#050B1A';
    ctx.fillRect(0, baseLineY - wallH, width, wallH + 4);
    ctx.fillStyle = '#13264E';
    ctx.fillRect(0, baseLineY - wallH + 2, width, wallH);
    for (let cx = -crenelW; cx < width + crenelW; cx += crenelW * 2) {
      const rx = Math.round(cx + (horizonParallaxNear % (crenelW * 2)));
      ctx.fillStyle = '#050B1A';
      ctx.fillRect(rx - 1, baseLineY - wallH - 5, crenelW + 2, 6);
      ctx.fillStyle = '#1D3870';
      ctx.fillRect(rx, baseLineY - wallH - 4, crenelW, 4);
      ctx.fillStyle = '#3B6BC4';
      ctx.fillRect(rx, baseLineY - wallH - 4, crenelW, 1);
    }
  }

  ctx.restore();
}

export interface BuilderRenderOptions {
  iceSlowActive?: boolean;
  energyBoostActive?: boolean;
  vy?: number;
  vx?: number;
  visualFacing?: number;
  landingSquash?: number;
  swingBlend?: number;
}

/**
 * Restores the EXACT classic 16-Bit Retro Pixel-Art Master Miner sprite from 1796741641349_85038c9c.jpg:
 * - Mature, classic 16-bit pixel-art proportions on a crisp 24x26 pixel grid (`imageSmoothingEnabled = false`)
 * - Dark pixel outline (`#140C1C`), golden-yellow pixel hard hat (`#FACC15` / `#D97706`) with front square
 *   headlamp and warm light beam cone projecting in the facing direction
 * - Compact retro pixel face (`#FDBA74` / `#EA580C`) with two crisp dark 1x2 vertical pixel eyes (`#140C1C`)
 *   and ZERO childish blush or vector cartoon features
 * - Steel-blue pixel shirt sleeves (`#2563EB`), dark navy pixel overalls (`#1E3A8A`) with 2 light-blue
 *   pixel strap squares (`#93C5FD`), dark leather pixel belt (`#451A03`), orange-tan pixel gloves (`#D97706`),
 *   brown pixel work boots (`#78350F`), and forged-steel pixel pickaxe with fluid walk & strike animation.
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
  statusEffects?: BuilderRenderOptions,
): void {
  const u = Math.max(1.2, charH / 26);
  const ink = '#140C1C';

  const isWalking = state === 'walking';
  const isJumping = state === 'jumping';
  const isDescending = state === 'descending';
  const isCelebrating = state === 'celebrating';
  const isBuilding = hammerSwingPhase > 0;

  const strideSin = isWalking ? Math.sin(walkPhase) : 0;
  const strideCos = isWalking ? Math.cos(walkPhase) : 0;
  const walkBob = isWalking && Math.abs(strideSin) > 0.5 ? -1 : 0;
  const celebrateBob = isCelebrating ? -Math.round(Math.abs(Math.sin(walkPhase * 1.5)) * 3) : 0;
  const bodyBob = walkBob + celebrateBob;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(sx), Math.round(footY));
  if (facing < 0) {
    ctx.scale(-1, 1);
  }

  const b = (gx: number, gy: number, gw: number, gh: number, color: string) => {
    px(ctx, gx, gy + bodyBob, gw, gh, u, color);
  };

  // Status aura pixel octagon halo (Energy Boost / Ice Slow)
  if (statusEffects?.energyBoostActive) {
    pxOctagon(ctx, 0, -13 + bodyBob, 14, u, 'rgba(34, 211, 238, 0.18)');
  } else if (statusEffects?.iceSlowActive) {
    pxOctagon(ctx, 0, -13 + bodyBob, 14, u, 'rgba(56, 189, 248, 0.20)');
  }

  // Parachute during vertical descent
  if (isDescending) {
    const sway = Math.round(Math.sin(worldTime * 6));
    b(-6 + sway, -32, 1, 8, '#CBD5E1');
    b(5 + sway, -32, 1, 8, '#CBD5E1');
    b(-10 + sway, -36, 20, 4, ink);
    b(-8 + sway, -38, 16, 3, ink);
    b(-9 + sway, -35, 6, 2, '#EA580C');
    b(-3 + sway, -35, 6, 2, '#FACC15');
    b(3 + sway, -35, 6, 2, '#0284C7');
    b(-7 + sway, -37, 14, 2, '#FEF08A');
  }

  // 1. Translucent Headlamp Beam Cone projecting forward (+X in local space)
  {
    ctx.save();
    const beamOriginX = 3 * u;
    const beamOriginY = (-22 + bodyBob) * u;
    const beamGrad = ctx.createLinearGradient(beamOriginX, beamOriginY, 44 * u, beamOriginY);
    beamGrad.addColorStop(0, 'rgba(255, 243, 176, 0.34)');
    beamGrad.addColorStop(0.5, 'rgba(255, 200, 61, 0.14)');
    beamGrad.addColorStop(1, 'rgba(255, 200, 61, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(beamOriginX, beamOriginY - 1.5 * u);
    ctx.lineTo(44 * u, beamOriginY - 11 * u);
    ctx.lineTo(44 * u, beamOriginY + 11 * u);
    ctx.lineTo(beamOriginX, beamOriginY + 1.5 * u);
    ctx.closePath();
    ctx.fill();

    // Soft inner translucent beam core
    const innerGrad = ctx.createLinearGradient(beamOriginX, beamOriginY, 34 * u, beamOriginY);
    innerGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    innerGrad.addColorStop(0.6, 'rgba(255, 243, 176, 0.08)');
    innerGrad.addColorStop(1, 'rgba(255, 243, 176, 0)');
    ctx.fillStyle = innerGrad;
    ctx.beginPath();
    ctx.moveTo(beamOriginX, beamOriginY - 0.8 * u);
    ctx.lineTo(34 * u, beamOriginY - 5 * u);
    ctx.lineTo(34 * u, beamOriginY + 5 * u);
    ctx.lineTo(beamOriginX, beamOriginY + 0.8 * u);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 2. Classic 16-Bit Pixel Legs & Dark-Brown Work Boots (y = -7..0)
  const backStepX = isWalking ? Math.round(-strideSin * 2) : isJumping ? -1 : 0;
  const backLiftY = isWalking ? Math.max(0, Math.round(-strideCos * 1.5)) : 0;
  const frontStepX = isWalking ? Math.round(strideSin * 2) : isJumping ? 1 : 0;
  const frontLiftY = isWalking ? Math.max(0, Math.round(strideCos * 1.5)) : 0;

  // Back leg + boot
  b(-5 + backStepX, -7 - backLiftY, 4, 4, ink);
  b(-4 + backStepX, -6 - backLiftY, 2, 3, '#1E3A8A');
  b(-5 + backStepX, -4 - backLiftY, 5, 4, ink);
  b(-4 + backStepX, -3 - backLiftY, 3, 2, '#9A3412');
  b(-3 + backStepX, -3 - backLiftY, 1, 1, '#D97706');

  // Front leg + boot
  b(1 + frontStepX, -7 - frontLiftY, 4, 4, ink);
  b(2 + frontStepX, -6 - frontLiftY, 2, 3, '#2563EB');
  b(1 + frontStepX, -4 - frontLiftY, 5, 4, ink);
  b(2 + frontStepX, -3 - frontLiftY, 3, 2, '#B45309');
  b(3 + frontStepX, -3 - frontLiftY, 1, 1, '#F59E0B');

  // 3. Classic Pixel Torso: Blue Work Shirt + Navy Denim Overalls + 2 Light-Blue Strap Squares (y = -15..-6)
  b(-6, -15, 12, 9, ink);
  b(-5, -14, 10, 4, '#2563EB');
  b(-4, -13, 8, 7, '#1E3A8A');
  b(-3, -12, 6, 5, '#1D4ED8');
  // Two iconic light-blue pixel strap squares on chest (exact match to 1796741641349_85038c9c.jpg)
  b(-3, -12, 2, 2, '#93C5FD');
  b(1, -12, 2, 2, '#93C5FD');
  // Dark brown pixel tool belt
  b(-5, -8, 10, 2, '#451A03');
  b(-1, -8, 2, 2, '#FFC83D');

  // 4. Classic 16-Bit Pixel Head + Two Crisp Dark Vertical Pixel Eyes + Golden Miner Helmet (y = -26..-14)
  b(-6, -21, 12, 7, ink);
  b(-5, -20, 10, 5, '#FDBA74');
  b(-5, -16, 10, 1, '#EA580C');
  // Brown pixel hair sideburn on back edge (-X)
  b(-5, -20, 2, 3, '#78350F');
  // Two crisp dark 1x2 vertical pixel eyes looking forward (+X)
  b(-1, -19, 1, 2, ink);
  b(2, -19, 1, 2, ink);

  // Classic Golden-Yellow Pixel Hard-Hat with wide brim & front square headlamp (y = -26..-20)
  b(-6, -25, 12, 4, ink);
  b(-4, -26, 8, 2, ink);
  b(-7, -22, 14, 2, ink);
  b(-5, -24, 10, 3, '#FFC83D');
  b(-3, -25, 6, 1, '#FFF3B0');
  b(-5, -24, 3, 2, '#D97706');
  b(-6, -21, 10, 1, '#EAB308');
  // Front square headlamp at (+0..+3, -24..-22)
  b(0, -24, 3, 2, '#FFF3B0');
  b(1, -24, 2, 1, '#FFFFFF');

  // 5. Pixel Arms, Orange Work Gloves & Forged-Steel Pixel Pickaxe (with uniform 1-unit dark pixel outline)
  const pickPhase = !isBuilding
    ? 'carry'
    : hammerSwingPhase < 0.32
      ? 'windup'
      : hammerSwingPhase < 0.68
        ? 'strike'
        : 'follow';

  // Back arm (-X) with full uniform outline
  b(-8, -14, 3, 6, ink);
  b(-7, -13, 2, 2, '#2563EB');
  b(-7, -11, 2, 2, '#D97706');

  if (pickPhase === 'windup') {
    b(4, -19, 4, 7, ink);
    b(5, -16, 2, 2, '#2563EB');
    b(5, -18, 2, 2, '#D97706');
    for (let s = 0; s < 5; s += 1) {
      b(5 + s, -19 - s, 4, 4, ink);
      b(6 + s, -18 - s, 2, 2, '#78350F');
    }
    b(8, -24, 6, 3, ink);
    b(9, -23, 4, 2, '#CBD5E1');
    b(10, -23, 2, 1, '#FFFFFF');
  } else if (pickPhase === 'strike') {
    b(4, -14, 5, 4, ink);
    b(5, -13, 3, 2, '#D97706');
    b(7, -14, 7, 4, ink);
    b(8, -13, 6, 2, '#78350F');
    b(12, -17, 4, 9, ink);
    b(13, -16, 2, 7, '#CBD5E1');
    b(14, -15, 1, 5, '#FFFFFF');
    b(8, -19, 4, 1, 'rgba(255, 243, 176, 0.85)');
  } else {
    // Classic carry/ready pose with uniform outline around arm, glove, handle, and blade
    b(4, -14, 4, 6, ink);
    b(5, -13, 2, 2, '#2563EB');
    b(5, -11, 2, 2, '#D97706');

    // Uniform outline around diagonal wooden pixel handle
    b(5, -13, 4, 4, ink);
    b(6, -14, 4, 4, ink);
    b(7, -15, 4, 4, ink);
    b(6, -12, 2, 2, '#78350F');
    b(7, -13, 2, 2, '#9A3412');
    b(8, -14, 2, 2, '#78350F');
    // Curved steel pixel pickaxe head (dark outline + silver-white pixel blade)
    b(7, -17, 6, 3, ink);
    b(10, -16, 4, 5, ink);
    b(8, -16, 4, 2, '#CBD5E1');
    b(9, -16, 2, 1, '#FFFFFF');
    b(11, -14, 2, 2, '#94A3B8');
  }

  ctx.restore();
}

export interface DrawRecreatedSpriteOptions {
  facing?: 1 | -1;
  hoverPhase?: number;
  tiltRad?: number;
}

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
    ctx.drawImage(c, Math.round(cx - w / 2), Math.round(cy - h / 2), Math.round(w), Math.round(h));
    return;
  }

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(Math.round(cx), Math.round(cy));
  ctx.rotate(tilt);
  if (facing < 0) {
    ctx.scale(-1, 1);
  }

  const u = size / 32;
  const ox = -16;
  const oy = -16;
  const spinFast = Math.sin(timeSec * 42);
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 10);
  const flicker = Math.sin(timeSec * 28) > 0;
  const navStrobe = Math.sin(timeSec * 11) > 0.22;

  switch (key) {
    case 'vehicle_drone_small': {
      pxOctagon(ctx, 0, 1, 14, u, `rgba(16, 232, 138, ${(0.18 + pulse * 0.08).toFixed(2)})`);
      px(ctx, ox + 10, oy + 16, 12, 4, u, 'rgba(103, 232, 249, 0.22)');
      px(ctx, ox + 8, oy + 20, 16, 5, u, 'rgba(103, 232, 249, 0.14)');
      px(ctx, ox + 2, oy + 8, 28, 6, u, '#04060F');
      px(ctx, ox + 3, oy + 9, 26, 4, u, '#334155');
      px(ctx, ox + 4, oy + 9, 24, 1, u, '#94A3B8');
      const rotW = Math.max(6, Math.round(7 + Math.abs(spinFast) * 6));
      px(ctx, ox + 5 - rotW / 2, oy + 5, rotW, 2, u, '#E0F2FE');
      px(ctx, ox + 27 - rotW / 2, oy + 5, rotW, 2, u, '#E0F2FE');
      px(ctx, ox + 4, oy + 8, 2, 2, u, navStrobe ? '#10E88A' : '#38BDF8');
      px(ctx, ox + 26, oy + 8, 2, 2, u, navStrobe ? '#FACC15' : '#38BDF8');
      px(ctx, ox + 4, oy + 14, 2, flicker ? 5 : 3, u, '#38BDF8');
      px(ctx, ox + 4.5, oy + 14, 1, 2, u, '#FFFFFF');
      px(ctx, ox + 26, oy + 14, 2, flicker ? 5 : 3, u, '#38BDF8');
      px(ctx, ox + 26.5, oy + 14, 1, 2, u, '#FFFFFF');
      px(ctx, ox + 7, oy + 6, 18, 10, u, '#04060F');
      px(ctx, ox + 8, oy + 7, 16, 8, u, '#F8FAFC');
      px(ctx, ox + 9, oy + 7, 14, 2, u, '#FFFFFF');
      px(ctx, ox + 9, oy + 13, 14, 2, u, '#10B981');
      px(ctx, ox + 10, oy + 9, 12, 3, u, pulse > 0.45 ? '#67F3FF' : '#06D6F2');
      px(ctx, ox + 11, oy + 9, 5, 1, u, '#FFFFFF');
      px(ctx, ox + 15, oy + 16, 2, 2, u, '#CBD5E1');
      px(ctx, ox + 8, oy + 18, 16, 9, u, '#04060F');
      px(ctx, ox + 9, oy + 19, 14, 7, u, '#FF6B1A');
      px(ctx, ox + 10, oy + 20, 12, 2, u, '#FEF08A');
      px(ctx, ox + 10, oy + 24, 12, 2, u, '#9A2E06');
      px(ctx, ox + 10, oy + 20, 3, 1, u, '#FFFFFF');
      break;
    }

    case 'vehicle_drone_cargo': {
      pxOctagon(ctx, 0, 1, 15, u, 'rgba(56, 189, 248, 0.22)');
      px(ctx, ox + 1, oy + 7, 30, 6, u, '#0F172A');
      px(ctx, ox + 2, oy + 8, 28, 4, u, '#1E293B');
      for (const tx of [3, 10, 21, 28]) {
        px(ctx, ox + tx - 1, oy + 4, 4, 7, u, '#475569');
        px(ctx, ox + tx - 1, oy + 5, flicker ? 4 : 2, 1, u, '#FFFFFF');
        px(ctx, ox + tx, oy + 11, 2, flicker ? 5 : 3, u, '#38BDF8');
        px(ctx, ox + tx, oy + 11, 1, 2, u, '#FFFFFF');
      }
      px(ctx, ox + 7, oy + 9, 18, 8, u, '#F8FAFC');
      px(ctx, ox + 8, oy + 10, 16, 2, u, '#FF6B1A');
      px(ctx, ox + 11, oy + 12, 10, 3, u, '#06D6F2');
      px(ctx, ox + 12, oy + 12, 5, 1, u, '#FFFFFF');
      px(ctx, ox + 15, oy + 6, 2, 2, u, navStrobe ? '#10E88A' : '#059669');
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
      px(ctx, ox + 25, oy + 13, 4, 5, u, 'rgba(254, 249, 195, 0.28)');
      px(ctx, ox + 29, oy + 12, 4, 8, u, 'rgba(254, 249, 195, 0.20)');
      const span = 14 + Math.round(Math.abs(spinFast) * 14);
      px(ctx, ox + 16 - span / 2, oy + 4, span, 2, u, '#F8FAFC');
      px(ctx, ox + 15, oy + 6, 2, 3, u, '#64748B');
      px(ctx, ox + 2, oy + 13, 9, 3, u, '#F8FAFC');
      px(ctx, ox + 1, oy + (flicker ? 9 : 11), 2, flicker ? 8 : 4, u, '#38BDF8');
      px(ctx, ox + 3, oy + 11, 2, 2, u, navStrobe ? '#FB7185' : '#9F1239');
      px(ctx, ox + 9, oy + 8, 17, 12, u, '#0F172A');
      px(ctx, ox + 10, oy + 9, 15, 10, u, '#F8FAFC');
      px(ctx, ox + 18, oy + 10, 6, 5, u, '#06D6F2');
      px(ctx, ox + 19, oy + 11, 3, 2, u, '#FFFFFF');
      px(ctx, ox + 10, oy + 16, 15, 2, u, '#FF6B1A');
      px(ctx, ox + 13, oy + 19, 2, 2, u, '#94A3B8');
      px(ctx, ox + 20, oy + 19, 2, 2, u, '#94A3B8');
      px(ctx, ox + 10, oy + 21, 16, 2, u, '#FACC15');
      const heliSway = Math.round(Math.sin(timeSec * 6.5));
      px(ctx, ox + 16, oy + 23, 2, 2, u, '#CBD5E1');
      px(ctx, ox + 11 + heliSway, oy + 24, 12, 6, u, '#090B16');
      px(ctx, ox + 12 + heliSway, oy + 25, 10, 4, u, '#FF6B1A');
      px(ctx, ox + 13 + heliSway, oy + 25, 8, 2, u, '#FEF08A');
      break;
    }

    case 'vehicle_heli_cargo': {
      px(ctx, ox + 28, oy + 13, 4, 5, u, 'rgba(254, 240, 138, 0.24)');
      px(ctx, ox + 32, oy + 12, 4, 8, u, 'rgba(254, 240, 138, 0.16)');
      const rotA = 10 + Math.round(Math.abs(spinFast) * 9);
      const rotB = 10 + Math.round(Math.abs(Math.cos(timeSec * 40)) * 9);
      px(ctx, ox + 7 - rotA / 2, oy + 3, rotA, 2, u, '#F8FAFC');
      px(ctx, ox + 25 - rotB / 2, oy + 3, rotB, 2, u, '#F8FAFC');
      px(ctx, ox + 6, oy + 5, 2, 4, u, '#64748B');
      px(ctx, ox + 24, oy + 5, 2, 4, u, '#64748B');
      px(ctx, ox + 2, oy + 7, 28, 11, u, '#0F172A');
      px(ctx, ox + 3, oy + 8, 26, 9, u, '#334155');
      px(ctx, ox + 4, oy + 9, 24, 3, u, '#94A3B8');
      px(ctx, ox + 9, oy + 14, 14, 2, u, '#FACC15');
      px(ctx, ox + 23, oy + 10, 5, 4, u, '#06D6F2');
      px(ctx, ox + 24, oy + 11, 2, 2, u, '#FFFFFF');
      px(ctx, ox + 5, oy + 11, 2, 2, u, navStrobe ? '#10E88A' : '#065F46');
      px(ctx, ox + 13, oy + 11, 2, 2, u, '#FEF08A');
      px(ctx, ox + 17, oy + 11, 2, 2, u, '#FEF08A');
      const sway = Math.round(Math.sin(timeSec * 5.2));
      px(ctx, ox + 10, oy + 17, 1, 5, u, '#E2E8F0');
      px(ctx, ox + 22, oy + 17, 1, 5, u, '#E2E8F0');
      px(ctx, ox + 5 + sway, oy + 21, 22, 9, u, '#090B16');
      px(ctx, ox + 6 + sway, oy + 22, 20, 7, u, '#FF6B1A');
      px(ctx, ox + 7 + sway, oy + 23, 18, 2, u, '#FEF08A');
      px(ctx, ox + 11 + sway, oy + 25, 10, 2, u, '#9A2E06');
      break;
    }

    case 'vehicle_plane_cargo': {
      px(ctx, ox + 2, oy + 5, 6, 9, u, '#0284C7');
      px(ctx, ox + 4, oy + 7, 4, 6, u, '#38BDF8');
      px(ctx, ox + 2, oy + 4, 2, 2, u, navStrobe ? '#FB7185' : '#881337');
      px(ctx, ox + 2, oy + 11, 28, 9, u, '#0F172A');
      px(ctx, ox + 3, oy + 12, 26, 7, u, '#F8FAFC');
      px(ctx, ox + 4, oy + 16, 23, 2, u, '#06D6F2');
      px(ctx, ox + 9, oy + 13, 2, 2, u, '#FEF08A');
      px(ctx, ox + 13, oy + 13, 2, 2, u, '#FEF08A');
      px(ctx, ox + 17, oy + 13, 2, 2, u, '#FEF08A');
      px(ctx, ox + 22, oy + 13, 6, 3, u, '#0F172A');
      px(ctx, ox + 23, oy + 13, 4, 2, u, '#67E8F9');
      px(ctx, ox + 9, oy + 15, 13, 5, u, '#94A3B8');
      px(ctx, ox + 11, oy + 19, 7, 3, u, '#334155');
      px(ctx, ox + 20, oy + 18, 2, 2, u, navStrobe ? '#10E88A' : '#047857');
      const jetLen = flicker ? 9 : 6;
      px(ctx, ox + 11 - jetLen, oy + 20, jetLen, 2, u, '#FF6B1A');
      px(ctx, ox + 12 - jetLen * 0.65, oy + 20, jetLen * 0.65, 1, u, '#FEF08A');
      px(ctx, ox + 2 - Math.round(jetLen * 0.75), oy + 14, Math.round(jetLen * 0.75), 2, u, '#38BDF8');
      break;
    }

    case 'vehicle_airship_giant': {
      pxOctagon(ctx, 0, 0, 15, u, `rgba(6, 214, 242, ${(0.16 + pulse * 0.08).toFixed(2)})`);
      px(ctx, ox + 1, oy + 5, 30, 15, u, '#090B16');
      px(ctx, ox + 3, oy + 7, 26, 11, u, '#334155');
      px(ctx, ox + 5, oy + 8, 21, 4, u, '#CBD5E1');
      px(ctx, ox + 9, oy + 7, 2, 12, u, '#06D6F2');
      px(ctx, ox + 21, oy + 7, 2, 12, u, '#06D6F2');
      px(ctx, ox + 13, oy + 10, 6, 6, u, pulse > 0.45 ? '#67F3FF' : '#06D6F2');
      px(ctx, ox + 15, oy + 11, 2, 4, u, '#FFFFFF');
      px(ctx, ox + 15, oy + 3, 2, 2, u, navStrobe ? '#FACC15' : '#CA8A04');
      px(ctx, ox + 29, oy + 12, 2, 2, u, '#10E88A');
      px(ctx, ox + 9, oy + 20, 14, 5, u, '#1E293B');
      px(ctx, ox + 11, oy + 21, 10, 2, u, '#67F3FF');
      px(ctx, ox + 7, oy + 25, 18, 4, u, '#FACC15');
      px(ctx, ox + 9, oy + 26, 14, 1, u, '#FEFCE8');
      px(ctx, ox + 0, oy + (flicker ? 7 : 10), 2, flicker ? 12 : 6, u, '#67F3FF');
      px(ctx, ox - 4, oy + 11, 4, 4, u, '#06D6F2');
      break;
    }

    case 'bomb_small': {
      pxOctagon(ctx, 0, 2, 14, u, `rgba(244, 63, 94, ${(0.22 + pulse * 0.14).toFixed(2)})`);
      px(ctx, ox + 18, oy + 5, 5, 4, u, '#94A3B8');
      px(ctx, ox + 21, oy + 2, 3, 3, u, '#FF6B1A');
      px(ctx, ox + (flicker ? 24 : 22), oy - 1, 4, 4, u, '#FFFFFF');
      px(ctx, ox + (flicker ? 26 : 24), oy + 3, 3, 2, u, '#FEF08A');
      px(ctx, ox + (flicker ? 21 : 25), oy - 2, 2, 2, u, '#FB7185');
      px(ctx, ox + (flicker ? 27 : 23), oy - 2, 2, 2, u, '#FF6B1A');
      px(ctx, ox + 7, oy + 7, 16, 20, u, '#04060F');
      px(ctx, ox + 5, oy + 9, 20, 16, u, '#04060F');
      px(ctx, ox + 8, oy + 8, 14, 18, u, '#64748B');
      px(ctx, ox + 6, oy + 10, 18, 14, u, '#64748B');
      px(ctx, ox + 9, oy + 9, 12, 16, u, '#1E293B');
      px(ctx, ox + 7, oy + 11, 16, 12, u, '#0F172A');
      px(ctx, ox + 7, oy + 16, 16, 3, u, '#DC2626');
      px(ctx, ox + 13, oy + 15, 4, 5, u, pulse > 0.45 ? '#FEF08A' : '#FB7185');
      px(ctx, ox + 14, oy + 16, 2, 3, u, '#FFFFFF');
      px(ctx, ox + 10, oy + 10, 4, 4, u, '#CBD5E1');
      px(ctx, ox + 11, oy + 11, 2, 2, u, '#FFFFFF');
      break;
    }

    case 'bomb_dynamite': {
      pxOctagon(ctx, 0, 1, 14, u, 'rgba(239, 68, 68, 0.22)');
      px(ctx, ox + 15, oy + 3, 2, 5, u, '#FDBA74');
      px(ctx, ox + (flicker ? 13 : 16), oy + 0, 4, 3, u, '#FFFFFF');
      px(ctx, ox + (flicker ? 17 : 12), oy + 2, 3, 2, u, '#FF6B1A');
      px(ctx, ox + 8, oy + 8, 5, 19, u, '#EF4444');
      px(ctx, ox + 14, oy + 7, 5, 20, u, '#F87171');
      px(ctx, ox + 20, oy + 8, 5, 19, u, '#DC2626');
      px(ctx, ox + 9, oy + 9, 1, 17, u, '#FCA5A5');
      px(ctx, ox + 15, oy + 8, 1, 18, u, '#FECACA');
      px(ctx, ox + 7, oy + 12, 19, 2, u, '#090B16');
      px(ctx, ox + 7, oy + 21, 19, 2, u, '#090B16');
      px(ctx, ox + 8, oy + 15, 17, 5, u, '#FEF3C7');
      px(ctx, ox + 10, oy + 17, 13, 1, u, '#B91C1C');
      break;
    }

    case 'bomb_tnt': {
      pxOctagon(ctx, 0, 1, 15, u, 'rgba(244, 63, 94, 0.22)');
      px(ctx, ox + 15, oy + 2, 2, 5, u, '#FF6B1A');
      px(ctx, ox + (flicker ? 13 : 16), oy + 0, 4, 3, u, '#FEF08A');
      px(ctx, ox + 5, oy + 7, 22, 21, u, '#450A0A');
      px(ctx, ox + 6, oy + 8, 20, 19, u, '#EF4444');
      px(ctx, ox + 6, oy + 8, 20, 2, u, '#FCA5A5');
      px(ctx, ox + 6, oy + 11, 20, 1, u, '#7F1D1D');
      px(ctx, ox + 6, oy + 23, 20, 1, u, '#7F1D1D');
      px(ctx, ox + 6, oy + 13, 20, 8, u, '#FEF9C3');
      px(ctx, ox + 8, oy + 14, 4, 2, u, '#18181B');
      px(ctx, ox + 9, oy + 14, 2, 6, u, '#18181B');
      px(ctx, ox + 13, oy + 14, 2, 6, u, '#18181B');
      px(ctx, ox + 15, oy + 16, 1, 2, u, '#18181B');
      px(ctx, ox + 16, oy + 14, 2, 6, u, '#18181B');
      px(ctx, ox + 19, oy + 14, 4, 2, u, '#18181B');
      px(ctx, ox + 20, oy + 14, 2, 6, u, '#18181B');
      break;
    }

    case 'bomb_barrel': {
      pxOctagon(ctx, 0, 1, 15, u, `rgba(255, 107, 26, ${(0.2 + pulse * 0.1).toFixed(2)})`);
      px(ctx, ox + 14, oy + 2, 4, 4, u, flicker ? '#FEF08A' : '#FF6B1A');
      px(ctx, ox + 7, oy + 6, 18, 22, u, '#090B16');
      px(ctx, ox + 8, oy + 7, 16, 20, u, '#DC2626');
      px(ctx, ox + 9, oy + 8, 2, 18, u, '#F87171');
      px(ctx, ox + 7, oy + 8, 18, 2, u, '#CBD5E1');
      px(ctx, ox + 7, oy + 16, 18, 2, u, '#94A3B8');
      px(ctx, ox + 7, oy + 24, 18, 2, u, '#CBD5E1');
      px(ctx, ox + 8, oy + 11, 16, 5, u, '#FACC15');
      px(ctx, ox + 10, oy + 11, 2, 5, u, '#0F172A');
      px(ctx, ox + 15, oy + 11, 2, 5, u, '#0F172A');
      px(ctx, ox + 20, oy + 11, 2, 5, u, '#0F172A');
      px(ctx, ox + 14, oy + 20, 4, 3, u, pulse > 0.5 ? '#FFFFFF' : '#FF6B1A');
      break;
    }

    case 'bomb_nuclear': {
      pxOctagon(ctx, 0, 0, 15, u, `rgba(163, 230, 53, ${(0.22 + pulse * 0.14).toFixed(2)})`);
      px(ctx, ox + 8, oy + 2, 16, 6, u, '#475569');
      px(ctx, ox + 10, oy + 3, 12, 4, u, '#CBD5E1');
      px(ctx, ox + 7, oy + 8, 18, 16, u, '#0F172A');
      px(ctx, ox + 8, oy + 9, 16, 14, u, '#3F6212');
      px(ctx, ox + 8, oy + 21, 16, 3, u, '#FACC15');
      px(ctx, ox + 10, oy + 24, 12, 3, u, '#1E293B');
      px(ctx, ox + 12, oy + 27, 8, 2, u, '#CBD5E1');
      const radCol = pulse > 0.45 ? '#D9F99D' : '#84CC16';
      px(ctx, ox + 14, oy + 14, 4, 4, u, radCol);
      px(ctx, ox + 11, oy + 11, 4, 3, u, radCol);
      px(ctx, ox + 17, oy + 11, 4, 3, u, radCol);
      px(ctx, ox + 14, oy + 17, 4, 3, u, radCol);
      px(ctx, ox + 15, oy + 15, 2, 2, u, '#0F172A');
      break;
    }

    case 'bomb_asteroid': {
      pxOctagon(ctx, 0, 0, 16, u, `rgba(255, 107, 26, ${(0.28 + pulse * 0.16).toFixed(2)})`);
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

    case 'ice_bomb': {
      pxOctagon(ctx, 0, 0, 15, u, `rgba(56, 189, 248, ${(0.26 + pulse * 0.16).toFixed(2)})`);
      px(ctx, ox + 14, oy + 2, 4, 28, u, '#E0F2FE');
      px(ctx, ox + 2, oy + 14, 28, 4, u, '#E0F2FE');
      px(ctx, ox + 6, oy + 6, 20, 20, u, '#0284C7');
      px(ctx, ox + 8, oy + 8, 16, 16, u, '#38BDF8');
      px(ctx, ox + 11, oy + 11, 10, 10, u, pulse > 0.5 ? '#FFFFFF' : '#BAE6FD');
      px(ctx, ox + 13, oy + 13, 6, 6, u, '#FFFFFF');
      const orbX = Math.round(Math.cos(timeSec * 6.5) * 11);
      const orbY = Math.round(Math.sin(timeSec * 6.5) * 11);
      px(ctx, 16 + ox + orbX - 1, 16 + oy + orbY - 1, 3, 3, u, '#FFFFFF');
      px(ctx, 16 + ox - orbX - 1, 16 + oy - orbY - 1, 3, 3, u, '#BAE6FD');
      break;
    }

    case 'energy_capsule': {
      pxOctagon(ctx, 0, 0, 15, u, `rgba(6, 214, 242, ${(0.26 + pulse * 0.16).toFixed(2)})`);
      const wake = flicker ? 9 : 5;
      px(ctx, ox + 3 - wake, oy + 13, wake + 2, 6, u, '#06D6F2');
      px(ctx, ox + 4 - Math.round(wake * 0.6), oy + 14, Math.round(wake * 0.6), 4, u, '#FFFFFF');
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
