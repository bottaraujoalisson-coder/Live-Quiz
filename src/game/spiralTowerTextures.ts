import * as THREE from 'three';

// Fast deterministic 32-bit integer hash in [0, 1) — ~8x faster than Math.sin per pixel
function hash2D(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(Math.trunc(seed * 100), 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/**
 * Tileable 2D smooth value noise with exact integer period for zero-seam textures.
 */
function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const px = ((x % period) + period) % period;
  const py = ((y % period) + period) % period;
  const ix = Math.floor(px);
  const iy = Math.floor(py);
  const fx = px - ix;
  const fy = py - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const ix1 = (ix + 1) % period;
  const iy1 = (iy + 1) % period;

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix1, iy, seed);
  const c = hash2D(ix, iy1, seed);
  const d = hash2D(ix1, iy1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/**
 * Tileable multi-octave fractal Brownian motion in [0, 1].
 */
function tileableFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
): number {
  let value = 0;
  let amp = 0.5;
  let freq = basePeriod;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    value += amp * tileableValueNoise(u * freq, v * freq, freq, seed + o * 19.3);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return value / norm;
}

/**
 * Converts a greyscale height canvas into a true tangent-space RGB Normal Map using a seamless 3x3 Sobel kernel.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hctx = heightCanvas.getContext('2d');
  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext('2d');

  if (hctx && octx) {
    const src = hctx.getImageData(0, 0, w, h).data;
    const dstImg = octx.createImageData(w, h);
    const dst = dstImg.data;
    const wMask = w - 1;
    const hMask = h - 1;

    const sample = (x: number, y: number) => {
      const wx = x & wMask;
      const wy = y & hMask;
      return src[(wy * w + wx) * 4] / 255;
    };

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const tl = sample(x - 1, y - 1);
        const t = sample(x, y - 1);
        const tr = sample(x + 1, y - 1);
        const l = sample(x - 1, y);
        const r = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const b = sample(x, y + 1);
        const br = sample(x + 1, y + 1);

        const dX = tr + 2 * r + br - (tl + 2 * l + bl);
        const dY = bl + 2 * b + br - (tl + 2 * t + tr);

        let nx = -dX * strength;
        let ny = -dY * strength;
        let nz = 1.0;
        const invLen = 1 / Math.hypot(nx, ny, nz);
        nx *= invLen;
        ny *= invLen;
        nz *= invLen;

        const idx = (y * w + x) * 4;
        dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    octx.putImageData(dstImg, 0, 0);
  }

  const outImg = octx ? octx.getImageData(0, 0, w, h) : null;
  const rawBytes = outImg
    ? new Uint8Array(outImg.data.buffer.slice(0))
    : new Uint8Array(w * h * 4);

  const tex = new THREE.DataTexture(rawBytes, w, h, THREE.RGBAFormat);
  // Linear data texture — do NOT set SRGBColorSpace on normal maps
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  maxAnisotropy: number,
): THREE.DataTexture {
  const ctx = canvas.getContext('2d');
  const img = ctx ? ctx.getImageData(0, 0, canvas.width, canvas.height) : null;
  const rawBytes = img
    ? new Uint8Array(img.data.buffer.slice(0))
    : new Uint8Array(canvas.width * canvas.height * 4);

  const tex = new THREE.DataTexture(rawBytes, canvas.width, canvas.height, THREE.RGBAFormat);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function cloneTextureWithRepeat(
  source: THREE.DataTexture,
  repeatX: number,
  repeatY: number,
): THREE.DataTexture {
  const srcImg = source.image as { data: Uint8Array; width: number; height: number };
  const cloned = new THREE.DataTexture(
    srcImg.data,
    srcImg.width,
    srcImg.height,
    THREE.RGBAFormat,
  );
  cloned.colorSpace = source.colorSpace;
  cloned.flipY = true;
  cloned.generateMipmaps = true;
  cloned.minFilter = THREE.LinearMipmapLinearFilter;
  cloned.magFilter = THREE.LinearFilter;
  cloned.wrapS = THREE.RepeatWrapping;
  cloned.wrapT = THREE.RepeatWrapping;
  cloned.repeat.set(repeatX, repeatY);
  cloned.anisotropy = source.anisotropy;
  cloned.needsUpdate = true;
  return cloned;
}

/**
 * 1. Ornate Carved Sky-Stone Platform PBR Set (256x256 — crisp detail, 4x faster generation).
 * Neutral light stone albedo multiplies cleanly with each platform's vivid per-step instanceColor,
 * while deep mortar channels, chiseled masonry blocks, geometric border filigree, and metallic studs
 * catch rich directional highlights via real Sobel normalMap + roughnessMap + metalnessMap.
 */
function buildCarvedPlatformTextures(maxAniso: number) {
  const size = 256;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rctx = rough.getContext('2d')!;

  const metal = document.createElement('canvas');
  metal.width = size;
  metal.height = size;
  const mctx = metal.getContext('2d')!;

  const aImg = actx.createImageData(size, size);
  const hImg = hctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const mImg = mctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = tileableFbm(u, v, 6, 2, 1.7);
      const n2 = tileableValueNoise(u * 12, v * 12, 12, 9.2);
      const radial = Math.hypot(u - 0.5, v - 0.5);
      const centerGlow = Math.max(0, 1 - radial * 1.15) * 10;

      // Calibrated sky-stone albedo (194..228) so per-platform jewel tones stay deeply saturated without washing out under GPU IBL
      const stoneLuma = Math.max(
        194,
        Math.min(228, Math.round(208 + (n1 - 0.5) * 20 + (n2 - 0.5) * 12 + centerGlow)),
      );
      const heightVal = Math.max(
        125,
        Math.min(228, Math.round(176 + (n1 - 0.5) * 28 + (n2 - 0.5) * 16)),
      );
      const roughVal = Math.max(
        96,
        Math.min(188, Math.round(138 + (1 - n1) * 34)),
      );

      const idx = (y * size + x) * 4;
      aImg.data[idx] = stoneLuma;
      aImg.data[idx + 1] = Math.min(255, stoneLuma + 1);
      aImg.data[idx + 2] = Math.min(255, stoneLuma + 3);
      aImg.data[idx + 3] = 255;

      hImg.data[idx] = heightVal;
      hImg.data[idx + 1] = heightVal;
      hImg.data[idx + 2] = heightVal;
      hImg.data[idx + 3] = 255;

      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;

      mImg.data[idx] = 16;
      mImg.data[idx + 1] = 16;
      mImg.data[idx + 2] = 16;
      mImg.data[idx + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  hctx.putImageData(hImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  mctx.putImageData(mImg, 0, 0);

  // Smooth anti-aliased architectural bevel frame (scaled cleanly for 256x256)
  const pad = 19;
  actx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
  actx.lineWidth = 4;
  actx.strokeRect(3, 3, size - 6, size - 6);

  hctx.strokeStyle = '#505050';
  hctx.lineWidth = 4;
  hctx.strokeRect(3, 3, size - 6, size - 6);

  // Crisp satin perimeter trim (balanced so edges pop without bleaching)
  actx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
  actx.lineWidth = 11;
  actx.strokeRect(11, 11, size - 22, size - 22);

  hctx.strokeStyle = '#efefef';
  hctx.lineWidth = 10;
  hctx.strokeRect(11, 11, size - 22, size - 22);

  // Clean recessed inner border groove
  actx.strokeStyle = 'rgba(30, 41, 59, 0.22)';
  actx.lineWidth = 2;
  actx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  hctx.strokeStyle = '#484848';
  hctx.lineWidth = 3;
  hctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);
  rctx.strokeStyle = '#c8c8c8';
  rctx.lineWidth = 3;
  rctx.strokeRect(pad, pad, size - pad * 2, size - pad * 2);

  // Smooth ashlar tile grid inside the carved frame
  const innerStart = pad + 2;
  const innerSize = size - (pad + 2) * 2;
  const rows = 3;
  const rowH = innerSize / rows;
  for (let r = 0; r < rows; r++) {
    const y0 = innerStart + r * rowH;
    const cols = r % 2 === 0 ? 2 : 3;
    const colW = innerSize / cols;

    for (let c = 0; c < cols; c++) {
      const x0 = innerStart + c * colW;
      const toneShift = (hash2D(c, r, 88) - 0.5) * 12;
      actx.fillStyle =
        toneShift >= 0
          ? `rgba(255, 255, 255, ${Math.min(0.14, toneShift / 100)})`
          : `rgba(30, 41, 59, ${Math.min(0.06, -toneShift / 180)})`;
      actx.fillRect(x0 + 2, y0 + 2, colW - 4, rowH - 4);

      actx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      actx.lineWidth = 1.5;
      actx.beginPath();
      actx.moveTo(x0 + 2, y0 + rowH - 2);
      actx.lineTo(x0 + 2, y0 + 2);
      actx.lineTo(x0 + colW - 2, y0 + 2);
      actx.stroke();

      actx.strokeStyle = 'rgba(30, 41, 59, 0.14)';
      actx.lineWidth = 1.5;
      actx.strokeRect(x0 + 1, y0 + 1, colW - 2, rowH - 2);

      hctx.strokeStyle = '#707070';
      hctx.lineWidth = 2;
      hctx.strokeRect(x0 + 1, y0 + 1, colW - 2, rowH - 2);

      rctx.strokeStyle = '#bcbcbc';
      rctx.lineWidth = 2;
      rctx.strokeRect(x0 + 1, y0 + 1, colW - 2, rowH - 2);
    }
  }

  // Corner keystones with polished metallic studs
  const corners = [
    [11, 11],
    [size - 11, 11],
    [11, size - 11],
    [size - 11, size - 11],
  ];
  for (const [kx, ky] of corners) {
    actx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    actx.fillRect(kx - 7, ky - 7, 14, 14);
    actx.strokeStyle = 'rgba(30, 41, 59, 0.24)';
    actx.lineWidth = 1;
    actx.strokeRect(kx - 7, ky - 7, 14, 14);

    actx.fillStyle = '#f8fafc';
    actx.beginPath();
    actx.arc(kx, ky, 3, 0, Math.PI * 2);
    actx.fill();

    hctx.fillStyle = '#ffffff';
    hctx.beginPath();
    hctx.arc(kx, ky, 3.5, 0, Math.PI * 2);
    hctx.fill();

    mctx.fillStyle = '#f0f0f0';
    mctx.beginPath();
    mctx.arc(kx, ky, 3.5, 0, Math.PI * 2);
    mctx.fill();

    rctx.fillStyle = '#282828';
    rctx.beginPath();
    rctx.arc(kx, ky, 3.5, 0, Math.PI * 2);
    rctx.fill();
  }

  return {
    map: finalizeTexture(albedo, true, 1, 1, maxAniso),
    normalMap: heightCanvasToNormalTexture(height, 2.0, 1, 1, maxAniso),
    roughnessMap: finalizeTexture(rough, false, 1, 1, maxAniso),
    metalnessMap: finalizeTexture(metal, false, 1, 1, maxAniso),
  };
}

/**
 * 2. Lush Multi-Layer Meadow Turf PBR Set (256x256, 100% seamless fBm + grass blades + clover + soil).
 */
function buildMeadowGrassTextures(maxAniso: number, repeat = 18) {
  const size = 128;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rctx = rough.getContext('2d')!;

  const aImg = actx.createImageData(size, size);
  const hImg = hctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 4, 2, 2.3);
      const mid = tileableValueNoise(u * 10, v * 10, 10, 14.1);
      const fine = tileableValueNoise(u * 20, v * 20, 20, 41.7);

      // Rich, lush emerald-spring meadow palette with strong botanical depth
      const r = Math.round(28 + macro * 38 + mid * 16 + fine * 8);
      const g = Math.round(98 + macro * 54 + mid * 20 + fine * 10);
      const b = Math.round(34 + macro * 22 + mid * 10);

      const hv = Math.max(60, Math.min(225, Math.round(115 + macro * 52 + mid * 35 + fine * 18)));
      const rv = Math.max(145, Math.min(235, Math.round(176 + (1 - macro) * 38)));

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.max(0, Math.min(255, r));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      aImg.data[idx + 3] = 255;

      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;

      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  hctx.putImageData(hImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Sunlit emerald clover & rich forest-moss patches
  for (let i = 0; i < 24; i++) {
    const cx = hash2D(i, 1, 55) * size;
    const cy = hash2D(i, 2, 55) * size;
    const rad = 6 + hash2D(i, 3, 55) * 12;
    const grad = actx.createRadialGradient(cx, cy, 1, cx, cy, rad);
    if (i % 2 === 0) {
      grad.addColorStop(0, 'rgba(74, 222, 128, 0.24)');
      grad.addColorStop(1, 'rgba(74, 222, 128, 0)');
    } else {
      grad.addColorStop(0, 'rgba(20, 83, 45, 0.26)');
      grad.addColorStop(1, 'rgba(20, 83, 45, 0)');
    }
    actx.fillStyle = grad;
    actx.beginPath();
    actx.arc(cx, cy, rad, 0, Math.PI * 2);
    actx.fill();
  }

  return {
    map: finalizeTexture(albedo, true, repeat, repeat, maxAniso),
    normalMap: heightCanvasToNormalTexture(height, 1.6, repeat, repeat, maxAniso),
    roughnessMap: finalizeTexture(rough, false, repeat, repeat, maxAniso),
  };
}

/**
 * 3. Ornate Radial Sunburst Stone Courtyard PBR Set (128x128) directly under Step #1.
 */
function buildSunburstPlazaTextures(maxAniso: number) {
  const size = 128;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rctx = rough.getContext('2d')!;

  const cx = size * 0.5;
  const cy = size * 0.5;

  actx.fillStyle = '#3f4b44';
  actx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#262626';
  hctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#ededed';
  rctx.fillRect(0, 0, size, size);

  const ringCount = 9;
  const maxR = size * 0.49;
  for (let rIdx = 0; rIdx < ringCount; rIdx++) {
    const r0 = (rIdx / ringCount) * maxR + 0.8;
    const r1 = ((rIdx + 1) / ringCount) * maxR - 0.9;
    const segments = Math.max(8, Math.round(10 + rIdx * 5));
    const angleOffset = (rIdx % 2) * (Math.PI / segments);

    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2 + angleOffset + 0.015;
      const a1 = ((s + 1) / segments) * Math.PI * 2 + angleOffset - 0.015;
      const rnd = hash2D(rIdx, s, 63);

      const warm = (rIdx + s) % 3 === 0;
      const baseR = warm ? 156 + rnd * 26 : 134 + rnd * 24;
      const baseG = warm ? 152 + rnd * 22 : 142 + rnd * 24;
      const baseB = warm ? 142 + rnd * 20 : 152 + rnd * 24;

      const drawSector = (ctx: CanvasRenderingContext2D, fill: string) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(cx, cy, r1, a0, a1);
        ctx.arc(cx, cy, r0, a1, a0, true);
        ctx.closePath();
        ctx.fill();
      };

      drawSector(actx, `rgb(${Math.round(baseR)}, ${Math.round(baseG)}, ${Math.round(baseB)})`);
      const hv = Math.round(168 + rnd * 46);
      drawSector(hctx, `rgb(${hv}, ${hv}, ${hv})`);
      const rv = Math.round(135 + (1 - rnd) * 55);
      drawSector(rctx, `rgb(${rv}, ${rv}, ${rv})`);

      actx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      actx.lineWidth = 0.8;
      actx.beginPath();
      actx.arc(cx, cy, r1 - 0.5, a0, a1);
      actx.stroke();
    }
  }

  for (let i = 0; i < 450; i++) {
    const px = hash2D(i, 1, 77) * size;
    const py = hash2D(i, 2, 77) * size;
    const dark = i % 2 === 0;
    actx.fillStyle = dark ? 'rgba(30, 41, 59, 0.14)' : 'rgba(255, 255, 255, 0.14)';
    actx.fillRect(px, py, 1, 1);
    hctx.fillStyle = dark ? 'rgba(90,90,90,0.35)' : 'rgba(225,225,225,0.35)';
    hctx.fillRect(px, py, 1, 1);
  }

  actx.strokeStyle = '#cbd5e1';
  actx.lineWidth = 2.5;
  actx.beginPath();
  actx.arc(cx, cy, maxR - 1.5, 0, Math.PI * 2);
  actx.stroke();
  actx.strokeStyle = 'rgba(30, 41, 59, 0.5)';
  actx.lineWidth = 1;
  actx.beginPath();
  actx.arc(cx, cy, maxR - 3, 0, Math.PI * 2);
  actx.stroke();

  hctx.strokeStyle = '#f0f0f0';
  hctx.lineWidth = 2.5;
  hctx.beginPath();
  hctx.arc(cx, cy, maxR - 1.5, 0, Math.PI * 2);
  hctx.stroke();

  return {
    map: finalizeTexture(albedo, true, 1, 1, maxAniso),
    normalMap: heightCanvasToNormalTexture(height, 3.2, 1, 1, maxAniso),
    roughnessMap: finalizeTexture(rough, false, 1, 1, maxAniso),
  };
}

