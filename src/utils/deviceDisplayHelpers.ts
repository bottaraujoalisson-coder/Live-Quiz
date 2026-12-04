export type BroadcastPreviewFormatMode = 'device' | '9:16' | '16:9';

export interface DeviceDisplayMetrics {
  viewportWidth: number;
  viewportHeight: number;
  screenWidth: number;
  screenHeight: number;
  devicePixelRatio: number;
  orientation: 'portrait' | 'landscape';
}

export interface PreviewTargetResolution {
  mode: BroadcastPreviewFormatMode;
  widthPx: number;
  heightPx: number;
  referenceCssWidth: number;
  aspect: '9:16' | '16:9';
  orientation: 'portrait' | 'landscape';
  exactAspectRatio: number;
  label: string;
}

function sanitizePositiveDim(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.max(240, Math.min(4096, Math.round(value)));
}

export function normalizeDeviceDisplayMetrics(input?: {
  innerWidth?: unknown;
  innerHeight?: unknown;
  screenWidth?: unknown;
  screenHeight?: unknown;
  devicePixelRatio?: unknown;
}): DeviceDisplayMetrics {
  const viewportWidth = sanitizePositiveDim(input?.innerWidth, 390);
  const viewportHeight = sanitizePositiveDim(input?.innerHeight, 844);
  const screenWidth = sanitizePositiveDim(input?.screenWidth, viewportWidth);
  const screenHeight = sanitizePositiveDim(input?.screenHeight, viewportHeight);
  const dpr =
    typeof input?.devicePixelRatio === 'number' &&
    Number.isFinite(input.devicePixelRatio) &&
    input.devicePixelRatio > 0
      ? Math.round(input.devicePixelRatio * 100) / 100
      : 1;

  return {
    viewportWidth,
    viewportHeight,
    screenWidth,
    screenHeight,
    devicePixelRatio: dpr,
    orientation: viewportHeight >= viewportWidth ? 'portrait' : 'landscape',
  };
}

export function detectBrowserDeviceMetrics(): DeviceDisplayMetrics {
  if (typeof window === 'undefined') {
    return normalizeDeviceDisplayMetrics();
  }
  return normalizeDeviceDisplayMetrics({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screenWidth: window.screen?.width,
    screenHeight: window.screen?.height,
    devicePixelRatio: window.devicePixelRatio,
  });
}

export function resolvePreviewTargetResolution(
  mode: BroadcastPreviewFormatMode,
  device: DeviceDisplayMetrics,
): PreviewTargetResolution {
  if (mode === '9:16') {
    return {
      mode: '9:16',
      widthPx: 1080,
      heightPx: 1920,
      referenceCssWidth: 420,
      aspect: '9:16',
      orientation: 'portrait',
      exactAspectRatio: 9 / 16,
      label: '1080×1920 (9:16)',
    };
  }

  if (mode === '16:9') {
    return {
      mode: '16:9',
      widthPx: 1920,
      heightPx: 1080,
      referenceCssWidth: 960,
      aspect: '16:9',
      orientation: 'landscape',
      exactAspectRatio: 16 / 9,
      label: '1920×1080 (16:9)',
    };
  }

  const widthPx = device.viewportWidth;
  const heightPx = device.viewportHeight;
  const isPortrait = heightPx >= widthPx;
  const exactAspectRatio = Math.max(0.35, Math.min(2.6, widthPx / Math.max(1, heightPx)));

  return {
    mode: 'device',
    widthPx,
    heightPx,
    referenceCssWidth: Math.max(320, widthPx),
    aspect: isPortrait ? '9:16' : '16:9',
    orientation: isPortrait ? 'portrait' : 'landscape',
    exactAspectRatio,
    label: `${widthPx}×${heightPx} (Aparelho)`,
  };
}

export function resolveStageFrameBox(
  availableWidth: number,
  maxHeight: number,
  exactAspectRatio: number,
): { widthPx: number; heightPx: number } {
  const safeW = Math.max(220, Number.isFinite(availableWidth) ? availableWidth : 320);
  const safeMaxH = Math.max(240, Number.isFinite(maxHeight) ? maxHeight : 540);
  const ratio = Math.max(0.35, Math.min(2.6, Number.isFinite(exactAspectRatio) ? exactAspectRatio : 9 / 16));

  let widthPx = safeW;
  let heightPx = widthPx / ratio;
  if (heightPx > safeMaxH) {
    heightPx = safeMaxH;
    widthPx = heightPx * ratio;
  }

  return {
    widthPx: Math.max(180, Math.round(widthPx)),
    heightPx: Math.max(180, Math.round(heightPx)),
  };
}
