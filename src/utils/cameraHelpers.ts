export type CameraFacingMode = 'user' | 'environment';
export type CameraSplitPreset = 'compact' | 'standard' | 'balanced';
export type CameraPosition =
  | 'top'
  | 'bottom'
  | 'pip-top-left'
  | 'pip-top-right'
  | 'pip-bottom-left'
  | 'pip-bottom-right';
export type BroadcastFormatAspect = '9:16' | '16:9';

export interface CameraSplitPercentages {
  topPct: number;
  bottomPct: number;
}

export const CAMERA_SPLIT_LABELS: Record<CameraSplitPreset, string> = {
  compact: 'Jogo Maior (32% / 68%)',
  standard: 'Padrão Live (38% / 62%)',
  balanced: 'Meio a Meio (48% / 52%)',
};

export const CAMERA_POSITION_LABELS: Record<CameraPosition, string> = {
  top: 'Dividida no Topo',
  bottom: 'Dividida no Rodapé',
  'pip-top-left': 'Flutuante Sup. Esq.',
  'pip-top-right': 'Flutuante Sup. Dir.',
  'pip-bottom-left': 'Flutuante Inf. Esq.',
  'pip-bottom-right': 'Flutuante Inf. Dir.',
};

export const DEFAULT_CAMERA_PIP_SIZE_PCT = 30;
export const CAMERA_MIN_WIDTH_PCT = 15;
export const CAMERA_MAX_WIDTH_PCT = 100;
export const CAMERA_MIN_HEIGHT_PCT = 12;
export const CAMERA_MAX_HEIGHT_PCT = 85;
export const CAMERA_MIN_SPLIT_HEIGHT_PCT = 18;
export const CAMERA_MAX_SPLIT_HEIGHT_PCT = 75;

export function isCameraPipPosition(position: CameraPosition | undefined): boolean {
  return Boolean(position && position.startsWith('pip-'));
}

export function clampCameraPipSizePct(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_CAMERA_PIP_SIZE_PCT;
  }
  return Math.max(20, Math.min(50, Math.round(value)));
}

export function clampCameraWidthPct(value: unknown, fallback = DEFAULT_CAMERA_PIP_SIZE_PCT): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(CAMERA_MIN_WIDTH_PCT, Math.min(CAMERA_MAX_WIDTH_PCT, value));
  return Math.round(clamped * 10) / 10;
}

export function clampCameraHeightPct(value: unknown, fallback = 24): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(CAMERA_MIN_HEIGHT_PCT, Math.min(CAMERA_MAX_HEIGHT_PCT, value));
  return Math.round(clamped * 10) / 10;
}

export function clampCameraSplitHeightPct(value: unknown, fallback = 38): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.max(
    CAMERA_MIN_SPLIT_HEIGHT_PCT,
    Math.min(CAMERA_MAX_SPLIT_HEIGHT_PCT, value),
  );
  return Math.round(clamped);
}

export function resolveDefaultCameraCornerPercent(position: CameraPosition): {
  posXPct: number;
  posYPct: number;
} {
  switch (position) {
    case 'pip-top-left':
      return { posXPct: 3, posYPct: 3 };
    case 'pip-top-right':
      return { posXPct: 97, posYPct: 3 };
    case 'pip-bottom-left':
      return { posXPct: 3, posYPct: 88 };
    case 'pip-bottom-right':
      return { posXPct: 97, posYPct: 88 };
    default:
      return { posXPct: 97, posYPct: 3 };
  }
}

export function getCameraPipCornerClass(position: CameraPosition): string {
  switch (position) {
    case 'pip-top-left':
      return 'top-3 left-2.5';
    case 'pip-top-right':
      return 'top-3 right-2.5';
    case 'pip-bottom-left':
      return 'bottom-11 left-2.5';
    case 'pip-bottom-right':
      return 'bottom-11 right-2.5';
    default:
      return 'top-3 right-2.5';
  }
}

export function getCameraSplitPercentages(
  preset: CameraSplitPreset,
  context: 'tower' | 'quiz',
  customSplitHeightPct?: number | null,
): CameraSplitPercentages {
  if (typeof customSplitHeightPct === 'number' && Number.isFinite(customSplitHeightPct)) {
    const topPct = clampCameraSplitHeightPct(customSplitHeightPct);
    return { topPct, bottomPct: 100 - topPct };
  }
  if (preset === 'compact') {
    return { topPct: 32, bottomPct: 68 };
  }
  if (preset === 'balanced') {
    return context === 'quiz'
      ? { topPct: 44, bottomPct: 56 }
      : { topPct: 48, bottomPct: 52 };
  }
  return context === 'quiz'
    ? { topPct: 36, bottomPct: 64 }
    : { topPct: 40, bottomPct: 60 };
}

export function shouldDefaultMirror(facingMode: CameraFacingMode): boolean {
  return facingMode === 'user';
}

export function toggleFacingMode(current: CameraFacingMode): CameraFacingMode {
  return current === 'user' ? 'environment' : 'user';
}

export function buildVideoConstraints(
  facingMode: CameraFacingMode,
  selectedDeviceId: string | null,
): MediaTrackConstraints {
  const base: MediaTrackConstraints = {
    width: { ideal: 1280 },
    height: { ideal: 720 },
  };
  if (selectedDeviceId && selectedDeviceId.trim().length > 0) {
    return {
      ...base,
      deviceId: { exact: selectedDeviceId.trim() },
    };
  }
  return {
    ...base,
    facingMode: { ideal: facingMode },
  };
}

export function classifyCameraError(err: unknown): string {
  const name =
    typeof err === 'object' && err !== null && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const message =
    typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message || '')
      : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /denied|permission/i.test(message)) {
    return 'Permissão de câmera negada. Libere o acesso à câmera no navegador e tente novamente.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /not found|no device/i.test(message)) {
    return 'Nenhuma câmera foi encontrada neste dispositivo.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || /in use|could not start/i.test(message)) {
    return 'A câmera já está em uso por outro aplicativo. Feche o outro programa e tente novamente.';
  }
  if (name === 'OverconstrainedError') {
    return 'A câmera selecionada não suporta a resolução solicitada. Tente trocar de câmera.';
  }
  if (name === 'SecurityError') {
    return 'O acesso à câmera requer conexão segura (HTTPS) neste navegador.';
  }
  return 'Não foi possível iniciar a câmera neste navegador. Verifique as permissões e tente novamente.';
}

export function pickNextVideoDeviceId(
  devices: ReadonlyArray<{ deviceId: string }>,
  currentDeviceId: string | null,
): string | null {
  const valid = devices.filter((d) => Boolean(d.deviceId));
  if (valid.length < 2) return null;
  if (!currentDeviceId) return valid[1].deviceId;
  const idx = valid.findIndex((d) => d.deviceId === currentDeviceId);
  if (idx === -1) return valid[0].deviceId;
  return valid[(idx + 1) % valid.length].deviceId;
}
