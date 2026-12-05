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
  Ruler,
  Save,
  Smartphone,
  Sparkles,
  Target,
  Video,
  Zap,
} from 'lucide-react';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type {
  AccountStudioSceneGame,
  LiveControlButtonsSettings,
} from '../types/account';
import type { LivePixUserSettings, LivePixWidgetKind } from '../types/livepix';
import type { LiveConnectionStatus } from '../types/tiktok';
import {
  CAMERA_MAX_HEIGHT_PCT,
  CAMERA_MAX_SPLIT_HEIGHT_PCT,
  CAMERA_MAX_WIDTH_PCT,
  CAMERA_MIN_HEIGHT_PCT,
  CAMERA_MIN_SPLIT_HEIGHT_PCT,
  CAMERA_MIN_WIDTH_PCT,
  CAMERA_POSITION_LABELS,
  getCameraPipCornerClass,
  getCameraSplitPercentages,
  isCameraPipPosition,
  resolveDefaultCameraCornerPercent,
  type BroadcastFormatAspect,
  type CameraPosition,
} from '../utils/cameraHelpers';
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
  resolvePreviewScaledDimensions,
  sanitizeLivePixWidgetUrl,
  stripLivePixCurrencySymbols,
  type LivePixOverlayBox,
} from '../utils/livepixHelpers';
import {
  ALL_RESIZE_HANDLES,
  computeAlignmentGuides,
  computeResizedPercentageBox,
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
  camera: LiveCameraController;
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

const CAMERA_POSITIONS: Array<{ id: CameraPosition; shortLabel: string }> = [
  { id: 'top', shortLabel: 'Topo' },
  { id: 'bottom', shortLabel: 'Rodapé' },
  { id: 'pip-top-left', shortLabel: 'Sup. Esq.' },
  { id: 'pip-top-right', shortLabel: 'Sup. Dir.' },
  { id: 'pip-bottom-left', shortLabel: 'Inf. Esq.' },
  { id: 'pip-bottom-right', shortLabel: 'Inf. Dir.' },
];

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
    }
  | {
      kind: 'camera-move';
      pointerId: number;
      startX: number;
      startY: number;
      startLeftPct: number;
      startTopPct: number;
      widthPct: number;
      heightPct: number;
      stageWidthPx: number;
      stageHeightPx: number;
    }
  | {
      kind: 'camera-resize';
      handle: ResizeHandleDirection;
      pointerId: number;
      startX: number;
      startY: number;
      startWidthPct: number;
      startHeightPct: number;
      startLeftPct: number;
      startTopPct: number;
      stageWidthPx: number;
      stageHeightPx: number;
    }
  | {
      kind: 'camera-split-resize';
      handle: ResizeHandleDirection;
      pointerId: number;
      startY: number;
      startSplitPct: number;
      stageTotalHeightPx: number;
      isBottom: boolean;
    };

