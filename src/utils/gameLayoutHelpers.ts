import type { CSSProperties } from 'react';

export const FIXED_HEADER_HEIGHT_PCT = 5;
export const FIXED_FOOTER_HEIGHT_PCT = 5;
export const PLAYABLE_SAFE_TOP_PCT = FIXED_HEADER_HEIGHT_PCT;
export const PLAYABLE_SAFE_BOTTOM_PCT = 100 - FIXED_FOOTER_HEIGHT_PCT;
export const PLAYABLE_SAFE_HEIGHT_PCT = PLAYABLE_SAFE_BOTTOM_PCT - PLAYABLE_SAFE_TOP_PCT;

export type GameLayoutElementId =
  | 'scoreboard'
  | 'ranking'
  | 'camera'
  | 'gifts'
  | 'timer'
  | 'livepix-alert'
  | 'livepix-goal'
  | 'livepix-qr';

export type GameLayoutGameId =
  | 'battle-tiktok'
  | 'spiral'
  | 'community'
  | 'farm-fury'
  | 'ranking-arena'
  | 'quiz';

export type GameLayoutScope = 'global' | GameLayoutGameId;

export type GameLayoutResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export interface GameLayoutElementRect {
  id: GameLayoutElementId;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  visible: boolean;
  zIndex: number;
}

export interface StudioGameLayoutSettings {
  enabled: boolean;
  lockSafeZones: true;
  elements: Record<GameLayoutElementId, GameLayoutElementRect>;
  byGame: Partial<
    Record<GameLayoutGameId, Partial<Record<GameLayoutElementId, Partial<GameLayoutElementRect>>>>
  >;
}

export interface GameLayoutElementMeta {
  id: GameLayoutElementId;
  label: string;
  shortLabel: string;
  category: 'hud' | 'media' | 'livepix';
  description: string;
  accentHex: string;
  minWidthPct: number;
  maxWidthPct: number;
  minHeightPct: number;
  maxHeightPct: number;
}

export const GAME_LAYOUT_ELEMENT_ORDER: readonly GameLayoutElementId[] = [
  'scoreboard',
  'ranking',
  'camera',
  'gifts',
  'timer',
  'livepix-alert',
  'livepix-goal',
  'livepix-qr',
] as const;

export const GAME_LAYOUT_GAME_IDS: readonly GameLayoutGameId[] = [
  'battle-tiktok',
  'spiral',
  'community',
  'farm-fury',
  'ranking-arena',
  'quiz',
] as const;

export const GAME_LAYOUT_GAME_LABELS: Record<GameLayoutScope, string> = {
  global: 'Padrão Geral (Todos os Jogos)',
  'battle-tiktok': 'Batle Tik Tok',
  spiral: 'Torre Espiral',
  community: 'Torre da Comunidade',
  'farm-fury': 'Fúria na Granja',
  'ranking-arena': 'Arena dos Rankings',
  quiz: 'Quiz ao Vivo',
};

