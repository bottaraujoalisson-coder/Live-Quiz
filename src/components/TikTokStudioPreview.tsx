import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  BellOff,
  CheckCircle2,
  Cloud,
  Crosshair,
  Laptop,
  Loader2,
  Monitor,
  Move,
  Pause,
  QrCode,
  Ruler,
  Save,
  Smartphone,
  Sparkles,
  Target,
} from 'lucide-react';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type {
  AccountStudioSceneGame,
  LiveControlButtonsSettings,
} from '../types/account';
import type { LivePixUserSettings, LivePixWidgetKind } from '../types/livepix';
import type { LiveConnectionStatus } from '../types/tiktok';
import type { BroadcastFormatAspect, CameraPosition } from '../utils/cameraHelpers';
import {
  detectBrowserDeviceMetrics,
  resolvePreviewTargetResolution,
  resolveStageFrameBox,
  type BroadcastPreviewFormatMode,
  type DeviceDisplayMetrics,
} from '../utils/deviceDisplayHelpers';
import {
  LIVEPIX_MAX_WIDGET_HEIGHT,
  LIVEPIX_MAX_WIDGET_WIDTH,
  LIVEPIX_MIN_WIDGET_HEIGHT,
  LIVEPIX_MIN_WIDGET_WIDTH,
  formatLivePixDisplayAddress,
  getLivePixAlertPositionClass,
  resolveLivePixEmbedIframeSrc,
  resolveLivePixGoalOverlayBox,
  resolveLivePixIframeTransform,
  resolveLivePixOverlayBox,
  resolveLivePixQrOverlayBox,
  resolvePreviewScaledDimensions,
  sanitizeLivePixWidgetUrl,
  stripLivePixCurrencySymbols,
  type LivePixOverlayBox,
} from '../utils/livepixHelpers';
import {
  ALL_RESIZE_HANDLES,
  computeAlignmentGuides,
  computeResizedPixelBox,
  convertLeftTopPctToAnchorPct,
  resolveAnchorLeftTopPx,
  type AlignmentGuideLine,
  type ResizeHandleDirection,
  type StageRectPct,
  type StudioElementId,
} from '../utils/studioEditorHelpers';

type PreviewSceneGame = AccountStudioSceneGame;

interface TikTokStudioPreviewProps {
  camera?: LiveCameraController;
  livepix: LivePixUserSettings;
  liveControlButtons: LiveControlButtonsSettings;
  broadcastFormat: BroadcastFormatAspect;
  previewFormatMode: BroadcastPreviewFormatMode;
  selectedElement: StudioElementId | null;
  username: string;
  liveStatus: LiveConnectionStatus;
  sceneGame?: PreviewSceneGame;
  onSceneGameChange?: (scene: PreviewSceneGame) => void;
  showGuides?: boolean;
  onShowGuidesChange?: (show: boolean) => void;
  onBroadcastFormatChange: (format: BroadcastFormatAspect) => void;
  onPreviewFormatModeChange: (mode: BroadcastPreviewFormatMode) => void;
  onSelectElement: (element: StudioElementId | null) => void;
  onLivePixChange: (patch: Partial<LivePixUserSettings>) => void;
  onCameraPositionChange?: (position: CameraPosition) => void;
  onSaveVisualLayout?: () => Promise<boolean> | void;
  savingVisualLayout?: boolean;
  visualSavedNotice?: string | null;
}



const HANDLE_STYLES: Record<ResizeHandleDirection, string> = {
  nw: '-top-1.5 -left-1.5 w-3.5 h-3.5 cursor-nwse-resize rounded-sm',
  n: '-top-1.5 left-1/2 -translate-x-1/2 w-6 h-2.5 cursor-ns-resize rounded-full',
  ne: '-top-1.5 -right-1.5 w-3.5 h-3.5 cursor-nesw-resize rounded-sm',
  e: 'top-1/2 -translate-y-1/2 -right-1.5 w-2.5 h-6 cursor-ew-resize rounded-full',
  se: '-bottom-1.5 -right-1.5 w-3.5 h-3.5 cursor-nwse-resize rounded-sm',
  s: '-bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-2.5 cursor-ns-resize rounded-full',
  sw: '-bottom-1.5 -left-1.5 w-3.5 h-3.5 cursor-nesw-resize rounded-sm',
  w: 'top-1/2 -translate-y-1/2 -left-1.5 w-2.5 h-6 cursor-ew-resize rounded-full',
};

const HANDLE_LABELS: Record<ResizeHandleDirection, string> = {
  nw: 'canto superior esquerdo',
  n: 'borda superior',
  ne: 'canto superior direito',
  e: 'borda direita',
  se: 'canto inferior direito',
  s: 'borda inferior',
  sw: 'canto inferior esquerdo',
  w: 'borda esquerda',
};

type ActiveInteraction =
  | {
      kind: 'livepix-move';
      widgetKind: LivePixWidgetKind;
      pointerId: number;
      startX: number;
      startY: number;
      startLeftPx: number;
      startTopPx: number;
      boxWidthPx: number;
      boxHeightPx: number;
      stageWidthPx: number;
      stageHeightPx: number;
    }
  | {
      kind: 'livepix-resize';
      widgetKind: LivePixWidgetKind;
      handle: ResizeHandleDirection;
      pointerId: number;
      startX: number;
      startY: number;
      startWidthPx: number;
      startHeightPx: number;
      startLeftPx: number;
      startTopPx: number;
      stageWidthPx: number;
      stageHeightPx: number;
      scale: number;
      startPosYPct: number | null;
    };

