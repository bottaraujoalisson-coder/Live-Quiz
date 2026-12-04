import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BLOCK_HEIGHT,
  FOUNDATION_LEFT,
  FOUNDATION_RIGHT,
  FOUNDATION_WIDTH,
  GROUND_Y,
  TOWER_COLS,
  TOWER_ROWS,
  type PhysicsWorldState,
} from './physicsEngine';
import {
  BLOCK_SPECS,
  ROWS_PER_TIER,
  getWallBlockTypeForRow,
  type ActiveHazard,
  type BuilderCharacter,
  type TowerBlock,
} from './types';

function getBlockVariantSeed(block: TowerBlock): number {
  let hash = (block.gridCol + 1) * 31 + (block.gridRow + 1) * 17;
  for (let i = 0; i < block.id.length; i += 1) {
    hash = (hash * 33 + block.id.charCodeAt(i)) & 0xffff;
  }
  return hash;
}

export function renderCommunityTowerCanvas(
  ctx: CanvasRenderingContext2D,
  world: PhysicsWorldState,
  nowMs: number,
): void {
  const canvasW = ctx.canvas.width || ARENA_WIDTH;
  const canvasH = ctx.canvas.height || ARENA_HEIGHT;
  const isPortrait = canvasH > canvasW;

  ctx.save();

  // 1. Deep night sky & arena lighting
  drawBackdrop(ctx, world, nowMs, canvasW, canvasH);

  // 2. Responsive camera framing + trauma shake + vertical tracking
  const shakePower = world.cameraShakeTrauma * world.cameraShakeTrauma * 20;
  const shakeX = (Math.random() - 0.5) * 2 * shakePower;
  const shakeY = (Math.random() - 0.5) * 2 * shakePower;

  if (isPortrait) {
    const worldScale = Math.min(0.84, (canvasW - 140) / FOUNDATION_WIDTH);
    const screenCenterX = canvasW * 0.5;
    const screenGroundY = canvasH - 120;
    ctx.translate(screenCenterX + shakeX, screenGroundY + shakeY);
    ctx.scale(worldScale, worldScale);
    ctx.translate(-ARENA_WIDTH * 0.5, -GROUND_Y + world.cameraY);
  } else {
    const scaleX = canvasW / ARENA_WIDTH;
    const scaleY = canvasH / ARENA_HEIGHT;
    if (Math.abs(scaleX - 1) > 0.001 || Math.abs(scaleY - 1) > 0.001) {
      ctx.scale(scaleX, scaleY);
    }
    ctx.translate(shakeX, shakeY + world.cameraY + 18);
  }

  // 3. 30-row wall blueprint grid & 5-row tier markers + Top Finish Line (Row 30)
  drawWallTierGuides(ctx, world, nowMs, isPortrait);

  // 4. Construction pedestal
  drawFoundation(ctx, nowMs);

  // 5. Active shield / turbo auras
  if (world.shieldRemainingSec > 0) {
    drawTowerShieldDome(ctx, nowMs);
  }
  if (world.buildBoostRemainingSec > 0) {
    drawTurboConstructionAura(ctx, nowMs);
  }

  // 6. Active build target ghost blueprint highlight (shows exact slot builder is walking to)
  if (world.activeBuildTarget && world.matchPhase === 'building') {
    drawActiveTargetGhost(ctx, world, nowMs);
  }

  // 7. Render all 30×10 wall blocks with 6 distinct 5-row material styles
  for (const block of world.blocks) {
    drawVolumetricBlock(ctx, block, nowMs);
  }

  // 8. Render Builder character synced with exact target slot and hammer swing
  drawBuilderCharacter(ctx, world.builder, world, nowMs);

  // 9. Render destructive hazards
  for (const hazard of world.hazards) {
    drawActiveHazard(ctx, hazard, nowMs);
  }

  // 10. Render lightning strikes
  for (const lgt of world.lightnings) {
    drawLightningEffect(ctx, lgt);
  }

  // 11. Render shockwaves
  for (const sw of world.shockwaves) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, sw.alpha);
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = sw.lineWidth;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 12. Render particles
  for (const p of world.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillStyle = p.color;
    if (p.shape === 'square') {
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
    } else if (p.shape === 'spark') {
      ctx.fillRect(-p.size * 1.1, -1.5, p.size * 2.2, 3);
    } else if (p.shape === 'smoke') {
      const smokeGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, p.size * 0.7);
      smokeGrad.addColorStop(0, p.color);
      smokeGrad.addColorStop(1, 'rgba(15, 23, 42, 0)');
      ctx.fillStyle = smokeGrad;
      ctx.beginPath();
      ctx.arc(0, 0, p.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 13. Floating arena notices
  for (const fn of world.floatingNotices) {
    const alpha = Math.max(0, Math.min(1, fn.life / (fn.maxLife * 0.42)));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(fn.x, fn.y);
    ctx.font = '900 14px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = 'rgba(4, 8, 20, 0.95)';
    ctx.lineWidth = 4;
    ctx.strokeText(fn.text, 0, 0);
    ctx.fillStyle = fn.color;
    ctx.fillText(fn.text, 0, 0);
    ctx.restore();
  }

  ctx.restore();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  world: PhysicsWorldState,
  nowMs: number,
  viewW: number,
  viewH: number,
): void {
  const skyGrad = ctx.createLinearGradient(0, 0, 0, viewH);
  skyGrad.addColorStop(0, '#040714');
  skyGrad.addColorStop(0.48, '#0A132C');
  skyGrad.addColorStop(0.8, '#131F42');
  skyGrad.addColorStop(1, '#1D2854');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  const nebulaGrad = ctx.createRadialGradient(
    viewW * 0.5,
    viewH * 0.52,
    30,
    viewW * 0.5,
    viewH * 0.52,
    Math.max(viewW, viewH) * 0.55,
  );
  nebulaGrad.addColorStop(0, 'rgba(14, 165, 233, 0.14)');
  nebulaGrad.addColorStop(0.55, 'rgba(139, 92, 246, 0.09)');
  nebulaGrad.addColorStop(1, 'rgba(4, 7, 20, 0)');
  ctx.fillStyle = nebulaGrad;
  ctx.fillRect(0, 0, viewW, viewH);

  if (world.skyFlashAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = world.skyFlashAlpha;
    ctx.fillStyle = world.skyFlashColor;
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
  }

  // Stars
  for (let i = 0; i < 42; i += 1) {
    const sx = (i * 197 + 43) % viewW;
    const sy = (i * 113 + Math.floor(world.cameraY * 0.15)) % Math.max(120, viewH - 140);
    const twinkle = 0.45 + 0.55 * Math.sin(nowMs * 0.003 + i * 1.7);
    ctx.fillStyle = `rgba(248, 250, 252, ${twinkle * 0.72})`;
    ctx.fillRect(sx, sy, i % 4 === 0 ? 2.4 : 1.5, i % 4 === 0 ? 2.4 : 1.5);
  }

  // Parallax mountain silhouette
  const mountainOffset = Math.min(200, world.cameraY * 0.22);
  ctx.fillStyle = '#070F22';
  ctx.beginPath();
  ctx.moveTo(0, viewH);
  ctx.lineTo(0, viewH - 185 + mountainOffset);
  ctx.lineTo(viewW * 0.2, viewH - 270 + mountainOffset);
  ctx.lineTo(viewW * 0.38, viewH - 210 + mountainOffset);
  ctx.lineTo(viewW * 0.56, viewH - 285 + mountainOffset);
  ctx.lineTo(viewW * 0.76, viewH - 215 + mountainOffset);
  ctx.lineTo(viewW, viewH - 240 + mountainOffset);
  ctx.lineTo(viewW, viewH);
  ctx.closePath();
  ctx.fill();
}

function drawWallTierGuides(
  ctx: CanvasRenderingContext2D,
  world: PhysicsWorldState,
  nowMs: number,
  isPortrait: boolean,
): void {
  ctx.save();

  const wallWidth = TOWER_COLS * 52;
  const wallLeft = FOUNDATION_LEFT + (FOUNDATION_WIDTH - wallWidth) / 2;
  const wallRight = wallLeft + wallWidth;
  const wallHeight = TOWER_ROWS * BLOCK_HEIGHT;
  const wallTopY = GROUND_Y - wallHeight;

  // Faint blueprint outline of the 30×10 single wall
  ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
  ctx.fillRect(wallLeft, wallTopY, wallWidth, wallHeight);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(wallLeft, wallTopY, wallWidth, wallHeight);

  // Tier separator lines every 5 rows (rows 5, 10, 15, 20, 25, 30)
  const leftEdge = isPortrait ? wallLeft - 8 : wallLeft - 110;
  const rightEdge = isPortrait ? wallRight + 8 : wallRight + 110;

  for (let rowMark = ROWS_PER_TIER; rowMark <= TOWER_ROWS; rowMark += ROWS_PER_TIER) {
    const y = GROUND_Y - rowMark * BLOCK_HEIGHT;
    if (y < -world.cameraY - 240 || y > ARENA_HEIGHT - world.cameraY + 80) continue;

    const tierType = getWallBlockTypeForRow(rowMark - 1);
    const tierSpec = BLOCK_SPECS[tierType];
    const isTopLine = rowMark === TOWER_ROWS;

    ctx.strokeStyle = isTopLine
      ? `rgba(250, 204, 21, ${0.75 + 0.25 * Math.sin(nowMs * 0.008)})`
      : 'rgba(148, 163, 184, 0.24)';
    ctx.lineWidth = isTopLine ? 2.6 : 1.1;
    ctx.setLineDash(isTopLine ? [8, 5] : [5, 5]);
    ctx.beginPath();
    ctx.moveTo(leftEdge, y);
    ctx.lineTo(rightEdge, y);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.font = '800 10.5px "JetBrains Mono", monospace';
    if (isTopLine) {
      const tagW = 196;
      const tagX = ARENA_WIDTH * 0.5 - tagW * 0.5;
      ctx.fillStyle = 'rgba(66, 32, 6, 0.94)';
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(tagX, y - 24, tagW, 20, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FEF08A';
      ctx.textAlign = 'center';
      ctx.fillText('TOPO · LINHA 30 (300 BLOCOS)', ARENA_WIDTH * 0.5, y - 10);
    } else if (!isPortrait) {
      const pillW = 98;
      ctx.fillStyle = 'rgba(7, 11, 20, 0.88)';
      ctx.strokeStyle = tierSpec.borderColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(leftEdge, y - 18, pillW, 16, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = tierSpec.accentColor;
      ctx.textAlign = 'left';
      ctx.fillText(`L${rowMark} · ${tierSpec.shortLabel}`, leftEdge + 6, y - 6);
    }
  }

  ctx.restore();
}

function drawActiveTargetGhost(
  ctx: CanvasRenderingContext2D,
  world: PhysicsWorldState,
  nowMs: number,
): void {
  const target = world.activeBuildTarget;
  if (!target) return;
  const spec = BLOCK_SPECS[target.blockType];
  const slotX = FOUNDATION_LEFT + (FOUNDATION_WIDTH - TOWER_COLS * 52) / 2 + 26 + target.col * 52;
  const slotY = GROUND_Y - BLOCK_HEIGHT / 2 - target.row * BLOCK_HEIGHT;
  const pulse = 0.32 + 0.25 * Math.sin(nowMs * 0.012);

  ctx.save();
  ctx.strokeStyle = spec.borderColor;
  ctx.globalAlpha = pulse + 0.25;
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 3]);
  ctx.strokeRect(slotX - 25, slotY - 14, 50, 28);
  ctx.fillStyle = spec.primaryColor;
  ctx.globalAlpha = pulse * 0.35;
  ctx.fillRect(slotX - 25, slotY - 14, 50, 28);
  ctx.restore();
}

function drawFoundation(ctx: CanvasRenderingContext2D, nowMs: number): void {
  ctx.save();

  const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.004);
  const abyssGrad = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 120);
  abyssGrad.addColorStop(0, `rgba(249, 115, 22, ${0.18 + pulse * 0.08})`);
  abyssGrad.addColorStop(1, '#020617');
  ctx.fillStyle = abyssGrad;
  ctx.fillRect(0, GROUND_Y + 10, ARENA_WIDTH, 120);

  const deckLeft = FOUNDATION_LEFT - 18;
  const deckWidth = FOUNDATION_WIDTH + 36;
  const pedGrad = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + 95);
  pedGrad.addColorStop(0, '#334155');
  pedGrad.addColorStop(0.2, '#1E293B');
  pedGrad.addColorStop(1, '#040814');

  ctx.fillStyle = pedGrad;
  ctx.beginPath();
  ctx.roundRect(deckLeft, GROUND_Y, deckWidth, 95, [8, 8, 0, 0]);
  ctx.fill();

  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(FOUNDATION_LEFT, GROUND_Y, FOUNDATION_WIDTH, 3);

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(deckLeft, GROUND_Y, deckWidth, 95);

  ctx.restore();
}