export const GAME_LAYOUT_ELEMENT_META: Record<GameLayoutElementId, GameLayoutElementMeta> = {
  scoreboard: {
    id: 'scoreboard',
    label: 'Placar do Jogo',
    shortLabel: 'Placar',
    category: 'hud',
    description: 'Pontuação principal, barra de disputa e progresso da rodada.',
    accentHex: '#38BDF8',
    minWidthPct: 24,
    maxWidthPct: 100,
    minHeightPct: 6,
    maxHeightPct: 30,
  },
  ranking: {
    id: 'ranking',
    label: 'Rankings ao Vivo',
    shortLabel: 'Rankings',
    category: 'hud',
    description: 'Listas de Top Moedas, Top Curtidas e líderes da partida.',
    accentHex: '#F59E0B',
    minWidthPct: 24,
    maxWidthPct: 100,
    minHeightPct: 10,
    maxHeightPct: 48,
  },
  camera: {
    id: 'camera',
    label: 'Câmera ao Vivo',
    shortLabel: 'Câmera',
    category: 'media',
    description: 'Janela da sua webcam ou câmera do celular sobre o jogo.',
    accentHex: '#EC4899',
    minWidthPct: 18,
    maxWidthPct: 100,
    minHeightPct: 12,
    maxHeightPct: 50,
  },
  gifts: {
    id: 'gifts',
    label: 'Painel de Presentes',
    shortLabel: 'Presentes',
    category: 'hud',
    description: 'Lista de presentes ativos (também clicável no jogo para trocar).',
    accentHex: '#22C55E',
    minWidthPct: 24,
    maxWidthPct: 100,
    minHeightPct: 10,
    maxHeightPct: 44,
  },
  timer: {
    id: 'timer',
    label: 'Cronômetro e Combo',
    shortLabel: 'Cronômetro',
    category: 'hud',
    description: 'Tempo restante da rodada, fase atual e maior combo.',
    accentHex: '#A78BFA',
    minWidthPct: 18,
    maxWidthPct: 90,
    minHeightPct: 5,
    maxHeightPct: 18,
  },
  'livepix-alert': {
    id: 'livepix-alert',
    label: 'LivePix Alerta',
    shortLabel: 'Pix Alerta',
    category: 'livepix',
    description: 'Alerta visual e sonoro das doações recebidas pelo LivePix.',
    accentHex: '#10B981',
    minWidthPct: 20,
    maxWidthPct: 96,
    minHeightPct: 8,
    maxHeightPct: 38,
  },
  'livepix-goal': {
    id: 'livepix-goal',
    label: 'LivePix Meta',
    shortLabel: 'Pix Meta',
    category: 'livepix',
    description: 'Barra de progresso da meta financeira do LivePix.',
    accentHex: '#14B8A6',
    minWidthPct: 22,
    maxWidthPct: 96,
    minHeightPct: 6,
    maxHeightPct: 22,
  },
  'livepix-qr': {
    id: 'livepix-qr',
    label: 'LivePix QR Code',
    shortLabel: 'Pix QR',
    category: 'livepix',
    description: 'QR Code para o público escanear e enviar Pix na hora.',
    accentHex: '#06B6D4',
    minWidthPct: 14,
    maxWidthPct: 46,
    minHeightPct: 10,
    maxHeightPct: 34,
  },
};

function roundOneDecimal(val: number): number {
  return Math.round(val * 10) / 10;
}

export function createDefaultGameLayoutElements(): Record<
  GameLayoutElementId,
  GameLayoutElementRect
> {
  return {
    scoreboard: {
      id: 'scoreboard',
      xPct: 3,
      yPct: 6.5,
      widthPct: 94,
      heightPct: 10,
      visible: true,
      zIndex: 24,
    },
    timer: {
      id: 'timer',
      xPct: 26,
      yPct: 17.5,
      widthPct: 48,
      heightPct: 6.5,
      visible: true,
      zIndex: 25,
    },
    camera: {
      id: 'camera',
      xPct: 64,
      yPct: 25.5,
      widthPct: 33,
      heightPct: 20,
      visible: true,
      zIndex: 26,
    },
    ranking: {
      id: 'ranking',
      xPct: 3,
      yPct: 25.5,
      widthPct: 58,
      heightPct: 20,
      visible: true,
      zIndex: 23,
    },
    gifts: {
      id: 'gifts',
      xPct: 3,
      yPct: 74,
      widthPct: 94,
      heightPct: 19.5,
      visible: true,
      zIndex: 24,
    },
    'livepix-alert': {
      id: 'livepix-alert',
      xPct: 14,
      yPct: 48,
      widthPct: 72,
      heightPct: 15,
      visible: true,
      zIndex: 35,
    },
    'livepix-goal': {
      id: 'livepix-goal',
      xPct: 12,
      yPct: 64.5,
      widthPct: 76,
      heightPct: 8,
      visible: true,
      zIndex: 34,
    },
    'livepix-qr': {
      id: 'livepix-qr',
      xPct: 73,
      yPct: 48,
      widthPct: 24,
      heightPct: 16,
      visible: true,
      zIndex: 36,
    },
  };
}

export function createDefaultStudioGameLayout(): StudioGameLayoutSettings {
  return {
    enabled: false,
    lockSafeZones: true,
    elements: createDefaultGameLayoutElements(),
    byGame: {},
  };
}

/**
 * Strictly clamps any movable game element so it NEVER overlaps the fixed
 * 5% top header bar (0%..5%) or the fixed 5% bottom brand footer (95%..100%).
 */