/**
 * 4. Deeply Furrowed Pine Tree Bark PBR Set (128x128).
 */
function buildTreeBarkTextures(maxAniso: number) {
  const size = 128;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  const aImg = actx.createImageData(size, size);
  const hImg = hctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const ridge = tileableFbm(u * 2.5, v * 0.45, 8, 2, 17.5);
      const fissure = Math.pow(Math.sin((u * 16 + ridge * 3.2) * Math.PI) * 0.5 + 0.5, 1.8);
      const fine = hash2D(x, y, 91) * 0.08;
      const t = Math.max(0, Math.min(1, ridge * 0.55 + fissure * 0.45 - fine));

      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.round(52 + t * 76);
      aImg.data[idx + 1] = Math.round(34 + t * 50);
      aImg.data[idx + 2] = Math.round(22 + t * 30);
      aImg.data[idx + 3] = 255;

      const hv = Math.round(35 + t * 205);
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  hctx.putImageData(hImg, 0, 0);

  return {
    map: finalizeTexture(albedo, true, 1, 2, maxAniso),
    normalMap: heightCanvasToNormalTexture(height, 3.4, 1, 2, maxAniso),
  };
}

/**
 * 5. Layered Evergreen Pine Foliage PBR Set (128x128).
 */
function buildPineFoliageTextures(maxAniso: number) {
  const size = 128;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  actx.fillStyle = '#1f5e2c';
  actx.fillRect(0, 0, size, size);
  hctx.fillStyle = '#484848';
  hctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const cx = hash2D(i, 1, 144) * size;
    const cy = hash2D(i, 2, 144) * size;
    const shade = hash2D(i, 3, 144);
    const col =
      shade < 0.33
        ? '#1a4f26'
        : shade < 0.68
          ? '#2c7a38'
          : '#469e46';
    const hcol = shade < 0.4 ? '#888888' : '#dcdcdc';

    for (let n = -2; n <= 2; n++) {
      const ang = Math.PI * 0.5 + n * 0.28 + (shade - 0.5) * 0.25;
      const len = 5 + (2 - Math.abs(n)) * 1.8;
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;

      actx.strokeStyle = col;
      actx.lineWidth = 1.4;
      actx.beginPath();
      actx.moveTo(cx, cy);
      actx.lineTo(ex, ey);
      actx.stroke();

      hctx.strokeStyle = hcol;
      hctx.lineWidth = 1.4;
      actx.beginPath();
      hctx.beginPath();
      hctx.moveTo(cx, cy);
      hctx.lineTo(ex, ey);
      hctx.stroke();
    }
  }

  return {
    map: finalizeTexture(albedo, true, 2, 2, maxAniso),
    normalMap: heightCanvasToNormalTexture(height, 2.8, 2, 2, maxAniso),
  };
}

