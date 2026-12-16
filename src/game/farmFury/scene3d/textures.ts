import * as THREE from 'three';

export interface FarmProceduralTextures {
  barnFloorColor: THREE.CanvasTexture;
  barnFloorNormal: THREE.CanvasTexture;
  barnWoodColor: THREE.CanvasTexture;
  barnWoodNormal: THREE.CanvasTexture;
  rawWoodColor: THREE.CanvasTexture;
  rawWoodNormal: THREE.CanvasTexture;
  roofWoodColor: THREE.CanvasTexture;
  roofWoodNormal: THREE.CanvasTexture;
  coopSlatColor: THREE.CanvasTexture;
  coopSlatNormal: THREE.CanvasTexture;
  strawNestColor: THREE.CanvasTexture;
  strawNestNormal: THREE.CanvasTexture;
  wickerColor: THREE.CanvasTexture;
  wickerNormal: THREE.CanvasTexture;
  carijoFeatherColor: THREE.CanvasTexture;
  featherNormal: THREE.CanvasTexture;
  eggShellNormal: THREE.CanvasTexture;
  fabricNormal: THREE.CanvasTexture;
  metalNormal: THREE.CanvasTexture;
  nightSkyColor: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRand(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a grayscale heightfield canvas into a true tangent-space normal map (NoColorSpace)
 * using wrap-around Sobel finite differences so every 3D low-poly element has rich tactile relief.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = w;
  normalCanvas.height = h;
  const nCtx = normalCanvas.getContext('2d')!;
  const dstImg = nCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(dstImg, 0, 0);
  return configureTexture(
    new THREE.CanvasTexture(normalCanvas),
    false,
    repeatX,
    repeatY,
    maxAnisotropy,
  );
}

/**
 * Weathered wooden barn floor planks + normal map (clean floor so natural eggs stand out).
 */
function createBarnFloorTextures(maxAnisotropy: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 128;
  const rand = makeSeededRand(40933);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  ctx.fillStyle = '#4B3626';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#888888';
  hctx.fillRect(0, 0, size, size);

  const plankCount = 4;
  const plankH = size / plankCount;
  for (let p = 0; p < plankCount; p += 1) {
    const py = p * plankH;
    const tone = (rand() - 0.5) * 0.14;
    ctx.fillStyle = tone > 0 ? `rgba(215,178,140,${tone})` : `rgba(18,10,5,${-tone})`;
    ctx.fillRect(0, py, size, plankH);

    const hVal = Math.round(132 + tone * 80);
    hctx.fillStyle = `rgb(${hVal},${hVal},${hVal})`;
    hctx.fillRect(0, py, size, plankH);

    // Subtle wood grain fibers
    for (let g = 0; g < 8; g += 1) {
      const gy = py + 2 + rand() * (plankH - 4);
      ctx.strokeStyle = 'rgba(26, 15, 8, 0.24)';
      ctx.lineWidth = 0.8 + rand() * 0.8;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(size * 0.35, gy + (rand() - 0.5) * 2, size * 0.7, gy + (rand() - 0.5) * 2, size, gy);
      ctx.stroke();

      hctx.strokeStyle = g % 2 === 0 ? 'rgba(175,175,175,0.45)' : 'rgba(95,95,95,0.45)';
      hctx.beginPath();
      hctx.moveTo(0, gy);
      hctx.lineTo(size, gy);
      hctx.stroke();
    }

    // Deep plank seam
    ctx.fillStyle = 'rgba(16, 9, 4, 0.56)';
    ctx.fillRect(0, py, size, 2);
    hctx.fillStyle = '#202020';
    hctx.fillRect(0, py, size, 2);
  }

  for (let i = 0; i < 180; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const tone = rand();
    ctx.fillStyle = tone > 0.5 ? 'rgba(130, 100, 74, 0.18)' : 'rgba(42, 28, 18, 0.25)';
    ctx.fillRect(x, y, 2, 2);
    const bVal = Math.round(105 + tone * 55);
    hctx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    hctx.fillRect(x, y, 2, 2);
  }

  return {
    color: configureTexture(new THREE.CanvasTexture(colorCanvas), true, 12, 15, maxAnisotropy),
    normal: heightCanvasToNormalTexture(heightCanvas, 2.2, 12, 15, maxAnisotropy),
  };
}

function createWoodPlankTextures(
  baseHex: string,
  grainHex: string,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): { color: THREE.CanvasTexture; normal: THREE.CanvasTexture } {
  const size = 128;
  const rand = makeSeededRand(baseHex.charCodeAt(1) * 997 + repeatX * 37);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#929292';
  hctx.fillRect(0, 0, size, size);

  const plankCount = 6;
  const plankW = size / plankCount;

  for (let p = 0; p < plankCount; p += 1) {
    const px = p * plankW;
    const delta = (rand() - 0.5) * 0.14;
    ctx.fillStyle = delta > 0 ? `rgba(255,255,255,${delta})` : `rgba(0,0,0,${-delta})`;
    ctx.fillRect(px, 0, plankW, size);

    ctx.strokeStyle = grainHex;
    for (let g = 0; g < 10; g += 1) {
      const gx = px + 1.5 + rand() * (plankW - 3);
      ctx.globalAlpha = 0.18 + rand() * 0.2;
      ctx.lineWidth = 0.8 + rand();
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + (rand() - 0.5) * 2, size * 0.35, gx + (rand() - 0.5) * 2, size * 0.7, gx, size);
      ctx.stroke();

      hctx.strokeStyle = g % 2 === 0 ? 'rgba(185,185,185,0.4)' : 'rgba(95,95,95,0.4)';
      hctx.beginPath();
      hctx.moveTo(gx, 0);
      hctx.lineTo(gx, size);
      hctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.fillStyle = 'rgba(18, 7, 3, 0.55)';
    ctx.fillRect(px, 0, 2, size);
    hctx.fillStyle = '#1C1C1C';
    hctx.fillRect(px, 0, 2, size);
  }

  return {
    color: configureTexture(new THREE.CanvasTexture(colorCanvas), true, repeatX, repeatY, maxAnisotropy),
    normal: heightCanvasToNormalTexture(heightCanvas, 2.4, repeatX, repeatY, maxAnisotropy),
  };
}

function createCoopSlatTextures(maxAnisotropy: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  ctx.fillStyle = '#7A5032';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#969696';
  hctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  for (let r = 0; r < rows; r += 1) {
    const ry = r * rowH;
    ctx.fillStyle = r % 2 === 0 ? 'rgba(255,230,195,0.08)' : 'rgba(20,10,5,0.09)';
    ctx.fillRect(0, ry, size, rowH);
    ctx.fillStyle = 'rgba(22,11,4,0.58)';
    ctx.fillRect(0, ry, size, 2);

    hctx.fillStyle = r % 2 === 0 ? '#A4A4A4' : '#8A8A8A';
    hctx.fillRect(0, ry + 2, size, rowH - 2);
    hctx.fillStyle = '#1E1E1E';
    hctx.fillRect(0, ry, size, 2);
  }

  return {
    color: configureTexture(new THREE.CanvasTexture(colorCanvas), true, 2, 2, maxAnisotropy),
    normal: heightCanvasToNormalTexture(heightCanvas, 2.3, 2, 2, maxAnisotropy),
  };
}

/**
 * Golden woven straw texture + normal map strictly for the cozy nesting boxes inside each coop.
 */
function createStrawNestTextures(maxAnisotropy: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 128;
  const rand = makeSeededRand(77213);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  ctx.fillStyle = '#B98C3E';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#505050';
  hctx.fillRect(0, 0, size, size);

  const palette = ['#DFB65C', '#C99B42', '#EAD080', '#9E7128', '#D3A64C'];
  for (let i = 0; i < 240; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 14 + rand() * 24;
    const ang = rand() * Math.PI * 2;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;

    ctx.strokeStyle = palette[i % palette.length];
    ctx.lineWidth = 1.4 + rand() * 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const hShade = Math.round(135 + rand() * 115);
    hctx.strokeStyle = `rgb(${hShade},${hShade},${hShade})`;
    hctx.lineWidth = 1.8 + rand() * 1.4;
    hctx.beginPath();
    hctx.moveTo(x, y);
    hctx.lineTo(x2, y2);
    hctx.stroke();
  }

  return {
    color: configureTexture(new THREE.CanvasTexture(colorCanvas), true, 2, 2, maxAnisotropy),
    normal: heightCanvasToNormalTexture(heightCanvas, 2.8, 2, 2, maxAnisotropy),
  };
}

/**
 * Woven wicker texture + deep basket-weave normal map for the player's egg harvest basket.
 */
function createWickerBasketTextures(maxAnisotropy: number): {
  color: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 128;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  ctx.fillStyle = '#8F5E30';
  ctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#303030';
  hctx.fillRect(0, 0, size, size);

  const cell = 16;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell) + (y / cell)) % 2 === 0;
      ctx.fillStyle = alt ? '#C58E4F' : '#855429';
      ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      ctx.fillStyle = alt ? 'rgba(255,235,190,0.22)' : 'rgba(25,12,4,0.26)';
      ctx.fillRect(x + 2, y + 2, cell - 4, 4);

      hctx.fillStyle = alt ? '#DCDCDC' : '#929292';
      hctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
      hctx.fillStyle = '#FFFFFF';
      hctx.fillRect(x + 3, y + 3, cell - 6, cell - 6);
    }
  }

  return {
    color: configureTexture(new THREE.CanvasTexture(colorCanvas), true, 3, 2, maxAnisotropy),
    normal: heightCanvasToNormalTexture(heightCanvas, 2.7, 3, 2, maxAnisotropy),
  };
}

