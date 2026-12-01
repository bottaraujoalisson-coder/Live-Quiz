export type CameraFacingMode = 'user' | 'environment';
export type CameraSplitPreset = 'compact' | 'standard' | 'balanced';

export interface CameraSplitPercentages {
  topPct: number;
  bottomPct: number;
}

export const CAMERA_SPLIT_LABELS: Record<CameraSplitPreset, string> = {
  compact: 'Jogo Maior (32% / 68%)',
  standard: 'Padrão Live (38% / 62%)',
  balanced: 'Meio a Meio (48% / 52%)',
};

export function getCameraSplitPercentages(
  preset: CameraSplitPreset,
  context: 'tower' | 'quiz',
): CameraSplitPercentages {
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