/**
 * 6. Weathered Mossy Granite Rock PBR Set (128x128) for natural ground outcrops.
 */
function buildMossyRockTextures(maxAniso: number) {
  const size = 128;
  const albedo = document.createElement('canvas');
  albedo.width = size;
  albedo.height = size;
  const actx = albedo.getContext('2d')!;

  const height = document.createElement('canvas');
  height.width = size;
  height.height = size;
  const hctx = height.getContext('2d')!;

  const aImg = actx.createImageData(size, size);
  const hImg = hctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = tileableFbm(u, v, 6, 2, 211);
      const crack = Math.pow(Math.abs(tileableFbm(u, v, 10, 2, 223) - 0.5) * 2, 0.45);
      const mossMask = Math.max(0, Math.min(1, (tileableFbm(u, v, 4, 2, 251) - 0.56) * 4.5));

      const stone = Math.round((88 + n1 * 76) * (0.65 + crack * 0.35));
      const r = Math.round(stone * (1 - mossMask) + 64 * mossMask);
      const g = Math.round((stone + 3) * (1 - mossMask) + 124 * mossMask);
      const b = Math.round((stone + 8) * (1 - mossMask) + 52 * mossMask);

      const idx = (y * size + x) * 4;
      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      const hv = Math.round(40 + crack * 145 + n1 * 60);
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;
    }
  }
  actx.putImageData(aImg, 0, 0);
  hctx.putImageData(hImg, 0, 0);

  return {
    map: finalizeTexture(albedo, true, 1, 1, maxAniso),
    normalMap: heightCanvasToNormalTexture(height, 3.2, 1, 1, maxAniso),
  };
}