export function clampGameLayoutElementRect(rect: GameLayoutElementRect): GameLayoutElementRect {
  const meta = GAME_LAYOUT_ELEMENT_META[rect.id];
  const minW = meta?.minWidthPct ?? 14;
  const maxW = meta?.maxWidthPct ?? 100;
  const minH = meta?.minHeightPct ?? 5;
  const maxH = Math.min(meta?.maxHeightPct ?? PLAYABLE_SAFE_HEIGHT_PCT, PLAYABLE_SAFE_HEIGHT_PCT);

  const safeW = Number.isFinite(rect.widthPct)
    ? Math.max(minW, Math.min(maxW, rect.widthPct))
    : minW;
  const safeH = Number.isFinite(rect.heightPct)
    ? Math.max(minH, Math.min(maxH, rect.heightPct))
    : minH;

  const maxX = Math.max(0, 100 - safeW);
  const safeX = Number.isFinite(rect.xPct) ? Math.max(0, Math.min(maxX, rect.xPct)) : 0;

  const minY = PLAYABLE_SAFE_TOP_PCT;
  const maxY = Math.max(minY, PLAYABLE_SAFE_BOTTOM_PCT - safeH);
  const safeY = Number.isFinite(rect.yPct) ? Math.max(minY, Math.min(maxY, rect.yPct)) : minY;

  const safeZ =
    typeof rect.zIndex === 'number' && Number.isFinite(rect.zIndex)
      ? Math.max(10, Math.min(45, Math.round(rect.zIndex)))
      : 24;

  return {
    id: rect.id,
    xPct: roundOneDecimal(safeX),
    yPct: roundOneDecimal(safeY),
    widthPct: roundOneDecimal(safeW),
    heightPct: roundOneDecimal(safeH),
    visible: Boolean(rect.visible),
    zIndex: safeZ,
  };
}

function sanitizePartialRect(
  id: GameLayoutElementId,
  base: GameLayoutElementRect,
  raw: unknown,
): GameLayoutElementRect {
  if (!raw || typeof raw !== 'object') {
    return clampGameLayoutElementRect(base);
  }
  const obj = raw as Record<string, unknown>;
  return clampGameLayoutElementRect({
    id,
    xPct: typeof obj.xPct === 'number' && Number.isFinite(obj.xPct) ? obj.xPct : base.xPct,
    yPct: typeof obj.yPct === 'number' && Number.isFinite(obj.yPct) ? obj.yPct : base.yPct,
    widthPct:
      typeof obj.widthPct === 'number' && Number.isFinite(obj.widthPct)
        ? obj.widthPct
        : base.widthPct,
    heightPct:
      typeof obj.heightPct === 'number' && Number.isFinite(obj.heightPct)
        ? obj.heightPct
        : base.heightPct,
    visible: typeof obj.visible === 'boolean' ? obj.visible : base.visible,
    zIndex:
      typeof obj.zIndex === 'number' && Number.isFinite(obj.zIndex) ? obj.zIndex : base.zIndex,
  });
}