function drawTowerShieldDome(ctx: CanvasRenderingContext2D, nowMs: number): void {
  ctx.save();
  const centerX = (FOUNDATION_LEFT + FOUNDATION_RIGHT) / 2;
  const pulse = 0.24 + 0.08 * Math.sin(nowMs * 0.008);
  const radius = FOUNDATION_WIDTH * 0.62;
  ctx.strokeStyle = `rgba(34, 211, 238, ${pulse + 0.45})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(centerX, GROUND_Y, radius, Math.PI, 0);
  ctx.stroke();
  ctx.restore();
}

function drawTurboConstructionAura(ctx: CanvasRenderingContext2D, nowMs: number): void {
  ctx.save();
  const pulse = 0.12 + 0.06 * Math.sin(nowMs * 0.012);
  const auraGrad = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y - 340);
  auraGrad.addColorStop(0, `rgba(16, 185, 129, ${pulse})`);
  auraGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(FOUNDATION_LEFT, GROUND_Y - 340, FOUNDATION_WIDTH, 340);
  ctx.restore();
}

function drawVolumetricBlock(
  ctx: CanvasRenderingContext2D,
  block: TowerBlock,
  nowMs: number,
): void {
  const spec = BLOCK_SPECS[block.type];
  const w = block.width;
  const h = block.height;
  const halfW = w / 2;
  const halfH = h / 2;
  const seed = getBlockVariantSeed(block);

  ctx.save();
  ctx.translate(block.x, block.y);
  if (Math.abs(block.angle) > 0.001) {
    ctx.rotate(block.angle);
  }

  // Main block gradient
  const grad = ctx.createLinearGradient(0, -halfH, 0, halfH);
  grad.addColorStop(0, spec.primaryColor);
  grad.addColorStop(1, spec.secondaryColor);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(-halfW, -halfH, w, h, 4);
  ctx.fill();

  // Top highlight & bottom shadow bevels
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.fillRect(-halfW + 2, -halfH + 1.5, w - 4, 4.5);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
  ctx.fillRect(-halfW + 2, halfH - 4.5, w - 4, 3.5);

  // Distinct procedural texture per 5-row tier
  if (block.type === 'wood') {
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-halfW + 4, -2);
    ctx.lineTo(halfW - 4, -1);
    ctx.moveTo(-halfW + 6, 5);
    ctx.lineTo(halfW - 6, 4);
    ctx.stroke();
    ctx.fillStyle = '#FDE68A';
    ctx.fillRect(-halfW + 5, -halfH + 5, 2.2, 2.2);
    ctx.fillRect(halfW - 7.2, -halfH + 5, 2.2, 2.2);
  } else if (block.type === 'stone') {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(-halfW + 4, -halfH + 4, w - 8, h - 8);
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
    ctx.beginPath();
    ctx.moveTo((seed % 9) - 4, -halfH + 4);
    ctx.lineTo((seed % 9) - 4, halfH - 4);
    ctx.stroke();
  } else if (block.type === 'brick') {
    // Classic offset mortar brick pattern
    ctx.strokeStyle = 'rgba(255, 237, 213, 0.35)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-halfW + 2, 0);
    ctx.lineTo(halfW - 2, 0);
    ctx.moveTo(0, -halfH + 2);
    ctx.lineTo(0, 0);
    ctx.moveTo(-halfW * 0.45, 0);
    ctx.lineTo(-halfW * 0.45, halfH - 2);
    ctx.moveTo(halfW * 0.45, 0);
    ctx.lineTo(halfW * 0.45, halfH - 2);
    ctx.stroke();
  } else if (block.type === 'metal') {
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.4)';
    ctx.lineWidth = 1.3;
    ctx.strokeRect(-halfW + 4, -halfH + 4, w - 8, h - 8);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(-6, -1.8, 12, 3.6);
  } else if (block.type === 'reinforced') {
    ctx.strokeStyle = '#A855F7';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-halfW + 5, -halfH + 5);
    ctx.lineTo(halfW - 5, halfH - 5);
    ctx.moveTo(halfW - 5, -halfH + 5);
    ctx.lineTo(-halfW + 5, halfH - 5);
    ctx.stroke();
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (block.type === 'special') {
    const glow = 0.65 + 0.35 * Math.sin(nowMs * 0.009 + seed);
    ctx.fillStyle = `rgba(254, 240, 138, ${glow})`;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 7);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Damage cracks
  const hpRatio = block.hp / Math.max(1, block.maxHp);
  if (hpRatio < 0.78) {
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-7, -halfH + 2);
    ctx.lineTo(-1, -1);
    ctx.lineTo(5, 4);
    if (hpRatio < 0.45) {
      ctx.moveTo(8, -halfH + 3);
      ctx.lineTo(1, 2);
      ctx.lineTo(-9, halfH - 3);
    }
    ctx.stroke();
  }

  ctx.strokeStyle = block.shieldTimer > 0 ? '#22D3EE' : spec.borderColor;
  ctx.lineWidth = block.shieldTimer > 0 ? 2.1 : 1.25;
  ctx.beginPath();
  ctx.roundRect(-halfW, -halfH, w, h, 4);
  ctx.stroke();

  if (block.hitFlashTimer > 0) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.roundRect(-halfW, -halfH, w, h, 4);
    ctx.fill();
  }

  ctx.restore();
}

function drawBuilderCharacter(
  ctx: CanvasRenderingContext2D,
  builder: BuilderCharacter,
  world: PhysicsWorldState,
  nowMs: number,
): void {
  const isTurbo = world.buildBoostRemainingSec > 0;
  ctx.save();
  ctx.translate(builder.x, builder.y);

  // Ground shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 18, 13, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  if (isTurbo) {
    const auraPulse = 0.35 + 0.2 * Math.sin(nowMs * 0.015);
    ctx.strokeStyle = `rgba(250, 204, 21, ${auraPulse})`;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, -4, 24, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.save();
  ctx.scale(builder.facing * builder.scaleX, builder.scaleY);

  const legOffset =
    builder.state === 'walking' ? Math.sin(builder.walkPhase) * 5 : 0;

  // Boots
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(-9 + legOffset, 9, 7.5, 9, 2);
  ctx.roundRect(1.5 - legOffset, 9, 7.5, 9, 2);
  ctx.fill();

  // Overalls & shirt
  ctx.fillStyle = '#F97316';
  ctx.beginPath();
  ctx.roundRect(-10, -7, 20, 17, 5);
  ctx.fill();
  ctx.fillStyle = '#0284C7';
  ctx.beginPath();
  ctx.roundRect(-9, -3, 18, 13, 4);
  ctx.fill();

  // Head
  ctx.fillStyle = '#FDBA74';
  ctx.beginPath();
  ctx.arc(0, -13.5, 9.5, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(3.5, -14.5, 2, 0, Math.PI * 2);
  ctx.fill();

  // Yellow Hard Hat
  ctx.fillStyle = '#EAB308';
  ctx.beginPath();
  ctx.arc(0, -16.5, 10.5, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-12, -17.5, 24, 3.4);

  // Synchronized Hammer Strike Swing (wind-up -> strike down -> rebound)
  ctx.save();
  let swingAngle = Math.sin(nowMs * 0.006) * 0.14;
  if (builder.hammerSwingPhase > 0) {
    // 1.0 -> 0.5 winds up and strikes hard downward onto the block; 0.5 -> 0 rebounds cleanly
    const t = 1 - builder.hammerSwingPhase;
    if (t < 0.3) {
      swingAngle = -1.25 * (t / 0.3);
    } else if (t < 0.6) {
      const strikeT = (t - 0.3) / 0.3;
      swingAngle = -1.25 + strikeT * 2.45;
    } else {
      const recoverT = (t - 0.6) / 0.4;
      swingAngle = 1.2 * (1 - recoverT);
    }
  } else if (builder.state === 'celebrating') {
    swingAngle = -0.7 + Math.sin(nowMs * 0.015) * 0.25;
  }

  ctx.translate(8, -2);
  ctx.rotate(swingAngle);

  ctx.fillStyle = '#92400E';
  ctx.fillRect(-2, -14, 3.8, 16);
  ctx.fillStyle = '#FACC15';
  ctx.strokeStyle = '#FEF08A';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.roundRect(-7.5, -20.5, 15, 8.5, 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#38BDF8';
  ctx.fillRect(-2.5, -18, 5, 3.5);
  ctx.restore();

  ctx.restore();

  // Speech bubble
  if (builder.speechBubble && builder.speechTimer > 0) {
    ctx.save();
    ctx.font = '800 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
    const textWidth = ctx.measureText(builder.speechBubble).width;
    const boxW = textWidth + 18;
    const boxH = 22;
    const bx = -boxW / 2;
    const by = -54;
    ctx.fillStyle = 'rgba(11, 18, 34, 0.94)';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF08A';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(builder.speechBubble, 0, by + boxH / 2);
    ctx.restore();
  }

  ctx.restore();
}

function drawActiveHazard(
  ctx: CanvasRenderingContext2D,
  hazard: ActiveHazard,
  nowMs: number,
): void {
  ctx.save();

  if (hazard.telegraphTimer > 0) {
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.025);
    const isLightning = hazard.type === 'lightning';
    ctx.strokeStyle = isLightning ? '#38BDF8' : '#F97316';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(hazard.targetX, hazard.targetY, 26 + pulse * 10, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (hazard.type === 'meteor') {
    ctx.translate(hazard.x, hazard.y);
    ctx.rotate(hazard.angle);
    const grad = ctx.createRadialGradient(-4, -4, 4, 0, 0, hazard.radius);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.4, '#FEF08A');
    grad.addColorStop(0.75, '#F97316');
    grad.addColorStop(1, '#7C2D12');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, hazard.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.translate(hazard.x, hazard.y);
  ctx.rotate(hazard.angle);

  if (hazard.type === 'mega_tnt') {
    const flash = hazard.fuseTimer < 0.7 && Math.floor(nowMs / 75) % 2 === 0;
    ctx.fillStyle = flash ? '#FCA5A5' : '#DC2626';
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-24, -21, 48, 42, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FEF2F2';
    ctx.fillRect(-22, -7, 44, 14);
    ctx.fillStyle = '#991B1B';
    ctx.font = '900 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('MEGA TNT', 0, 0.5);
  } else {
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = hazard.fuseTimer < 0.55 ? '#F97316' : '#94A3B8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, hazard.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Burning fuse spark
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -hazard.radius - 2);
  ctx.quadraticCurveTo(8, -hazard.radius - 10, 12, -hazard.radius - 6);
  ctx.stroke();
  ctx.fillStyle = Math.floor(nowMs / 55) % 2 === 0 ? '#FEF08A' : '#F97316';
  ctx.beginPath();
  ctx.arc(12, -hazard.radius - 6, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawLightningEffect(
  ctx: CanvasRenderingContext2D,
  lgt: { segments: { x1: number; y1: number; x2: number; y2: number }[]; alpha: number },
): void {
  ctx.save();
  ctx.globalAlpha = Math.max(0, lgt.alpha);
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  for (let i = 0; i < lgt.segments.length; i += 1) {
    const seg = lgt.segments[i];
    if (i === 0) ctx.moveTo(seg.x1, seg.y1);
    ctx.lineTo(seg.x2, seg.y2);
  }
  ctx.stroke();
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();
}