/**
 * Authentic Carijó (barred Plymouth Rock speckled black/white) plumage texture + organic feather normal map.
 */
function createFeatherTextures(maxAnisotropy: number): {
  carijoColor: THREE.CanvasTexture;
  featherNormal: THREE.CanvasTexture;
} {
  const size = 128;
  const rand = makeSeededRand(55211);

  const carijoCanvas = document.createElement('canvas');
  carijoCanvas.width = size;
  carijoCanvas.height = size;
  const cctx = carijoCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hctx = heightCanvas.getContext('2d')!;

  cctx.fillStyle = '#2B2E34';
  cctx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#707070';
  hctx.fillRect(0, 0, size, size);

  // Scalloped barred plumage rows (classic Brazilian "galinha carijó" pattern)
  const rows = 10;
  const cols = 8;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r += 1) {
    const offset = (r % 2) * (cw * 0.5);
    for (let c = -1; c <= cols; c += 1) {
      const cx = c * cw + offset;
      const cy = r * rh;

      // Carijó alternating slate-black & crisp off-white feather bars
      cctx.fillStyle = '#EAE6DC';
      cctx.beginPath();
      cctx.ellipse(cx + cw * 0.5, cy + rh * 0.45, cw * 0.48, rh * 0.48, 0, 0, Math.PI * 2);
      cctx.fill();

      cctx.fillStyle = '#24272D';
      cctx.beginPath();
      cctx.ellipse(cx + cw * 0.5, cy + rh * 0.25, cw * 0.44, rh * 0.28, 0, 0, Math.PI * 2);
      cctx.fill();

      // Feather barb height ridge for all chickens
      const g = hctx.createRadialGradient(
        cx + cw * 0.5,
        cy + rh * 0.45,
        1,
        cx + cw * 0.5,
        cy + rh * 0.5,
        cw * 0.55,
      );
      g.addColorStop(0, '#EBEBEB');
      g.addColorStop(0.7, '#989898');
      g.addColorStop(1, '#3A3A3A');
      hctx.fillStyle = g;
      hctx.beginPath();
      hctx.ellipse(cx + cw * 0.5, cy + rh * 0.5, cw * 0.52, rh * 0.55, 0, 0, Math.PI * 2);
      hctx.fill();
    }
  }

  // Fine barb striations
  for (let i = 0; i < 80; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    hctx.fillStyle = 'rgba(220,220,220,0.22)';
    hctx.fillRect(x, y, 1, 5);
  }

  return {
    carijoColor: configureTexture(new THREE.CanvasTexture(carijoCanvas), true, 2, 2, maxAnisotropy),
    featherNormal: heightCanvasToNormalTexture(heightCanvas, 1.9, 2, 2, maxAnisotropy),
  };
}