export function sanitizeStudioGameLayoutSettings(
  current: StudioGameLayoutSettings | undefined,
  patch?: unknown,
): StudioGameLayoutSettings {
  const defaults = createDefaultStudioGameLayout();
  const baseElements = createDefaultGameLayoutElements();

  for (const id of GAME_LAYOUT_ELEMENT_ORDER) {
    baseElements[id] = sanitizePartialRect(id, defaults.elements[id], current?.elements?.[id]);
  }

  const baseByGame: StudioGameLayoutSettings['byGame'] = {};
  if (current?.byGame && typeof current.byGame === 'object') {
    for (const gameId of GAME_LAYOUT_GAME_IDS) {
      const gameEntry = current.byGame[gameId];
      if (!gameEntry || typeof gameEntry !== 'object') continue;
      const sanitizedGameEntry: Partial<
        Record<GameLayoutElementId, Partial<GameLayoutElementRect>>
      > = {};
      for (const id of GAME_LAYOUT_ELEMENT_ORDER) {
        if (gameEntry[id] && typeof gameEntry[id] === 'object') {
          sanitizedGameEntry[id] = sanitizePartialRect(id, baseElements[id], gameEntry[id]);
        }
      }
      if (Object.keys(sanitizedGameEntry).length > 0) {
        baseByGame[gameId] = sanitizedGameEntry;
      }
    }
  }

  const result: StudioGameLayoutSettings = {
    enabled: typeof current?.enabled === 'boolean' ? current.enabled : defaults.enabled,
    lockSafeZones: true,
    elements: baseElements,
    byGame: baseByGame,
  };

  if (!patch || typeof patch !== 'object') {
    return result;
  }

  const p = patch as Record<string, unknown>;
  if (typeof p.enabled === 'boolean') {
    result.enabled = p.enabled;
  }

  if (p.elements && typeof p.elements === 'object') {
    const incomingEls = p.elements as Record<string, unknown>;
    for (const id of GAME_LAYOUT_ELEMENT_ORDER) {
      if (incomingEls[id] !== undefined) {
        result.elements[id] = sanitizePartialRect(id, result.elements[id], incomingEls[id]);
      }
    }
  }

  if (p.byGame && typeof p.byGame === 'object') {
    const incomingByGame = p.byGame as Record<string, unknown>;
    const nextByGame: StudioGameLayoutSettings['byGame'] = {};
    for (const gameId of GAME_LAYOUT_GAME_IDS) {
      const gameEntry = incomingByGame[gameId];
      if (!gameEntry || typeof gameEntry !== 'object') continue;
      const rawMap = gameEntry as Record<string, unknown>;
      const sanitizedGameEntry: Partial<
        Record<GameLayoutElementId, Partial<GameLayoutElementRect>>
      > = {};
      for (const id of GAME_LAYOUT_ELEMENT_ORDER) {
        if (rawMap[id] && typeof rawMap[id] === 'object') {
          sanitizedGameEntry[id] = sanitizePartialRect(id, result.elements[id], rawMap[id]);
        }
      }
      if (Object.keys(sanitizedGameEntry).length > 0) {
        nextByGame[gameId] = sanitizedGameEntry;
      }
    }
    result.byGame = nextByGame;
  }

  return result;
}

export function resolveGameElementRect(
  layout: StudioGameLayoutSettings | null | undefined,
  scope: GameLayoutScope,
  elementId: GameLayoutElementId,
): GameLayoutElementRect {
  const safe = sanitizeStudioGameLayoutSettings(layout ?? undefined);
  const globalRect = safe.elements[elementId];
  if (scope === 'global') {
    return clampGameLayoutElementRect(globalRect);
  }
  const gameOverride = safe.byGame?.[scope]?.[elementId];
  if (!gameOverride) {
    return clampGameLayoutElementRect(globalRect);
  }
  return clampGameLayoutElementRect({
    ...globalRect,
    ...gameOverride,
    id: elementId,
  });
}

export function resolveAllGameElementRects(
  layout: StudioGameLayoutSettings | null | undefined,
  scope: GameLayoutScope,
): Record<GameLayoutElementId, GameLayoutElementRect> {
  const out = {} as Record<GameLayoutElementId, GameLayoutElementRect>;
  for (const id of GAME_LAYOUT_ELEMENT_ORDER) {
    out[id] = resolveGameElementRect(layout, scope, id);
  }
  return out;
}

export function updateGameElementRect(
  layout: StudioGameLayoutSettings,
  scope: GameLayoutScope,
  elementId: GameLayoutElementId,
  patch: Partial<Omit<GameLayoutElementRect, 'id'>>,
): StudioGameLayoutSettings {
  const safe = sanitizeStudioGameLayoutSettings(layout);
  const currentRect = resolveGameElementRect(safe, scope, elementId);
  const nextRect = clampGameLayoutElementRect({
    ...currentRect,
    ...patch,
    id: elementId,
  });

  if (scope === 'global') {
    return {
      ...safe,
      elements: {
        ...safe.elements,
        [elementId]: nextRect,
      },
    };
  }

  const prevGame = safe.byGame[scope] ?? {};
  return {
    ...safe,
    byGame: {
      ...safe.byGame,
      [scope]: {
        ...prevGame,
        [elementId]: nextRect,
      },
    },
  };
}

