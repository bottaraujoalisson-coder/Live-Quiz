import type { LivePixAlertPosition } from '../types/livepix.ts';

export type StudioElementId =
  | 'livepix'
  | 'livepix-goal'
  | 'livepix-qr'
  | 'camera'
  | 'public-address'
  | 'controls';

export type ResizeHandleDirection = 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se';

export const ALL_RESIZE_HANDLES: ResizeHandleDirection[] = [
  'nw',
  'n',
  'ne',
  'e',
  'se',
  's',
  'sw',
  'w',
];

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function resolveAnchorLeftTopPx(
  boxWidthPx: number,
  boxHeightPx: number,
  stageWidthPx: number,
  stageHeightPx: number,
  posXPct: number,
  posYPct: number | null,
  alertPosition: LivePixAlertPosition,
): { leftPx: number; topPx: number } {
  const clampedX = clampNumber(posXPct, 0, 100);
  const slackX = stageWidthPx - boxWidthPx;
  const leftPx = (clampedX / 100) * slackX;

  let topPx: number;
  if (posYPct !== null && Number.isFinite(posYPct)) {
    const clampedY = clampNumber(posYPct, 0, 100);
    topPx = (clampedY / 100) * (stageHeightPx - boxHeightPx);
  } else if (alertPosition === 'center') {
    topPx = (stageHeightPx - boxHeightPx) / 2;
  } else if (alertPosition === 'bottom') {
    topPx = Math.max(0, stageHeightPx - boxHeightPx - 8);
  } else {
    topPx = 12;
  }

  return { leftPx, topPx };
}

export interface PixelBoxResizeInput {
  handle: ResizeHandleDirection;
  startWidthPx: number;
  startHeightPx: number;
  startLeftPx: number;
  startTopPx: number;
  deltaXPx: number;
  deltaYPx: number;
  minWidthPx: number;
  maxWidthPx: number;
  minHeightPx: number;
  maxHeightPx: number;
  stageWidthPx: number;
  stageHeightPx: number;
  preserveVerticalAxis?: boolean;
  startPosYPct: number | null;
}

export interface PixelBoxResizeResult {
  widthPx: number;
  heightPx: number;
  posXPct: number;
  posYPct: number | null;
}

export function computeResizedPixelBox(input: PixelBoxResizeInput): PixelBoxResizeResult {
  const affectsLeft = input.handle.includes('w');
  const affectsRight = input.handle.includes('e');
  const affectsTop = input.handle.includes('n');
  const affectsBottom = input.handle.includes('s');

  let widthPx = input.startWidthPx;
  let leftPx = input.startLeftPx;
  let heightPx = input.startHeightPx;
  let topPx = input.startTopPx;

  if (affectsRight) {
    widthPx = clampNumber(input.startWidthPx + input.deltaXPx, input.minWidthPx, input.maxWidthPx);
  } else if (affectsLeft) {
    const rightEdge = input.startLeftPx + input.startWidthPx;
    widthPx = clampNumber(input.startWidthPx - input.deltaXPx, input.minWidthPx, input.maxWidthPx);
    leftPx = rightEdge - widthPx;
  }

  if (affectsBottom) {
    heightPx = clampNumber(
      input.startHeightPx + input.deltaYPx,
      input.minHeightPx,
      input.maxHeightPx,
    );
  } else if (affectsTop) {
    const bottomEdge = input.startTopPx + input.startHeightPx;
    heightPx = clampNumber(
      input.startHeightPx - input.deltaYPx,
      input.minHeightPx,
      input.maxHeightPx,
    );
    topPx = bottomEdge - heightPx;
  }

  const roundedWidth = Math.round(widthPx);
  const roundedHeight = Math.round(heightPx);

  const slackX = input.stageWidthPx - roundedWidth;
  const posXPct =
    Math.abs(slackX) < 1
      ? 50
      : round1(clampNumber((leftPx / slackX) * 100, 0, 100));

  let posYPct: number | null = input.startPosYPct;
  if (affectsTop || affectsBottom || !input.preserveVerticalAxis) {
    if (affectsTop || affectsBottom) {
      const slackY = input.stageHeightPx - roundedHeight;
      posYPct =
        Math.abs(slackY) < 1
          ? 50
          : round1(clampNumber((topPx / slackY) * 100, 0, 100));
    }
  }

  return {
    widthPx: roundedWidth,
    heightPx: roundedHeight,
    posXPct,
    posYPct,
  };
}