/**
 * 7. Hero Character PBR Textures (512x512): Composite Crimson Racing Armor (Albedo, Normal, Roughness, Metalness),
 *    Hexagonal Carbon-Kevlar Tactical Weave (Albedo, Normal, Roughness), Cyber-Optic HUD Visor, and Soft Ground Contact Shadow.
 */
function buildHeroCharacterTextures(maxAniso: number) {
  const size = 256;
  const vSize = 512;

  // --- A. Composite Racing Armor Plating ---
  const armorAlbedo = document.createElement('canvas');
  armorAlbedo.width = size;
  armorAlbedo.height = size;
  const aCtx = armorAlbedo.getContext('2d')!;

  const armorHeight = document.createElement('canvas');
  armorHeight.width = size;
  armorHeight.height = size;
  const ahCtx = armorHeight.getContext('2d')!;

  const armorRough = document.createElement('canvas');
  armorRough.width = size;
  armorRough.height = size;
  const arCtx = armorRough.getContext('2d')!;

  const armorMetal = document.createElement('canvas');
  armorMetal.width = size;
  armorMetal.height = size;
  const amCtx = armorMetal.getContext('2d')!;

  aCtx.save();
  aCtx.scale(0.5, 0.5);
  ahCtx.save();
  ahCtx.scale(0.5, 0.5);
  arCtx.save();
  arCtx.scale(0.5, 0.5);
  amCtx.save();
  amCtx.scale(0.5, 0.5);

  // Rich deeply-saturated metallic scarlet-crimson lacquer base
  const armorGrad = aCtx.createLinearGradient(0, 0, vSize, vSize);
  armorGrad.addColorStop(0, '#f43f5e');
  armorGrad.addColorStop(0.28, '#e11d48');
  armorGrad.addColorStop(0.68, '#be123c');
  armorGrad.addColorStop(1, '#881337');
  aCtx.fillStyle = armorGrad;
  aCtx.fillRect(0, 0, vSize, vSize);

  ahCtx.fillStyle = '#c8c8c8';
  ahCtx.fillRect(0, 0, vSize, vSize);
  arCtx.fillStyle = '#383838'; // glossy lacquer (~0.22 roughness)
  arCtx.fillRect(0, 0, vSize, vSize);
  amCtx.fillStyle = '#484848'; // ceramic-metallic (~0.28 metalness)
  amCtx.fillRect(0, 0, vSize, vSize);

  // Subtle brushed-metal grain lines for crisp specular breakup
  for (let y = 0; y < vSize; y += 4) {
    const gNoise = (hash2D(y, 7, 303) - 0.5) * 14;
    aCtx.fillStyle = gNoise > 0 ? `rgba(255,255,255,${(gNoise / 260).toFixed(3)})` : `rgba(15,23,42,${(-gNoise / 220).toFixed(3)})`;
    aCtx.fillRect(0, y, vSize, 2);
  }

  // Dark gunmetal recessed tech-trim chevron bands (top & bottom edge + center spine stripe)
  aCtx.fillStyle = '#1e293b';
  aCtx.fillRect(0, 0, vSize, 34);
  aCtx.fillRect(0, vSize - 34, vSize, 34);
  ahCtx.fillStyle = '#909090';
  ahCtx.fillRect(0, 0, vSize, 34);
  ahCtx.fillRect(0, vSize - 34, vSize, 34);
  arCtx.fillStyle = '#888888';
  arCtx.fillRect(0, 0, vSize, 34);
  arCtx.fillRect(0, vSize - 34, vSize, 34);
  amCtx.fillStyle = '#c4c4c4';
  amCtx.fillRect(0, 0, vSize, 34);
  amCtx.fillRect(0, vSize - 34, vSize, 34);

  // Crisp gold/white diagonal racing chevron accent
  aCtx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
  aCtx.lineWidth = 6;
  aCtx.beginPath();
  aCtx.moveTo(46, 56);
  aCtx.lineTo(148, 56);
  aCtx.lineTo(188, 96);
  aCtx.moveTo(vSize - 46, 56);
  aCtx.lineTo(vSize - 148, 56);
  aCtx.lineTo(vSize - 188, 96);
  aCtx.stroke();

  // Carved armor panel seam grooves + edge bevel highlights
  const panels: Array<[number, number, number, number]> = [
    [28, 48, vSize - 56, vSize - 96],
    [76, 98, vSize - 152, vSize - 196],
  ];
  for (const [px, py, pw, ph] of panels) {
    aCtx.strokeStyle = 'rgba(15, 23, 42, 0.62)';
    aCtx.lineWidth = 5;
    aCtx.strokeRect(px, py, pw, ph);

    aCtx.strokeStyle = 'rgba(255, 228, 230, 0.34)';
    aCtx.lineWidth = 2;
    aCtx.strokeRect(px + 4, py + 4, pw - 8, ph - 8);

    ahCtx.strokeStyle = '#363636';
    ahCtx.lineWidth = 6;
    ahCtx.strokeRect(px, py, pw, ph);
    ahCtx.strokeStyle = '#ececec';
    ahCtx.lineWidth = 2;
    ahCtx.strokeRect(px + 5, py + 5, pw - 10, ph - 10);

    arCtx.strokeStyle = '#b8b8b8';
    arCtx.lineWidth = 6;
    arCtx.strokeRect(px, py, pw, ph);
  }

  // Horizontal armor vent louvers
  for (let i = 0; i < 4; i++) {
    const vy = 152 + i * 24;
    aCtx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    aCtx.fillRect(108, vy, 74, 8);
    aCtx.fillRect(vSize - 182, vy, 74, 8);
    ahCtx.fillStyle = '#404040';
    ahCtx.fillRect(108, vy, 74, 8);
    ahCtx.fillRect(vSize - 182, vy, 74, 8);
    arCtx.fillStyle = '#c8c8c8';
    arCtx.fillRect(108, vy, 74, 8);
    arCtx.fillRect(vSize - 182, vy, 74, 8);
  }

  // Machined titanium corner micro-rivets
  const rivetCoords: Array<[number, number]> = [
    [48, 68],
    [vSize - 48, 68],
    [48, vSize - 68],
    [vSize - 48, vSize - 68],
    [96, 118],
    [vSize - 96, 118],
    [96, vSize - 118],
    [vSize - 96, vSize - 118],
  ];
  for (const [rx, ry] of rivetCoords) {
    aCtx.fillStyle = '#cbd5e1';
    aCtx.beginPath();
    aCtx.arc(rx, ry, 5.5, 0, Math.PI * 2);
    aCtx.fill();
    aCtx.strokeStyle = '#0f172a';
    aCtx.lineWidth = 1.5;
    aCtx.stroke();

    ahCtx.fillStyle = '#ffffff';
    ahCtx.beginPath();
    ahCtx.arc(rx, ry, 5.5, 0, Math.PI * 2);
    ahCtx.fill();

    arCtx.fillStyle = '#242424';
    arCtx.beginPath();
    arCtx.arc(rx, ry, 5.5, 0, Math.PI * 2);
    arCtx.fill();

    amCtx.fillStyle = '#e8e8e8';
    amCtx.beginPath();
    amCtx.arc(rx, ry, 5.5, 0, Math.PI * 2);
    amCtx.fill();
  }
  aCtx.restore();
  ahCtx.restore();
  arCtx.restore();
  amCtx.restore();

  // --- B. Hexagonal Carbon-Kevlar Tactical Suit Weave ---
  const weaveAlbedo = document.createElement('canvas');
  weaveAlbedo.width = size;
  weaveAlbedo.height = size;
  const wCtx = weaveAlbedo.getContext('2d')!;

  const weaveHeight = document.createElement('canvas');
  weaveHeight.width = size;
  weaveHeight.height = size;
  const whCtx = weaveHeight.getContext('2d')!;

  const weaveRough = document.createElement('canvas');
  weaveRough.width = size;
  weaveRough.height = size;
  const wrCtx = weaveRough.getContext('2d')!;

  wCtx.fillStyle = '#0f172a';
  wCtx.fillRect(0, 0, size, size);
  whCtx.fillStyle = '#585858';
  whCtx.fillRect(0, 0, size, size);
  wrCtx.fillStyle = '#b4b4b4';
  wrCtx.fillRect(0, 0, size, size);

  const hexR = 9;
  const hexW = hexR * Math.sqrt(3);
  const hexH = hexR * 1.5;
  for (let row = -1; row <= Math.ceil(size / hexH) + 1; row++) {
    for (let col = -1; col <= Math.ceil(size / hexW) + 1; col++) {
      const cx = col * hexW + (row % 2 === 0 ? 0 : hexW * 0.5);
      const cy = row * hexH;
      const shade = 24 + Math.round(hash2D(col, row, 777) * 14);

      const drawHex = (ctx: CanvasRenderingContext2D, rScale: number) => {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k + Math.PI / 6;
          const hx = cx + Math.cos(ang) * hexR * rScale;
          const hy = cy + Math.sin(ang) * hexR * rScale;
          if (k === 0) ctx.moveTo(hx, hy);
          else ctx.lineTo(hx, hy);
        }
        ctx.closePath();
      };

      drawHex(wCtx, 0.86);
      wCtx.fillStyle = `rgb(${shade}, ${shade + 9}, ${shade + 24})`;
      wCtx.fill();

      drawHex(whCtx, 0.84);
      whCtx.fillStyle = '#b8b8b8';
      whCtx.fill();

      drawHex(wrCtx, 0.84);
      wrCtx.fillStyle = '#6e6e6e';
      wrCtx.fill();
    }
  }

  // Subtle tactical cyan seam piping down the suit
  wCtx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  wCtx.lineWidth = 2;
  wCtx.beginPath();
  wCtx.moveTo(size * 0.5, 0);
  wCtx.lineTo(size * 0.5, size);
  wCtx.stroke();

  // --- C. Cyber-Optic HUD Visor (Albedo + Selective Emissive Optics, 256x128) ---
  const visorCanvas = document.createElement('canvas');
  visorCanvas.width = 256;
  visorCanvas.height = 128;
  const vCtx = visorCanvas.getContext('2d')!;

  const visorEmissive = document.createElement('canvas');
  visorEmissive.width = 256;
  visorEmissive.height = 128;
  const veCtx = visorEmissive.getContext('2d')!;

  vCtx.save();
  vCtx.scale(0.5, 0.5);
  veCtx.save();
  veCtx.scale(0.5, 0.5);

  const vGrad = vCtx.createLinearGradient(0, 0, 512, 256);
  vGrad.addColorStop(0, '#082f49');
  vGrad.addColorStop(0.5, '#0369a1');
  vGrad.addColorStop(1, '#0c4a6e');
  vCtx.fillStyle = vGrad;
  vCtx.fillRect(0, 0, 512, 256);

  veCtx.fillStyle = '#081b2e';
  veCtx.fillRect(0, 0, 512, 256);

  // Subtle horizontal HUD micro-scanlines
  vCtx.fillStyle = 'rgba(125, 211, 252, 0.08)';
  for (let sy = 8; sy < 256; sy += 8) {
    vCtx.fillRect(0, sy, 512, 2);
  }

  // Twin glowing angular cyber-optic eye slits
  const drawOpticEye = (ctx: CanvasRenderingContext2D, mirror: boolean, fill: string) => {
    ctx.save();
    if (mirror) {
      ctx.translate(512, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(116, 108);
    ctx.lineTo(222, 128);
    ctx.lineTo(212, 152);
    ctx.lineTo(108, 134);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawOpticEye(vCtx, false, '#bae6fd');
  drawOpticEye(vCtx, true, '#bae6fd');
  drawOpticEye(veCtx, false, '#7dd3fc');
  drawOpticEye(veCtx, true, '#7dd3fc');

  // Rim telemetry line along visor bottom
  vCtx.fillStyle = '#38bdf8';
  vCtx.fillRect(48, 214, 416, 6);
  veCtx.fillStyle = '#38bdf8';
  veCtx.fillRect(48, 214, 416, 6);

  // Crisp glass specular streak on visor albedo
  vCtx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  vCtx.beginPath();
  vCtx.moveTo(86, 0);
  vCtx.lineTo(156, 0);
  vCtx.lineTo(74, 256);
  vCtx.lineTo(18, 256);
  vCtx.closePath();
  vCtx.fill();

  vCtx.restore();
  veCtx.restore();

  // --- D. Soft Radial Ground Contact Shadow Disc ---
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext('2d')!;
  const sGrad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 60);
  sGrad.addColorStop(0.0, 'rgba(6, 12, 26, 0.88)');
  sGrad.addColorStop(0.45, 'rgba(6, 12, 26, 0.48)');
  sGrad.addColorStop(0.8, 'rgba(6, 12, 26, 0.14)');
  sGrad.addColorStop(1.0, 'rgba(6, 12, 26, 0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);

  return {
    armorMap: finalizeTexture(armorAlbedo, true, 1, 1, maxAniso),
    armorNormalMap: heightCanvasToNormalTexture(armorHeight, 2.1, 1, 1, maxAniso),
    armorRoughnessMap: finalizeTexture(armorRough, false, 1, 1, maxAniso),
    armorMetalnessMap: finalizeTexture(armorMetal, false, 1, 1, maxAniso),
    weaveMap: finalizeTexture(weaveAlbedo, true, 2, 2, maxAniso),
    weaveNormalMap: heightCanvasToNormalTexture(weaveHeight, 1.8, 2, 2, maxAniso),
    weaveRoughnessMap: finalizeTexture(weaveRough, false, 2, 2, maxAniso),
    visorMap: finalizeTexture(visorCanvas, true, 1, 1, maxAniso),
    visorEmissiveMap: finalizeTexture(visorEmissive, true, 1, 1, maxAniso),
    contactShadowMap: finalizeTexture(shadowCanvas, true, 1, 1, maxAniso),
  };
}

/**
 * 8. Painterly Volumetric-Feel Cumulus Cloud Texture (128x128).
 */
function buildPainterlyCloudTexture(maxAniso: number): THREE.DataTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const billow = tileableFbm(u, v, 5, 2, 409);
      const sunTop = Math.pow(1 - v, 0.85);
      const light = Math.max(0, Math.min(1, sunTop * 0.65 + billow * 0.42));

      const r = Math.round(216 + light * 39);
      const g = Math.round(228 + light * 27);
      const b = Math.round(244 + light * 11);

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, r);
      img.data[idx + 1] = Math.min(255, g);
      img.data[idx + 2] = Math.min(255, b);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, 1, 1, maxAniso);
}

