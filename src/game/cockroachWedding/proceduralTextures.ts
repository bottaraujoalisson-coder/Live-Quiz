import * as THREE from 'three';

export interface ProceduralTextureSet {
  hexFloorColor: THREE.CanvasTexture;
  hexFloorBump: THREE.CanvasTexture;
  persianRug: THREE.CanvasTexture;
  grassGround: THREE.CanvasTexture;
  patioGrassBlend: THREE.CanvasTexture;
  plaidShirt: THREE.CanvasTexture;
  plaidBlue: THREE.CanvasTexture;
  leopardPrint: THREE.CanvasTexture;
  yellowPolka: THREE.CanvasTexture;
  denimFabric: THREE.CanvasTexture;
  carapaceWing: THREE.CanvasTexture;
  carapaceSpotted: THREE.CanvasTexture;
  circusPillar: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  softGlowDot: THREE.CanvasTexture;
  noteGoldSprite: THREE.CanvasTexture;
  heartPinkSprite: THREE.CanvasTexture;
  sparkleSprite: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
  skyDomeBalada: THREE.CanvasTexture;
  signCanvas: HTMLCanvasElement;
  signTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for procedural textures');
  }
  return [canvas, ctx];
}

function configureTiledTexture(
  canvas: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  isColor: boolean,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function drawHexagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    const px = cx + Math.cos(angle) * radius;
    const py = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function buildHexFloorTextures(anisotropy: number): {
  color: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const [colorCanvas, cCtx] = createCanvas(size, size);
  const [bumpCanvas, bCtx] = createCanvas(size, size);

  // Warm recessed stone grout/mortar base (richer brown so patio stays crisp & never blows out)
  cCtx.fillStyle = '#5a4530';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#1d1d1d';
  bCtx.fillRect(0, 0, size, size);

  const cols = 4;
  const dx = size / cols;
  const r = dx / Math.sqrt(3);
  const dy = r * 1.5;
  const rows = Math.ceil(size / dy) + 2;

  const stoneTones = [
    '#c6b08e',
    '#bba482',
    '#ceb999',
    '#b39b79',
    '#c2ac8a',
    '#b8a07e',
    '#cab595',
  ];

  for (let row = -1; row <= rows; row += 1) {
    for (let col = -1; col <= cols + 1; col += 1) {
      const cx = col * dx + (row % 2 === 0 ? 0 : dx * 0.5);
      const cy = row * dy;
      const hash = Math.abs((row * 73 + col * 151) % stoneTones.length);
      const baseTone = stoneTones[hash];

      const grad = cCtx.createRadialGradient(
        cx - r * 0.22,
        cy - r * 0.22,
        r * 0.08,
        cx,
        cy,
        r * 1.08,
      );
      grad.addColorStop(0, '#d8c5a6');
      grad.addColorStop(0.62, baseTone);
      grad.addColorStop(1, '#998261');

      drawHexagon(cCtx, cx, cy, r - 4.4);
      cCtx.fillStyle = grad;
      cCtx.fill();
      cCtx.lineWidth = 3.0;
      cCtx.strokeStyle = 'rgba(72, 52, 34, 0.72)';
      cCtx.stroke();

      // Subtle inner highlight bevel
      drawHexagon(cCtx, cx, cy, r - 7.8);
      cCtx.lineWidth = 1.0;
      cCtx.strokeStyle = 'rgba(255, 244, 224, 0.18)';
      cCtx.stroke();

      // Bump map: bright raised stone, dark recessed mortar
      drawHexagon(bCtx, cx, cy, r - 4.2);
      bCtx.fillStyle = '#e0e0e0';
      bCtx.fill();
      bCtx.lineWidth = 4.2;
      bCtx.strokeStyle = '#5c5c5c';
      bCtx.stroke();
    }
  }

  // Natural limestone micro-grain
  for (let i = 0; i < 1600; i += 1) {
    const px = (i * 97.3) % size;
    const py = (i * 213.7) % size;
    const bright = i % 2 === 0;
    cCtx.fillStyle = bright ? 'rgba(255,250,240,0.14)' : 'rgba(110,84,58,0.12)';
    cCtx.fillRect(px, py, 2, 2);
    bCtx.fillStyle = bright ? 'rgba(255,255,255,0.12)' : 'rgba(80,80,80,0.14)';
    bCtx.fillRect(px, py, 2, 2);
  }

  return {
    color: configureTiledTexture(colorCanvas, 6.5, 6.5, true, anisotropy),
    bump: configureTiledTexture(bumpCanvas, 6.5, 6.5, false, anisotropy),
  };
}

function buildGrassTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const [canvas, ctx] = createCanvas(size, size);

  // Rich organic evening olive-lawn base
  ctx.fillStyle = '#244126';
  ctx.fillRect(0, 0, size, size);

  // Deterministic PRNG for seamless toroidal organic patches (zero grid/checkerboard artifacts)
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Layer 1: Large soft watercolor soil/olive/moss mottling wrapped seamlessly across edges
  const blotchPalette = [
    'rgba(46, 84, 42, 0.24)',
    'rgba(28, 56, 30, 0.26)',
    'rgba(58, 96, 48, 0.18)',
    'rgba(22, 44, 24, 0.24)',
    'rgba(66, 102, 52, 0.14)',
  ];
  for (let i = 0; i < 140; i += 1) {
    const cx = rand() * size;
    const cy = rand() * size;
    const r = 34 + rand() * 76;
    const col = blotchPalette[i % blotchPalette.length];
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px + r < 0 || px - r > size || py + r < 0 || py - r > size) continue;
        const grad = ctx.createRadialGradient(px, py, r * 0.08, px, py, r);
        grad.addColorStop(0, col);
        grad.addColorStop(1, 'rgba(36, 65, 38, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Layer 2: Organic curved grass tufts & fine blades (soft natural grain, zero rectangles)
  const bladeTones = [
    'rgba(52, 92, 46, 0.55)',
    'rgba(34, 66, 36, 0.58)',
    'rgba(74, 114, 56, 0.44)',
    'rgba(26, 52, 28, 0.52)',
    'rgba(88, 126, 62, 0.36)',
  ];
  ctx.lineCap = 'round';
  for (let i = 0; i < 1800; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 5 + rand() * 10;
    const lean = (rand() - 0.5) * 7;
    ctx.strokeStyle = bladeTones[i % bladeTones.length];
    ctx.lineWidth = 0.8 + rand() * 1.15;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + lean * 0.5, y - len * 0.55, x + lean, y - len);
    ctx.stroke();
  }

  // Layer 3: Subtle scattered twilight clover & soft fallen petals
  for (let i = 0; i < 70; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.2 + rand() * 1.6;
    ctx.fillStyle =
      i % 4 === 0
        ? 'rgba(254, 240, 138, 0.2)'
        : i % 3 === 0
          ? 'rgba(251, 207, 232, 0.16)'
          : 'rgba(134, 178, 92, 0.2)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTiledTexture(canvas, 6, 6, true, anisotropy);
}

function buildPatioGrassBlendTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(c, c, size * 0.33, c, c, size * 0.5);
  grad.addColorStop(0.0, 'rgba(38, 68, 38, 0.0)');
  grad.addColorStop(0.28, 'rgba(42, 74, 40, 0.72)');
  grad.addColorStop(0.55, 'rgba(34, 62, 34, 0.64)');
  grad.addColorStop(1.0, 'rgba(34, 62, 34, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Soft organic tufts hugging the stone patio curb
  let seed = 9182;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 220; i += 1) {
    const ang = rand() * Math.PI * 2;
    const rad = size * (0.37 + rand() * 0.09);
    const x = c + Math.cos(ang) * rad;
    const y = c + Math.sin(ang) * rad;
    const r = 3 + rand() * 7;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(54, 92, 46, 0.28)' : 'rgba(28, 52, 28, 0.32)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildCarapaceTexture(anisotropy: number, spotted: boolean): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);

  // Neutral-warm base so material.color tints cleanly across brown-reddish/chestnut variants
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#f3e2d4');
  grad.addColorStop(0.5, '#e6cdb8');
  grad.addColorStop(1, '#c8a88f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle chitinous horizontal body segments
  for (let y = 26; y < size; y += 30) {
    ctx.fillStyle = 'rgba(62, 26, 10, 0.16)';
    ctx.fillRect(0, y, size, 4);
    ctx.fillStyle = 'rgba(255, 238, 220, 0.14)';
    ctx.fillRect(0, y + 4, size, 2);
  }

  // Subtle wing-seam line & soft organic shading down the back
  ctx.strokeStyle = 'rgba(54, 20, 8, 0.28)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 16);
  ctx.lineTo(size * 0.5, size - 16);
  ctx.stroke();

  // Soft diagonal wing venation hints
  ctx.strokeStyle = 'rgba(72, 30, 12, 0.12)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i += 1) {
    const y = 36 + i * 34;
    ctx.beginPath();
    ctx.moveTo(size * 0.5, y);
    ctx.quadraticCurveTo(size * 0.26, y + 12, size * 0.12, y + 26);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(size * 0.5, y);
    ctx.quadraticCurveTo(size * 0.74, y + 12, size * 0.88, y + 26);
    ctx.stroke();
  }

  if (spotted) {
    // Cute cartoon carapace spots ("pintinhas") visible on the Groom's open tailcoat back!
    const spots: [number, number, number][] = [
      [82, 74, 12],
      [172, 82, 11],
      [68, 128, 14],
      [186, 134, 13],
      [96, 174, 11],
      [162, 178, 12],
      [78, 212, 9],
      [176, 214, 9],
      [112, 108, 7],
      [146, 112, 8],
    ];
    for (const [sx, sy, sr] of spots) {
      ctx.fillStyle = 'rgba(58, 20, 6, 0.42)';
      ctx.beginPath();
      ctx.ellipse(sx, sy, sr, sr * 0.82, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 224, 182, 0.22)';
      ctx.beginPath();
      ctx.ellipse(sx - sr * 0.22, sy - sr * 0.22, sr * 0.4, sr * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function buildLeopardTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);

  ctx.fillStyle = '#e6b85c';
  ctx.fillRect(0, 0, size, size);

  const spots: [number, number, number][] = [
    [32, 34, 16],
    [98, 24, 14],
    [164, 42, 18],
    [226, 30, 15],
    [54, 96, 17],
    [126, 88, 15],
    [198, 102, 16],
    [24, 154, 15],
    [90, 156, 18],
    [158, 152, 16],
    [224, 162, 15],
    [48, 216, 16],
    [122, 220, 17],
    [194, 214, 15],
  ];

  for (const [x, y, r] of spots) {
    // Dark brown outer rosette
    ctx.fillStyle = '#3b2110';
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.78, (x + y) * 0.02, 0, Math.PI * 2);
    ctx.fill();
    // Warm amber inner rosette core
    ctx.fillStyle = '#b77428';
    ctx.beginPath();
    ctx.ellipse(x + 1, y + 1, r * 0.54, r * 0.42, (x + y) * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }

  return configureTiledTexture(canvas, 2, 2, true, anisotropy);
}

function buildCircusPillarTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);

  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, size, size);

  // Diagonal vintage red-and-gold festive pillar bands
  ctx.strokeStyle = '#f5c85c';
  ctx.lineWidth = 28;
  for (let i = -size; i < size * 2; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }

  // Fine cream edge accent along gold stripes
  ctx.strokeStyle = 'rgba(255, 248, 224, 0.55)';
  ctx.lineWidth = 3;
  for (let i = -size; i < size * 2; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i - 14, 0);
    ctx.lineTo(i + size - 14, size);
    ctx.stroke();
  }

  return configureTiledTexture(canvas, 1, 2.5, true, anisotropy);
}

function buildPersianRugTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 320;
  const [canvas, ctx] = createCanvas(w, h);

  // Fringe margins
  ctx.fillStyle = '#efe1c2';
  ctx.fillRect(0, 0, w, h);

  // Outer crimson-burgundy body
  const padX = 18;
  const padY = 10;
  ctx.fillStyle = '#8b1a29';
  ctx.fillRect(padX, padY, w - padX * 2, h - padY * 2);

  // Ornamental gold + navy border bands
  ctx.strokeStyle = '#ebc063';
  ctx.lineWidth = 8;
  ctx.strokeRect(padX + 12, padY + 12, w - (padX + 12) * 2, h - (padY + 12) * 2);

  ctx.strokeStyle = '#1b2b48';
  ctx.lineWidth = 14;
  ctx.strokeRect(padX + 26, padY + 26, w - (padX + 26) * 2, h - (padY + 26) * 2);

  ctx.strokeStyle = '#f6d47e';
  ctx.lineWidth = 3;
  ctx.strokeRect(padX + 37, padY + 37, w - (padX + 37) * 2, h - (padY + 37) * 2);

  // Diamond motifs along navy border
  ctx.fillStyle = '#f0c366';
  for (let x = padX + 42; x < w - padX - 36; x += 24) {
    for (const y of [padY + 26, h - padY - 26]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x + 6, y);
      ctx.lineTo(x, y + 5);
      ctx.lineTo(x - 6, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Center antique medallion
  const cx = w / 2;
  const cy = h / 2;
  ctx.save();
  ctx.translate(cx, cy);

  ctx.fillStyle = '#1d2d4a';
  ctx.beginPath();
  ctx.moveTo(0, -76);
  ctx.lineTo(124, 0);
  ctx.lineTo(0, 76);
  ctx.lineTo(-124, 0);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#f4cb70';
  ctx.stroke();

  ctx.fillStyle = '#c43a40';
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.lineTo(78, 0);
  ctx.lineTo(0, 48);
  ctx.lineTo(-78, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f7d888';
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#8b1a29';
  ctx.beginPath();
  ctx.arc(0, 0, 9, 0, Math.PI * 2);
  ctx.fill();

  // Corner floral medallions
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      ctx.fillStyle = '#dfa944';
      ctx.beginPath();
      ctx.arc(sx * 142, sy * 62, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f3354';
      ctx.beginPath();
      ctx.arc(sx * 142, sy * 62, 8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Woven rug grain
  for (let y = padY; y < h - padY; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,245,220,0.06)' : 'rgba(15,8,6,0.08)';
    ctx.fillRect(padX, y, w - padX * 2, 1);
  }

  // Left & right fringe strokes
  ctx.fillStyle = '#cbb792';
  for (let y = 4; y < h - 4; y += 5) {
    ctx.fillRect(0, y, padX - 2, 2);
    ctx.fillRect(w - padX + 2, y, padX - 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.needsUpdate = true;
  return tex;
}

function buildPlaidTexture(anisotropy: number, baseHex: string, stripeA: string, stripeB: string): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = stripeA;
  for (let i = 0; i < size; i += 32) {
    ctx.fillRect(i, 0, 8, size);
    ctx.fillRect(0, i, size, 8);
  }
  ctx.fillStyle = stripeB;
  for (let i = 16; i < size; i += 32) {
    ctx.fillRect(i, 0, 10, size);
    ctx.fillRect(0, i, size, 10);
  }
  return configureTiledTexture(canvas, 2, 2, true, anisotropy);
}

function buildContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = createCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(12, 7, 4, 0.56)');
  grad.addColorStop(0.55, 'rgba(12, 7, 4, 0.26)');
  grad.addColorStop(1, 'rgba(12, 7, 4, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildSoftGlowDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = createCanvas(size, size);
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 1, c, c, c);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.32, 'rgba(255, 245, 200, 0.78)');
  grad.addColorStop(0.7, 'rgba(255, 220, 120, 0.22)');
  grad.addColorStop(1, 'rgba(255, 220, 120, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function buildGoldNoteSpriteTexture(): THREE.CanvasTexture {
  const size = 96;
  const [canvas, ctx] = createCanvas(size, size);
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 4, c, c, c);
  glow.addColorStop(0, 'rgba(253, 224, 71, 0.55)');
  glow.addColorStop(0.6, 'rgba(245, 158, 11, 0.16)');
  glow.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.shadowColor = 'rgba(251, 191, 36, 0.9)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#fef08a';
  ctx.font = '900 54px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♫', c, c + 2);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildPinkHeartSpriteTexture(): THREE.CanvasTexture {
  const size = 96;
  const [canvas, ctx] = createCanvas(size, size);
  const c = size / 2;
  const glow = ctx.createRadialGradient(c, c, 4, c, c, c);
  glow.addColorStop(0, 'rgba(244, 114, 182, 0.55)');
  glow.addColorStop(0.65, 'rgba(236, 72, 153, 0.14)');
  glow.addColorStop(1, 'rgba(236, 72, 153, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(c, c + 4);
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.bezierCurveTo(-28, 2, -26, -24, -10, -24);
  ctx.bezierCurveTo(-2, -24, 0, -14, 0, -10);
  ctx.bezierCurveTo(0, -14, 2, -24, 10, -24);
  ctx.bezierCurveTo(26, -24, 28, 2, 0, 20);
  ctx.closePath();
  ctx.fillStyle = '#ff6bb5';
  ctx.shadowColor = 'rgba(244, 114, 182, 0.9)';
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildSparkleSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const [canvas, ctx] = createCanvas(size, size);
  const c = size / 2;
  ctx.fillStyle = '#fffbeb';
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const r = i % 2 === 0 ? 28 : 6;
    const a = (i * Math.PI) / 4;
    const x = c + Math.cos(a) * r;
    const y = c + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm twilight gradient sky (deep indigo-violet top -> warm rose plum -> glowing sunset amber horizon).
 */
function buildWarmTwilightSkyTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = createCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#121332');
  grad.addColorStop(0.28, '#231d47');
  grad.addColorStop(0.5, '#472852');
  grad.addColorStop(0.66, '#874353');
  grad.addColorStop(0.79, '#cf7549');
  grad.addColorStop(0.88, '#e8a25d');
  grad.addColorStop(1.0, '#3a2224');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle warm sunset horizon glow band
  const sunGlow = ctx.createRadialGradient(w * 0.5, h * 0.82, 8, w * 0.5, h * 0.82, w * 0.45);
  sunGlow.addColorStop(0, 'rgba(255, 206, 130, 0.38)');
  sunGlow.addColorStop(0.55, 'rgba(234, 126, 74, 0.16)');
  sunGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildBaladaSkyTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const [canvas, ctx] = createCanvas(w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#050412');
  grad.addColorStop(0.42, '#100826');
  grad.addColorStop(0.72, '#1d0d38');
  grad.addColorStop(0.88, '#2b1246');
  grad.addColorStop(1.0, '#0d0718');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function drawFloralCluster(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const leafAngles = [-2.4, -1.6, -0.7, 0.5, 1.4, 2.3];
  for (const ang of leafAngles) {
    ctx.save();
    ctx.rotate(ang);
    ctx.fillStyle = '#2d6a4f';
    ctx.beginPath();
    ctx.ellipse(30, 0, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#52b788';
    ctx.beginPath();
    ctx.ellipse(27, -2, 15, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const flowers = [
    { dx: 0, dy: 0, r: 22, outer: '#e11d48', inner: '#fda4af' },
    { dx: -24, dy: 14, r: 16, outer: '#fb7185', inner: '#ffe4e6' },
    { dx: 24, dy: -10, r: 15, outer: '#f59e0b', inner: '#fef3c7' },
    { dx: 18, dy: 18, r: 13, outer: '#fff1f2', inner: '#fecdd3' },
  ];

  for (const f of flowers) {
    ctx.fillStyle = f.outer;
    ctx.beginPath();
    ctx.arc(f.dx, f.dy, f.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = f.inner;
    ctx.beginPath();
    ctx.arc(f.dx - 2, f.dy - 2, f.r * 0.58, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(f.dx, f.dy, f.r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Vintage retro circus/marquee wedding sign in warm cream, crimson & burnished gold.
 */
export function redrawWeddingSignCanvas(canvas: HTMLCanvasElement, rawTitle: string): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const title = (rawTitle || 'FESTA DAS BARATAS').trim().toUpperCase().slice(0, 32);

  // Warm vintage cream parchment backdrop
  const bg = ctx.createRadialGradient(w / 2, h / 2, 24, w / 2, h / 2, w * 0.58);
  bg.addColorStop(0, '#fff9e6');
  bg.addColorStop(0.55, '#f7e5be');
  bg.addColorStop(1, '#e4c489');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle retro circus sunburst rays radiating from center
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.fillStyle = 'rgba(217, 152, 54, 0.13)';
  const rayCount = 24;
  for (let i = 0; i < rayCount; i += 2) {
    const a0 = (i / rayCount) * Math.PI * 2;
    const a1 = ((i + 1) / rayCount) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, w * 0.65, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Ornate crimson + antique gold double marquee border
  ctx.strokeStyle = '#9f1239';
  ctx.lineWidth = 14;
  ctx.strokeRect(20, 18, w - 40, h - 36);

  ctx.strokeStyle = '#d99626';
  ctx.lineWidth = 7;
  ctx.strokeRect(34, 32, w - 68, h - 64);

  ctx.strokeStyle = 'rgba(159, 18, 57, 0.45)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(46, 44, w - 92, h - 88);

  // Vintage top ribbon banner
  ctx.fillStyle = '#9f1239';
  ctx.fillRect(w * 0.3, h * 0.17, w * 0.4, 42);
  ctx.strokeStyle = '#f3c65d';
  ctx.lineWidth = 3;
  ctx.strokeRect(w * 0.3, h * 0.17, w * 0.4, 42);

  ctx.fillStyle = '#fff8dc';
  ctx.font = '800 24px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ GRANDE CASAMENTO AO VIVO ★', w / 2, h * 0.17 + 22);

  // Main retro marquee typography with warm gold bevel + crimson 3D extrusion shadow
  let fontSize = 90;
  ctx.font = `900 ${fontSize}px "Outfit", "Plus Jakarta Sans", sans-serif`;
  const maxTextWidth = w - 180;
  while (ctx.measureText(title).width > maxTextWidth && fontSize > 42) {
    fontSize -= 4;
    ctx.font = `900 ${fontSize}px "Outfit", "Plus Jakarta Sans", sans-serif`;
  }

  ctx.save();
  // Retro 3D drop extrusion
  ctx.fillStyle = '#5c181d';
  ctx.fillText(title, w / 2 + 5, h * 0.56 + 6);

  // Rich crimson-to-gold circus lettering
  const textGrad = ctx.createLinearGradient(0, h * 0.4, 0, h * 0.72);
  textGrad.addColorStop(0, '#be123c');
  textGrad.addColorStop(0.55, '#9f1239');
  textGrad.addColorStop(1, '#7f1d1d');
  ctx.fillStyle = textGrad;
  ctx.fillText(title, w / 2, h * 0.56);

  ctx.lineWidth = 3.5;
  ctx.strokeStyle = '#f5c85c';
  ctx.strokeText(title, w / 2, h * 0.56);
  ctx.restore();

  // Bottom decorative gold divider + show tagline
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.25, h * 0.77);
  ctx.lineTo(w * 0.75, h * 0.77);
  ctx.stroke();

  ctx.fillStyle = '#7c2d12';
  ctx.font = '800 23px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('♪ BANDA AO VIVO • PISTA LIBERADA ♪', w / 2, h * 0.84);

  // Lush corner floral garlands
  drawFloralCluster(ctx, 56, 56, 1.15);
  drawFloralCluster(ctx, w - 56, 56, 1.15);
  drawFloralCluster(ctx, 56, h - 56, 1.0);
  drawFloralCluster(ctx, w - 56, h - 56, 1.0);
}

export function createProceduralTextureSet(
  anisotropy: number,
  initialSignTitle: string,
): ProceduralTextureSet {
  const hexFloor = buildHexFloorTextures(anisotropy);
  const persianRug = buildPersianRugTexture(anisotropy);
  const grassGround = buildGrassTexture(anisotropy);
  const patioGrassBlend = buildPatioGrassBlendTexture();
  const plaidShirt = buildPlaidTexture(
    anisotropy,
    '#b91c1c',
    'rgba(251, 191, 36, 0.55)',
    'rgba(15, 23, 42, 0.52)',
  );
  const plaidBlue = buildPlaidTexture(
    anisotropy,
    '#1d4ed8',
    'rgba(254, 240, 138, 0.52)',
    'rgba(30, 58, 138, 0.55)',
  );
  const leopardPrint = buildLeopardTexture(anisotropy);
  const yellowPolka = buildYellowPolkaTexture(anisotropy);
  const denimFabric = buildDenimTexture(anisotropy);
  const carapaceWing = buildCarapaceTexture(anisotropy, false);
  const carapaceSpotted = buildCarapaceTexture(anisotropy, true);
  const circusPillar = buildCircusPillarTexture(anisotropy);
  const contactShadow = buildContactShadowTexture();
  const softGlowDot = buildSoftGlowDotTexture();
  const noteGoldSprite = buildGoldNoteSpriteTexture();
  const heartPinkSprite = buildPinkHeartSpriteTexture();
  const sparkleSprite = buildSparkleSpriteTexture();
  const skyDome = buildWarmTwilightSkyTexture();
  const skyDomeBalada = buildBaladaSkyTexture();

  const [signCanvas] = createCanvas(1024, 384);
  redrawWeddingSignCanvas(signCanvas, initialSignTitle);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  signTexture.anisotropy = Math.min(8, Math.max(1, anisotropy));
  signTexture.needsUpdate = true;

  return {
    hexFloorColor: hexFloor.color,
    hexFloorBump: hexFloor.bump,
    persianRug,
    grassGround,
    patioGrassBlend,
    plaidShirt,
    plaidBlue,
    leopardPrint,
    yellowPolka,
    denimFabric,
    carapaceWing,
    carapaceSpotted,
    circusPillar,
    contactShadow,
    softGlowDot,
    noteGoldSprite,
    heartPinkSprite,
    sparkleSprite,
    skyDome,
    skyDomeBalada,
    signCanvas,
    signTexture,
    dispose: () => {
      hexFloor.color.dispose();
      hexFloor.bump.dispose();
      persianRug.dispose();
      grassGround.dispose();
      patioGrassBlend.dispose();
      plaidShirt.dispose();
      plaidBlue.dispose();
      leopardPrint.dispose();
      yellowPolka.dispose();
      denimFabric.dispose();
      carapaceWing.dispose();
      carapaceSpotted.dispose();
      circusPillar.dispose();
      contactShadow.dispose();
      softGlowDot.dispose();
      noteGoldSprite.dispose();
      heartPinkSprite.dispose();
      sparkleSprite.dispose();
      skyDome.dispose();
      skyDomeBalada.dispose();
      signTexture.dispose();
    },
  };
}

function buildYellowPolkaTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, size, size);

  const spacing = 42;
  ctx.fillStyle = '#fffbeb';
  for (let row = 0; row <= Math.ceil(size / spacing) + 1; row += 1) {
    for (let col = 0; col <= Math.ceil(size / spacing) + 1; col += 1) {
      const cx = col * spacing + (row % 2 === 0 ? 0 : spacing * 0.5);
      const cy = row * spacing;
      ctx.beginPath();
      ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  return configureTiledTexture(canvas, 2.2, 2.2, true, anisotropy);
}

function buildDenimTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = createCanvas(size, size);
  ctx.fillStyle = '#25548b';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(147, 197, 253, 0.16)';
  ctx.lineWidth = 1.4;
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
  for (let i = -size; i < size * 2; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i + 2, 0);
    ctx.lineTo(i - size + 2, size);
    ctx.stroke();
  }
  // Golden jean topstitching lines
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.setLineDash([6, 5]);
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 12, size - 36, size - 24);
  ctx.setLineDash([]);
  return configureTiledTexture(canvas, 1.8, 1.8, true, anisotropy);
}
