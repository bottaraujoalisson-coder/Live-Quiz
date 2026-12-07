import {
  BRICK_HEIGHT_2D,
  BRICK_WIDTH_2D,
  TOWER_WORLD_HEIGHT,
  TOWER_WORLD_WIDTH,
  getBrickWorldPosition,
  getColumnAtWorldX,
  getColumnSurfaceY,
  type Tower2DWorldState,
} from './physicsEngine';
import {
  drawRecreatedBuilder,
  drawRecreatedScenicBackground,
  drawRecreatedSprite,
} from './pixelArtEngine';
import {
  WALL_COLS,
  WALL_ROWS,
  getStageForRow,
  type ActiveDrone2D,
  type CommunityTowerSpriteKey,
  type ExplosionEffect2D,
} from './types';
import type { CommunityTowerSpriteBank } from './sprites2d';

interface WorldRectProjection {
  zoom: number;
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function worldToScreenX(wx: number, p: WorldRectProjection): number {
  return (wx - p.cx) * p.zoom + p.halfW;
}

function worldToScreenY(wy: number, p: WorldRectProjection): number {
  return p.halfH - (wy - p.cy) * p.zoom;
}

function pseudoRand(seed: number, idx: number): number {
  const v = Math.sin(seed * 12.9898 + idx * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

/**
 * Draws ONLY the illuminated nighttime stone foundation plinth, construction floodlights,
 * and ground meadow below Row 0 — ZERO dashed tower borders, ZERO "Linha X" banners,
 * and ZERO empty blueprint wireframes so the night sky and tower stay crystal clean.
 */
function drawTowerFoundation(
  ctx: CanvasRenderingContext2D,
  proj: WorldRectProjection,
  width: number,
  height: number,
): void {
  const wallLeft = worldToScreenX(-TOWER_WORLD_WIDTH / 2, proj);
  const wallRight = worldToScreenX(TOWER_WORLD_WIDTH / 2, proj);
  const wallW = wallRight - wallLeft;
  const baseBottomY = worldToScreenY(0, proj);

  if (baseBottomY <= -40 || baseBottomY >= height + 200) return;

  ctx.save();

  // Nighttime construction yard ground extending cleanly below the plinth down to bottom edge
  const groundTop = Math.round(baseBottomY + 6 * proj.zoom);
  if (groundTop < height) {
    const groundGrad = ctx.createLinearGradient(0, groundTop, 0, height);
    groundGrad.addColorStop(0, '#102B28');
    groundGrad.addColorStop(0.24, '#0A1A22');
    groundGrad.addColorStop(1, '#050814');
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, groundTop, width, height - groundTop);

    ctx.fillStyle = '#1E4A42';
    ctx.fillRect(0, groundTop, width, Math.max(3, Math.round(4 * proj.zoom)));
    ctx.fillStyle = '#2DD4BF';
    for (let gx = 0; gx < width; gx += Math.max(14, Math.round(20 * proj.zoom))) {
      ctx.fillRect(
        gx,
        groundTop,
        Math.max(4, Math.round(6 * proj.zoom)),
        Math.max(2, Math.round(2 * proj.zoom)),
      );
    }
  }

  // Warm illuminated construction site floodlights flanking the tower plinth
  const lampLeftX = wallLeft - 14 * proj.zoom;
  const lampRightX = wallRight + 14 * proj.zoom;
  const beamH = 132 * proj.zoom;

  for (const [lx, dir] of [
    [lampLeftX, 1],
    [lampRightX, -1],
  ] as const) {
    const coneGrad = ctx.createRadialGradient(
      lx,
      baseBottomY - 8 * proj.zoom,
      2,
      lx + dir * 50 * proj.zoom,
      baseBottomY - beamH * 0.55,
      beamH,
    );
    coneGrad.addColorStop(0, 'rgba(254, 240, 138, 0.36)');
    coneGrad.addColorStop(0.55, 'rgba(250, 204, 21, 0.09)');
    coneGrad.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(lx, baseBottomY - 6 * proj.zoom);
    ctx.lineTo(lx + dir * 96 * proj.zoom, baseBottomY - beamH);
    ctx.lineTo(lx + dir * 10 * proj.zoom, baseBottomY - beamH);
    ctx.closePath();
    ctx.fill();

    // Pixel floodlight tripod lamp
    ctx.fillStyle = '#334155';
    ctx.fillRect(
      Math.round(lx - 2 * proj.zoom),
      Math.round(baseBottomY - 11 * proj.zoom),
      Math.ceil(4 * proj.zoom),
      Math.ceil(11 * proj.zoom),
    );
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(
      Math.round(lx - 3 * proj.zoom),
      Math.round(baseBottomY - 14 * proj.zoom),
      Math.ceil(6 * proj.zoom),
      Math.ceil(4 * proj.zoom),
    );
  }

  // Solid sculpted stone masonry plinth
  const plinthX = Math.round(wallLeft - 10 * proj.zoom);
  const plinthY = Math.round(baseBottomY - 2);
  const plinthW = Math.ceil(wallW + 20 * proj.zoom);
  const plinthH = Math.ceil(13 * proj.zoom);

  ctx.fillStyle = '#334155';
  ctx.fillRect(plinthX, plinthY, plinthW, plinthH);
  ctx.fillStyle = '#64748B';
  ctx.fillRect(plinthX, plinthY, plinthW, Math.max(2, Math.ceil(3 * proj.zoom)));
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(
    plinthX,
    plinthY + plinthH - Math.max(2, Math.ceil(3 * proj.zoom)),
    plinthW,
    Math.max(2, Math.ceil(3 * proj.zoom)),
  );
  // Subtle stone seam ticks along the plinth
  ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
  const seamStep = Math.max(18, Math.round(34 * proj.zoom));
  for (let sx = plinthX + seamStep; sx < plinthX + plinthW - 8; sx += seamStep) {
    ctx.fillRect(sx, plinthY + 2, Math.max(1, Math.round(1.5 * proj.zoom)), plinthH - 4);
  }
  ctx.strokeStyle = '#070914';
  ctx.lineWidth = 2;
  ctx.strokeRect(plinthX, plinthY, plinthW, plinthH);

  ctx.restore();
}

/**
 * Draws ONLY solid built & rebuilding bricks (10 per row × 220 rows = 2,200 total).
 * Destroyed, queued_repair, and empty cells render NOTHING — completely eliminating
 * hollow wireframe "invisible bricks" so bomb-blasted holes open cleanly to the night sky.
 * Intact bricks that border a 'destroyed' crater cell render scorched obsidian char,
 * jagged pixel fracture notches, and glowing molten embers along their exposed crater rim!
 */
function drawCulledBricks(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  sprites: CommunityTowerSpriteBank,
  proj: WorldRectProjection,
  width: number,
  height: number,
): void {
  const worldTop = proj.cy + proj.halfH / proj.zoom + BRICK_HEIGHT_2D * 2;
  const worldBottom = proj.cy - proj.halfH / proj.zoom - BRICK_HEIGHT_2D * 2;

  const minRow = Math.max(0, Math.floor(worldBottom / BRICK_HEIGHT_2D));
  const maxRow = Math.min(WALL_ROWS - 1, Math.ceil(worldTop / BRICK_HEIGHT_2D));

  const bw = BRICK_WIDTH_2D * proj.zoom;
  const bh = BRICK_HEIGHT_2D * proj.zoom;
  const pxUnit = Math.max(1.5, Math.round(2.2 * proj.zoom));
  const emberPulse = 0.55 + 0.45 * Math.sin(world.worldTime * 8.5);

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  for (let row = minRow; row <= maxRow; row += 1) {
    const stage = getStageForRow(row, world.stages);
    const brickSprite = sprites.getBrickForStage(stage.index);

    for (let col = 0; col < WALL_COLS; col += 1) {
      const cell = world.cells[row * WALL_COLS + col];
      // Strictly skip empty, destroyed, and queued_repair cells (ZERO hollow outlines!)
      if (cell.status !== 'intact' && cell.status !== 'rebuilding') continue;

      const pos = getBrickWorldPosition(row, col);
      const sx = worldToScreenX(pos.x, proj);
      const sy = worldToScreenY(pos.y, proj);
      if (sx + bw < -20 || sx - bw > width + 20) continue;

      // Crisp elastic squash-and-stretch pop-in when freshly built
      let scaleX = 1.0;
      let scaleY = 1.0;
      if (cell.status === 'rebuilding') {
        const p = Math.min(1, cell.rebuildProgress);
        const overshoot = Math.sin(p * Math.PI) * 0.18;
        scaleX = 0.62 + 0.38 * p + overshoot;
        scaleY = 0.52 + 0.48 * p - overshoot * 0.45;
      }

      const wScaled = bw * scaleX;
      const hScaled = bh * scaleY;
      const leftX = Math.round(sx - wScaled / 2);
      const topY = Math.round(sy - hScaled / 2);
      const drawW = Math.ceil(wScaled);
      const drawH = Math.ceil(hScaled);

      if (brickSprite) {
        ctx.drawImage(brickSprite.canvas, leftX, topY, drawW, drawH);
      } else {
        ctx.fillStyle = stage.primaryColor;
        ctx.fillRect(leftX, topY, drawW, drawH);
      }

      // Crater Rim Detailing: check if adjacent cells were blasted away ('destroyed')
      if (cell.status === 'intact') {
        const destroyedAbove =
          row + 1 < WALL_ROWS && world.cells[(row + 1) * WALL_COLS + col].status === 'destroyed';
        const destroyedLeft =
          col > 0 && world.cells[row * WALL_COLS + (col - 1)].status === 'destroyed';
        const destroyedRight =
          col + 1 < WALL_COLS && world.cells[row * WALL_COLS + (col + 1)].status === 'destroyed';

        if (destroyedAbove) {
          // Scorched crater floor rim & jagged pixel fracture notches along top edge
          ctx.fillStyle = 'rgba(7, 10, 22, 0.86)';
          ctx.fillRect(leftX + 2, topY, drawW - 4, Math.ceil(pxUnit * 1.9));
          ctx.fillRect(leftX + Math.round(drawW * 0.22), topY + Math.ceil(pxUnit * 1.8), Math.ceil(pxUnit * 2.5), Math.ceil(pxUnit * 1.4));
          ctx.fillRect(leftX + Math.round(drawW * 0.61), topY + Math.ceil(pxUnit * 1.8), Math.ceil(pxUnit * 3), Math.ceil(pxUnit * 1.6));

          // Pulsing hot molten crater embers on the blasted rim
          ctx.fillStyle = `rgba(255, 107, 26, ${(0.65 + emberPulse * 0.35).toFixed(2)})`;
          ctx.fillRect(leftX + Math.round(drawW * 0.18), topY + Math.ceil(pxUnit), Math.ceil(pxUnit * 2), Math.ceil(pxUnit));
          ctx.fillRect(leftX + Math.round(drawW * 0.56), topY + Math.ceil(pxUnit * 1.2), Math.ceil(pxUnit * 2.4), Math.ceil(pxUnit));
          ctx.fillStyle = `rgba(254, 240, 138, ${(0.5 + emberPulse * 0.45).toFixed(2)})`;
          ctx.fillRect(leftX + Math.round(drawW * 0.38), topY + Math.ceil(pxUnit * 0.8), Math.ceil(pxUnit * 1.5), Math.ceil(pxUnit));
        }

        if (destroyedLeft) {
          // Scorched vertical crater wall on left edge
          ctx.fillStyle = 'rgba(7, 10, 22, 0.84)';
          ctx.fillRect(leftX, topY + 2, Math.ceil(pxUnit * 1.8), drawH - 4);
          ctx.fillStyle = `rgba(255, 107, 26, ${(0.55 + emberPulse * 0.4).toFixed(2)})`;
          ctx.fillRect(leftX + Math.ceil(pxUnit * 0.8), topY + Math.round(drawH * 0.42), Math.ceil(pxUnit), Math.ceil(pxUnit * 2));
        }

        if (destroyedRight) {
          // Scorched vertical crater wall on right edge
          const rx = leftX + drawW - Math.ceil(pxUnit * 1.8);
          ctx.fillStyle = 'rgba(7, 10, 22, 0.84)';
          ctx.fillRect(rx, topY + 2, Math.ceil(pxUnit * 1.8), drawH - 4);
          ctx.fillStyle = `rgba(255, 107, 26, ${(0.55 + emberPulse * 0.4).toFixed(2)})`;
          ctx.fillRect(rx - Math.ceil(pxUnit * 0.4), topY + Math.round(drawH * 0.36), Math.ceil(pxUnit), Math.ceil(pxUnit * 2));
        }
      }

      // Luminous placement pop flash on freshly laid bricks
      if (cell.status === 'rebuilding' && cell.rebuildProgress < 0.85) {
        const flashAlpha = 0.72 * (1 - cell.rebuildProgress / 0.85);
        ctx.fillStyle = `rgba(255, 255, 245, ${flashAlpha.toFixed(2)})`;
        ctx.fillRect(leftX, topY, drawW, drawH);
      }

      // Crystalline frost top rim while Lentidão (Bomba de Gelo) is active
      if (world.iceSlowTimer > 0) {
        ctx.fillStyle = 'rgba(186, 230, 253, 0.44)';
        ctx.fillRect(
          Math.round(sx - bw / 2),
          Math.round(sy - bh / 2),
          Math.ceil(bw),
          Math.max(2, Math.ceil(3 * proj.zoom)),
        );
      }
    }
  }

  // Rising smoke wisps & glowing ember sparks inside active bomb craters
  if (world.craters.length > 0) {
    for (let i = 0; i < world.craters.length; i += 1) {
      const cr = world.craters[i];
      const lifeRatio = Math.max(0, 1 - cr.age / cr.maxAge);
      if (lifeRatio <= 0.02) continue;

      const centerPos = getBrickWorldPosition(cr.bottomRow, cr.centerCol);
      const baseSx = worldToScreenX(centerPos.x, proj);
      const baseSy = worldToScreenY(centerPos.y, proj);
      const spanW = (cr.radiusCols * 2 + 1) * bw * 0.42;

      for (let wIdx = 0; wIdx < 4; wIdx += 1) {
        const cycle = (world.worldTime * 0.9 + wIdx * 0.27 + i * 0.41) % 1;
        const offsetX = (pseudoRand(i + 17, wIdx * 3) - 0.5) * spanW + Math.sin(world.worldTime * 2.4 + wIdx) * 6 * proj.zoom;
        const riseY = cycle * (28 + cr.depthRows * 8) * proj.zoom;
        const puffX = baseSx + offsetX;
        const puffY = baseSy - riseY;
        const puffAlpha = Math.sin(cycle * Math.PI) * lifeRatio * 0.34;
        const puffSize = Math.max(4, Math.round((7 + cycle * 9) * proj.zoom));

        ctx.fillStyle = `rgba(51, 65, 85, ${puffAlpha.toFixed(3)})`;
        ctx.fillRect(Math.round(puffX - puffSize / 2), Math.round(puffY - puffSize / 2), puffSize, puffSize);

        if (wIdx % 2 === 0 && cycle < 0.65) {
          const sparkAlpha = (1 - cycle / 0.65) * lifeRatio * 0.85;
          const sparkSz = Math.max(2, Math.round(2.8 * proj.zoom));
          ctx.fillStyle = `rgba(255, 138, 43, ${sparkAlpha.toFixed(2)})`;
          ctx.fillRect(Math.round(puffX + 3 * proj.zoom), Math.round(puffY + 2 * proj.zoom), sparkSz, sparkSz);
        }
      }
    }
  }

  ctx.restore();
}

function drawDroppedBricksAndBuildSparks(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  sprites: CommunityTowerSpriteBank,
  proj: WorldRectProjection,
): void {
  const bw = BRICK_WIDTH_2D * 0.8 * proj.zoom;
  const bh = BRICK_HEIGHT_2D * 0.8 * proj.zoom;

  // Physical pixel-art bricks arcing cleanly from Construtores vehicles onto target cells
  if (world.droppedBricks.length > 0) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < world.droppedBricks.length; i += 1) {
      const db = world.droppedBricks[i];
      const p = Math.min(1, db.age / db.duration);
      const easeIn = p * p;
      const wx = db.startX + (db.targetX - db.startX) * p;
      const wy = db.startY + (db.targetY - db.startY) * easeIn + Math.sin(p * Math.PI) * 16;
      const sx = worldToScreenX(wx, proj);
      const sy = worldToScreenY(wy, proj);

      // Luminous drop trail behind falling brick
      ctx.strokeStyle = 'rgba(103, 243, 255, 0.48)';
      ctx.lineWidth = Math.max(1.5, 2.2 * proj.zoom);
      ctx.beginPath();
      ctx.moveTo(sx, sy - 16 * proj.zoom);
      ctx.lineTo(sx, sy);
      ctx.stroke();

      const sprite = sprites.getBrickForStage(db.stageIndex);
      if (sprite) {
        ctx.drawImage(
          sprite.canvas,
          Math.round(sx - bw / 2),
          Math.round(sy - bh / 2),
          Math.ceil(bw),
          Math.ceil(bh),
        );
      } else {
        ctx.fillStyle = '#FF6B1A';
        ctx.fillRect(
          Math.round(sx - bw / 2),
          Math.round(sy - bh / 2),
          Math.ceil(bw),
          Math.ceil(bh),
        );
      }
    }
    ctx.restore();
  }