/**
 * 9. Atmospheric Sky Dome Texture (256x256) with Sun Disc, Warm Halo & High Cirrus Streaks.
 */
function buildAtmosphericSkyTexture(maxAniso: number): THREE.DataTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  ctx.scale(0.5, 0.5);

  const vw = 512;
  const vh = 512;
  const grad = ctx.createLinearGradient(0, 0, 0, vh);
  grad.addColorStop(0.0, '#0a3d8f');
  grad.addColorStop(0.24, '#1565c0');
  grad.addColorStop(0.46, '#2b95eb');
  grad.addColorStop(0.56, '#74c5fa');
  grad.addColorStop(0.66, '#a8dcff');
  grad.addColorStop(1.0, '#4f9ed9');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, vw, vh);

  for (let i = 0; i < 18; i++) {
    const cx = hash2D(i, 1, 501) * vw;
    const cy = 50 + hash2D(i, 2, 501) * 190;
    const rx = 38 + hash2D(i, 3, 501) * 85;
    const ry = 4 + hash2D(i, 4, 501) * 10;
    const cGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
    cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
    cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const sunX = vw * 0.28;
  const sunY = vh * 0.34;
  const sunHalo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 115);
  sunHalo.addColorStop(0.0, 'rgba(255, 253, 232, 0.98)');
  sunHalo.addColorStop(0.14, 'rgba(254, 243, 199, 0.65)');
  sunHalo.addColorStop(0.42, 'rgba(254, 249, 195, 0.18)');
  sunHalo.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sunHalo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 115, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  return finalizeTexture(canvas, true, 1, 1, maxAniso);
}