export function resetGameLayoutScope(
  layout: StudioGameLayoutSettings,
  scope: GameLayoutScope,
): StudioGameLayoutSettings {
  const safe = sanitizeStudioGameLayoutSettings(layout);
  if (scope === 'global') {
    return {
      ...safe,
      elements: createDefaultGameLayoutElements(),
    };
  }
  const nextByGame = { ...safe.byGame };
  delete nextByGame[scope];
  return {
    ...safe,
    byGame: nextByGame,
  };
}

export function resetSingleGameElement(
  layout: StudioGameLayoutSettings,
  scope: GameLayoutScope,
  elementId: GameLayoutElementId,
): StudioGameLayoutSettings {
  const safe = sanitizeStudioGameLayoutSettings(layout);
  const defaults = createDefaultGameLayoutElements();
  if (scope === 'global') {
    return {
      ...safe,
      elements: {
        ...safe.elements,
        [elementId]: defaults[elementId],
      },
    };
  }
  const prevGame = { ...(safe.byGame[scope] ?? {}) };
  delete prevGame[elementId];
  const nextByGame = { ...safe.byGame };
  if (Object.keys(prevGame).length === 0) {
    delete nextByGame[scope];
  } else {
    nextByGame[scope] = prevGame;
  }
  return {
    ...safe,
    byGame: nextByGame,
  };
}

export interface GameLayoutAlignmentGuide {
  axis: 'x' | 'y';
  pct: number;
  label: string;
}

export function computeDraggedGameElementRect(input: {
  startRect: GameLayoutElementRect;
  deltaXPct: number;
  deltaYPct: number;
  peerRects?: GameLayoutElementRect[];
  snapThresholdPct?: number;
}): { rect: GameLayoutElementRect; guides: GameLayoutAlignmentGuide[] } {
  const threshold = input.snapThresholdPct ?? 1.8;
  const raw = clampGameLayoutElementRect({
    ...input.startRect,
    xPct: input.startRect.xPct + input.deltaXPct,
    yPct: input.startRect.yPct + input.deltaYPct,
  });

  let xPct = raw.xPct;
  let yPct = raw.yPct;
  const guides: GameLayoutAlignmentGuide[] = [];

  const centerX = xPct + raw.widthPct / 2;
  if (Math.abs(centerX - 50) <= threshold) {
    xPct = 50 - raw.widthPct / 2;
    guides.push({ axis: 'x', pct: 50, label: 'Centro X' });
  } else if (Math.abs(xPct - 3) <= threshold) {
    xPct = 3;
    guides.push({ axis: 'x', pct: 3, label: 'Margem Esq' });
  } else if (Math.abs(xPct + raw.widthPct - 97) <= threshold) {
    xPct = 97 - raw.widthPct;
    guides.push({ axis: 'x', pct: 97, label: 'Margem Dir' });
  } else if (input.peerRects) {
    for (const peer of input.peerRects) {
      if (peer.id === raw.id || !peer.visible) continue;
      if (Math.abs(xPct - peer.xPct) <= threshold) {
        xPct = peer.xPct;
        guides.push({ axis: 'x', pct: peer.xPct, label: 'Alinhar Esq' });
        break;
      }
      const peerCenterX = peer.xPct + peer.widthPct / 2;
      if (Math.abs(centerX - peerCenterX) <= threshold) {
        xPct = peerCenterX - raw.widthPct / 2;
        guides.push({ axis: 'x', pct: peerCenterX, label: 'Alinhar Centro' });
        break;
      }
    }
  }

  const centerY = yPct + raw.heightPct / 2;
  if (Math.abs(centerY - 50) <= threshold) {
    yPct = 50 - raw.heightPct / 2;
    guides.push({ axis: 'y', pct: 50, label: 'Centro Y' });
  } else if (Math.abs(yPct - PLAYABLE_SAFE_TOP_PCT) <= threshold) {
    yPct = PLAYABLE_SAFE_TOP_PCT;
    guides.push({ axis: 'y', pct: PLAYABLE_SAFE_TOP_PCT, label: 'Limite Cabeçalho 5%' });
  } else if (Math.abs(yPct + raw.heightPct - PLAYABLE_SAFE_BOTTOM_PCT) <= threshold) {
    yPct = PLAYABLE_SAFE_BOTTOM_PCT - raw.heightPct;
    guides.push({ axis: 'y', pct: PLAYABLE_SAFE_BOTTOM_PCT, label: 'Limite Rodapé 5%' });
  } else if (input.peerRects) {
    for (const peer of input.peerRects) {
      if (peer.id === raw.id || !peer.visible) continue;
      if (Math.abs(yPct - peer.yPct) <= threshold) {
        yPct = peer.yPct;
        guides.push({ axis: 'y', pct: peer.yPct, label: 'Alinhar Topo' });
        break;
      }
    }
  }

  return {
    rect: clampGameLayoutElementRect({
      ...raw,
      xPct,
      yPct,
    }),
    guides,
  };
}