export function TikTokStudioPreview({
  livepix,
  liveControlButtons,
  broadcastFormat,
  previewFormatMode,
  selectedElement,
  sceneGame: controlledSceneGame,
  onSceneGameChange,
  showGuides: controlledShowGuides,
  onShowGuidesChange,
  onBroadcastFormatChange,
  onPreviewFormatModeChange,
  onSelectElement,
  onLivePixChange,
  onSaveVisualLayout,
  savingVisualLayout = false,
  visualSavedNotice = null,
}: TikTokStudioPreviewProps) {
  const [localSceneGame, setLocalSceneGame] = useState<PreviewSceneGame>(
    () => controlledSceneGame ?? 'spiral',
  );
  const [deviceMetrics, setDeviceMetrics] = useState<DeviceDisplayMetrics>(() =>
    detectBrowserDeviceMetrics(),
  );
  const [activeInteractionLabel, setActiveInteractionLabel] = useState<string | null>(null);
  const [localShowGuides, setLocalShowGuides] = useState<boolean>(
    () => controlledShowGuides ?? true,
  );
  const [activeGuides, setActiveGuides] = useState<AlignmentGuideLine[]>([]);

  const sceneGame = controlledSceneGame ?? localSceneGame;
  const showGuides = controlledShowGuides ?? localShowGuides;

  const handleSceneChange = (nextScene: PreviewSceneGame) => {
    setLocalSceneGame(nextScene);
    onSceneGameChange?.(nextScene);
  };

  const handleToggleGuides = () => {
    const next = !showGuides;
    setLocalShowGuides(next);
    onShowGuidesChange?.(next);
  };

  const stageHostRef = useRef<HTMLDivElement | null>(null);
  const fullStageRef = useRef<HTMLDivElement | null>(null);
  const interactionRef = useRef<ActiveInteraction | null>(null);

  const [hostAvailableWidth, setHostAvailableWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.max(180, Math.min(window.innerWidth - 48, 640)) : 320,
  );
  const [fullStageSize, setFullStageSize] = useState<{ width: number; height: number }>({
    width: 280,
    height: 498,
  });

  // Automatically detect & track device viewport/screen dimensions
  useEffect(() => {
    const updateDevice = () => {
      const next = detectBrowserDeviceMetrics();
      setDeviceMetrics((prev) =>
        prev.viewportWidth === next.viewportWidth &&
        prev.viewportHeight === next.viewportHeight &&
        prev.screenWidth === next.screenWidth &&
        prev.screenHeight === next.screenHeight
          ? prev
          : next,
      );
    };
    updateDevice();
    window.addEventListener('resize', updateDevice);
    window.addEventListener('orientationchange', updateDevice);
    return () => {
      window.removeEventListener('resize', updateDevice);
      window.removeEventListener('orientationchange', updateDevice);
    };
  }, []);

  // Measure available container width for responsive stage fitting
  useEffect(() => {
    const el = stageHostRef.current;
    if (!el) return;
    const measureHost = () => {
      const w = Math.round(el.clientWidth - 24);
      if (w >= 180) {
        setHostAvailableWidth((prev) => (Math.abs(prev - w) <= 2 ? prev : w));
      }
    };
    measureHost();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measureHost);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measureHost);
    return () => window.removeEventListener('resize', measureHost);
  }, []);

  // Measure the complete broadcast stage frame (including split camera panes) for 1:1 coordinate math
  useEffect(() => {
    const el = fullStageRef.current;
    if (!el) return;

    const measure = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      if (nextW < 40 || nextH < 40) return;
      setFullStageSize((prev) =>
        Math.abs(prev.width - nextW) <= 2 && Math.abs(prev.height - nextH) <= 2
          ? prev
          : { width: nextW, height: nextH },
      );
    };

    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [
    broadcastFormat,
    previewFormatMode,
    deviceMetrics.viewportWidth,
    deviceMetrics.viewportHeight,
    hostAvailableWidth,
  ]);

  const effectiveMode: BroadcastPreviewFormatMode =
    sceneGame === 'quiz' ? '9:16' : previewFormatMode;
  const resolvedTarget = resolvePreviewTargetResolution(effectiveMode, deviceMetrics);
  const isPortrait = resolvedTarget.orientation === 'portrait';

  // Responsive stage frame sized cleanly for both mobile and desktop viewports
  const dynamicMobileCapHeight = Math.round((deviceMetrics.viewportHeight || 720) * 0.56);
  const maxStageHeight = isPortrait
    ? Math.min(520, dynamicMobileCapHeight)
    : Math.min(410, dynamicMobileCapHeight);
  const maxStageWidth = isPortrait
    ? Math.min(hostAvailableWidth - 8, 340)
    : Math.min(hostAvailableWidth - 8, 700);
  const stageFrame = resolveStageFrameBox(
    maxStageWidth,
    maxStageHeight,
    resolvedTarget.exactAspectRatio,
  );

  const refStageHeight = Math.round(
    resolvedTarget.referenceCssWidth / resolvedTarget.exactAspectRatio,
  );
  const boxOptions = {
    screenAspect: resolvedTarget.aspect,
    compact: isPortrait,
  };

  const box = resolveLivePixOverlayBox(
    livepix,
    resolvedTarget.referenceCssWidth,
    refStageHeight,
    boxOptions,
  );
  const goalBox = resolveLivePixGoalOverlayBox(
    livepix,
    resolvedTarget.referenceCssWidth,
    refStageHeight,
    boxOptions,
  );
  const qrBox = resolveLivePixQrOverlayBox(
    livepix,
    resolvedTarget.referenceCssWidth,
    refStageHeight,
    boxOptions,
  );

  const activeStageWidthPx = fullStageSize.width > 40 ? fullStageSize.width : stageFrame.widthPx;
  const activeStageHeightPx = fullStageSize.height > 40 ? fullStageSize.height : stageFrame.heightPx;

  const scaled = resolvePreviewScaledDimensions(
    box.widthPx,
    box.heightPx,
    activeStageWidthPx,
    resolvedTarget.aspect,
    resolvedTarget.referenceCssWidth,
  );
  const goalScaled = resolvePreviewScaledDimensions(
    goalBox.widthPx,
    goalBox.heightPx,
    activeStageWidthPx,
    resolvedTarget.aspect,
    resolvedTarget.referenceCssWidth,
  );
  const qrScaled = resolvePreviewScaledDimensions(
    qrBox.widthPx,
    qrBox.heightPx,
    activeStageWidthPx,
    resolvedTarget.aspect,
    resolvedTarget.referenceCssWidth,
  );

  const safeWidgetUrl = livepix.enabled ? sanitizeLivePixWidgetUrl(livepix.widgetUrl) : null;
  const safeGoalWidgetUrl = livepix.goalEnabled
    ? sanitizeLivePixWidgetUrl(livepix.goalWidgetUrl)
    : null;
  const safeQrWidgetUrl = livepix.qrEnabled
    ? sanitizeLivePixWidgetUrl(livepix.qrWidgetUrl)
    : null;
  const hideCurrency = Boolean(livepix.hideCurrencySymbol);
  const publicAddress = formatLivePixDisplayAddress(livepix.publicUrl, {
    hideCurrencySymbol: hideCurrency,
  });
  const showPublicAddressBar = livepix.showPublicAddress !== false;
  const hasAnyControlButton =
    liveControlButtons.pauseResume.enabled || liveControlButtons.skipAlert.enabled;

  // Helper: peer element rectangles across the entire broadcast frame
  const resolvePeerRectForGuides = (
    exclude: 'livepix' | 'livepix-goal' | 'livepix-qr' | 'camera',
  ): StageRectPct[] => {
    const peers: StageRectPct[] = [];
    if (
      exclude !== 'livepix' &&
      livepix.enabled &&
      activeStageWidthPx > 0 &&
      activeStageHeightPx > 0
    ) {
      const anchor = resolveAnchorLeftTopPx(
        scaled.widthPx,
        scaled.heightPx,
        activeStageWidthPx,
        activeStageHeightPx,
        box.posXPct,
        box.posYPct,
        box.alertPosition,
      );
      peers.push({
        leftPct: (anchor.leftPx / activeStageWidthPx) * 100,
        topPct: (anchor.topPx / activeStageHeightPx) * 100,
        widthPct: (scaled.widthPx / activeStageWidthPx) * 100,
        heightPct: (scaled.heightPx / activeStageHeightPx) * 100,
      });
    }
    if (
      exclude !== 'livepix-goal' &&
      livepix.goalEnabled &&
      activeStageWidthPx > 0 &&
      activeStageHeightPx > 0
    ) {
      const anchor = resolveAnchorLeftTopPx(
        goalScaled.widthPx,
        goalScaled.heightPx,
        activeStageWidthPx,
        activeStageHeightPx,
        goalBox.posXPct,
        goalBox.posYPct,
        goalBox.alertPosition,
      );
      peers.push({
        leftPct: (anchor.leftPx / activeStageWidthPx) * 100,
        topPct: (anchor.topPx / activeStageHeightPx) * 100,
        widthPct: (goalScaled.widthPx / activeStageWidthPx) * 100,
        heightPct: (goalScaled.heightPx / activeStageHeightPx) * 100,
      });
    }
    if (
      exclude !== 'livepix-qr' &&
      livepix.qrEnabled &&
      activeStageWidthPx > 0 &&
      activeStageHeightPx > 0
    ) {
      const anchor = resolveAnchorLeftTopPx(
        qrScaled.widthPx,
        qrScaled.heightPx,
        activeStageWidthPx,
        activeStageHeightPx,
        qrBox.posXPct,
        qrBox.posYPct,
        qrBox.alertPosition,
      );
      peers.push({
        leftPct: (anchor.leftPx / activeStageWidthPx) * 100,
        topPct: (anchor.topPx / activeStageHeightPx) * 100,
        widthPct: (qrScaled.widthPx / activeStageWidthPx) * 100,
        heightPct: (qrScaled.heightPx / activeStageHeightPx) * 100,
      });
    }
    return peers;
  };

  // Global window pointer move/up handler during drag or resize
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const current = interactionRef.current;
      if (!current || current.pointerId !== e.pointerId) return;

      if (current.kind === 'livepix-move') {
        const isGoal = current.widgetKind === 'goal';
        const isQr = current.widgetKind === 'qr';
        const peerExclude = isQr ? 'livepix-qr' : isGoal ? 'livepix-goal' : 'livepix';
        const labelPrefix = isQr ? 'LivePix QR Code' : isGoal ? 'LivePix Meta' : 'LivePix Alerta';
        const dx = e.clientX - current.startX;
        const dy = e.clientY - current.startY;
        const rawLeftPx = Math.max(
          0,
          Math.min(
            Math.max(0, current.stageWidthPx - current.boxWidthPx),
            current.startLeftPx + dx,
          ),
        );
        const rawTopPx = Math.max(
          0,
          Math.min(
            Math.max(0, current.stageHeightPx - current.boxHeightPx),
            current.startTopPx + dy,
          ),
        );
        const wPct = (current.boxWidthPx / Math.max(1, current.stageWidthPx)) * 100;
        const hPct = (current.boxHeightPx / Math.max(1, current.stageHeightPx)) * 100;
        const rawLeftPct = (rawLeftPx / Math.max(1, current.stageWidthPx)) * 100;
        const rawTopPct = (rawTopPx / Math.max(1, current.stageHeightPx)) * 100;

        const align = showGuides
          ? computeAlignmentGuides({
              rect: { leftPct: rawLeftPct, topPct: rawTopPct, widthPct: wPct, heightPct: hPct },
              peers: resolvePeerRectForGuides(peerExclude),
              enableMagneticSnap: true,
            })
          : { snappedLeftPct: rawLeftPct, snappedTopPct: rawTopPct, activeGuides: [] };

        const { posXPct, posYPct } = convertLeftTopPctToAnchorPct(
          align.snappedLeftPct,
          align.snappedTopPct,
          wPct,
          hPct,
        );

        setActiveGuides(align.activeGuides);
        setActiveInteractionLabel(
          `Posição ${labelPrefix}: X ${Math.round(posXPct)}% · Y ${Math.round(posYPct)}%${
            align.activeGuides.length > 0
              ? ` · ${align.activeGuides.map((g) => g.label).join(' + ')}`
              : ''
          }`,
        );
        if (isQr) {
          onLivePixChange({ qrPosXPct: posXPct, qrPosYPct: posYPct });
        } else if (isGoal) {
          onLivePixChange({ goalPosXPct: posXPct, goalPosYPct: posYPct });
        } else {
          onLivePixChange({ posXPct, posYPct });
        }
        return;
      }

      if (current.kind === 'livepix-resize') {
        const isGoal = current.widgetKind === 'goal';
        const isQr = current.widgetKind === 'qr';
        const peerExclude = isQr ? 'livepix-qr' : isGoal ? 'livepix-goal' : 'livepix';
        const labelPrefix = isQr ? 'LivePix QR Code' : isGoal ? 'LivePix Meta' : 'LivePix Alerta';
        const activeAlertPosition = isQr
          ? qrBox.alertPosition
          : isGoal
            ? goalBox.alertPosition
            : box.alertPosition;
        const dxTarget = (e.clientX - current.startX) / current.scale;
        const dyTarget = (e.clientY - current.startY) / current.scale;
        const targetStageW = current.stageWidthPx / current.scale;
        const targetStageH = current.stageHeightPx / current.scale;
        const result = computeResizedPixelBox({
          handle: current.handle,
          startWidthPx: current.startWidthPx,
          startHeightPx: current.startHeightPx,
          startLeftPx: current.startLeftPx / current.scale,
          startTopPx: current.startTopPx / current.scale,
          deltaXPx: dxTarget,
          deltaYPx: dyTarget,
          minWidthPx: LIVEPIX_MIN_WIDGET_WIDTH,
          maxWidthPx: LIVEPIX_MAX_WIDGET_WIDTH,
          minHeightPx: LIVEPIX_MIN_WIDGET_HEIGHT,
          maxHeightPx: LIVEPIX_MAX_WIDGET_HEIGHT,
          stageWidthPx: targetStageW,
          stageHeightPx: targetStageH,
          preserveVerticalAxis: !current.handle.includes('n') && !current.handle.includes('s'),
          startPosYPct: current.startPosYPct,
        });

        if (showGuides) {
          const previewAnchor = resolveAnchorLeftTopPx(
            result.widthPx * current.scale,
            result.heightPx * current.scale,
            current.stageWidthPx,
            current.stageHeightPx,
            result.posXPct,
            result.posYPct,
            activeAlertPosition,
          );
          const resizeAlign = computeAlignmentGuides({
            rect: {
              leftPct: (previewAnchor.leftPx / Math.max(1, current.stageWidthPx)) * 100,
              topPct: (previewAnchor.topPx / Math.max(1, current.stageHeightPx)) * 100,
              widthPct:
                ((result.widthPx * current.scale) / Math.max(1, current.stageWidthPx)) * 100,
              heightPct:
                ((result.heightPx * current.scale) / Math.max(1, current.stageHeightPx)) * 100,
            },
            peers: resolvePeerRectForGuides(peerExclude),
            snapThresholdPct: 1.5,
            enableMagneticSnap: false,
          });
          setActiveGuides(resizeAlign.activeGuides);
        } else {
          setActiveGuides([]);
        }

        setActiveInteractionLabel(`${labelPrefix}: ${result.widthPx} × ${result.heightPx} px`);
        if (isQr) {
          onLivePixChange({
            qrSizeMode: 'custom',
            qrWidthPx: result.widthPx,
            qrHeightPx: result.heightPx,
            qrPosXPct: result.posXPct,
            qrPosYPct: result.posYPct,
          });
        } else if (isGoal) {
          onLivePixChange({
            goalSizeMode: 'custom',
            goalWidthPx: result.widthPx,
            goalHeightPx: result.heightPx,
            goalPosXPct: result.posXPct,
            goalPosYPct: result.posYPct,
          });
        } else {
          onLivePixChange({
            sizeMode: 'custom',
            widgetWidthPx: result.widthPx,
            widgetHeightPx: result.heightPx,
            posXPct: result.posXPct,
            posYPct: result.posYPct,
          });
        }
        return;
      }
    };

    const endInteraction = (e: PointerEvent) => {
      if (!interactionRef.current || interactionRef.current.pointerId !== e.pointerId) return;
      interactionRef.current = null;
      setActiveInteractionLabel(null);
      setActiveGuides([]);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', endInteraction);
    window.addEventListener('pointercancel', endInteraction);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endInteraction);
      window.removeEventListener('pointercancel', endInteraction);
    };
  }, [
    onLivePixChange,
    showGuides,
    box.alertPosition,
    box.posXPct,
    box.posYPct,
    scaled.widthPx,
    scaled.heightPx,
    goalBox.alertPosition,
    goalBox.posXPct,
    goalBox.posYPct,
    goalScaled.widthPx,
    goalScaled.heightPx,
    qrBox.alertPosition,
    qrBox.posXPct,
    qrBox.posYPct,
    qrScaled.widthPx,
    qrScaled.heightPx,
    activeStageWidthPx,
    activeStageHeightPx,
    livepix.enabled,
    livepix.goalEnabled,
    livepix.qrEnabled,
  ]);

  const startLivePixMove = (
    widgetKind: LivePixWidgetKind,
    e: ReactPointerEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in synthetic events
    }
    const isGoal = widgetKind === 'goal';
    const isQr = widgetKind === 'qr';
    onSelectElement(isQr ? 'livepix-qr' : isGoal ? 'livepix-goal' : 'livepix');
    const host = fullStageRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const targetBox = isQr ? qrBox : isGoal ? goalBox : box;
    const targetScaled = isQr ? qrScaled : isGoal ? goalScaled : scaled;
    const anchor = resolveAnchorLeftTopPx(
      targetScaled.widthPx,
      targetScaled.heightPx,
      rect.width,
      rect.height,
      targetBox.posXPct,
      targetBox.posYPct,
      targetBox.alertPosition,
    );
    interactionRef.current = {
      kind: 'livepix-move',
      widgetKind,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startLeftPx: anchor.leftPx,
      startTopPx: anchor.topPx,
      boxWidthPx: targetScaled.widthPx,
      boxHeightPx: targetScaled.heightPx,
      stageWidthPx: rect.width,
      stageHeightPx: rect.height,
    };
  };

  const startLivePixResize = (
    widgetKind: LivePixWidgetKind,
    handle: ResizeHandleDirection,
    e: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable in synthetic events
    }
    const isGoal = widgetKind === 'goal';
    const isQr = widgetKind === 'qr';
    onSelectElement(isQr ? 'livepix-qr' : isGoal ? 'livepix-goal' : 'livepix');
    const host = fullStageRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const targetBox = isQr ? qrBox : isGoal ? goalBox : box;
    const targetScaled = isQr ? qrScaled : isGoal ? goalScaled : scaled;
    const anchor = resolveAnchorLeftTopPx(
      targetScaled.widthPx,
      targetScaled.heightPx,
      rect.width,
      rect.height,
      targetBox.posXPct,
      targetBox.posYPct,
      targetBox.alertPosition,
    );
    interactionRef.current = {
      kind: 'livepix-resize',
      widgetKind,
      handle,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startWidthPx: targetBox.widthPx,
      startHeightPx: targetBox.heightPx,
      startLeftPx: anchor.leftPx,
      startTopPx: anchor.topPx,
      stageWidthPx: rect.width,
      stageHeightPx: rect.height,
      scale: targetScaled.scale,
      startPosYPct: targetBox.posYPct,
    };
  };

  const renderLivePixPreviewBox = (
    widgetKind: LivePixWidgetKind,
    targetBox: LivePixOverlayBox,
    targetScaled: { widthPx: number; heightPx: number; scale: number },
    safeUrl: string | null,
  ) => {
    const isGoal = widgetKind === 'goal';
    const isQr = widgetKind === 'qr';
    const elementId: StudioElementId = isQr ? 'livepix-qr' : isGoal ? 'livepix-goal' : 'livepix';
    const isSelected = selectedElement === elementId;
    const cardTestId = isQr
      ? 'studio-preview-livepix-qr-card'
      : isGoal
        ? 'studio-preview-livepix-goal-card'
        : 'studio-preview-livepix-card';
    const handleTestIdPrefix = isQr
      ? 'livepix-qr-resize-handle'
      : isGoal
        ? 'livepix-goal-resize-handle'
        : 'livepix-resize-handle';
    const labelText = isQr ? 'LivePix QR Code' : isGoal ? 'LivePix Meta' : 'LivePix Alerta';

    const hasFreeY = targetBox.posYPct !== null;
    const cardOuterStyle: CSSProperties = hasFreeY
      ? {
          left: `${targetBox.posXPct}%`,
          top: `${targetBox.posYPct}%`,
          transform: `translate(-${targetBox.posXPct}%, -${targetBox.posYPct}%)`,
        }
      : targetBox.posXPct === 50
        ? {}
        : {
            left: `${targetBox.posXPct}%`,
            transform:
              targetBox.alertPosition === 'center'
                ? `translate(-${targetBox.posXPct}%, -50%)`
                : `translateX(-${targetBox.posXPct}%)`,
          };

    const cardPositionClass = hasFreeY
      ? ''
      : getLivePixAlertPositionClass(targetBox.alertPosition);

    const borderAppearance = isQr
      ? isSelected
        ? 'border-sky-400 bg-sky-950/35 ring-2 ring-sky-400/45 shadow-[0_0_24px_rgba(56,189,248,0.4)]'
        : 'border-sky-400/75 bg-sky-950/25 hover:border-sky-300 shadow-[0_0_16px_rgba(56,189,248,0.22)]'
      : isGoal
        ? isSelected
          ? 'border-violet-400 bg-violet-950/35 ring-2 ring-violet-400/45 shadow-[0_0_24px_rgba(167,139,250,0.4)]'
          : 'border-violet-400/75 bg-violet-950/25 hover:border-violet-300 shadow-[0_0_16px_rgba(167,139,250,0.22)]'
        : isSelected
          ? 'border-emerald-400 bg-emerald-950/35 ring-2 ring-emerald-400/45 shadow-[0_0_24px_rgba(16,185,129,0.4)]'
          : 'border-emerald-400/75 bg-emerald-950/25 hover:border-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.22)]';

    const handleBorderClass = isQr
      ? 'border-sky-500'
      : isGoal
        ? 'border-violet-500'
        : 'border-emerald-500';
    const badgeAccentClass = isQr
      ? 'border-sky-400/50 text-sky-200'
      : isGoal
        ? 'border-violet-400/50 text-violet-200'
        : 'border-emerald-400/50 text-emerald-300';
    const titleAccentClass = isQr
      ? 'text-sky-300'
      : isGoal
        ? 'text-violet-300'
        : 'text-emerald-300';

    const iframeTransform = resolveLivePixIframeTransform(
      targetScaled.widthPx,
      targetScaled.heightPx,
    );
    const isCompactBox = targetScaled.heightPx < 48 || targetScaled.widthPx < 130;
    const showBadgeBelow = targetBox.posYPct !== null && targetBox.posYPct < 8;

    const previewIframeSrc = resolveLivePixEmbedIframeSrc(safeUrl, hideCurrency);
    const sampleRawAmount = isQr ? 'QR Code' : isGoal ? 'R$ 250 / R$ 1.000' : 'R$ 25,00';
    const sampleDisplayAmount = isQr
      ? sampleRawAmount
      : stripLivePixCurrencySymbols(sampleRawAmount, hideCurrency);
    const sampleTestId = isQr
      ? 'studio-preview-livepix-qr-sample-value'
      : isGoal
        ? 'studio-preview-livepix-goal-sample-value'
        : 'studio-preview-livepix-sample-value';

    return (
      <div
        key={widgetKind}
        data-testid={cardTestId}
        data-livepix-kind={widgetKind}
        data-livepix-enabled="true"
        data-hide-currency={hideCurrency ? 'true' : 'false'}
        data-selected={isSelected ? 'true' : 'false'}
        data-pos-x={targetBox.posXPct}
        data-pos-y={
          targetBox.posYPct === null ? targetBox.alertPosition : String(targetBox.posYPct)
        }
        onPointerDown={(e) => startLivePixMove(widgetKind, e)}
        onClick={(e) => {
          e.stopPropagation();
          onSelectElement(elementId);
        }}
        style={{
          ...cardOuterStyle,
          touchAction: 'none',
        }}
        title={`Arraste para mover ${labelText} ou puxe as bordas para redimensionar`}
        className={`absolute ${
          isSelected ? 'z-[46] cursor-grab active:cursor-grabbing' : 'z-[35] cursor-pointer'
        } ${hasFreeY || targetBox.posXPct !== 50 ? '' : 'inset-x-1 flex justify-center'} ${cardPositionClass}`}
      >
        <div
          style={{
            width: `${targetScaled.widthPx}px`,
            maxWidth: '100%',
            height: `${targetScaled.heightPx}px`,
          }}
          className={`relative rounded-xl border-2 flex flex-col items-center justify-center transition-shadow ${borderAppearance}`}
        >
          <div className="relative w-full h-full overflow-hidden rounded-[inherit]">
            {previewIframeSrc && (
              <iframe
                key={`${widgetKind}:${previewIframeSrc}`}
                src={previewIframeSrc}
                title={`Prévia do ${labelText}`}
                referrerPolicy="no-referrer"
                sandbox="allow-scripts allow-same-origin"
                style={
                  iframeTransform.scale < 0.999
                    ? {
                        width: `${iframeTransform.iframeWidthPx}px`,
                        height: `${iframeTransform.iframeHeightPx}px`,
                        transform: `scale(${iframeTransform.scale})`,
                        transformOrigin: 'top left',
                      }
                    : {
                        width: '100%',
                        height: '100%',
                      }
                }
                className="block border-0 pointer-events-none opacity-100"
              />
            )}
            {!previewIframeSrc && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-1">
                {isCompactBox ? (
                  <span
                    data-testid={sampleTestId}
                    className={`px-1.5 py-0.5 rounded bg-slate-950/85 border border-white/15 text-[8px] font-mono font-bold whitespace-nowrap leading-none ${titleAccentClass}`}
                  >
                    {isQr ? 'QR Code' : `${labelText} · ${sampleDisplayAmount}`}
                  </span>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-lg bg-slate-950/85 border border-white/15 text-center max-w-[96%]">
                    <div
                      className={`inline-flex items-center gap-1 text-[9px] font-black truncate ${titleAccentClass}`}
                    >
                      {isQr ? (
                        <QrCode className="w-3 h-3 shrink-0" aria-hidden="true" />
                      ) : isGoal ? (
                        <Target className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Move className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{labelText}</span>
                      {!isQr && hideCurrency && (
                        <span className="px-1 py-px rounded bg-amber-500/20 border border-amber-400/40 text-[7px] font-bold text-amber-200">
                          R$ oculto
                        </span>
                      )}
                    </div>
                    <span
                      data-testid={sampleTestId}
                      className="text-[9px] font-mono font-black text-white tabular-nums truncate"
                    >
                      {sampleDisplayAmount}
                    </span>
                    <span className="text-[7.5px] font-mono font-semibold text-slate-400 tabular-nums truncate">
                      {targetBox.widthPx} × {targetBox.heightPx} px
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {safeUrl && isSelected && (
            <div
              className={`pointer-events-none absolute left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950/90 border text-[8.5px] font-mono font-bold whitespace-nowrap shadow ${badgeAccentClass} ${
                showBadgeBelow ? '-bottom-5' : '-top-5'
              }`}
            >
              <Move className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
              <span>
                {labelText}: {targetBox.widthPx}×{targetBox.heightPx}px
              </span>
            </div>
          )}

          {/* 8 Direct Visual Resize Handles when selected */}
          {isSelected &&
            ALL_RESIZE_HANDLES.map((dir) => (
              <button
                key={dir}
                type="button"
                data-testid={`${handleTestIdPrefix}-${dir}`}
                aria-label={`Redimensionar ${labelText} pela ${HANDLE_LABELS[dir]}`}
                onPointerDown={(e) => startLivePixResize(widgetKind, dir, e)}
                onClick={(e) => e.stopPropagation()}
                style={{ touchAction: 'none' }}
                className={`absolute z-40 bg-white border-2 ${handleBorderClass} shadow-md hover:scale-115 transition-transform after:content-[''] after:absolute after:-inset-2.5 ${HANDLE_STYLES[dir]}`}
              />
            ))}
        </div>
      </div>
    );
  };



  return (
    <section
      data-testid="tiktok-studio-preview"
      aria-label="Pré-visualização interativa estilo TikTok Studio"
      className="rounded-2xl border border-cyan-400/25 bg-[#080D1A] p-3.5 sm:p-5 space-y-4 shadow-xl"
    >
      {/* Studio Top Bar: Detected Device + Format Switcher + Profile Sync Save */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-white/10">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-wider text-cyan-300">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Prévia da Tela</span>
            <span className="text-slate-600">·</span>
            <span
              data-testid="studio-preview-device-detected"
              className="font-mono text-[11px] font-semibold text-slate-400 normal-case tracking-normal tabular-nums"
            >
              {deviceMetrics.viewportWidth}×{deviceMetrics.viewportHeight} px
            </span>
            <span
              data-testid="studio-preview-profile-sync-badge"
              className="inline-flex items-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 normal-case tracking-normal"
            >
              <Cloud className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>Sincronizado</span>
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Arraste os widgets na tela para posicionar ou puxe as bordas para redimensionar.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full lg:w-auto shrink-0">
          {/* Format Switcher: Device Auto / 9:16 / 16:9 */}
          <div
            role="group"
            aria-label="Resolução e formato da pré-visualização"
            className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto items-center rounded-xl bg-[#050811] p-1 border border-white/15 gap-1 sm:gap-0.5"
          >
            <button
              type="button"
              data-testid="studio-preview-format-device"
              aria-pressed={previewFormatMode === 'device'}
              onClick={() => {
                onPreviewFormatModeChange('device');
                onBroadcastFormatChange(
                  deviceMetrics.orientation === 'portrait' ? '9:16' : '16:9',
                );
              }}
              className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-[44px] sm:min-h-[36px] min-w-0 px-1.5 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                previewFormatMode === 'device'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Laptop className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden truncate">Aparelho</span>
              <span className="hidden sm:inline tabular-nums whitespace-nowrap">
                Meu Aparelho ({deviceMetrics.viewportWidth}×{deviceMetrics.viewportHeight})
              </span>
            </button>
            <button
              type="button"
              data-testid="studio-preview-format-916"
              aria-pressed={previewFormatMode === '9:16'}
              onClick={() => {
                onPreviewFormatModeChange('9:16');
                onBroadcastFormatChange('9:16');
              }}
              className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-[44px] sm:min-h-[36px] min-w-0 px-1.5 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                previewFormatMode === '9:16'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate whitespace-nowrap">
                9:16<span className="hidden sm:inline"> Vertical</span>
              </span>
            </button>
            <button
              type="button"
              data-testid="studio-preview-format-169"
              aria-pressed={previewFormatMode === '16:9'}
              onClick={() => {
                onPreviewFormatModeChange('16:9');
                onBroadcastFormatChange('16:9');
              }}
              className={`inline-flex items-center justify-center gap-1 sm:gap-1.5 min-h-[44px] sm:min-h-[36px] min-w-0 px-1.5 sm:px-2.5 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer ${
                previewFormatMode === '16:9'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate whitespace-nowrap">
                16:9<span className="hidden sm:inline"> Horizontal</span>
              </span>
            </button>
          </div>

          {onSaveVisualLayout && (
            <button
              type="button"
              data-testid="studio-preview-save-visual-btn"
              disabled={savingVisualLayout}
              onClick={() => void onSaveVisualLayout()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] w-full sm:w-auto px-3.5 py-2 sm:py-1.5 rounded-xl border border-emerald-400/50 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-xs font-bold text-white shadow-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              {savingVisualLayout ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{savingVisualLayout ? 'Salvando no Perfil...' : 'Salvar Visual no Perfil'}</span>
            </button>
          )}
        </div>
      </div>

      {visualSavedNotice && (
        <div
          role="status"
          data-testid="studio-preview-saved-banner"
          className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs font-semibold text-emerald-200"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          <span>{visualSavedNotice}</span>
        </div>
      )}

      {/* Scene Selector + Active Dimensions Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Cena:
          </span>
          {(
            [
              { id: 'spiral', label: 'Torre Espiral' },
              { id: 'community', label: 'Torre da Comunidade' },
            ] as Array<{ id: PreviewSceneGame; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`studio-preview-scene-${item.id}`}
              onClick={() => handleSceneChange(item.id)}
              className={`inline-flex items-center justify-center min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 sm:py-1 rounded-lg border text-xs sm:text-[11px] font-bold transition-colors cursor-pointer ${
                sceneGame === item.id
                  ? 'bg-white/12 border-white/30 text-white'
                  : 'bg-[#050811] border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-300 tabular-nums">
          <button
            type="button"
            data-testid="studio-preview-guides-toggle"
            aria-pressed={showGuides}
            onClick={handleToggleGuides}
            className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2 py-1.5 sm:py-0.5 rounded-lg sm:rounded border font-sans text-xs sm:text-[11px] font-bold transition-colors cursor-pointer ${
              showGuides
                ? 'bg-rose-600/20 border-rose-400/55 text-rose-200'
                : 'bg-[#050811] border-white/10 text-slate-400 hover:text-white'
            }`}
            title="Mostrar ou ocultar guias de alinhamento e zona segura na pré-visualização"
          >
            <Ruler className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" aria-hidden="true" />
            <span>Guias</span>
          </button>
          <span
            data-testid="studio-preview-resolution-badge"
            className="px-2 py-0.5 rounded bg-[#050811] border border-white/10"
          >
            {resolvedTarget.label}
          </span>
          {livepix.enabled && (
            <span
              data-testid="studio-preview-livepix-dims-badge"
              className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-400/30 text-emerald-300"
            >
              Alerta: {box.widthPx}×{box.heightPx}px ({box.sizeMode === 'custom' ? 'Livre' : 'Auto'})
            </span>
          )}
          {livepix.goalEnabled && (
            <span
              data-testid="studio-preview-livepix-goal-dims-badge"
              className="px-2 py-0.5 rounded bg-violet-500/10 border border-violet-400/30 text-violet-300"
            >
              Meta: {goalBox.widthPx}×{goalBox.heightPx}px
            </span>
          )}
          {livepix.qrEnabled && (
            <span
              data-testid="studio-preview-livepix-qr-dims-badge"
              className="px-2 py-0.5 rounded bg-sky-500/10 border border-sky-400/30 text-sky-300"
            >
              QR: {qrBox.widthPx}×{qrBox.heightPx}px
            </span>
          )}
        </div>
      </div>

      {/* Interactive Direct-Manipulation Stage */}
      <div
        ref={stageHostRef}
        className="rounded-2xl border border-white/10 bg-[#04070F] p-3 sm:p-4 flex flex-col items-center gap-3 relative"
      >
        {activeInteractionLabel && (
          <div
            data-testid="studio-preview-live-drag-tooltip"
            className="pointer-events-none sticky top-2 z-50 px-3 py-1 rounded-full bg-slate-950/95 border border-emerald-400/50 text-[11px] font-mono font-bold text-emerald-300 shadow-lg tabular-nums"
          >
            {activeInteractionLabel}
          </div>
        )}

        <div
          ref={fullStageRef}
          data-testid="studio-preview-stage"
          data-format={resolvedTarget.aspect}
          data-preview-mode={effectiveMode}
          style={{
            width: `${stageFrame.widthPx}px`,
            maxWidth: '100%',
            height: `${stageFrame.heightPx}px`,
          }}
          className="relative flex flex-col overflow-hidden rounded-2xl border-2 border-slate-700/80 bg-[#090C15] shadow-2xl"
        >
          {/* Game Canvas Viewport */}
          <div
            data-testid="studio-preview-game-pane"
            onClick={() => onSelectElement(null)}
            className="relative flex-1 min-h-0 w-full overflow-hidden bg-gradient-to-b from-sky-950/90 via-[#0C1832] to-emerald-950/45 select-none"
          >
            {/* Simulated Game HUD & Footer */}
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-2">
              <div className="space-y-1.5 opacity-95">
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    <span className="px-2 py-0.5 rounded-lg bg-slate-950/80 border border-white/15 text-[8.5px] font-bold text-slate-200">
                      ← Voltar
                    </span>

                    {/* Interactive Live Control Buttons Preview */}
                    {hasAnyControlButton && (
                      <button
                        type="button"
                        data-testid="studio-preview-controls-pill"
                        data-selected={selectedElement === 'controls' ? 'true' : 'false'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectElement('controls');
                        }}
                        className={`pointer-events-auto inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg border text-[8px] font-bold transition-all cursor-pointer ${
                          selectedElement === 'controls'
                            ? 'bg-rose-600/35 border-rose-400 text-white ring-2 ring-rose-400/50'
                            : 'bg-slate-950/85 border-white/20 text-slate-200 hover:border-rose-400/60'
                        }`}
                      >
                        {liveControlButtons.pauseResume.enabled && (
                          <span className="inline-flex items-center gap-0.5">
                            <Pause className="w-2.5 h-2.5 text-amber-300" aria-hidden="true" />
                            <span>{liveControlButtons.pauseResume.label || 'Pausar'}</span>
                          </span>
                        )}
                        {liveControlButtons.skipAlert.enabled && (
                          <span className="inline-flex items-center gap-0.5">
                            <BellOff className="w-2.5 h-2.5 text-sky-300" aria-hidden="true" />
                            <span>{liveControlButtons.skipAlert.label || 'Pular Alerta'}</span>
                          </span>
                        )}
                      </button>
                    )}
                  </div>

                  <span className="px-2 py-0.5 rounded-full bg-slate-950/80 border border-amber-400/35 text-[8.5px] font-mono font-bold text-amber-300">
                    {sceneGame === 'quiz'
                      ? 'RODADA AO VIVO'
                      : sceneGame === 'community'
                        ? 'TORRE DA COMUNIDADE'
                        : sceneGame === 'ranking-arena'
                          ? 'TOP 10 · 04:12'
                          : '276 / 2.000'}
                  </span>
                </div>

                {sceneGame !== 'ranking-arena' && (
                  <div className="grid grid-cols-2 gap-1">
                    <div className="rounded-lg bg-slate-950/75 border border-amber-400/25 px-1.5 py-1 text-[8px] font-bold text-amber-300">
                      Ranking Moedas · Top 3
                    </div>
                    <div className="rounded-lg bg-slate-950/75 border border-rose-400/25 px-1.5 py-1 text-[8px] font-bold text-rose-300">
                      Ranking Curtidas · Top 3
                    </div>
                  </div>
                )}
              </div>

              {/* Stylized Arena Graphic */}
              {sceneGame === 'ranking-arena' ? (
                <div className="flex-1 grid grid-cols-3 gap-1.5 pt-2 pb-1 items-stretch min-h-0">
                  {[
                    {
                      label: 'Curtidas',
                      accent: 'border-rose-400/50 bg-rose-950/45 text-rose-200',
                      bar: 'bg-rose-400/70',
                    },
                    {
                      label: 'Compartilhar',
                      accent: 'border-cyan-400/50 bg-cyan-950/45 text-cyan-200',
                      bar: 'bg-cyan-400/70',
                    },
                    {
                      label: 'Moedas',
                      accent: 'border-amber-400/60 bg-amber-950/45 text-amber-200',
                      bar: 'bg-amber-400/75',
                    },
                  ].map((col) => (
                    <div
                      key={col.label}
                      className={`rounded-lg border px-1.5 py-1 flex flex-col justify-between gap-0.5 ${col.accent}`}
                    >
                      <span className="text-[7px] font-black uppercase tracking-wider truncate">
                        {col.label} · Top 10
                      </span>
                      <div className="space-y-0.5 flex-1 flex flex-col justify-center">
                        <div className={`h-2.5 w-full rounded ${col.bar}`} />
                        <div className="h-1.5 w-[88%] rounded bg-white/20" />
                        <div className="h-1.5 w-[76%] rounded bg-white/15" />
                        <div className="h-1.5 w-[64%] rounded bg-white/10" />
                      </div>
                      <span className="text-[6.5px] font-mono text-white/60">#1 → #10</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center">
                  <div className="flex flex-col items-center gap-1 opacity-55">
                    <div className="w-16 h-3 rounded bg-slate-700/80 border border-sky-400/30" />
                    <div className="w-20 h-3 rounded bg-slate-700/80 border border-sky-400/30" />
                    <div className="w-24 h-4 rounded bg-slate-700/80 border border-emerald-400/35" />
                    <span className="text-[8.5px] font-mono uppercase tracking-wider text-sky-200/80">
                      Área do Jogo
                    </span>
                  </div>
                </div>
              )}

              {/* Simulated Bottom Domain + Interactive Public LivePix Address Bar */}
              <div className="flex justify-center pb-0.5">
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/88 border text-[9px] font-bold text-white shadow max-w-full ${
                    selectedElement === 'public-address' && showPublicAddressBar
                      ? 'border-amber-400 ring-2 ring-amber-400/40'
                      : 'border-white/25'
                  }`}
                >
                  <span className="truncate">leveluplive.com.br</span>
                  {showPublicAddressBar && (
                    <button
                      type="button"
                      data-testid="studio-preview-public-address-pill"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectElement('public-address');
                      }}
                      className="pointer-events-auto inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 truncate max-w-[140px] cursor-pointer"
                    >
                      <span className="text-white/30">|</span>
                      <span className="truncate">
                        {publicAddress || 'livepix.gg/seunome'}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Full-Stage Static Alignment Grid & Safe-Area Reference Guides */}
          {showGuides && (
            <div
              data-testid="studio-preview-static-guides"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20"
            >
              {/* Safe Broadcast Margin (4% inset) */}
              <div className="absolute inset-[4%] border border-dashed border-sky-300/20 rounded-lg" />
              {/* Vertical Center Guide (X: 50%) */}
              <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 border-l border-dashed border-white/22" />
              {/* Horizontal Center Guide (Y: 50%) */}
              <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 border-t border-dashed border-white/22" />
              {/* Center Crosshair Dot */}
              <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-white/35 bg-slate-950/40" />
            </div>
          )}

          {/* Draggable & 8-Handle Resizable LivePix Alert Card Preview */}
          {livepix.enabled && renderLivePixPreviewBox('alert', box, scaled, safeWidgetUrl)}

          {/* Draggable & 8-Handle Resizable LivePix Goal Card Preview */}
          {livepix.goalEnabled &&
            renderLivePixPreviewBox('goal', goalBox, goalScaled, safeGoalWidgetUrl)}

          {/* Draggable & 8-Handle Resizable LivePix QR Code Card Preview */}
          {livepix.qrEnabled &&
            renderLivePixPreviewBox('qr', qrBox, qrScaled, safeQrWidgetUrl)}

          {/* Full-Stage Dynamic Smart Snap Alignment Guides during Drag/Resize */}
          {showGuides && activeGuides.length > 0 && (
            <div
              data-testid="studio-preview-active-guides"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-50"
            >
              {activeGuides.map((guide, idx) => {
                const isCenter = guide.kind === 'center';
                const lineColor = isCenter
                  ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]'
                  : guide.kind === 'peer'
                    ? 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.8)]'
                    : 'bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.8)]';
                const pillColor = isCenter
                  ? 'bg-rose-600/95 border-rose-300 text-white'
                  : guide.kind === 'peer'
                    ? 'bg-amber-500/95 border-amber-200 text-slate-950'
                    : 'bg-cyan-600/95 border-cyan-300 text-white';

                return guide.axis === 'vertical' ? (
                  <div
                    key={`${guide.axis}-${guide.posPct}-${idx}`}
                    style={{ left: `${guide.posPct}%` }}
                    className="absolute top-0 bottom-0 -translate-x-1/2 flex flex-col items-center"
                  >
                    <div className={`w-px h-full ${lineColor}`} />
                    <span
                      className={`absolute top-1.5 px-1.5 py-0.5 rounded border text-[8px] font-mono font-bold whitespace-nowrap shadow ${pillColor}`}
                    >
                      {guide.label}
                    </span>
                  </div>
                ) : (
                  <div
                    key={`${guide.axis}-${guide.posPct}-${idx}`}
                    style={{ top: `${guide.posPct}%` }}
                    className="absolute left-0 right-0 -translate-y-1/2 flex items-center"
                  >
                    <div className={`h-px w-full ${lineColor}`} />
                    <span
                      className={`absolute left-1.5 px-1.5 py-0.5 rounded border text-[8px] font-mono font-bold whitespace-nowrap shadow ${pillColor}`}
                    >
                      {guide.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Quick LivePix Alignment Controls */}
        <div className="w-full flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {(livepix.enabled || livepix.goalEnabled || livepix.qrEnabled) && (
              <button
                type="button"
                data-testid="studio-preview-toggle-hide-currency-btn"
                aria-pressed={hideCurrency}
                onClick={() => onLivePixChange({ hideCurrencySymbol: !hideCurrency })}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-lg border text-xs sm:text-[11px] font-bold transition-colors cursor-pointer ${
                  hideCurrency
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#090C15] border-white/15 text-slate-300 hover:text-white'
                }`}
                title="Ocultar o símbolo R$ / $ nos widgets do LivePix durante a live"
              >
                <span>{hideCurrency ? 'R$ Oculto' : 'Ocultar R$'}</span>
              </button>
            )}
            {livepix.enabled && (
              <button
                type="button"
                data-testid="studio-preview-center-livepix-btn"
                onClick={() => {
                  onSelectElement('livepix');
                  onLivePixChange({
                    alertPosition: 'top',
                    posXPct: 50,
                    posYPct: null,
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#090C15] text-xs sm:text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                <Crosshair className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                <span>Centralizar Alerta</span>
              </button>
            )}
            {livepix.goalEnabled && (
              <button
                type="button"
                data-testid="studio-preview-center-livepix-goal-btn"
                onClick={() => {
                  onSelectElement('livepix-goal');
                  onLivePixChange({
                    goalPosition: 'bottom',
                    goalPosXPct: 50,
                    goalPosYPct: null,
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#090C15] text-xs sm:text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                <Target className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                <span>Centralizar Meta</span>
              </button>
            )}
            {livepix.qrEnabled && (
              <button
                type="button"
                data-testid="studio-preview-center-livepix-qr-btn"
                onClick={() => {
                  onSelectElement('livepix-qr');
                  onLivePixChange({
                    qrPosition: 'bottom',
                    qrPosXPct: 86,
                    qrPosYPct: null,
                  });
                }}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[34px] px-3 sm:px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#090C15] text-xs sm:text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                <span>Canto Padrão QR</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
