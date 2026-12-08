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
 * Helper to draw a stepped pixel-art octagon ring or filled disk (zero anti-aliased ctx.arc).
 */
function drawPixelOctagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  pxSize: number,
  fillColor?: string,
  strokeColor?: string,
): void {
  const unit = Math.max(2, Math.round(pxSize));
  const rUnits = Math.max(2, Math.round(radius / unit));
  const icx = Math.round(cx);
  const icy = Math.round(cy);

  for (let row = -rUnits; row <= rUnits; row += 1) {
    const absRow = Math.abs(row);
    const halfCols =
      absRow === rUnits
        ? Math.max(1, Math.floor(rUnits * 0.42))
        : absRow === rUnits - 1
          ? Math.max(1, Math.floor(rUnits * 0.72))
          : absRow === rUnits - 2
            ? Math.max(1, Math.floor(rUnits * 0.88))
            : rUnits;
    const rowY = icy + row * unit;
    const rowX = icx - halfCols * unit;
    const rowW = (halfCols * 2 + 1) * unit;

    if (fillColor) {
      ctx.fillStyle = fillColor;
      ctx.fillRect(rowX, rowY, rowW, unit);
    }
    if (strokeColor) {
      ctx.fillStyle = strokeColor;
      if (absRow === rUnits) {
        ctx.fillRect(rowX, rowY, rowW, unit);
      } else {
        ctx.fillRect(rowX, rowY, unit, unit);
        ctx.fillRect(rowX + rowW - unit, rowY, unit, unit);
      }
    }
  }
}

/**
 * Draws the 100% Complete 16-Bit Pixel-Art Subterranean Fortress Foundation & Bedrock World beneath Row 0:
 * - Central 10-column 16-bit pixel-art subterranean fortress masonry wall extending from Row 0 all the way
 *   to the bottom of the screen (matching the 10 brick columns above with beveled pixel stone blocks & keystone studs).
 * - Flanking 16-bit pixel-art subterranean rock cliff strata with beveled stone blocks & glowing pixel ore veins.
 * - Stepped 16-bit pixel steel & stone monument plinth with pixel hazard blocks and twin pixel floodlights.
 */