export interface PercentageBoxResizeInput {
  handle: ResizeHandleDirection;
  startWidthPct: number;
  startHeightPct: number;
  startLeftPct: number;
  startTopPct: number;
  deltaXPct: number;
  deltaYPct: number;
  minWidthPct: number;
  maxWidthPct: number;
  minHeightPct: number;
  maxHeightPct: number;
}

export interface PercentageBoxResizeResult {
  widthPct: number;
  heightPct: number;
  posXPct: number;
  posYPct: number;
}

export function computeResizedPercentageBox(
  input: PercentageBoxResizeInput,
): PercentageBoxResizeResult {
  const affectsLeft = input.handle.includes('w');
  const affectsRight = input.handle.includes('e');
  const affectsTop = input.handle.includes('n');
  const affectsBottom = input.handle.includes('s');

  let widthPct = input.startWidthPct;
  let leftPct = input.startLeftPct;
  let heightPct = input.startHeightPct;
  let topPct = input.startTopPct;

  if (affectsRight) {
    widthPct = clampNumber(
      input.startWidthPct + input.deltaXPct,
      input.minWidthPct,
      Math.min(input.maxWidthPct, 100 - leftPct),
    );
  } else if (affectsLeft) {
    const rightPct = input.startLeftPct + input.startWidthPct;
    widthPct = clampNumber(
      input.startWidthPct - input.deltaXPct,
      input.minWidthPct,
      Math.min(input.maxWidthPct, rightPct),
    );
    leftPct = rightPct - widthPct;
  }

  if (affectsBottom) {
    heightPct = clampNumber(
      input.startHeightPct + input.deltaYPct,
      input.minHeightPct,
      Math.min(input.maxHeightPct, 100 - topPct),
    );
  } else if (affectsTop) {
    const bottomPct = input.startTopPct + input.startHeightPct;
    heightPct = clampNumber(
      input.startHeightPct - input.deltaYPct,
      input.minHeightPct,
      Math.min(input.maxHeightPct, bottomPct),
    );
    topPct = bottomPct - heightPct;
  }

  const roundedW = round1(widthPct);
  const roundedH = round1(heightPct);
  const slackX = 100 - roundedW;
  const slackY = 100 - roundedH;

  const posXPct = slackX < 0.5 ? 50 : round1(clampNumber((leftPct / slackX) * 100, 0, 100));
  const posYPct = slackY < 0.5 ? 50 : round1(clampNumber((topPct / slackY) * 100, 0, 100));

  return {
    widthPct: roundedW,
    heightPct: roundedH,
    posXPct,
    posYPct,
  };
}