export function computeResizedGameElementRect(input: {
  startRect: GameLayoutElementRect;
  handle: GameLayoutResizeHandle;
  deltaXPct: number;
  deltaYPct: number;
}): GameLayoutElementRect {
  const { startRect, handle, deltaXPct, deltaYPct } = input;
  const meta = GAME_LAYOUT_ELEMENT_META[startRect.id];
  const minW = meta.minWidthPct;
  const maxW = meta.maxWidthPct;
  const minH = meta.minHeightPct;
  const maxH = Math.min(meta.maxHeightPct, PLAYABLE_SAFE_HEIGHT_PCT);

  let left = startRect.xPct;
  let right = startRect.xPct + startRect.widthPct;
  let top = startRect.yPct;
  let bottom = startRect.yPct + startRect.heightPct;

  if (handle.includes('e')) {
    right = Math.min(100, Math.max(left + minW, right + deltaXPct));
    if (right - left > maxW) right = left + maxW;
  }
  if (handle.includes('w')) {
    left = Math.max(0, Math.min(right - minW, left + deltaXPct));
    if (right - left > maxW) left = right - maxW;
  }
  if (handle.includes('s')) {
    bottom = Math.min(PLAYABLE_SAFE_BOTTOM_PCT, Math.max(top + minH, bottom + deltaYPct));
    if (bottom - top > maxH) bottom = top + maxH;
  }
  if (handle.includes('n')) {
    top = Math.max(PLAYABLE_SAFE_TOP_PCT, Math.min(bottom - minH, top + deltaYPct));
    if (bottom - top > maxH) top = bottom - maxH;
  }

  return clampGameLayoutElementRect({
    ...startRect,
    xPct: left,
    yPct: top,
    widthPct: right - left,
    heightPct: bottom - top,
  });
}

export function applyQuickPresetToElement(
  rect: GameLayoutElementRect,
  preset: 'top' | 'center' | 'bottom' | 'left' | 'right' | 'full-width',
): GameLayoutElementRect {
  switch (preset) {
    case 'top':
      return clampGameLayoutElementRect({ ...rect, yPct: PLAYABLE_SAFE_TOP_PCT + 1 });
    case 'center':
      return clampGameLayoutElementRect({
        ...rect,
        xPct: (100 - rect.widthPct) / 2,
        yPct: 50 - rect.heightPct / 2,
      });
    case 'bottom':
      return clampGameLayoutElementRect({
        ...rect,
        yPct: PLAYABLE_SAFE_BOTTOM_PCT - rect.heightPct - 1,
      });
    case 'left':
      return clampGameLayoutElementRect({ ...rect, xPct: 2 });
    case 'right':
      return clampGameLayoutElementRect({ ...rect, xPct: 98 - rect.widthPct });
    case 'full-width':
      return clampGameLayoutElementRect({ ...rect, xPct: 3, widthPct: 94 });
  }
}

export function buildSafePlayAreaOverlayStyle(rect: GameLayoutElementRect): CSSProperties {
  const safe = clampGameLayoutElementRect(rect);
  return {
    position: 'absolute',
    left: `${safe.xPct}%`,
    top: `${safe.yPct}%`,
    width: `${safe.widthPct}%`,
    height: `${safe.heightPct}%`,
    zIndex: safe.zIndex,
  };
}

export function isCustomGameLayoutActive(
  layout: StudioGameLayoutSettings | null | undefined,
): boolean {
  return Boolean(layout?.enabled);
}