export interface SpiralTowerTexturePack {
  platform: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
    metalnessMap: THREE.DataTexture;
  };
  grass: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
  };
  hillGrass: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
  };
  plaza: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
    roughnessMap: THREE.DataTexture;
  };
  bark: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
  };
  foliage: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
  };
  rock: {
    map: THREE.DataTexture;
    normalMap: THREE.DataTexture;
  };
  hero: {
    armorMap: THREE.DataTexture;
    armorNormalMap: THREE.DataTexture;
    armorRoughnessMap: THREE.DataTexture;
    armorMetalnessMap: THREE.DataTexture;
    weaveMap: THREE.DataTexture;
    weaveNormalMap: THREE.DataTexture;
    weaveRoughnessMap: THREE.DataTexture;
    visorMap: THREE.DataTexture;
    visorEmissiveMap: THREE.DataTexture;
    contactShadowMap: THREE.DataTexture;
  };
  cloud: THREE.DataTexture;
  skyDome: THREE.DataTexture;
  dispose: () => void;
}

function markTexturePackNeedsUpdate(pack: SpiralTowerTexturePack): void {
  const allTextures: THREE.DataTexture[] = [
    pack.platform.map,
    pack.platform.normalMap,
    pack.platform.roughnessMap,
    pack.platform.metalnessMap,
    pack.grass.map,
    pack.grass.normalMap,
    pack.grass.roughnessMap,
    pack.hillGrass.map,
    pack.hillGrass.normalMap,
    pack.hillGrass.roughnessMap,
    pack.plaza.map,
    pack.plaza.normalMap,
    pack.plaza.roughnessMap,
    pack.bark.map,
    pack.bark.normalMap,
    pack.foliage.map,
    pack.foliage.normalMap,
    pack.rock.map,
    pack.rock.normalMap,
    pack.hero.armorMap,
    pack.hero.armorNormalMap,
    pack.hero.armorRoughnessMap,
    pack.hero.armorMetalnessMap,
    pack.hero.weaveMap,
    pack.hero.weaveNormalMap,
    pack.hero.weaveRoughnessMap,
    pack.hero.visorMap,
    pack.hero.visorEmissiveMap,
    pack.hero.contactShadowMap,
    pack.cloud,
    pack.skyDome,
  ];
  for (const tex of allTextures) {
    tex.needsUpdate = true;
  }
}