export interface StageRectPct {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

export interface AlignmentGuideLine {
  axis: 'vertical' | 'horizontal';
  posPct: number;
  kind: 'center' | 'margin' | 'peer';
  label: string;
}

export interface AlignmentSnapResult {
  snappedLeftPct: number;
  snappedTopPct: number;
  activeGuides: AlignmentGuideLine[];
}

export function convertLeftTopPctToAnchorPct(
  leftPct: number,
  topPct: number,
  widthPct: number,
  heightPct: number,
): { posXPct: number; posYPct: number } {
  const slackX = 100 - widthPct;
  const slackY = 100 - heightPct;
  const posXPct =
    Math.abs(slackX) < 0.5 ? 50 : round1(clampNumber((leftPct / slackX) * 100, 0, 100));
  const posYPct =
    Math.abs(slackY) < 0.5 ? 50 : round1(clampNumber((topPct / slackY) * 100, 0, 100));
  return { posXPct, posYPct };
}

/**
 * Evaluates smart vertical and horizontal alignment guides (stage center, safe margins,
 * and peer element centers/edges) and optionally applies gentle magnetic snapping
 * when dragging elements inside the preview canvas.
 */
export function computeAlignmentGuides(input: {
  rect: StageRectPct;
  peers?: StageRectPct[];
  snapThresholdPct?: number;
  enableMagneticSnap?: boolean;
}): AlignmentSnapResult {
  const threshold = input.snapThresholdPct ?? 1.8;
  const enableSnap = input.enableMagneticSnap !== false;
  const rect = input.rect;
  const peers = input.peers ?? [];

  const maxLeft = Math.max(0, 100 - rect.widthPct);
  const maxTop = Math.max(0, 100 - rect.heightPct);

  const curCenterX = rect.leftPct + rect.widthPct / 2;
  const curRight = rect.leftPct + rect.widthPct;
  const curCenterY = rect.topPct + rect.heightPct / 2;
  const curBottom = rect.topPct + rect.heightPct;

  type SnapCandidate = {
    dist: number;
    targetLinePct: number;
    snappedStartPct: number;
    kind: AlignmentGuideLine['kind'];
    label: string;
  };

  const xTargets: Array<{ line: number; kind: AlignmentGuideLine['kind']; label: string }> = [
    { line: 50, kind: 'center', label: 'Centro X' },
    { line: 4, kind: 'margin', label: 'Margem Esq.' },
    { line: 96, kind: 'margin', label: 'Margem Dir.' },
  ];
  const yTargets: Array<{ line: number; kind: AlignmentGuideLine['kind']; label: string }> = [
    { line: 50, kind: 'center', label: 'Centro Y' },
    { line: 4, kind: 'margin', label: 'Margem Sup.' },
    { line: 96, kind: 'margin', label: 'Margem Inf.' },
  ];

  for (const peer of peers) {
    xTargets.push(
      { line: peer.leftPct + peer.widthPct / 2, kind: 'peer', label: 'Alinhado (Centro)' },
      { line: peer.leftPct, kind: 'peer', label: 'Alinhado (Esq.)' },
      { line: peer.leftPct + peer.widthPct, kind: 'peer', label: 'Alinhado (Dir.)' },
    );
    yTargets.push(
      { line: peer.topPct + peer.heightPct / 2, kind: 'peer', label: 'Alinhado (Centro)' },
      { line: peer.topPct, kind: 'peer', label: 'Alinhado (Topo)' },
      { line: peer.topPct + peer.heightPct, kind: 'peer', label: 'Alinhado (Base)' },
    );
  }

  let bestX: SnapCandidate | null = null;
  for (const t of xTargets) {
    const probes: Array<{ point: number; startForPoint: number }> = [
      { point: curCenterX, startForPoint: t.line - rect.widthPct / 2 },
      ...(t.kind !== 'center'
        ? [
            { point: rect.leftPct, startForPoint: t.line },
            { point: curRight, startForPoint: t.line - rect.widthPct },
          ]
        : []),
    ];
    for (const p of probes) {
      const dist = Math.abs(p.point - t.line);
      if (dist <= threshold) {
        const clampedStart = clampNumber(p.startForPoint, 0, maxLeft);
        if (!bestX || dist < bestX.dist) {
          bestX = {
            dist,
            targetLinePct: t.line,
            snappedStartPct: clampedStart,
            kind: t.kind,
            label: t.label,
          };
        }
      }
    }
  }

  let bestY: SnapCandidate | null = null;
  for (const t of yTargets) {
    const probes: Array<{ point: number; startForPoint: number }> = [
      { point: curCenterY, startForPoint: t.line - rect.heightPct / 2 },
      ...(t.kind !== 'center'
        ? [
            { point: rect.topPct, startForPoint: t.line },
            { point: curBottom, startForPoint: t.line - rect.heightPct },
          ]
        : []),
    ];
    for (const p of probes) {
      const dist = Math.abs(p.point - t.line);
      if (dist <= threshold) {
        const clampedStart = clampNumber(p.startForPoint, 0, maxTop);
        if (!bestY || dist < bestY.dist) {
          bestY = {
            dist,
            targetLinePct: t.line,
            snappedStartPct: clampedStart,
            kind: t.kind,
            label: t.label,
          };
        }
      }
    }
  }

  const activeGuides: AlignmentGuideLine[] = [];
  if (bestX) {
    activeGuides.push({
      axis: 'vertical',
      posPct: round1(bestX.targetLinePct),
      kind: bestX.kind,
      label: bestX.label,
    });
  }
  if (bestY) {
    activeGuides.push({
      axis: 'horizontal',
      posPct: round1(bestY.targetLinePct),
      kind: bestY.kind,
      label: bestY.label,
    });
  }

  return {
    snappedLeftPct: enableSnap && bestX ? bestX.snappedStartPct : clampNumber(rect.leftPct, 0, maxLeft),
    snappedTopPct: enableSnap && bestY ? bestY.snappedStartPct : clampNumber(rect.topPct, 0, maxTop),
    activeGuides,
  };
}