  // Luminous pixel placement, exhaust, fuse & hammer sparks
  if (world.buildSparks.length > 0) {
    ctx.save();
    for (let i = 0; i < world.buildSparks.length; i += 1) {
      const sp = world.buildSparks[i];
      const sx = worldToScreenX(sp.x, proj);
      const sy = worldToScreenY(sp.y, proj);
      const alpha = Math.max(0, sp.life / sp.maxLife);
      const sz = Math.max(2, sp.size * proj.zoom);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = sp.colorHex;
      ctx.fillRect(Math.round(sx - sz / 2), Math.round(sy - sz / 2), Math.ceil(sz), Math.ceil(sz));
    }
    ctx.restore();
  }
}

function drawBuilderCharacter(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  proj: WorldRectProjection,
  width: number,
  height: number,
): void {
  const b = world.builder;
  const charH = 56 * proj.zoom;
  const charW = charH * 0.78;
  // b.worldY is the exact world-Y of the builder's FEET (always >= top of the solid brick below!)
  const rawSx = worldToScreenX(b.worldX, proj);
  const rawFootY = worldToScreenY(b.worldY, proj);
  const sx = Math.max(26, Math.min(width - 26, rawSx));
  const footY = Math.max(charH + 24, Math.min(height - 34, rawFootY));

  // Ground-projected contact shadow resting on the exact solid surface underneath the builder
  if (b.state !== 'descending') {
    const col = getColumnAtWorldX(b.worldX);
    const surfaceWorldY = getColumnSurfaceY(world, col);
    const heightAbove = Math.max(0, b.worldY - surfaceWorldY);
    const shadowScale = Math.max(0.45, 1 - heightAbove / 90);
    const shadowY = Math.max(charH + 24, Math.min(height - 32, worldToScreenY(surfaceWorldY, proj)));
    ctx.save();
    ctx.fillStyle = `rgba(4, 7, 18, ${(0.58 * shadowScale).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(sx, shadowY + 1, charW * 0.4 * shadowScale, 4.2 * proj.zoom * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawRecreatedBuilder(
    ctx,
    sx,
    footY,
    charH,
    b.facing,
    b.state,
    b.walkPhase,
    b.hammerSwingPhase,
    world.worldTime,
    {
      iceSlowActive: world.iceSlowTimer > 0,
      energyBoostActive: world.energyBoostTimer > 0,
    },
  );

  // Bright nocturnal hammer strike spark shower
  if (b.hammerSwingPhase > 0.3 && b.hammerSwingPhase < 0.88) {
    ctx.save();
    const sparkX = sx + b.facing * charW * 0.46;
    const sparkY = footY - charH * 0.16;
    const spread = (b.hammerSwingPhase - 0.3) * 22 * proj.zoom;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(sparkX - spread * 0.8, sparkY - 2, 3.8 * proj.zoom, 3.8 * proj.zoom);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(sparkX + spread * 0.7, sparkY - spread * 0.55, 3.2 * proj.zoom, 3.2 * proj.zoom);
    ctx.fillStyle = '#FF6B1A';
    ctx.fillRect(sparkX + spread, sparkY + 1, 2.8 * proj.zoom, 2.8 * proj.zoom);
    ctx.restore();
  }
}

/**
 * Distinct, unmistakable proportional airborne scale from small drones/bombs up to
 * monumental Giant Airship & Asteroid — clearly scaled without obscuring the tower.
 */
export function getAirborneSpriteDisplaySize(
  spriteKey: CommunityTowerSpriteKey,
  zoom: number,
): number {
  switch (spriteKey) {
    case 'vehicle_airship_giant':
    case 'bomb_asteroid':
      return 172 * zoom;
    case 'vehicle_plane_cargo':
    case 'bomb_nuclear':
      return 132 * zoom;
    case 'vehicle_heli_cargo':
    case 'bomb_barrel':
      return 98 * zoom;
    case 'vehicle_heli_small':
    case 'bomb_tnt':
      return 74 * zoom;
    case 'vehicle_drone_cargo':
    case 'bomb_dynamite':
      return 54 * zoom;
    case 'energy_capsule':
    case 'ice_bomb':
      return 56 * zoom;
    case 'vehicle_drone_small':
    case 'bomb_small':
    default:
      return 46 * zoom;
  }
}

function rectsOverlap(a: CardRect, b: CardRect): boolean {
  return (
    a.x < b.x + b.w + 6 &&
    a.x + a.w + 6 > b.x &&
    a.y < b.y + b.h + 5 &&
    a.y + a.h + 5 > b.y
  );
}

function truncateLabel(text: string, maxChars: number): string {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(2, maxChars - 1))}…`;
}

/**
 * Renders a sleek, high-legibility Viewer Profile Card directly tethered to the airborne
 * vehicle, bomb, or social powerup — showing large circular user avatar, bold viewer name,
 * and crisp impact pill (+405 / -135 / Gelo / Energia — ZERO word "blocos") with a glowing
 * connector line anchored straight to the sprite so viewers instantly connect the person to the action!
 */
function drawViewerProfileOnAirborne(
  ctx: CanvasRenderingContext2D,
  drone: ActiveDrone2D,
  sprites: CommunityTowerSpriteBank,
  spriteX: number,
  spriteTopY: number,
  spriteBottomY: number,
  topSafeY: number,
  bottomSafeY: number,
  sidePanelSafeX: number,
  sidePanelBottomY: number,
  canvasWidth: number,
  zoom: number,
  placedCards: CardRect[],
): void {
  const isHero = drone.team === 'builders';
  const isIce = drone.kind === 'ice_bomb';
  const isEnergy = drone.kind === 'energy_capsule';
  const isNarrow = canvasWidth < 520;

  const scaleFactor = Math.max(0.84, Math.min(1.16, zoom * (isNarrow ? 1.38 : 1.04)));
  const avatarR = Math.round((isNarrow ? 13 : 16) * scaleFactor);
  const cardH = avatarR * 2 + 6;

  const displayName = truncateLabel(drone.viewerName || 'Live', isNarrow ? 11 : 14);
  const deltaText = isIce
    ? drone.brickCount > 0
      ? `-${drone.brickCount.toLocaleString('pt-BR')} • Lentidão 5s`
      : 'Lentidão • 5s'
    : isEnergy
      ? drone.brickCount > 0
        ? `+${drone.brickCount.toLocaleString('pt-BR')} • Mais rápido 5s`
        : 'Mais rápido • 5s'
      : `${isHero ? '+' : '-'}${drone.brickCount.toLocaleString('pt-BR')}`;

  const nameFontPx = Math.max(9, Math.round((isNarrow ? 9.5 : 11) * scaleFactor));
  const deltaFontPx = Math.max(9, Math.round((isNarrow ? 9.5 : 11) * scaleFactor));

  ctx.save();
  ctx.font = `800 ${nameFontPx}px system-ui, -apple-system, sans-serif`;
  const nameW = Math.ceil(ctx.measureText(displayName).width);
  ctx.font = `900 ${deltaFontPx}px ui-monospace, SFMono-Regular, monospace`;
  const deltaW = Math.ceil(ctx.measureText(deltaText).width) + 12;

  const textColW = Math.max(nameW, deltaW);
  const cardW = avatarR * 2 + textColW + 18;
  const stemGap = Math.max(10, Math.round(13 * scaleFactor));

  // Prefer placing profile card directly ABOVE the vehicle/bomb; flip BELOW if near top HUD
  const preferBelow = spriteTopY - stemGap - cardH < topSafeY;
  let cardTopY = preferBelow
    ? Math.min(bottomSafeY - cardH, spriteBottomY + stemGap)
    : Math.max(topSafeY, spriteTopY - stemGap - cardH);

  // Horizontal safe bounds: if the card sits in the upper vertical band occupied by the
  // top-anchored side HUD panels, keep it strictly inside the open center corridor!
  const overlapsSidePanelY = cardTopY < sidePanelBottomY;
  const centerCorridorWidth = canvasWidth - sidePanelSafeX * 2;
  const fitsCenterCorridor = centerCorridorWidth >= cardW + 8;

  // If overlapping upper side panels on narrow mobile and card is wider than center gap, push card cleanly BELOW side panels!
  if (overlapsSidePanelY && !fitsCenterCorridor) {
    cardTopY = Math.min(bottomSafeY - cardH, sidePanelBottomY + 4);
  }

  const stillOverlapsSidePanelY = cardTopY < sidePanelBottomY;
  const leftBound = stillOverlapsSidePanelY && fitsCenterCorridor ? sidePanelSafeX : 8;
  const rightBound = stillOverlapsSidePanelY && fitsCenterCorridor ? canvasWidth - sidePanelSafeX : canvasWidth - 8;

  const clampedCardX = Math.max(
    leftBound,
    Math.min(Math.max(leftBound, rightBound - cardW), spriteX - cardW / 2),
  );

  // Non-overlapping vertical nudge if multiple vehicles/bombs fly closely together
  let candidateY = cardTopY;
  const minAllowedCardY = stillOverlapsSidePanelY ? topSafeY : Math.max(topSafeY, sidePanelBottomY + 2);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const rect: CardRect = { x: clampedCardX, y: candidateY, w: cardW, h: cardH };
    if (!placedCards.some((b) => rectsOverlap(rect, b))) {
      break;
    }
    const dir = attempt % 2 === 0 ? 1 : -1;
    const step = (Math.floor(attempt / 2) + 1) * (cardH + 6);
    candidateY = Math.max(minAllowedCardY, Math.min(bottomSafeY - cardH, cardTopY + dir * step));
  }
  cardTopY = candidateY;
  placedCards.push({ x: clampedCardX, y: cardTopY, w: cardW, h: cardH });

  const accentBorder = isIce
    ? '#38BDF8'
    : isEnergy
      ? '#22D3EE'
      : isHero
        ? '#34D399'
        : '#FB7185';
  const pillBg = isIce
    ? 'rgba(14, 116, 144, 0.92)'
    : isEnergy
      ? 'rgba(8, 145, 178, 0.92)'
      : isHero
        ? 'rgba(6, 95, 70, 0.94)'
        : 'rgba(159, 18, 57, 0.94)';

  // Smooth fade when vehicle/bomb is departing off the left/right edges so cards never linger awkwardly
  const edgeMargin = Math.min(spriteX, canvasWidth - spriteX);
  const edgeAlpha =
    drone.phase === 'departing' && edgeMargin < 46
      ? Math.max(0, Math.min(1, edgeMargin / 46))
      : 1;
  if (edgeAlpha <= 0.04) {
    ctx.restore();
    return;
  }
  ctx.globalAlpha = edgeAlpha;

  // Glowing tether connector line linking the card right onto the vehicle / bomb
  const cardAnchorX = Math.max(
    clampedCardX + 12,
    Math.min(clampedCardX + cardW - 12, spriteX),
  );
  const cardIsAbove = cardTopY + cardH <= spriteTopY + 6;
  const cardAnchorY = cardIsAbove ? cardTopY + cardH : cardTopY;
  const spriteAnchorY = cardIsAbove ? spriteTopY + 3 : spriteBottomY - 3;

  ctx.strokeStyle = accentBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardAnchorX, cardAnchorY);
  ctx.lineTo(spriteX, spriteAnchorY);
  ctx.stroke();

  // Glowing anchor dot on the vehicle/bomb
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(spriteX, spriteAnchorY, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = accentBorder;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // High-contrast dark card body with neon team rim (no expensive shadowBlur during multi-unit flight)
  ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
  ctx.beginPath();
  ctx.roundRect(clampedCardX, cardTopY + 2, cardW, cardH, cardH / 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(6, 10, 24, 0.94)';
  ctx.strokeStyle = accentBorder;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(clampedCardX, cardTopY, cardW, cardH, cardH / 2);
  ctx.fill();
  ctx.stroke();

  // Circular Viewer Avatar on the left side of the card
  const avatarCx = clampedCardX + 3 + avatarR;
  const avatarCy = cardTopY + cardH / 2;
  const avatarImg = drone.viewerAvatar ? sprites.getOrLoadAvatar(drone.viewerAvatar) : null;

  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, avatarR, 0, Math.PI * 2);
  ctx.fillStyle = isHero ? '#065F46' : '#881337';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = accentBorder;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(avatarCx, avatarCy, Math.max(4, avatarR - 1.5), 0, Math.PI * 2);
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(
      avatarImg,
      avatarCx - (avatarR - 1.5),
      avatarCy - (avatarR - 1.5),
      (avatarR - 1.5) * 2,
      (avatarR - 1.5) * 2,
    );
  } else {
    const fallbackGrad = ctx.createLinearGradient(
      avatarCx - avatarR,
      avatarCy - avatarR,
      avatarCx + avatarR,
      avatarCy + avatarR,
    );
    if (isIce || isEnergy) {
      fallbackGrad.addColorStop(0, '#0EA5E9');
      fallbackGrad.addColorStop(1, '#1D4ED8');
    } else if (isHero) {
      fallbackGrad.addColorStop(0, '#10B981');
      fallbackGrad.addColorStop(1, '#047857');
    } else {
      fallbackGrad.addColorStop(0, '#F43F5E');
      fallbackGrad.addColorStop(1, '#9F1239');
    }
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(avatarCx - avatarR, avatarCy - avatarR, avatarR * 2, avatarR * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.max(10, Math.round(avatarR * 0.92))}px system-ui, sans-serif`;
    ctx.fillText(
      (drone.viewerName || '?').replace(/^@+/, '').slice(0, 1).toUpperCase() || 'U',
      avatarCx,
      avatarCy + 0.5,
    );
  }
  ctx.restore();

  // Right column: Bold Viewer Name (top) + High-Contrast Impact Pill (bottom)
  const textX = avatarCx + avatarR + 7;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${nameFontPx}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(displayName, textX, cardTopY + cardH * 0.31);

  const pillH = Math.max(12, Math.round(cardH * 0.4));
  const pillY = cardTopY + cardH * 0.54;
  ctx.fillStyle = pillBg;
  ctx.beginPath();
  ctx.roundRect(textX - 1, pillY, deltaW, pillH, pillH / 2);
  ctx.fill();

  ctx.font = `900 ${deltaFontPx}px ui-monospace, SFMono-Regular, monospace`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(deltaText, textX - 1 + deltaW / 2, pillY + pillH / 2 + 0.5);

  ctx.restore();
}

function drawActiveDronesAndBombs(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  sprites: CommunityTowerSpriteBank,
  proj: WorldRectProjection,
  width: number,
  height: number,
): void {
  const isNarrow = width < 620;
  // Safe vertical zone below Top Header & above Bottom Footer
  const topSafeY = isNarrow ? Math.max(182, height * 0.24) : Math.max(134, height * 0.19);
  const bottomSafeY = height - 52;
  // Top-anchored side panels occupy left/right edges down to sidePanelBottomY; below that is 100% full-width open!
  const sidePanelSafeX = isNarrow ? 116 : 168;
  const sidePanelBottomY = isNarrow ? Math.min(height * 0.56, topSafeY + 250) : Math.min(height * 0.62, topSafeY + 270);

  const placedCards: CardRect[] = [];
  const cardViewerSeen = new Set<string>();
  const MAX_AIRBORNE_CARDS = 4;

  for (let i = 0; i < world.activeDrones.length; i += 1) {
    const d = world.activeDrones[i];
    if (d.spawnDelaySec > 0) continue;

    const sizeScale = d.sizeScale ?? 1.0;
    const size = getAirborneSpriteDisplaySize(d.spriteKey, proj.zoom) * sizeScale;
    const drawW = size;
    const drawH = size;

    const rawSx = worldToScreenX(d.x, proj);
    const rawSy = worldToScreenY(d.y, proj);
    // Perched drones & landed bombs must sit directly on top of their brick (zero artificial vertical lane offset!)
    const isPerchedOrLanded =
      d.phase === 'executing' && (d.kind === 'vehicle' || d.kind === 'bomb_drop');
    const laneOffset = isPerchedOrLanded ? 0 : ((d.formationSlot % 5) - 2) * 10 * proj.zoom;

    // Keep entering/exiting sprites visible below side panels; never push perched drones or landed bombs off their bricks
    const nearLeftOrRightEdge =
      rawSx < sidePanelSafeX + drawW * 0.35 || rawSx > width - sidePanelSafeX - drawW * 0.35;
    const minSpriteY = isPerchedOrLanded
      ? 24
      : nearLeftOrRightEdge && sidePanelBottomY + drawH * 0.5 < bottomSafeY - 30
        ? Math.max(topSafeY + drawH * 0.42, sidePanelBottomY + drawH * 0.28)
        : topSafeY + drawH * 0.42;

    const minExecX = isNarrow ? Math.min(width * 0.28, sidePanelSafeX + 8) : sidePanelSafeX * 0.7;
    const maxExecX = width - minExecX;
    let sx =
      d.phase === 'executing' && !isPerchedOrLanded
        ? Math.max(minExecX, Math.min(maxExecX, rawSx))
        : rawSx;
    let sy = isPerchedOrLanded
      ? Math.max(24, Math.min(bottomSafeY, rawSy))
      : Math.max(minSpriteY, Math.min(bottomSafeY - drawH * 0.28, rawSy + laneOffset));

    // 1. Target Warning Crosshair & Dotted Drop Path while Destruidores bombs dive toward impact!
    if (d.kind === 'bomb_drop' && (d.phase === 'entering' || d.phase === 'executing')) {
      const tx = worldToScreenX(d.targetX, proj);
      const ty = Math.max(topSafeY + 20, Math.min(bottomSafeY - 12, worldToScreenY(d.targetY, proj)));
      const pulse = 0.55 + 0.45 * Math.sin(world.worldTime * 12 + d.formationSlot);
      const reticleR = Math.max(11, 16 * proj.zoom * sizeScale);

      ctx.save();
      if (d.phase === 'entering') {
        // Dashed drop line from falling bomb down to target crosshair
        ctx.strokeStyle = `rgba(251, 113, 133, ${(0.3 + pulse * 0.32).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(sx, sy + drawH * 0.3);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);

        // Pulsing pixel target crosshair on impact point
        ctx.strokeStyle = `rgba(251, 113, 133, ${(0.62 + pulse * 0.35).toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx, ty, reticleR * (0.85 + pulse * 0.22), 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(tx - reticleR * 1.2, ty);
        ctx.lineTo(tx + reticleR * 1.2, ty);
        ctx.moveTo(tx, ty - reticleR * 1.2);
        ctx.lineTo(tx, ty + reticleR * 1.2);
        ctx.stroke();
      }
      ctx.restore();

      // 1.0-second fuse glow + radial countdown arc once bomb touches the brick
      if (d.phase === 'executing') {
        const fuseP = Math.min(1, d.phaseTime / Math.max(0.05, d.executeDuration));
        ctx.save();
        const warnR = size * (0.52 + 0.26 * fuseP);
        ctx.fillStyle = `rgba(255, 107, 26, ${(0.22 + 0.34 * fuseP).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, warnR, 0, Math.PI * 2);
        ctx.fill();

        // Crisp 1-second radial fuse countdown ring
        ctx.strokeStyle = fuseP > 0.72 ? '#FEF08A' : '#FB7185';
        ctx.lineWidth = Math.max(2, 3 * proj.zoom);
        ctx.beginPath();
        ctx.arc(
          sx,
          sy,
          size * 0.62,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * (1 - fuseP),
        );
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Compact Brick-Contact Placement Glow right underneath perched Construtores drones
    if (d.kind === 'vehicle' && d.phase === 'executing') {
      ctx.save();
      const contactW = drawW * 0.44;
      const contactH = Math.max(6, 12 * proj.zoom);
      ctx.fillStyle = 'rgba(52, 211, 153, 0.28)';
      ctx.fillRect(
        Math.round(sx - contactW / 2),
        Math.round(sy + drawH * 0.22),
        Math.round(contactW),
        Math.round(contactH),
      );
      ctx.restore();
    }

    // 3. Animated Nighttime Procedural Pixel-Art Sprite
    drawRecreatedSprite(ctx, d.spriteKey, sx, sy, size, world.worldTime + d.formationSlot * 0.37, {
      facing: d.kind === 'vehicle' ? d.facing : 1,
      tiltRad: d.tiltRad,
    });

    // 4. Directly Tethered Viewer Profile Card (up to 4 crisp cards, deduplicated per swarm sender so sky stays clear!)
    const senderGroupKey = `${d.team}:${d.viewerId || d.viewerName}`;
    const shouldRenderCard =
      placedCards.length < MAX_AIRBORNE_CARDS &&
      (world.activeDrones.length <= MAX_AIRBORNE_CARDS || !cardViewerSeen.has(senderGroupKey));

    if (shouldRenderCard) {
      cardViewerSeen.add(senderGroupKey);
      drawViewerProfileOnAirborne(
        ctx,
        d,
        sprites,
        sx,
        sy - drawH * 0.44,
        sy + drawH * 0.44,
        topSafeY,
        bottomSafeY,
        sidePanelSafeX,
        sidePanelBottomY,
        width,
        proj.zoom,
        placedCards,
      );
    }
  }
}

/**
 * Multi-layer nocturnal volumetric organic explosions:
 * Warm light bloom illuminating the night sky, shockwave pressure rings,
 * rising fireballs fading into dark smoke, and glowing ballistic ember streaks.
 * Uses solid-color pixel-art circles instead of per-plume radial gradient allocations for 60fps waves!
 */
function drawVolumetricExplosion(
  ctx: CanvasRenderingContext2D,
  exp: ExplosionEffect2D,
  sx: number,
  sy: number,
  zoom: number,
): void {
  const p = Math.min(1, exp.age / exp.duration);
  const scale = (38 + exp.intensity * 16) * zoom * (exp.sizeScale ?? 1.0);

  if (exp.kind === 'ice') {
    const r = scale * (0.28 + 0.95 * p);
    const alpha = Math.max(0, 1 - p);
    ctx.save();
    ctx.globalAlpha = alpha * 0.65;
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();

    // Expanding frost shock ring
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#E0F2FE';
    ctx.lineWidth = Math.max(2, 4 * (1 - p) * zoom);
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.85, 0, Math.PI * 2);
    ctx.stroke();

    for (let k = 0; k < 10; k += 1) {
      const ang = (Math.PI * 2 * k) / 10 + p * 1.05;
      const dist = r * (0.28 + 0.72 * p);
      ctx.fillStyle = k % 2 === 0 ? '#FFFFFF' : '#BAE6FD';
      ctx.save();
      ctx.translate(sx + Math.cos(ang) * dist, sy + Math.sin(ang) * dist);
      ctx.rotate(ang);
      ctx.fillRect(-5 * zoom, -2 * zoom, 10 * zoom, 4 * zoom);
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  if (exp.kind === 'energy') {
    const r = scale * (0.3 + 0.92 * p);
    const alpha = Math.max(0, 1 - p);
    ctx.save();
    ctx.globalAlpha = alpha * 0.62;
    ctx.fillStyle = '#06D6F2';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#67F3FF';
    ctx.lineWidth = Math.max(2, 4.5 * (1 - p) * zoom);
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.84, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Nocturnal Explosive Detonation (fast zero-gradient layered circles)
  ctx.save();

  if (p < 0.65) {
    const bloomAlpha = (1 - p / 0.65) * 0.26;
    ctx.fillStyle = `rgba(255, 138, 43, ${bloomAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, scale * 1.65, 0, Math.PI * 2);
    ctx.fill();
  }

  if (p < 0.74) {
    const ringP = p / 0.74;
    const ringR = scale * (0.35 + ringP * 1.25);
    ctx.strokeStyle = `rgba(254, 215, 170, ${((1 - ringP) * 0.86).toFixed(2)})`;
    ctx.lineWidth = Math.max(1.5, (5.2 - ringP * 3.6) * zoom);
    ctx.beginPath();
    ctx.arc(sx, sy, ringR, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (p < 0.3) {
    const flashP = 1 - p / 0.3;
    const flashR = scale * (0.65 + (1 - flashP) * 0.45);
    ctx.fillStyle = `rgba(254, 249, 195, ${(flashP * 0.92).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, flashR, 0, Math.PI * 2);
    ctx.fill();
  }

  const plumeCount = 6 + Math.min(6, Math.round(exp.intensity * 0.6));
  for (let k = 0; k < plumeCount; k += 1) {
    const rAng = pseudoRand(exp.seed, k * 3) * Math.PI * 2;
    const rSpeed = 0.35 + pseudoRand(exp.seed, k * 3 + 1) * 0.78;
    const rSize = 0.25 + pseudoRand(exp.seed, k * 3 + 2) * 0.28;
    const ease = 1 - (1 - p) * (1 - p);

    const dist = scale * ease * rSpeed * 0.84;
    const riseOffset = -p * scale * 0.5 * (0.6 + pseudoRand(exp.seed, k + 30) * 0.5);
    const pxPos = sx + Math.cos(rAng) * dist;
    const pyPos = sy + Math.sin(rAng) * dist * 0.72 + riseOffset;
    const puffR = scale * rSize * (0.45 + ease * 0.85);
    const puffAlpha = Math.max(0, 1 - Math.pow(p, 1.35));

    if (p < 0.44) {
      ctx.fillStyle = `rgba(255, 107, 26, ${(puffAlpha * 0.82).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(pxPos, pyPos, puffR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(254, 240, 138, ${(puffAlpha * 0.88).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(pxPos, pyPos, puffR * 0.56, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const smokeTransition = Math.min(1, (p - 0.44) / 0.56);
      const sootAlpha = puffAlpha * (0.38 + smokeTransition * 0.34);
      ctx.fillStyle = `rgba(51, 65, 85, ${sootAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(pxPos, pyPos, puffR, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const sparkCount = 8 + Math.min(8, Math.round(exp.intensity));
  for (let s = 0; s < sparkCount; s += 1) {
    const ang = pseudoRand(exp.seed + 91, s * 2) * Math.PI * 2;
    const spd = 0.8 + pseudoRand(exp.seed + 91, s * 2 + 1) * 1.2;
    const sparkP = Math.min(1, p * 1.22);
    const travel = scale * spd * (1 - (1 - sparkP) * (1 - sparkP));
    const gravityDrop = sparkP * sparkP * 28 * zoom;
    const sxPos = sx + Math.cos(ang) * travel;
    const syPos = sy + Math.sin(ang) * travel + gravityDrop;
    const prevTravel = Math.max(0, travel - 9 * zoom * (1 - sparkP));
    const prevX = sx + Math.cos(ang) * prevTravel;
    const prevY = sy + Math.sin(ang) * prevTravel + gravityDrop * 0.8;
    const alpha = Math.max(0, 1 - sparkP);

    ctx.strokeStyle =
      s % 2 === 0
        ? `rgba(254, 240, 138, ${alpha.toFixed(2)})`
        : `rgba(255, 107, 26, ${alpha.toFixed(2)})`;
    ctx.lineWidth = Math.max(1.6, 2.4 * zoom);
    ctx.beginPath();
    ctx.moveTo(prevX, prevY);
    ctx.lineTo(sxPos, syPos);
    ctx.stroke();
  }

  ctx.restore();
}

function drawDebrisExplosionsAndCallouts(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  sprites: CommunityTowerSpriteBank,
  proj: WorldRectProjection,
): void {
  const debW = BRICK_WIDTH_2D * 0.65 * proj.zoom;
  const debH = BRICK_HEIGHT_2D * 0.65 * proj.zoom;

  for (let i = 0; i < world.fallingDebris.length; i += 1) {
    const deb = world.fallingDebris[i];
    const debSprite = sprites.getBrickForStage(deb.stageIndex ?? 0);
    const sx = worldToScreenX(deb.x, proj);
    const sy = worldToScreenY(deb.y, proj);
    const alpha = Math.max(0, Math.min(1, deb.life / 0.8));

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(sx, sy);
    ctx.rotate(deb.rot);
    if (debSprite) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(debSprite.canvas, -debW / 2, -debH / 2, debW, debH);
    } else {
      ctx.fillStyle = deb.colorHex;
      ctx.fillRect(-debW / 2, -debH / 2, debW, debH);
    }
    ctx.restore();
  }

  for (let i = 0; i < world.explosions.length; i += 1) {
    const exp = world.explosions[i];
    const sx = worldToScreenX(exp.x, proj);
    const sy = worldToScreenY(exp.y, proj);
    drawVolumetricExplosion(ctx, exp, sx, sy, proj.zoom);
  }

  // Rising luminous floating impact callouts (+45, -135, GELO • 3s, ENERGIA • 3s)
  if (world.floatingCallouts.length > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < world.floatingCallouts.length; i += 1) {
      const fc = world.floatingCallouts[i];
      const p = Math.min(1, fc.age / fc.duration);
      const alpha = p < 0.2 ? p / 0.2 : Math.max(0, 1 - (p - 0.2) / 0.8);
      const sx = worldToScreenX(fc.x, proj);
      const sy = worldToScreenY(fc.y, proj);
      const fontSize = Math.max(13, Math.round(18 * fc.scale * Math.min(1.15, proj.zoom * 1.1)));

      ctx.globalAlpha = alpha;
      ctx.font = `900 ${fontSize}px ui-monospace, SFMono-Regular, monospace`;
      ctx.lineWidth = Math.max(3, fontSize * 0.22);
      ctx.strokeStyle = 'rgba(5, 8, 20, 0.92)';
      ctx.strokeText(fc.text, sx, sy);
      ctx.fillStyle = fc.colorHex;
      ctx.fillText(fc.text, sx, sy);
    }
    ctx.restore();
  }
}

function drawAtmosphericStatusOverlay(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  width: number,
  height: number,
): void {
  // Brief sky illumination flash on big detonations or cosmic powerups
  if (world.skyFlashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = Math.min(0.4, world.skyFlashAlpha);
    ctx.fillStyle = world.skyFlashColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Soft falling crystalline snow flakes during Bomba de Gelo (no harsh screen border)
  if (world.iceSlowTimer > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(224, 242, 254, 0.85)';
    for (let i = 0; i < 32; i += 1) {
      const fx = ((i * 173 + world.worldTime * 46) % (width + 20)) - 10;
      const fy = ((i * 97 + world.worldTime * 115) % (height + 20)) - 10;
      const sz = i % 3 === 0 ? 5 : 3;
      ctx.fillRect(fx, fy, sz, sz);
    }
    ctx.restore();
  }
}

export function renderCommunityTower2D(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  sprites: CommunityTowerSpriteBank,
  width: number,
  height: number,
): void {
  const proj: WorldRectProjection = {
    zoom: world.camera.zoom,
    cx: world.camera.x + world.camera.shakeOffsetX,
    cy: world.camera.y + world.camera.shakeOffsetY,
    halfW: width / 2,
    halfH: height / 2,
  };

  const groundScreenY = worldToScreenY(0, proj);
  const skyHeightRatio = Math.max(0, Math.min(1, world.camera.y / (TOWER_WORLD_HEIGHT + 120)));

  drawRecreatedScenicBackground(
    ctx,
    groundScreenY,
    proj.cx,
    skyHeightRatio,
    world.worldTime,
    width,
    height,
    proj.zoom,
  );
  drawTowerFoundation(ctx, proj, width, height);
  drawCulledBricks(ctx, world, sprites, proj, width, height);
  drawDroppedBricksAndBuildSparks(ctx, world, sprites, proj);
  drawBuilderCharacter(ctx, world, proj, width, height);
  drawActiveDronesAndBombs(ctx, world, sprites, proj, width, height);
  drawDebrisExplosionsAndCallouts(ctx, world, sprites, proj);
  drawAtmosphericStatusOverlay(ctx, world, width, height);
}