function drawTowerFoundation(
  ctx: CanvasRenderingContext2D,
  proj: WorldRectProjection,
  width: number,
  height: number,
  worldTime: number,
): void {
  const wallLeft = worldToScreenX(-TOWER_WORLD_WIDTH / 2, proj);
  const wallRight = worldToScreenX(TOWER_WORLD_WIDTH / 2, proj);
  const wallW = wallRight - wallLeft;
  const baseBottomY = worldToScreenY(0, proj);

  if (baseBottomY <= -40 || baseBottomY >= height + 220) return;

  const pulseOn = Math.floor(worldTime * 3) % 2 === 0;
  const px = Math.max(2, Math.round(2.4 * proj.zoom));

  ctx.save();
  ctx.imageSmoothingEnabled = false;

  const plinthH = Math.max(10, Math.ceil(15 * proj.zoom));
  const groundTop = Math.round(baseBottomY + plinthH - 2);

  if (groundTop < height) {
    const groundH = height - groundTop;

    // 1. Base Subterranean Rock Fill across 100% width
    ctx.fillStyle = '#091124';
    ctx.fillRect(0, groundTop, width, groundH);

    const bw = (BRICK_WIDTH_2D * proj.zoom);
    const bh = Math.max(12, Math.round(BRICK_HEIGHT_2D * proj.zoom));
    const subRows = Math.ceil(groundH / bh) + 1;

    // 2. Flanking Left & Right 16-Bit Pixel Bedrock Cliffs (with beveled pixel rock blocks & ore veins)
    const sideBlockW = Math.max(20, Math.round(bw * 0.9));
    for (let r = 0; r < subRows; r += 1) {
      const ry = groundTop + r * bh;
      const isDeep = r >= 4;
      const rockDark = isDeep ? '#060C1A' : '#0A1328';
      const rockMid = isDeep ? '#0C162E' : '#11203E';
      const rockHi = isDeep ? '#16274C' : '#1C3362';
      const stagger = (r % 2) * Math.round(sideBlockW * 0.5);

      // Left bedrock cliff (0 .. wallLeft)
      for (let gx = Math.round(wallLeft) - sideBlockW - stagger; gx > -sideBlockW; gx -= sideBlockW) {
        const drawX = Math.max(0, gx);
        const drawW = Math.min(sideBlockW - 2, Math.round(wallLeft) - drawX - 4);
        if (drawW <= 2) continue;
        ctx.fillStyle = '#040711';
        ctx.fillRect(drawX, ry, drawW + 2, bh);
        ctx.fillStyle = rockMid;
        ctx.fillRect(drawX + 1, ry + 1, drawW, bh - 2);
        ctx.fillStyle = rockHi;
        ctx.fillRect(drawX + 1, ry + 1, drawW, Math.max(1, Math.round(px * 0.8)));
        ctx.fillStyle = rockDark;
        ctx.fillRect(drawX + 1, ry + bh - 3, drawW, 2);

        // Pixel gold/cyan mineral ore vein clusters inside the rock
        if ((r * 7 + Math.abs(gx)) % 5 === 0 && drawW > 10) {
          ctx.fillStyle = (r + gx) % 2 === 0 ? '#F59E0B' : '#38BDF8';
          ctx.fillRect(drawX + 4, ry + Math.round(bh * 0.45), px * 2, px);
          ctx.fillRect(drawX + 4 + px, ry + Math.round(bh * 0.45) + px, px, px);
        }
      }

      // Right bedrock cliff (wallRight .. width)
      for (let gx = Math.round(wallRight) + 4 - stagger; gx < width; gx += sideBlockW) {
        const drawX = Math.max(Math.round(wallRight) + 4, gx);
        const drawW = Math.min(sideBlockW - 2, width - drawX);
        if (drawW <= 2) continue;
        ctx.fillStyle = '#040711';
        ctx.fillRect(drawX, ry, drawW + 2, bh);
        ctx.fillStyle = rockMid;
        ctx.fillRect(drawX + 1, ry + 1, drawW, bh - 2);
        ctx.fillStyle = rockHi;
        ctx.fillRect(drawX + 1, ry + 1, drawW, Math.max(1, Math.round(px * 0.8)));
        ctx.fillStyle = rockDark;
        ctx.fillRect(drawX + 1, ry + bh - 3, drawW, 2);

        if ((r * 11 + Math.abs(gx)) % 5 === 0 && drawW > 10) {
          ctx.fillStyle = (r + gx) % 2 === 0 ? '#38BDF8' : '#F59E0B';
          ctx.fillRect(drawX + 4, ry + Math.round(bh * 0.45), px * 2, px);
          ctx.fillRect(drawX + 4 + px, ry + Math.round(bh * 0.45) - px, px, px);
        }
      }
    }

    // 3. Central 10-Column 16-Bit Pixel-Art Subterranean Fortress Foundation Wall (wallLeft .. wallRight)
    // Aligns column-for-column with the 10 brick columns of the tower above, with varied window tones & lateral vignette!
    const windowTones = ['#FFC83D', '#38B6FF', '#C4B5FD', '#2DE08A', '#FFF3B0', '#FF8FA3'];
    for (let r = 0; r < subRows; r += 1) {
      const topY = Math.round(groundTop + r * bh);
      const drawH = Math.ceil(bh);
      const isUpperCourse = r < 2;
      const borderTop = isUpperCourse ? '#8EA4C8' : '#5E7498';
      const primaryFace = isUpperCourse ? '#2C3D5E' : r < 5 ? '#1B2945' : '#121E36';
      const shadowBot = isUpperCourse ? '#0E172C' : '#080E1E';

      for (let col = 0; col < WALL_COLS; col += 1) {
        const leftX = Math.round(wallLeft + col * bw);
        const drawW = Math.ceil(bw);

        // 2px crisp dark obsidian masonry outline
        ctx.fillStyle = '#040711';
        ctx.fillRect(leftX, topY, drawW, drawH);

        // Beveled 16-bit foundation stone face
        ctx.fillStyle = primaryFace;
        ctx.fillRect(leftX + 1, topY + 1, drawW - 2, drawH - 2);

        // Top & left pixel bevel highlight
        ctx.fillStyle = borderTop;
        ctx.fillRect(leftX + 1, topY + 1, drawW - 2, Math.max(2, Math.round(2 * proj.zoom)));
        ctx.fillRect(leftX + 1, topY + 1, Math.max(1, Math.round(1.5 * proj.zoom)), drawH - 3);

        // Bottom & right pixel shadow bevel
        ctx.fillStyle = shadowBot;
        ctx.fillRect(leftX + 1, topY + drawH - Math.max(2, Math.round(2.5 * proj.zoom)), drawW - 2, Math.max(2, Math.round(2 * proj.zoom)));

        // Twin vertical ashlar stone joints inside each foundation brick
        const j1 = leftX + Math.round(drawW * 0.31);
        const j2 = leftX + Math.round(drawW * 0.68);
        ctx.fillStyle = 'rgba(4, 7, 17, 0.55)';
        ctx.fillRect(j1, topY + 3, Math.max(1, Math.round(1.4 * proj.zoom)), drawH - 6);
        ctx.fillRect(j2, topY + 3, Math.max(1, Math.round(1.4 * proj.zoom)), drawH - 6);

        // Centered 16-bit pixel window / stud in varied tones across columns & rows
        const toneIdx = (r * 3 + col * 5 + Math.floor(r / 2)) % windowTones.length;
        const studColor = windowTones[toneIdx];
        const studW = Math.max(3, Math.round(4 * proj.zoom));
        const studH = Math.max(2, Math.round(3 * proj.zoom));
        const studX = leftX + Math.round((drawW - studW) / 2);
        const studY = topY + Math.round((drawH - studH) / 2);
        ctx.fillStyle = '#040711';
        ctx.fillRect(studX - 1, studY - 1, studW + 2, studH + 2);
        ctx.fillStyle = studColor;
        ctx.fillRect(studX, studY, studW, studH);

        // Lateral dark vignette on outer tower columns (cols 0, 1 and 8, 9) for 3D cylindrical/citadel depth
        const edgeDist = Math.min(col, WALL_COLS - 1 - col);
        if (edgeDist <= 1) {
          ctx.fillStyle = edgeDist === 0 ? 'rgba(3, 6, 16, 0.42)' : 'rgba(3, 6, 16, 0.20)';
          ctx.fillRect(leftX + 1, topY + 1, drawW - 2, drawH - 2);
        }
      }
    }

    // Lateral dark vignette gradient across the outer left & right flanks of the subterranean scene
    const vigW = Math.max(18, Math.round(wallW * 0.16));
    ctx.fillStyle = 'rgba(2, 5, 14, 0.32)';
    ctx.fillRect(0, groundTop, Math.max(0, Math.round(wallLeft)), groundH);
    ctx.fillRect(Math.round(wallRight), groundTop, Math.max(0, width - Math.round(wallRight)), groundH);
    ctx.fillStyle = 'rgba(2, 5, 14, 0.24)';
    ctx.fillRect(Math.round(wallLeft), groundTop, Math.round(vigW * 0.5), groundH);
    ctx.fillRect(Math.round(wallRight - vigW * 0.5), groundTop, Math.round(vigW * 0.5), groundH);

    // Vertical 16-bit pixel steel retaining buttresses framing the left and right flanks of the 10-column foundation
    const pillarW = Math.max(4, Math.round(6 * proj.zoom));
    for (const pxEdge of [Math.round(wallLeft - pillarW), Math.round(wallRight)]) {
      ctx.fillStyle = '#04060E';
      ctx.fillRect(pxEdge - 1, groundTop, pillarW + 2, groundH);
      ctx.fillStyle = '#334155';
      ctx.fillRect(pxEdge, groundTop, pillarW, groundH);
      ctx.fillStyle = '#64748B';
      ctx.fillRect(pxEdge, groundTop, Math.max(1, Math.round(pillarW * 0.4)), groundH);
    }

    // Crisp 16-bit pixel horizon ground deck rail across 0..width
    ctx.fillStyle = '#04060F';
    ctx.fillRect(0, groundTop - px, width, px * 3);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, groundTop, width, px * 2);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(0, groundTop, width, px);
  }

  // Twin stepped pixel-art arena floodlights flanking the tower plinth
  const lampLeftX = Math.round(wallLeft - 14 * proj.zoom);
  const lampRightX = Math.round(wallRight + 14 * proj.zoom);
  const beamSteps = 7;
  const stepH = Math.max(6, Math.round(16 * proj.zoom));

  for (const [lx, dir] of [
    [lampLeftX, 1],
    [lampRightX, -1],
  ] as const) {
    const swayStep = Math.round(Math.sin(worldTime * 1.2 + (dir > 0 ? 0 : Math.PI)) * 2) * px;
    for (let s = 0; s < beamSteps; s += 1) {
      const alpha = (0.22 * (1 - s / beamSteps)).toFixed(2);
      ctx.fillStyle = `rgba(254, 240, 138, ${alpha})`;
      const by = Math.round(baseBottomY - 12 * proj.zoom - (s + 1) * stepH);
      const bx = Math.round(lx + dir * (s * 8 * proj.zoom) + (s >= 2 ? swayStep : 0));
      const bw = Math.max(px * 2, Math.round((8 + s * 10) * proj.zoom));
      ctx.fillRect(dir > 0 ? bx : bx - bw, by, bw, stepH);
    }

    // 16-bit pixel spotlight housing & tripod
    const hw = Math.max(6, Math.round(8 * proj.zoom));
    const hh = Math.max(8, Math.round(12 * proj.zoom));
    ctx.fillStyle = '#04060F';
    ctx.fillRect(lx - Math.round(hw / 2) - 1, Math.round(baseBottomY - hh - 4 * proj.zoom) - 1, hw + 2, hh + 6);
    ctx.fillStyle = '#334155';
    ctx.fillRect(lx - Math.round(hw / 2), Math.round(baseBottomY - hh), hw, hh);
    ctx.fillStyle = '#64748B';
    ctx.fillRect(lx - Math.round(hw / 2) - 1, Math.round(baseBottomY - hh - 4 * proj.zoom), hw + 2, Math.max(3, Math.round(4 * proj.zoom)));
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(lx - Math.round(hw / 2) + 1, Math.round(baseBottomY - hh - 3 * proj.zoom), Math.max(2, hw - 2), Math.max(2, Math.round(2.5 * proj.zoom)));
  }

  // Sculpted 16-Bit Pixel Steel & Stone Monument Plinth directly under Row 0
  const plinthX = Math.round(wallLeft - 10 * proj.zoom);
  const plinthY = Math.round(baseBottomY - 2);
  const plinthW = Math.ceil(wallW + 20 * proj.zoom);

  // Hard 2px pixel outline
  ctx.fillStyle = '#04060F';
  ctx.fillRect(plinthX - 2, plinthY - 2, plinthW + 4, plinthH + 4);

  // 3 stepped horizontal pixel bands on the plinth face
  ctx.fillStyle = '#64748B';
  ctx.fillRect(plinthX, plinthY, plinthW, Math.ceil(plinthH * 0.35));
  ctx.fillStyle = '#334155';
  ctx.fillRect(plinthX, plinthY + Math.ceil(plinthH * 0.35), plinthW, Math.ceil(plinthH * 0.4));
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(plinthX, plinthY + Math.ceil(plinthH * 0.72), plinthW, plinthH - Math.ceil(plinthH * 0.72));

  // Top metallic pixel highlight
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(plinthX, plinthY, plinthW, Math.max(2, Math.round(2 * proj.zoom)));

  // Pixel-art hazard block stripe across middle of pedestal (alternating yellow and dark pixel blocks)
  const hazardY = plinthY + Math.max(3, Math.round(4.5 * proj.zoom));
  const hazardH = Math.max(3, Math.round(4 * proj.zoom));
  const blockW = Math.max(6, Math.round(9 * proj.zoom));
  for (let hx = plinthX + 2; hx < plinthX + plinthW - 2; hx += blockW) {
    const isYellow = Math.floor((hx - plinthX) / blockW) % 2 === 0;
    const drawW = Math.min(blockW, plinthX + plinthW - 2 - hx);
    ctx.fillStyle = isYellow ? '#FACC15' : '#0F172A';
    ctx.fillRect(hx, hazardY, drawW, hazardH);
    if (isYellow && hazardH >= 4) {
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(hx, hazardY, drawW, 1);
    }
  }

  // Pulsing cyan/emerald pixel LEDs along lower plinth face
  const ledY = plinthY + plinthH - Math.max(3, Math.round(3.5 * proj.zoom));
  const ledStep = Math.max(14, Math.round(22 * proj.zoom));
  for (let sx = plinthX + 8; sx < plinthX + plinthW - 8; sx += ledStep) {
    const idx = Math.floor((sx - plinthX) / ledStep);
    const activeLed = (idx % 2 === 0) === pulseOn;
    ctx.fillStyle = activeLed ? '#34D399' : '#38BDF8';
    ctx.fillRect(sx, ledY, Math.max(4, Math.round(6 * proj.zoom)), Math.max(2, Math.round(2 * proj.zoom)));
  }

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

      // Crisp stepped pixel squash-and-stretch pop-in when freshly built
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

      // Architectural outer column rim light (left) & crisp 3D shadow flank (right)
      if (col === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.fillRect(leftX + 1, topY + 1, Math.max(1.5, Math.round(2 * proj.zoom)), drawH - 2);
      } else if (col === WALL_COLS - 1) {
        ctx.fillStyle = 'rgba(4, 6, 15, 0.34)';
        ctx.fillRect(
          leftX + drawW - Math.max(2, Math.round(3 * proj.zoom)),
          topY + 1,
          Math.max(2, Math.round(3 * proj.zoom)),
          drawH - 2,
        );
      }

      // Golden architectural cornice trim capping every 10-row stage band!
      if (row % 10 === 9 && cell.status === 'intact') {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.72)';
        ctx.fillRect(leftX, topY, drawW, Math.max(2, Math.round(2.4 * proj.zoom)));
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

  // Rising pixel smoke wisps & glowing ember sparks inside active bomb craters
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

      // Stepped pixel drop trail behind falling brick
      const trailW = Math.max(2, Math.round(2.2 * proj.zoom));
      ctx.fillStyle = 'rgba(103, 243, 255, 0.52)';
      ctx.fillRect(Math.round(sx - trailW / 2), Math.round(sy - 16 * proj.zoom), trailW, Math.round(16 * proj.zoom));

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
  const charH = 82 * proj.zoom;
  const charW = charH * 0.9;
  // b.worldY is the exact world-Y of the builder's FEET (always >= top of the solid brick below!)
  const rawSx = worldToScreenX(b.worldX, proj);
  const rawFootY = worldToScreenY(b.worldY, proj);
  const sx = Math.max(28, Math.min(width - 28, rawSx));
  const footY = Math.max(charH + 24, Math.min(height - 34, rawFootY));

  // Stepped 16-bit pixel ground-projected contact shadow resting on the solid surface beneath the miner
  if (b.state !== 'descending') {
    const col = getColumnAtWorldX(b.worldX);
    const surfaceWorldY = getColumnSurfaceY(world, col);
    const heightAbove = Math.max(0, b.worldY - surfaceWorldY);
    const shadowScale = Math.max(0.45, 1 - heightAbove / 90);
    const shadowY = Math.round(Math.max(charH + 24, Math.min(height - 32, worldToScreenY(surfaceWorldY, proj))));
    const halfW1 = Math.max(4, Math.round(charW * 0.42 * shadowScale));
    const halfW2 = Math.max(3, Math.round(charW * 0.28 * shadowScale));
    const rowH = Math.max(2, Math.round(2.4 * proj.zoom));

    ctx.save();
    ctx.fillStyle = `rgba(4, 7, 18, ${(0.58 * shadowScale).toFixed(2)})`;
    ctx.fillRect(Math.round(sx) - halfW1, shadowY - 1, halfW1 * 2, rowH);
    ctx.fillRect(Math.round(sx) - halfW2, shadowY - 1 - rowH, halfW2 * 2, rowH * 2 + 2);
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
      vy: b.vy,
      vx: b.vx,
      visualFacing: b.visualFacing,
      landingSquash: b.landingSquash,
      swingBlend: b.swingBlend,
    },
  );

  // Bright golden pixel pickaxe impact spark shower synced to exact strike window (0.34..0.78)
  if (b.hammerSwingPhase > 0.34 && b.hammerSwingPhase < 0.78) {
    ctx.save();
    const sparkProgress = (b.hammerSwingPhase - 0.34) / 0.44;
    const sparkX = sx + b.facing * charW * 0.48;
    const sparkY = footY - charH * 0.14;
    const spread = sparkProgress * 24 * proj.zoom;
    const alpha = Math.max(0, 1 - sparkProgress);
    const spSz = Math.max(2, Math.round(3.4 * proj.zoom));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(Math.round(sparkX - spread * 0.7), Math.round(sparkY - 3), spSz, spSz);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(Math.round(sparkX + spread * 0.65), Math.round(sparkY - spread * 0.6), spSz, spSz);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(Math.round(sparkX + spread * 0.95), Math.round(sparkY + 1), spSz, spSz);
    ctx.fillStyle = '#FB923C';
    ctx.fillRect(Math.round(sparkX - spread * 0.3), Math.round(sparkY - spread * 0.85), spSz, spSz);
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
 * Renders a 16-Bit Pixel-Art Arcade Viewer Nameplate directly tethered to the airborne
 * vehicle, bomb, or social powerup — showing square pixel-framed user avatar, pixel viewer name,
 * and high-contrast pixel impact badge (+405 / -135 / Lentidão / Mais rápido) with a pixel
 * connector stem anchored straight to the sprite!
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
  const avatarR = Math.round((isNarrow ? 12 : 15) * scaleFactor);
  const cardH = avatarR * 2 + 8;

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
  ctx.imageSmoothingEnabled = false;
  ctx.font = `900 ${nameFontPx}px "JetBrains Mono", ui-monospace, monospace`;
  const nameW = Math.ceil(ctx.measureText(displayName).width);
  ctx.font = `900 ${deltaFontPx}px "JetBrains Mono", ui-monospace, monospace`;
  const deltaW = Math.ceil(ctx.measureText(deltaText).width) + 12;

  const textColW = Math.max(nameW, deltaW);
  const cardW = avatarR * 2 + textColW + 18;
  const stemGap = Math.max(10, Math.round(13 * scaleFactor));

  // Prefer placing profile card directly ABOVE the vehicle/bomb; flip BELOW if near top HUD
  const preferBelow = spriteTopY - stemGap - cardH < topSafeY;
  let cardTopY = preferBelow
    ? Math.min(bottomSafeY - cardH, spriteBottomY + stemGap)
    : Math.max(topSafeY, spriteTopY - stemGap - cardH);

  const overlapsSidePanelY = cardTopY < sidePanelBottomY;
  const centerCorridorWidth = canvasWidth - sidePanelSafeX * 2;
  const fitsCenterCorridor = centerCorridorWidth >= cardW + 8;

  if (overlapsSidePanelY && !fitsCenterCorridor) {
    cardTopY = Math.min(bottomSafeY - cardH, sidePanelBottomY + 4);
  }

  const stillOverlapsSidePanelY = cardTopY < sidePanelBottomY;
  const leftBound = stillOverlapsSidePanelY && fitsCenterCorridor ? sidePanelSafeX : 8;
  const rightBound = stillOverlapsSidePanelY && fitsCenterCorridor ? canvasWidth - sidePanelSafeX : canvasWidth - 8;

  const clampedCardX = Math.round(
    Math.max(
      leftBound,
      Math.min(Math.max(leftBound, rightBound - cardW), spriteX - cardW / 2),
    ),
  );

  let candidateY = Math.round(cardTopY);
  const minAllowedCardY = stillOverlapsSidePanelY ? topSafeY : Math.max(topSafeY, sidePanelBottomY + 2);
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const rect: CardRect = { x: clampedCardX, y: candidateY, w: cardW, h: cardH };
    if (!placedCards.some((b) => rectsOverlap(rect, b))) {
      break;
    }
    const dir = attempt % 2 === 0 ? 1 : -1;
    const step = (Math.floor(attempt / 2) + 1) * (cardH + 6);
    candidateY = Math.round(Math.max(minAllowedCardY, Math.min(bottomSafeY - cardH, cardTopY + dir * step)));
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
  const badgeBg = isIce
    ? '#0E7490'
    : isEnergy
      ? '#0891B2'
      : isHero
        ? '#065F46'
        : '#9F1239';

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

  // Pixel-art stepped tether connector stem linking the nameplate right onto the vehicle / bomb
  const cardAnchorX = Math.round(
    Math.max(clampedCardX + 12, Math.min(clampedCardX + cardW - 12, spriteX)),
  );
  const cardIsAbove = cardTopY + cardH <= spriteTopY + 6;
  const cardAnchorY = Math.round(cardIsAbove ? cardTopY + cardH : cardTopY);
  const spriteAnchorY = Math.round(cardIsAbove ? spriteTopY + 3 : spriteBottomY - 3);
  const midY = Math.round((cardAnchorY + spriteAnchorY) * 0.5);

  ctx.fillStyle = '#04060F';
  ctx.fillRect(cardAnchorX - 2, Math.min(cardAnchorY, midY), 4, Math.abs(midY - cardAnchorY) + 2);
  ctx.fillRect(
    Math.min(cardAnchorX, Math.round(spriteX)) - 1,
    midY - 2,
    Math.abs(Math.round(spriteX) - cardAnchorX) + 4,
    4,
  );
  ctx.fillRect(Math.round(spriteX) - 2, Math.min(midY, spriteAnchorY), 4, Math.abs(spriteAnchorY - midY) + 2);

  ctx.fillStyle = accentBorder;
  ctx.fillRect(cardAnchorX - 1, Math.min(cardAnchorY, midY), 2, Math.abs(midY - cardAnchorY) + 1);
  ctx.fillRect(
    Math.min(cardAnchorX, Math.round(spriteX)),
    midY - 1,
    Math.abs(Math.round(spriteX) - cardAnchorX) + 2,
    2,
  );
  ctx.fillRect(Math.round(spriteX) - 1, Math.min(midY, spriteAnchorY), 2, Math.abs(spriteAnchorY - midY) + 1);

  // Pixel anchor square on the vehicle/bomb
  ctx.fillStyle = '#04060F';
  ctx.fillRect(Math.round(spriteX) - 3, spriteAnchorY - 3, 6, 6);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(Math.round(spriteX) - 2, spriteAnchorY - 2, 4, 4);

  // 16-bit Pixel-Art Arcade Nameplate Box (hard 3px pixel drop shadow + 2px dark outline + 2px team pixel frame)
  ctx.fillStyle = 'rgba(4, 6, 15, 0.85)';
  ctx.fillRect(clampedCardX + 3, cardTopY + 3, cardW, cardH);

  ctx.fillStyle = '#04060F';
  ctx.fillRect(clampedCardX - 2, cardTopY - 2, cardW + 4, cardH + 4);

  ctx.fillStyle = accentBorder;
  ctx.fillRect(clampedCardX, cardTopY, cardW, cardH);

  ctx.fillStyle = '#0F172A';
  ctx.fillRect(clampedCardX + 2, cardTopY + 2, cardW - 4, cardH - 4);

  // Top pixel bevel highlight inside card
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(clampedCardX + 2, cardTopY + 2, cardW - 4, 2);

  // Square 16-Bit Pixel-Framed Viewer Avatar on the left side of the card
  const avatarSize = avatarR * 2;
  const avatarX = clampedCardX + 4;
  const avatarY = cardTopY + 4;
  const avatarImg = drone.viewerAvatar ? sprites.getOrLoadAvatar(drone.viewerAvatar) : null;

  ctx.fillStyle = accentBorder;
  ctx.fillRect(avatarX - 1, avatarY - 1, avatarSize + 2, avatarSize + 2);
  ctx.fillStyle = isHero ? '#065F46' : '#881337';
  ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);

  if (avatarImg) {
    ctx.drawImage(avatarImg, avatarX + 1, avatarY + 1, avatarSize - 2, avatarSize - 2);
  } else {
    ctx.fillStyle = isIce || isEnergy ? '#0284C7' : isHero ? '#059669' : '#E11D48';
    ctx.fillRect(avatarX + 1, avatarY + 1, avatarSize - 2, avatarSize - 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 ${Math.max(10, Math.round(avatarR * 0.92))}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.fillText(
      (drone.viewerName || '?').replace(/^@+/, '').slice(0, 1).toUpperCase() || 'U',
      avatarX + avatarR,
      avatarY + avatarR + 0.5,
    );
  }

  // Right column: Pixel Monospace Viewer Name (top) + Pixel Rectangular Impact Badge (bottom)
  const textX = avatarX + avatarSize + 6;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `900 ${nameFontPx}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = '#04060F';
  ctx.fillText(displayName, textX + 1, cardTopY + Math.round(cardH * 0.31) + 1);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(displayName, textX, cardTopY + Math.round(cardH * 0.31));

  const pillH = Math.max(12, Math.round(cardH * 0.42));
  const pillY = Math.round(cardTopY + cardH * 0.52);
  ctx.fillStyle = '#04060F';
  ctx.fillRect(textX - 2, pillY - 1, deltaW + 2, pillH + 2);
  ctx.fillStyle = badgeBg;
  ctx.fillRect(textX - 1, pillY, deltaW, pillH);
  ctx.fillStyle = accentBorder;
  ctx.fillRect(textX - 1, pillY, 2, pillH);

  ctx.font = `900 ${deltaFontPx}px "JetBrains Mono", ui-monospace, monospace`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(deltaText, textX - 1 + Math.round(deltaW / 2), pillY + Math.round(pillH / 2) + 0.5);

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
  // Safe vertical zone below Área 2 Rankings (41%) and above bottom edge
  const topSafeY = Math.round(height * 0.41);
  const bottomSafeY = height - 24;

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
    const isExactWorldTracked =
      d.kind === 'bomb_drop' || (d.phase === 'executing' && d.kind === 'vehicle');
    const laneOffset = isExactWorldTracked ? 0 : ((d.formationSlot % 5) - 2) * 10 * proj.zoom;

    const minExecX = Math.max(24, drawW * 0.5);
    const maxExecX = width - minExecX;
    const sx = isExactWorldTracked
      ? Math.max(12, Math.min(width - 12, rawSx))
      : d.phase === 'executing'
        ? Math.max(minExecX, Math.min(maxExecX, rawSx))
        : rawSx;
    const sy = isExactWorldTracked
      ? Math.max(16, Math.min(bottomSafeY, rawSy))
      : Math.max(topSafeY + drawH * 0.35, Math.min(bottomSafeY - drawH * 0.28, rawSy + laneOffset));

    // 1. 16-Bit Pixel-Art Target Crosshair & Stepped Pixel Drop Trail while Destruidores bombs dive toward impact!
    if (d.kind === 'bomb_drop' && (d.phase === 'entering' || d.phase === 'executing')) {
      const tx = Math.round(Math.max(12, Math.min(width - 12, worldToScreenX(d.targetX, proj))));
      const ty = Math.round(Math.max(16, Math.min(bottomSafeY - 8, worldToScreenY(d.targetY, proj))));
      const pulse = 0.55 + 0.45 * Math.sin(world.worldTime * 12 + d.formationSlot);
      const reticleR = Math.round(Math.max(10, 15 * proj.zoom * sizeScale));
      const px = Math.max(2, Math.round(2.2 * proj.zoom));

      ctx.save();
      if (d.phase === 'entering') {
        // Dotted pixel drop trail from falling bomb down to target crosshair
        ctx.fillStyle = `rgba(251, 113, 133, ${(0.45 + pulse * 0.35).toFixed(2)})`;
        const startY = Math.round(sy + drawH * 0.3);
        const distY = ty - startY;
        const steps = Math.max(2, Math.min(12, Math.floor(Math.abs(distY) / (px * 4))));
        for (let s = 0; s <= steps; s += 1) {
          const frac = s / steps;
          const dotX = Math.round(sx + (tx - sx) * frac);
          const dotY = Math.round(startY + distY * frac);
          ctx.fillRect(dotX - 1, dotY - 1, px, px);
        }

        // 16-bit Pixel Target Corner Brackets + Center Pixel Cross
        const brk = Math.max(4, Math.round(reticleR * 0.5));
        ctx.fillStyle = '#04060F';
        ctx.fillRect(tx - reticleR - 1, ty - reticleR - 1, brk + 2, px + 2);
        ctx.fillRect(tx + reticleR - brk - 1, ty - reticleR - 1, brk + 2, px + 2);
        ctx.fillRect(tx - reticleR - 1, ty + reticleR - px - 1, brk + 2, px + 2);
        ctx.fillRect(tx + reticleR - brk - 1, ty + reticleR - px - 1, brk + 2, px + 2);

        ctx.fillStyle = pulse > 0.75 ? '#FEF08A' : '#FB7185';
        // Top-left bracket
        ctx.fillRect(tx - reticleR, ty - reticleR, brk, px);
        ctx.fillRect(tx - reticleR, ty - reticleR, px, brk);
        // Top-right bracket
        ctx.fillRect(tx + reticleR - brk, ty - reticleR, brk, px);
        ctx.fillRect(tx + reticleR - px, ty - reticleR, px, brk);
        // Bottom-left bracket
        ctx.fillRect(tx - reticleR, ty + reticleR - px, brk, px);
        ctx.fillRect(tx - reticleR, ty + reticleR - brk, px, brk);
        // Bottom-right bracket
        ctx.fillRect(tx + reticleR - brk, ty + reticleR - px, brk, px);
        ctx.fillRect(tx + reticleR - px, ty + reticleR - brk, px, brk);
        // Center pixel cross
        ctx.fillRect(tx - px * 2, ty - Math.floor(px / 2), px * 4, px);
        ctx.fillRect(tx - Math.floor(px / 2), ty - px * 2, px, px * 4);
      }
      ctx.restore();

      // 1.0-second pixel-art octagon fuse aura + segmented pixel fuse countdown bar once bomb touches the brick
      if (d.phase === 'executing') {
        const fuseP = Math.min(1, d.phaseTime / Math.max(0.05, d.executeDuration));
        ctx.save();
        const warnR = size * (0.48 + 0.24 * fuseP);
        drawPixelOctagon(
          ctx,
          sx,
          sy,
          warnR,
          px * 1.4,
          `rgba(255, 107, 26, ${(0.22 + 0.34 * fuseP).toFixed(2)})`,
          fuseP > 0.68 ? '#FEF08A' : '#FB7185',
        );

        // Segmented pixel countdown bar above bomb
        const barW = Math.max(18, Math.round(size * 0.85));
        const barH = Math.max(4, Math.round(4.5 * proj.zoom));
        const barX = Math.round(sx - barW / 2);
        const barY = Math.round(sy - size * 0.58);
        ctx.fillStyle = '#04060F';
        ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(barX, barY, barW, barH);
        ctx.fillStyle = fuseP > 0.72 ? '#FEF08A' : '#FB7185';
        ctx.fillRect(barX, barY, Math.max(2, Math.round(barW * (1 - fuseP))), barH);
        ctx.restore();
      }
    }

    // 2. Compact Brick-Contact Pixel Placement Glow right underneath perched Construtores drones
    if (d.kind === 'vehicle' && d.phase === 'executing') {
      ctx.save();
      const contactW = Math.round(drawW * 0.46);
      const contactH = Math.max(6, Math.round(11 * proj.zoom));
      ctx.fillStyle = 'rgba(52, 211, 153, 0.32)';
      ctx.fillRect(
        Math.round(sx - contactW / 2),
        Math.round(sy + drawH * 0.22),
        contactW,
        contactH,
      );
      ctx.restore();
    }

    // 3. Animated Nighttime Procedural Pixel-Art Sprite
    drawRecreatedSprite(ctx, d.spriteKey, sx, sy, size, world.worldTime + d.formationSlot * 0.37, {
      facing: d.kind === 'vehicle' ? d.facing : 1,
      tiltRad: d.tiltRad,
    });

    // 4. Directly Tethered 16-Bit Pixel-Art Viewer Profile Nameplate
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
        12,
        topSafeY,
        width,
        proj.zoom,
        placedCards,
      );
    }
  }
}

/**
 * 16-Bit Pixel-Art Arcade Detonations:
 * Uses stepped pixel octagons (`drawPixelOctagon`) and chunky integer-snapped pixel fire/smoke
 * clusters (`ctx.fillRect`) with zero smooth `ctx.arc` circles.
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
  const pxUnit = Math.max(3, Math.round(4 * zoom));

  if (exp.kind === 'ice') {
    const r = scale * (0.28 + 0.95 * p);
    const alpha = Math.max(0, 1 - p);
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    drawPixelOctagon(ctx, sx, sy, r, pxUnit, 'rgba(56, 189, 248, 0.55)', '#E0F2FE');

    for (let k = 0; k < 8; k += 1) {
      const ang = (Math.PI * 2 * k) / 8 + p * 0.8;
      const dist = r * (0.3 + 0.7 * p);
      const shardSz = Math.max(3, Math.round(6 * zoom));
      ctx.fillStyle = k % 2 === 0 ? '#FFFFFF' : '#BAE6FD';
      ctx.fillRect(
        Math.round(sx + Math.cos(ang) * dist - shardSz / 2),
        Math.round(sy + Math.sin(ang) * dist - shardSz / 2),
        shardSz,
        shardSz,
      );
    }
    ctx.restore();
    return;
  }

  if (exp.kind === 'energy') {
    const r = scale * (0.3 + 0.92 * p);
    const alpha = Math.max(0, 1 - p);
    ctx.save();
    ctx.globalAlpha = alpha * 0.85;
    drawPixelOctagon(ctx, sx, sy, r, pxUnit, 'rgba(6, 214, 242, 0.52)', '#67F3FF');
    ctx.restore();
    return;
  }

  // 16-Bit Pixel-Art Bomb Detonation
  ctx.save();

  // Outer pixel blast shockwave octagon
  if (p < 0.76) {
    const ringP = p / 0.76;
    const ringR = scale * (0.35 + ringP * 1.25);
    drawPixelOctagon(
      ctx,
      sx,
      sy,
      ringR,
      pxUnit * 1.2,
      p < 0.45 ? `rgba(255, 107, 26, ${((1 - ringP) * 0.28).toFixed(2)})` : undefined,
      `rgba(254, 215, 170, ${((1 - ringP) * 0.9).toFixed(2)})`,
    );
  }

  // Inner white-gold pixel flash core
  if (p < 0.36) {
    const flashP = 1 - p / 0.36;
    const flashR = scale * (0.55 + (1 - flashP) * 0.38);
    drawPixelOctagon(
      ctx,
      sx,
      sy,
      flashR,
      pxUnit,
      `rgba(255, 251, 235, ${(flashP * 0.94).toFixed(2)})`,
      '#FEF08A',
    );
  }

  // Chunky pixel-art fireball & soot block clusters
  const plumeCount = 6 + Math.min(6, Math.round(exp.intensity * 0.6));
  for (let k = 0; k < plumeCount; k += 1) {
    const rAng = pseudoRand(exp.seed, k * 3) * Math.PI * 2;
    const rSpeed = 0.35 + pseudoRand(exp.seed, k * 3 + 1) * 0.78;
    const rSize = 0.25 + pseudoRand(exp.seed, k * 3 + 2) * 0.28;
    const ease = 1 - (1 - p) * (1 - p);

    const dist = scale * ease * rSpeed * 0.84;
    const riseOffset = -p * scale * 0.5 * (0.6 + pseudoRand(exp.seed, k + 30) * 0.5);
    const pxPos = Math.round(sx + Math.cos(rAng) * dist);
    const pyPos = Math.round(sy + Math.sin(rAng) * dist * 0.72 + riseOffset);
    const blockSz = Math.max(6, Math.round(scale * rSize * (0.7 + ease * 1.1)));
    const innerSz = Math.max(4, Math.round(blockSz * 0.58));
    const puffAlpha = Math.max(0, 1 - Math.pow(p, 1.35));

    if (p < 0.46) {
      ctx.fillStyle = `rgba(220, 38, 38, ${(puffAlpha * 0.85).toFixed(2)})`;
      ctx.fillRect(pxPos - Math.round(blockSz / 2), pyPos - Math.round(blockSz / 2), blockSz, blockSz);
      ctx.fillStyle = `rgba(255, 107, 26, ${(puffAlpha * 0.92).toFixed(2)})`;
      ctx.fillRect(pxPos - Math.round(blockSz * 0.38), pyPos - Math.round(blockSz * 0.38), Math.round(blockSz * 0.76), Math.round(blockSz * 0.76));
      ctx.fillStyle = `rgba(254, 240, 138, ${(puffAlpha * 0.94).toFixed(2)})`;
      ctx.fillRect(pxPos - Math.round(innerSz / 2), pyPos - Math.round(innerSz / 2), innerSz, innerSz);
    } else {
      const smokeTransition = Math.min(1, (p - 0.46) / 0.54);
      const sootAlpha = puffAlpha * (0.42 + smokeTransition * 0.34);
      ctx.fillStyle = `rgba(30, 41, 59, ${sootAlpha.toFixed(2)})`;
      ctx.fillRect(pxPos - Math.round(blockSz / 2), pyPos - Math.round(blockSz / 2), blockSz, blockSz);
      ctx.fillStyle = `rgba(71, 85, 105, ${(sootAlpha * 0.85).toFixed(2)})`;
      ctx.fillRect(pxPos - Math.round(innerSz / 2), pyPos - Math.round(innerSz / 2), innerSz, innerSz);
    }
  }

  // Ballistic pixel ember squares flying outward
  const sparkCount = 8 + Math.min(8, Math.round(exp.intensity));
  for (let s = 0; s < sparkCount; s += 1) {
    const ang = pseudoRand(exp.seed + 91, s * 2) * Math.PI * 2;
    const spd = 0.8 + pseudoRand(exp.seed + 91, s * 2 + 1) * 1.2;
    const sparkP = Math.min(1, p * 1.22);
    const travel = scale * spd * (1 - (1 - sparkP) * (1 - sparkP));
    const gravityDrop = sparkP * sparkP * 28 * zoom;
    const sxPos = Math.round(sx + Math.cos(ang) * travel);
    const syPos = Math.round(sy + Math.sin(ang) * travel + gravityDrop);
    const alpha = Math.max(0, 1 - sparkP);
    const spSz = Math.max(3, Math.round(4.2 * zoom));

    ctx.fillStyle =
      s % 2 === 0
        ? `rgba(254, 240, 138, ${alpha.toFixed(2)})`
        : `rgba(255, 107, 26, ${alpha.toFixed(2)})`;
    ctx.fillRect(sxPos - Math.round(spSz / 2), syPos - Math.round(spSz / 2), spSz, spSz);
  }

  ctx.restore();
}

function drawDebrisExplosionsAndCallouts(
  ctx: CanvasRenderingContext2D,
  world: Tower2DWorldState,
  sprites: CommunityTowerSpriteBank,
  proj: WorldRectProjection,
): void {
  const debW = Math.max(8, Math.round(BRICK_WIDTH_2D * 0.65 * proj.zoom));
  const debH = Math.max(5, Math.round(BRICK_HEIGHT_2D * 0.65 * proj.zoom));

  // Axis-aligned / 90-degree stepped pixel-art falling brick fragments (zero subpixel diagonal rotation)
  for (let i = 0; i < world.fallingDebris.length; i += 1) {
    const deb = world.fallingDebris[i];
    const debSprite = sprites.getBrickForStage(deb.stageIndex ?? 0);
    const sx = Math.round(worldToScreenX(deb.x, proj));
    const sy = Math.round(worldToScreenY(deb.y, proj));
    const alpha = Math.max(0, Math.min(1, deb.life / 0.8));
    const flipVertical = Math.floor(Math.abs(deb.rot) / (Math.PI * 0.5)) % 2 === 1;
    const w = flipVertical ? debH : debW;
    const h = flipVertical ? debW : debH;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;
    if (debSprite) {
      ctx.drawImage(debSprite.canvas, Math.round(sx - w / 2), Math.round(sy - h / 2), w, h);
    } else {
      ctx.fillStyle = '#04060F';
      ctx.fillRect(Math.round(sx - w / 2) - 1, Math.round(sy - h / 2) - 1, w + 2, h + 2);
      ctx.fillStyle = deb.colorHex;
      ctx.fillRect(Math.round(sx - w / 2), Math.round(sy - h / 2), w, h);
    }
    ctx.restore();
  }

  for (let i = 0; i < world.explosions.length; i += 1) {
    const exp = world.explosions[i];
    const sx = worldToScreenX(exp.x, proj);
    const sy = worldToScreenY(exp.y, proj);
    drawVolumetricExplosion(ctx, exp, sx, sy, proj.zoom);
  }

  // 16-Bit Pixel-Art Arcade Floating Impact Callouts (+12, +130, -420, VELOCIDADE +50%, LENTIDÃO -50%)
  if (world.floatingCallouts.length > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < world.floatingCallouts.length; i += 1) {
      const fc = world.floatingCallouts[i];
      const p = Math.min(1, fc.age / fc.duration);
      const alpha = p < 0.16 ? p / 0.16 : Math.max(0, 1 - (p - 0.16) / 0.84);
      const popScale = p < 0.22 ? 0.72 + Math.sin((p / 0.22) * Math.PI * 0.75) * 0.45 : 1.0;
      const sx = Math.round(worldToScreenX(fc.x, proj));
      const sy = Math.round(worldToScreenY(fc.y, proj));
      const fontSize = Math.max(
        13,
        Math.round(18 * fc.scale * popScale * Math.min(1.18, proj.zoom * 1.12)),
      );

      ctx.globalAlpha = alpha;
      ctx.font = `900 ${fontSize}px "JetBrains Mono", ui-monospace, monospace`;

      // Hard 4-directional pixel outline + 2px pixel drop shadow
      ctx.fillStyle = '#04060F';
      ctx.fillText(fc.text, sx - 2, sy);
      ctx.fillText(fc.text, sx + 2, sy);
      ctx.fillText(fc.text, sx, sy - 2);
      ctx.fillText(fc.text, sx, sy + 2);
      ctx.fillText(fc.text, sx + 2, sy + 2);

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
    ctx.globalAlpha = Math.min(0.42, world.skyFlashAlpha);
    ctx.fillStyle = world.skyFlashColor;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // Energetic upward cyan speed-streaks along viewport flanks during Velocidade +50%
  if (world.energyBoostTimer > 0) {
    ctx.save();
    ctx.fillStyle = 'rgba(103, 232, 249, 0.42)';
    for (let i = 0; i < 14; i += 1) {
      const onLeft = i % 2 === 0;
      const bandX = onLeft
        ? ((i * 19) % Math.max(24, Math.round(width * 0.12))) + 4
        : width - (((i * 23) % Math.max(24, Math.round(width * 0.12))) + 6);
      const sy = height - (((world.worldTime * 420 + i * 97) % (height + 80)) - 40);
      const streakH = 18 + (i % 4) * 9;
      ctx.fillRect(Math.round(bandX), Math.round(sy), 2, streakH);
    }
    ctx.restore();
  }

  // Sparkling falling crystalline snowflakes during Lentidão -50%
  if (world.iceSlowTimer > 0) {
    ctx.save();
    for (let i = 0; i < 34; i += 1) {
      const fx = ((i * 173 + world.worldTime * 46) % (width + 20)) - 10;
      const fy = ((i * 97 + world.worldTime * 115) % (height + 20)) - 10;
      const sz = i % 3 === 0 ? 5 : 3;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(224, 242, 254, 0.88)' : 'rgba(125, 211, 252, 0.72)';
      ctx.fillRect(Math.round(fx), Math.round(fy), sz, sz);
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
  drawTowerFoundation(ctx, proj, width, height, world.worldTime);
  drawCulledBricks(ctx, world, sprites, proj, width, height);
  drawDroppedBricksAndBuildSparks(ctx, world, sprites, proj);
  drawBuilderCharacter(ctx, world, proj, width, height);
  drawActiveDronesAndBombs(ctx, world, sprites, proj, width, height);
  drawDebrisExplosionsAndCallouts(ctx, world, sprites, proj);
  drawAtmosphericStatusOverlay(ctx, world, width, height);
}