export function TikTokStudioPreview({
  camera,
  livepix,
  liveControlButtons,
  broadcastFormat,
  previewFormatMode,
  selectedElement,
  username,
  liveStatus,
  sceneGame: controlledSceneGame,
  onSceneGameChange,
  showGuides: controlledShowGuides,
  onShowGuidesChange,
  onBroadcastFormatChange,
  onPreviewFormatModeChange,
  onSelectElement,
  onLivePixChange,
  onCameraPositionChange,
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
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const interactionRef = useRef<ActiveInteraction | null>(null);

  const [hostAvailableWidth, setHostAvailableWidth] = useState<number>(640);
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
      const w = Math.round(el.getBoundingClientRect().width);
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

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (camera.enabled && camera.stream) {
      if (el.srcObject !== camera.stream) {
        el.srcObject = camera.stream;
      }
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [camera.enabled, camera.stream, camera.position]);

  const effectiveMode: BroadcastPreviewFormatMode =
    sceneGame === 'quiz' ? '9:16' : previewFormatMode;
  const resolvedTarget = resolvePreviewTargetResolution(effectiveMode, deviceMetrics);
  const isPortrait = resolvedTarget.orientation === 'portrait';

  // Responsive stage frame sized cleanly for both mobile and desktop viewports
  const maxStageHeight = isPortrait ? 520 : 410;
  const maxStageWidth = isPortrait
    ? Math.min(hostAvailableWidth - 8, 340)
    : Math.min(hostAvailableWidth - 8, 700);
  const stageFrame = resolveStageFrameBox(
    maxStageWidth,
    maxStageHeight,
    resolvedTarget.exactAspectRatio,
  );

  const isPipCamera = isCameraPipPosition(camera.position);
  const splitPercents = getCameraSplitPercentages(
    camera.splitPreset,
    sceneGame === 'quiz' ? 'quiz' : 'tower',
    camera.splitHeightPct,
  );

  const refStageHeight = Math.round(
    resolvedTarget.referenceCssWidth / resolvedTarget.exactAspectRatio,
  );
  const boxOptions = {
    screenAspect: resolvedTarget.aspect,
    compact: isPortrait || (camera.enabled && !isPipCamera),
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

  const safeWidgetUrl = livepix.enabled ? sanitizeLivePixWidgetUrl(livepix.widgetUrl) : null;
  const safeGoalWidgetUrl = livepix.goalEnabled
    ? sanitizeLivePixWidgetUrl(livepix.goalWidgetUrl)
    : null;
  const hideCurrency = Boolean(livepix.hideCurrencySymbol);
  const publicAddress = formatLivePixDisplayAddress(livepix.publicUrl, {
    hideCurrencySymbol: hideCurrency,
  });
  const showPublicAddressBar = livepix.showPublicAddress !== false;
  const hasAnyControlButton =
    liveControlButtons.pauseResume.enabled || liveControlButtons.skipAlert.enabled;

  // Helper: peer element rectangles across the entire broadcast frame (including Split Camera bounds)
  const resolvePeerRectForGuides = (
    exclude: 'livepix' | 'livepix-goal' | 'camera',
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
    if (exclude !== 'camera' && camera.enabled) {
      if (isPipCamera) {
        const camBox = resolveCurrentCameraFloatingRect();
        peers.push({
          leftPct: camBox.leftPct,
          topPct: camBox.topPct,
          widthPct: camBox.widthPct,
          heightPct: camBox.heightPct,
        });
      } else {
        peers.push({
          leftPct: 0,
          topPct: camera.position === 'bottom' ? 100 - splitPercents.topPct : 0,
          widthPct: 100,
          heightPct: splitPercents.topPct,
        });
      }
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
        const peerExclude = isGoal ? 'livepix-goal' : 'livepix';
        const labelPrefix = isGoal ? 'LivePix Meta' : 'LivePix Alerta';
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
        if (isGoal) {
          onLivePixChange({ goalPosXPct: posXPct, goalPosYPct: posYPct });
        } else {
          onLivePixChange({ posXPct, posYPct });
        }
        return;
      }

      if (current.kind === 'livepix-resize') {
        const isGoal = current.widgetKind === 'goal';
        const peerExclude = isGoal ? 'livepix-goal' : 'livepix';
        const labelPrefix = isGoal ? 'LivePix Meta' : 'LivePix Alerta';
        const activeAlertPosition = isGoal ? goalBox.alertPosition : box.alertPosition;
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
        if (isGoal) {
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

      if (current.kind === 'camera-move') {
        const dxPct = ((e.clientX - current.startX) / Math.max(1, current.stageWidthPx)) * 100;
        const dyPct = ((e.clientY - current.startY) / Math.max(1, current.stageHeightPx)) * 100;
        const rawLeftPct = Math.max(
          0,
          Math.min(100 - current.widthPct, current.startLeftPct + dxPct),
        );
        const rawTopPct = Math.max(
          0,
          Math.min(100 - current.heightPct, current.startTopPct + dyPct),
        );

        const align = showGuides
          ? computeAlignmentGuides({
              rect: {
                leftPct: rawLeftPct,
                topPct: rawTopPct,
                widthPct: current.widthPct,
                heightPct: current.heightPct,
              },
              peers: resolvePeerRectForGuides('camera'),
              enableMagneticSnap: true,
            })
          : { snappedLeftPct: rawLeftPct, snappedTopPct: rawTopPct, activeGuides: [] };

        const { posXPct: xPct, posYPct: yPct } = convertLeftTopPctToAnchorPct(
          align.snappedLeftPct,
          align.snappedTopPct,
          current.widthPct,
          current.heightPct,
        );

        setActiveGuides(align.activeGuides);
        setActiveInteractionLabel(
          `Câmera: X ${Math.round(xPct)}% · Y ${Math.round(yPct)}%${
            align.activeGuides.length > 0
              ? ` · ${align.activeGuides.map((g) => g.label).join(' + ')}`
              : ''
          }`,
        );
        camera.setFloatingCoords(xPct, yPct);
        return;
      }

      if (current.kind === 'camera-resize') {
        const dxPct = ((e.clientX - current.startX) / Math.max(1, current.stageWidthPx)) * 100;
        const dyPct = ((e.clientY - current.startY) / Math.max(1, current.stageHeightPx)) * 100;
        const result = computeResizedPercentageBox({
          handle: current.handle,
          startWidthPct: current.startWidthPct,
          startHeightPct: current.startHeightPct,
          startLeftPct: current.startLeftPct,
          startTopPct: current.startTopPct,
          deltaXPct: dxPct,
          deltaYPct: dyPct,
          minWidthPct: CAMERA_MIN_WIDTH_PCT,
          maxWidthPct: CAMERA_MAX_WIDTH_PCT,
          minHeightPct: CAMERA_MIN_HEIGHT_PCT,
          maxHeightPct: CAMERA_MAX_HEIGHT_PCT,
        });

        if (showGuides) {
          const slackX = Math.max(0, 100 - result.widthPct);
          const slackY = Math.max(0, 100 - result.heightPct);
          const camResizeAlign = computeAlignmentGuides({
            rect: {
              leftPct: (result.posXPct / 100) * slackX,
              topPct: (result.posYPct / 100) * slackY,
              widthPct: result.widthPct,
              heightPct: result.heightPct,
            },
            peers: resolvePeerRectForGuides('camera'),
            snapThresholdPct: 1.5,
            enableMagneticSnap: false,
          });
          setActiveGuides(camResizeAlign.activeGuides);
        } else {
          setActiveGuides([]);
        }

        setActiveInteractionLabel(
          `Câmera: ${Math.round(result.widthPct)}% × ${Math.round(result.heightPct)}%`,
        );
        camera.setPipSizePct(result.widthPct);
        camera.setPipHeightPct(result.heightPct);
        camera.setFloatingCoords(result.posXPct, result.posYPct);
        return;
      }

      if (current.kind === 'camera-split-resize') {
        const dyPct =
          ((e.clientY - current.startY) / Math.max(1, current.stageTotalHeightPx)) * 100;
        const delta = current.isBottom ? -dyPct : dyPct;
        const nextSplit = Math.max(
          CAMERA_MIN_SPLIT_HEIGHT_PCT,
          Math.min(CAMERA_MAX_SPLIT_HEIGHT_PCT, Math.round(current.startSplitPct + delta)),
        );
        setActiveGuides(
          showGuides && Math.abs(nextSplit - 50) <= 2
            ? [{ axis: 'horizontal', posPct: 50, kind: 'center', label: '50 / 50' }]
            : [],
        );
        setActiveInteractionLabel(`Altura da Câmera: ${nextSplit}% da tela`);
        camera.setSplitHeightPct(nextSplit);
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
    camera,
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
    activeStageWidthPx,
    activeStageHeightPx,
    livepix.enabled,
    livepix.goalEnabled,
    isPipCamera,
    splitPercents.topPct,
  ]);

  const startLivePixMove = (
    widgetKind: LivePixWidgetKind,
    e: ReactPointerEvent<HTMLDivElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const isGoal = widgetKind === 'goal';
    onSelectElement(isGoal ? 'livepix-goal' : 'livepix');
    const host = fullStageRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const targetBox = isGoal ? goalBox : box;
    const targetScaled = isGoal ? goalScaled : scaled;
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
    const isGoal = widgetKind === 'goal';
    onSelectElement(isGoal ? 'livepix-goal' : 'livepix');
    const host = fullStageRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const targetBox = isGoal ? goalBox : box;
    const targetScaled = isGoal ? goalScaled : scaled;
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

  const resolveCurrentCameraFloatingRect = () => {
    const fallbackCorner = resolveDefaultCameraCornerPercent(camera.position);
    const xAnchor = camera.posXPct ?? fallbackCorner.posXPct;
    const yAnchor = camera.posYPct ?? fallbackCorner.posYPct;
    const widthPct = camera.pipSizePct;
    const stageAspect = activeStageWidthPx / Math.max(1, activeStageHeightPx);
    const derivedAutoHeightPct = Math.max(
      14,
      Math.min(60, Math.round(((widthPct * stageAspect) / (16 / 9)) * 10) / 10),
    );
    const heightPct = camera.pipHeightPct ?? derivedAutoHeightPct;
    const leftPct = (xAnchor / 100) * Math.max(0, 100 - widthPct);
    const topPct = (yAnchor / 100) * Math.max(0, 100 - heightPct);
    return { widthPct, heightPct, leftPct, topPct, xAnchor, yAnchor };
  };

  const startCameraMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectElement('camera');
    if (!isPipCamera) return;
    const host = fullStageRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const camBox = resolveCurrentCameraFloatingRect();
    interactionRef.current = {
      kind: 'camera-move',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startLeftPct: camBox.leftPct,
      startTopPct: camBox.topPct,
      widthPct: camBox.widthPct,
      heightPct: camBox.heightPct,
      stageWidthPx: rect.width,
      stageHeightPx: rect.height,
    };
  };

  const startCameraResize = (
    handle: ResizeHandleDirection,
    e: ReactPointerEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    e.stopPropagation();
    onSelectElement('camera');

    if (!isPipCamera) {
      // Split mode: vertical border resizes split height; side/corner smoothly converts to floating PiP
      const isBottom = camera.position === 'bottom';
      if (handle === 'n' || handle === 's') {
        const totalRect = fullStageRef.current?.getBoundingClientRect();
        interactionRef.current = {
          kind: 'camera-split-resize',
          handle,
          pointerId: e.pointerId,
          startY: e.clientY,
          startSplitPct: splitPercents.topPct,
          stageTotalHeightPx: totalRect?.height || stageFrame.heightPx,
          isBottom,
        };
        return;
      }

      // Convert split to floating overlay when user drags horizontal/corner handles
      const host = fullStageRef.current;
      const rect = host?.getBoundingClientRect();
      const targetCorner: CameraPosition = isBottom ? 'pip-bottom-left' : 'pip-top-left';
      const initialW = 48;
      const initialH = Math.max(20, Math.min(60, splitPercents.topPct));
      const initialX = 50;
      const initialY = isBottom ? 95 : 5;
      camera.setPosition(targetCorner, true);
      camera.setPipSizePct(initialW);
      camera.setPipHeightPct(initialH);
      camera.setFloatingCoords(initialX, initialY);
      onCameraPositionChange?.(targetCorner);
      interactionRef.current = {
        kind: 'camera-resize',
        handle,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startWidthPct: initialW,
        startHeightPct: initialH,
        startLeftPct: (initialX / 100) * (100 - initialW),
        startTopPct: (initialY / 100) * (100 - initialH),
        stageWidthPx: rect?.width || activeStageWidthPx,
        stageHeightPx: rect?.height || activeStageHeightPx,
      };
      return;
    }

    const host = fullStageRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const camBox = resolveCurrentCameraFloatingRect();
    interactionRef.current = {
      kind: 'camera-resize',
      handle,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startWidthPct: camBox.widthPct,
      startHeightPct: camBox.heightPct,
      startLeftPct: camBox.leftPct,
      startTopPct: camBox.topPct,
      stageWidthPx: rect.width,
      stageHeightPx: rect.height,
    };
  };

  const renderLivePixPreviewBox = (
    widgetKind: LivePixWidgetKind,
    targetBox: LivePixOverlayBox,
    targetScaled: { widthPx: number; heightPx: number; scale: number },
    safeUrl: string | null,
  ) => {
    const isGoal = widgetKind === 'goal';
    const elementId: StudioElementId = isGoal ? 'livepix-goal' : 'livepix';
    const isSelected = selectedElement === elementId;
    const cardTestId = isGoal ? 'studio-preview-livepix-goal-card' : 'studio-preview-livepix-card';
    const handleTestIdPrefix = isGoal ? 'livepix-goal-resize-handle' : 'livepix-resize-handle';
    const labelText = isGoal ? 'LivePix Meta' : 'LivePix Alerta';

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

    const borderAppearance = isGoal
      ? isSelected
        ? 'border-violet-400 bg-violet-950/35 ring-2 ring-violet-400/45 shadow-[0_0_24px_rgba(167,139,250,0.4)]'
        : 'border-violet-400/75 bg-violet-950/25 hover:border-violet-300 shadow-[0_0_16px_rgba(167,139,250,0.22)]'
      : isSelected
        ? 'border-emerald-400 bg-emerald-950/35 ring-2 ring-emerald-400/45 shadow-[0_0_24px_rgba(16,185,129,0.4)]'
        : 'border-emerald-400/75 bg-emerald-950/25 hover:border-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.22)]';

    const handleBorderClass = isGoal ? 'border-violet-500' : 'border-emerald-500';
    const badgeAccentClass = isGoal
      ? 'border-violet-400/50 text-violet-200'
      : 'border-emerald-400/50 text-emerald-300';

    const iframeTransform = resolveLivePixIframeTransform(
      targetScaled.widthPx,
      targetScaled.heightPx,
    );
    const isCompactBox = targetScaled.heightPx < 48 || targetScaled.widthPx < 130;
    const showBadgeBelow = targetBox.posYPct !== null && targetBox.posYPct < 8;

    const previewIframeSrc = resolveLivePixEmbedIframeSrc(safeUrl, hideCurrency);
    const sampleRawAmount = isGoal ? 'R$ 250 / R$ 1.000' : 'R$ 25,00';
    const sampleDisplayAmount = stripLivePixCurrencySymbols(sampleRawAmount, hideCurrency);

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
        title={`Clique para selecionar ${labelText}, arraste para qualquer lugar e puxe as alças para redimensionar`}
        className={`absolute ${
          isSelected ? 'z-[46] cursor-grab active:cursor-grabbing' : 'z-[35] cursor-pointer'
        } ${hasFreeY || targetBox.posXPct !== 50 ? '' : 'inset-x-1 flex justify-center'} ${cardPositionClass}`}
      >
        <div
          style={{
            width: `${targetScaled.widthPx}px`,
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
                    data-testid={
                      isGoal
                        ? 'studio-preview-livepix-goal-sample-value'
                        : 'studio-preview-livepix-sample-value'
                    }
                    className={`px-1.5 py-0.5 rounded bg-slate-950/85 border border-white/15 text-[8px] font-mono font-bold whitespace-nowrap leading-none ${
                      isGoal ? 'text-violet-300' : 'text-emerald-300'
                    }`}
                  >
                    {labelText} · {sampleDisplayAmount}
                  </span>
                ) : (
                  <div className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 rounded-lg bg-slate-950/85 border border-white/15 text-center max-w-[96%]">
                    <div
                      className={`inline-flex items-center gap-1 text-[9px] font-black truncate ${
                        isGoal ? 'text-violet-300' : 'text-emerald-300'
                      }`}
                    >
                      {isGoal ? (
                        <Target className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Move className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{labelText}</span>
                      {hideCurrency && (
                        <span className="px-1 py-px rounded bg-amber-500/20 border border-amber-400/40 text-[7px] font-bold text-amber-200">
                          R$ oculto
                        </span>
                      )}
                    </div>
                    <span
                      data-testid={
                        isGoal
                          ? 'studio-preview-livepix-goal-sample-value'
                          : 'studio-preview-livepix-sample-value'
                      }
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
                className={`absolute z-40 bg-white border-2 ${handleBorderClass} shadow-md hover:scale-115 transition-transform ${HANDLE_STYLES[dir]}`}
              />
            ))}
        </div>
      </div>
    );
  };

  const renderCameraPreviewBox = (isPip: boolean) => {
    if (!camera.enabled) return null;

    const isSelected = selectedElement === 'camera';
    const hasCustomFloating =
      isPip && camera.posXPct !== null && camera.posYPct !== null;

    const pipStyle: CSSProperties = isPip
      ? {
          width: `${camera.pipSizePct}%`,
          ...(camera.pipHeightPct !== null
            ? { height: `${camera.pipHeightPct}%` }
            : { aspectRatio: '16 / 9' }),
          ...(hasCustomFloating
            ? {
                left: `${camera.posXPct}%`,
                top: `${camera.posYPct}%`,
                transform: `translate(-${camera.posXPct}%, -${camera.posYPct}%)`,
              }
            : {}),
        }
      : { height: `${splitPercents.topPct}%` };

    const handlesToRender: ResizeHandleDirection[] = isPip
      ? ALL_RESIZE_HANDLES
      : camera.position === 'bottom'
        ? ['n', 'nw', 'ne', 'w', 'e']
        : ['s', 'sw', 'se', 'w', 'e'];

    return (
      <div
        data-testid="studio-preview-camera-box"
        data-camera-position={camera.position}
        data-camera-enabled={camera.enabled ? 'true' : 'false'}
        data-selected={isSelected ? 'true' : 'false'}
        onPointerDown={startCameraMove}
        onClick={(e) => {
          e.stopPropagation();
          onSelectElement('camera');
        }}
        style={{ ...pipStyle, touchAction: 'none' }}
        className={
          isPip
            ? `absolute ${isSelected ? 'z-[45]' : 'z-30'} ${hasCustomFloating ? '' : getCameraPipCornerClass(camera.position)} rounded-xl overflow-visible border-2 transition-shadow ${
                isSelected
                  ? 'border-cyan-400 ring-2 ring-cyan-400/40 shadow-[0_0_24px_rgba(34,211,238,0.35)] cursor-grab active:cursor-grabbing'
                  : 'border-emerald-400/80 shadow-[0_6px_22px_rgba(0,0,0,0.75)] cursor-pointer hover:border-cyan-300'
              } bg-[#060912]/95`
            : `relative ${isSelected ? 'z-[25]' : 'z-10'} w-full shrink-0 overflow-visible cursor-pointer ${
                camera.position === 'bottom'
                  ? 'border-t-2'
                  : 'border-b-2'
              } ${
                isSelected
                  ? 'border-cyan-400 ring-2 ring-inset ring-cyan-400/50'
                  : 'border-amber-400/55 hover:border-cyan-300/70'
              } bg-[#060912]`
        }
      >
        <div className="relative w-full h-full overflow-hidden rounded-[inherit]">
          {camera.status === 'active' && camera.stream ? (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${camera.mirrored ? 'scale-x-[-1]' : ''}`}
            />
          ) : (
            <div
              className={`w-full h-full flex flex-col items-center justify-center text-center bg-gradient-to-br from-slate-900 via-[#091022] to-slate-950 ${
                isPip ? 'gap-0.5 pt-4 pb-1 px-1' : 'gap-1 p-2'
              }`}
            >
              <Video
                className={`${isPip ? 'w-3.5 h-3.5' : 'w-6 h-6'} text-cyan-400`}
                aria-hidden="true"
              />
              <span
                className={`font-bold text-slate-200 leading-none truncate max-w-full ${
                  isPip ? 'text-[8px]' : 'text-[9px] sm:text-[10px]'
                }`}
              >
                {isPip ? 'Câmera' : 'Câmera ao Vivo'}
              </span>
              {!isPip && (
                <span className="text-[8.5px] font-mono text-slate-400 truncate max-w-full">
                  @{username || 'streamer'}
                </span>
              )}
            </div>
          )}

          <div
            className={`pointer-events-none absolute flex items-center justify-between gap-1 ${
              isPip ? 'top-0.5 left-1 right-1' : 'top-1 left-1.5 right-1.5'
            }`}
          >
            <span
              className={`inline-flex items-center gap-1 rounded bg-black/75 border border-white/15 font-bold uppercase tracking-wider text-white ${
                isPip ? 'px-1 py-px text-[7px]' : 'px-1.5 py-0.5 text-[8px]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveStatus === 'connected' ? 'bg-rose-500 animate-pulse' : 'bg-cyan-400'
                }`}
                aria-hidden="true"
              />
              CAM
            </span>
            <span className="px-1 py-0.5 rounded bg-black/75 text-[7.5px] font-mono text-cyan-300 tabular-nums">
              {isPip
                ? `${Math.round(camera.pipSizePct)}%${camera.pipHeightPct ? `×${Math.round(camera.pipHeightPct)}%` : ''}`
                : `${splitPercents.topPct}%`}
            </span>
          </div>
        </div>

        {/* Camera Resize Handles when Selected */}
        {isSelected &&
          handlesToRender.map((dir) => (
            <button
              key={dir}
              type="button"
              data-testid={`camera-resize-handle-${dir}`}
              aria-label={`Redimensionar Câmera pela ${HANDLE_LABELS[dir]}`}
              onPointerDown={(e) => startCameraResize(dir, e)}
              onClick={(e) => e.stopPropagation()}
              style={{ touchAction: 'none' }}
              className={`absolute z-40 bg-white border-2 border-cyan-500 shadow-md hover:scale-110 transition-transform ${HANDLE_STYLES[dir]}`}
            />
          ))}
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
            <span>Editor Visual TikTok Studio</span>
            <span className="text-slate-500">·</span>
            <span
              data-testid="studio-preview-device-detected"
              className="font-mono text-[11px] font-bold text-slate-300 normal-case tracking-normal tabular-nums"
            >
              Aparelho: {deviceMetrics.viewportWidth}×{deviceMetrics.viewportHeight} px
            </span>
            <span
              data-testid="studio-preview-profile-sync-badge"
              className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200 normal-case tracking-normal"
            >
              <Cloud className="w-3 h-3 text-emerald-300 shrink-0" aria-hidden="true" />
              <span>Salvo no perfil · Sincronizado entre dispositivos</span>
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-400">
            Clique em qualquer elemento na tela para selecionar, arraste para mover e puxe as alças
            nas bordas para redimensionar livremente. O visual fica salvo no seu perfil para abrir
            pronto em qualquer novo dispositivo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Format Switcher: Device Auto / 9:16 / 16:9 */}
          <div
            role="group"
            aria-label="Resolução e formato da pré-visualização"
            className="inline-flex flex-wrap items-center rounded-xl bg-[#050811] p-1 border border-white/15 gap-0.5"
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
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                previewFormatMode === 'device'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Laptop className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">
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
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                previewFormatMode === '9:16'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>9:16 Vertical</span>
            </button>
            <button
              type="button"
              data-testid="studio-preview-format-169"
              aria-pressed={previewFormatMode === '16:9'}
              onClick={() => {
                onPreviewFormatModeChange('16:9');
                onBroadcastFormatChange('16:9');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                previewFormatMode === '16:9'
                  ? 'bg-cyan-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>16:9 Horizontal</span>
            </button>
          </div>

          {onSaveVisualLayout && (
            <button
              type="button"
              data-testid="studio-preview-save-visual-btn"
              disabled={savingVisualLayout}
              onClick={() => void onSaveVisualLayout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-400/50 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-xs font-bold text-white shadow-sm transition-colors cursor-pointer whitespace-nowrap"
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
              { id: 'spiral', label: 'Torre Espiral 3D' },
              { id: 'community', label: 'Torre da Comunidade' },
              { id: 'ranking-arena', label: 'Arena dos Rankings' },
              { id: 'quiz', label: 'Quiz Heróis × Vilão' },
            ] as Array<{ id: PreviewSceneGame; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`studio-preview-scene-${item.id}`}
              onClick={() => handleSceneChange(item.id)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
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
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-sans text-[11px] font-bold transition-colors cursor-pointer ${
              showGuides
                ? 'bg-rose-600/20 border-rose-400/55 text-rose-200'
                : 'bg-[#050811] border-white/10 text-slate-400 hover:text-white'
            }`}
            title="Mostrar ou ocultar guias de alinhamento e zona segura na pré-visualização"
          >
            <Ruler className="w-3 h-3 shrink-0" aria-hidden="true" />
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
              Meta: {goalBox.widthPx}×{goalBox.heightPx}px (
              {goalBox.sizeMode === 'custom' ? 'Livre' : 'Auto'})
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
            height: `${stageFrame.heightPx}px`,
          }}
          className="relative flex flex-col overflow-hidden rounded-2xl border-2 border-slate-700/80 bg-[#070B14] shadow-2xl"
        >
          {/* Split Camera at TOP */}
          {camera.enabled && camera.position === 'top' && renderCameraPreviewBox(false)}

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

          {/* Split Camera at BOTTOM */}
          {camera.enabled && camera.position === 'bottom' && renderCameraPreviewBox(false)}

          {/* Full-Stage Static Alignment Grid & Safe-Area Reference Guides (spans both Camera and Game panes) */}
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

          {/* Floating PiP Camera anywhere on full broadcast frame */}
          {camera.enabled && isPipCamera && renderCameraPreviewBox(true)}

          {/* Draggable & 8-Handle Resizable LivePix Alert Card Preview */}
          {livepix.enabled && renderLivePixPreviewBox('alert', box, scaled, safeWidgetUrl)}

          {/* Draggable & 8-Handle Resizable LivePix Goal Card Preview */}
          {livepix.goalEnabled &&
            renderLivePixPreviewBox('goal', goalBox, goalScaled, safeGoalWidgetUrl)}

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

        {/* Quick Camera Position Bar + Center LivePix (Alert / Goal) */}
        <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Câmera:
            </span>
            {CAMERA_POSITIONS.map((pos) => {
              const active = camera.position === pos.id;
              return (
                <button
                  key={pos.id}
                  type="button"
                  data-testid={`studio-preview-cam-pos-${pos.id}`}
                  aria-pressed={active}
                  onClick={() => {
                    camera.setPosition(pos.id);
                    onCameraPositionChange?.(pos.id);
                    onSelectElement('camera');
                  }}
                  className={`px-2 py-1 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-cyan-600 text-white border-cyan-400'
                      : 'bg-[#070B14] border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {pos.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(livepix.enabled || livepix.goalEnabled) && (
              <button
                type="button"
                data-testid="studio-preview-toggle-hide-currency-btn"
                aria-pressed={hideCurrency}
                onClick={() => onLivePixChange({ hideCurrencySymbol: !hideCurrency })}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                  hideCurrency
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#070B14] border-white/15 text-slate-300 hover:text-white'
                }`}
                title="Identificar e ocultar o sinal de dinheiro (R$ / $) nos widgets do LivePix durante a live"
              >
                <span>{hideCurrency ? 'Sinal R$ Oculto' : 'Ocultar Sinal R$'}</span>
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
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#070B14] text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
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
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#070B14] text-[11px] font-bold text-slate-300 hover:text-white cursor-pointer"
              >
                <Target className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                <span>Centralizar Meta</span>
              </button>
            )}
          </div>
        </div>

        <p className="text-[11px] text-slate-400 text-center">
          <Zap className="w-3 h-3 inline text-emerald-400 mr-1" aria-hidden="true" />
          Puxe as alças laterais ou dos cantos para redimensionar o Alerta e a Meta do LivePix em
          tempo real. Câmera atual:{' '}
          <strong className="text-cyan-300">
            {camera.enabled ? CAMERA_POSITION_LABELS[camera.position] : 'Desativada'}
          </strong>
          .
        </p>
      </div>
    </section>
  );
}