/**
 * Fine natural porous eggshell normal map applied to all oval eggs.
 */
function createEggShellNormalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const rand = makeSeededRand(18311);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 420; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const v = Math.round(112 + rand() * 32);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 2, 2);
  }
  return heightCanvasToNormalTexture(canvas, 1.15, 2, 2, maxAnisotropy);
}

/**
 * Tactile woven denim/fabric normal map for Hero Farmers & clothing.
 */
function createFabricNormalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = '#A8A8A8';
    ctx.fillRect(0, y, size, 2);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = 'rgba(70,70,70,0.45)';
    ctx.fillRect(x, 0, 2, size);
  }
  return heightCanvasToNormalTexture(canvas, 1.4, 3, 3, maxAnisotropy);
}

/**
 * Brushed galvanized metal normal map for wall feeders, waterers, hinges, and lantern shades.
 */
function createMetalNormalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const rand = makeSeededRand(99103);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 1) {
    const v = Math.round(116 + rand() * 28);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, size, 1);
  }
  return heightCanvasToNormalTexture(canvas, 1.25, 2, 2, maxAnisotropy);
}

/**
 * Cozy twilight-indigo night sky with stars and a soft crescent moon halo
 * visible outside the ajar entrance barn door and ajar windows.
 */
function createNightSkyTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const rand = makeSeededRand(31415);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#070E24');
  grad.addColorStop(0.55, '#112248');
  grad.addColorStop(1, '#1C315B');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Soft moon glow
  const moonGrad = ctx.createRadialGradient(size * 0.72, size * 0.28, 4, size * 0.72, size * 0.28, 64);
  moonGrad.addColorStop(0, 'rgba(225, 240, 255, 0.92)');
  moonGrad.addColorStop(0.28, 'rgba(155, 195, 250, 0.35)');
  moonGrad.addColorStop(1, 'rgba(20, 40, 85, 0)');
  ctx.fillStyle = moonGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle stars
  for (let i = 0; i < 95; i += 1) {
    const x = rand() * size;
    const y = rand() * size * 0.78;
    const r = 0.7 + rand() * 1.3;
    ctx.fillStyle = `rgba(235, 244, 255, ${0.45 + rand() * 0.55})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTexture(new THREE.CanvasTexture(canvas), true, 1, 1, maxAnisotropy);
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(8, 5, 3, 0.76)');
  grad.addColorStop(0.54, 'rgba(8, 5, 3, 0.34)');
  grad.addColorStop(1, 'rgba(8, 5, 3, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createFarmProceduralTextures(
  maxAnisotropy: number,
  options?: { isMobile?: boolean },
): FarmProceduralTextures {
  const effectiveAniso = Math.min(options?.isMobile ? 2 : 4, Math.max(1, maxAnisotropy));
  const floor = createBarnFloorTextures(effectiveAniso);
  const barnWood = createWoodPlankTextures('#8C2D24', '#4A1410', 10, 2, effectiveAniso);
  const rawWood = createWoodPlankTextures('#875530', '#4A2B15', 2, 1, effectiveAniso);
  const roofWood = createWoodPlankTextures('#4C2F1A', '#2B180B', 8, 6, effectiveAniso);
  const coopSlat = createCoopSlatTextures(effectiveAniso);
  const strawNest = createStrawNestTextures(effectiveAniso);
  const wicker = createWickerBasketTextures(effectiveAniso);
  const feathers = createFeatherTextures(effectiveAniso);
  const eggShellNormal = createEggShellNormalTexture(effectiveAniso);
  const fabricNormal = createFabricNormalTexture(effectiveAniso);
  const metalNormal = createMetalNormalTexture(effectiveAniso);
  const nightSkyColor = createNightSkyTexture(effectiveAniso);
  const contactShadow = createContactShadowTexture();

  return {
    barnFloorColor: floor.color,
    barnFloorNormal: floor.normal,
    barnWoodColor: barnWood.color,
    barnWoodNormal: barnWood.normal,
    rawWoodColor: rawWood.color,
    rawWoodNormal: rawWood.normal,
    roofWoodColor: roofWood.color,
    roofWoodNormal: roofWood.normal,
    coopSlatColor: coopSlat.color,
    coopSlatNormal: coopSlat.normal,
    strawNestColor: strawNest.color,
    strawNestNormal: strawNest.normal,
    wickerColor: wicker.color,
    wickerNormal: wicker.normal,
    carijoFeatherColor: feathers.carijoColor,
    featherNormal: feathers.featherNormal,
    eggShellNormal,
    fabricNormal,
    metalNormal,
    nightSkyColor,
    contactShadow,
    dispose: () => {
      floor.color.dispose();
      floor.normal.dispose();
      barnWood.color.dispose();
      barnWood.normal.dispose();
      rawWood.color.dispose();
      rawWood.normal.dispose();
      roofWood.color.dispose();
      roofWood.normal.dispose();
      coopSlat.color.dispose();
      coopSlat.normal.dispose();
      strawNest.color.dispose();
      strawNest.normal.dispose();
      wicker.color.dispose();
      wicker.normal.dispose();
      feathers.carijoColor.dispose();
      feathers.featherNormal.dispose();
      eggShellNormal.dispose();
      fabricNormal.dispose();
      metalNormal.dispose();
      nightSkyColor.dispose();
      contactShadow.dispose();
    },
  };
}