// Module-level singleton CPU DataTexture cache so re-entering the 3D Tower never stalls or loses GPU surfaces
let cachedTexturePack: SpiralTowerTexturePack | null = null;

export function createSpiralTowerTexturePack(maxAnisotropy: number): SpiralTowerTexturePack {
  if (cachedTexturePack) {
    markTexturePackNeedsUpdate(cachedTexturePack);
    return cachedTexturePack;
  }

  const platform = buildCarvedPlatformTextures(maxAnisotropy);
  const grass = buildMeadowGrassTextures(maxAnisotropy, 24);
  const hillGrass = {
    map: cloneTextureWithRepeat(grass.map, 5, 5),
    normalMap: cloneTextureWithRepeat(grass.normalMap, 5, 5),
    roughnessMap: cloneTextureWithRepeat(grass.roughnessMap, 5, 5),
  };
  const plaza = buildSunburstPlazaTextures(maxAnisotropy);
  const bark = buildTreeBarkTextures(maxAnisotropy);
  const foliage = buildPineFoliageTextures(maxAnisotropy);
  const rock = buildMossyRockTextures(maxAnisotropy);
  const hero = buildHeroCharacterTextures(maxAnisotropy);
  const cloud = buildPainterlyCloudTexture(maxAnisotropy);
  const skyDome = buildAtmosphericSkyTexture(maxAnisotropy);

  cachedTexturePack = {
    platform,
    grass,
    hillGrass,
    plaza,
    bark,
    foliage,
    rock,
    hero,
    cloud,
    skyDome,
    dispose: () => {
      // Kept cached in CPU memory for instant re-entry; markTexturePackNeedsUpdate re-uploads on new renderer mount
    },
  };

  return cachedTexturePack;
}
