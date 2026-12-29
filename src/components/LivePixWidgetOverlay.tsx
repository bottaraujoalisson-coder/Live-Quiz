import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { LivePixUserSettings, LivePixWidgetKind } from '../types/livepix';
import {
  getLivePixAlertPositionClass,
  resolveLivePixEmbedIframeSrc,
  resolveLivePixGoalOverlayBox,
  resolveLivePixIframeTransform,
  resolveLivePixOverlayBox,
  resolveLivePixQrOverlayBox,
  sanitizeLivePixWidgetUrl,
  type LivePixOverlayBox,
} from '../utils/livepixHelpers';

import {
  PLAYABLE_SAFE_BOTTOM_PCT,
  PLAYABLE_SAFE_TOP_PCT,
  buildSafePlayAreaOverlayStyle,
  resolveGameElementRect,
  type GameLayoutElementId,
  type GameLayoutGameId,
  type StudioGameLayoutSettings,
} from '../utils/gameLayoutHelpers';

interface LivePixWidgetOverlayProps {
  settings?: LivePixUserSettings | null;
  reloadNonce?: number;
  screenAspect?: '16:9' | '9:16';
  compact?: boolean;
  studioGameLayout?: StudioGameLayoutSettings | null;
  gameId?: GameLayoutGameId;
}

const LIVEPIX_KIND_TO_LAYOUT_ID: Record<LivePixWidgetKind, GameLayoutElementId> = {
  alert: 'livepix-alert',
  goal: 'livepix-goal',
  qr: 'livepix-qr',
};

export function LivePixWidgetOverlay({
  settings,
  reloadNonce = 0,
  screenAspect = '16:9',
  compact = false,
  studioGameLayout = null,
  gameId,
}: LivePixWidgetOverlayProps) {
  const hostProbeRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const safeAlertUrl = settings?.enabled ? sanitizeLivePixWidgetUrl(settings.widgetUrl) : null;
  const safeGoalUrl = settings?.goalEnabled
    ? sanitizeLivePixWidgetUrl(settings.goalWidgetUrl)
    : null;
  const safeQrUrl = settings?.qrEnabled ? sanitizeLivePixWidgetUrl(settings.qrWidgetUrl) : null;
  const hideCurrency = Boolean(settings?.hideCurrencySymbol);
  const hasAnyActiveWidget = Boolean(safeAlertUrl || safeGoalUrl || safeQrUrl);

  useEffect(() => {
    if (!hasAnyActiveWidget) return;
    const host = hostProbeRef.current?.parentElement;
    if (!host) return;

    const measure = () => {
      const rect = host.getBoundingClientRect();
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      setStageSize((prev) =>
        Math.abs(prev.width - nextW) <= 2 && Math.abs(prev.height - nextH) <= 2
          ? prev
          : { width: nextW, height: nextH },
      );
    };

    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(host);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [hasAnyActiveWidget, screenAspect, compact]);

  if (!settings || !hasAnyActiveWidget) return null;

  const renderOverlayFrame = (
    kind: LivePixWidgetKind,
    safeUrl: string,
    box: LivePixOverlayBox,
    testId: string,
    title: string,
  ) => {
    const iframeSrc = resolveLivePixEmbedIframeSrc(safeUrl, hideCurrency) ?? safeUrl;

    // When user enabled custom Studio Layout, position widget strictly via its clamped 5%..95% rect
    if (studioGameLayout?.enabled) {
      const layoutId = LIVEPIX_KIND_TO_LAYOUT_ID[kind];
      const layoutRect = resolveGameElementRect(studioGameLayout, gameId ?? 'global', layoutId);
      if (!layoutRect.visible) return null;
      const overlayStyle = buildSafePlayAreaOverlayStyle(layoutRect);
      const pxW =
        stageSize.width > 40 ? Math.max(40, (stageSize.width * layoutRect.widthPct) / 100) : box.widthPx;
      const pxH =
        stageSize.height > 40 ? Math.max(30, (stageSize.height * layoutRect.heightPct) / 100) : box.heightPx;
      const iframeTransform = resolveLivePixIframeTransform(pxW, pxH);

      return (
        <div
          key={kind}
          data-testid={testId}
          data-widget-kind={kind}
          data-studio-positioned={layoutId}
          data-hide-currency={hideCurrency ? 'true' : 'false'}
          data-pos-x={layoutRect.xPct}
          data-pos-y={layoutRect.yPct}
          aria-hidden="true"
          style={overlayStyle}
          className="pointer-events-none overflow-hidden bg-transparent"
        >
          <iframe
            key={`${kind}:${iframeSrc}:${reloadNonce}`}
            src={iframeSrc}
            title={title}
            allow="autoplay"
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
            className="block border-0 bg-transparent pointer-events-none"
          />
        </div>
      );
    }

    const hasFreeY = box.posYPct !== null;
    const clampedFreeY =
      box.posYPct !== null
        ? Math.max(PLAYABLE_SAFE_TOP_PCT, Math.min(PLAYABLE_SAFE_BOTTOM_PCT, box.posYPct))
        : null;
    const positionClass = hasFreeY ? '' : getLivePixAlertPositionClass(box.alertPosition);

    const outerStyle: CSSProperties = hasFreeY
      ? {
          left: `${box.posXPct}%`,
          top: `${clampedFreeY}%`,
          transform: `translate(-${box.posXPct}%, -${clampedFreeY}%)`,
          maxWidth: 'calc(100% - 8px)',
          maxHeight: '88%',
        }
      : box.posXPct === 50
        ? { maxHeight: '88%' }
        : {
            left: `${box.posXPct}%`,
            transform:
              box.alertPosition === 'center'
                ? `translate(-${box.posXPct}%, -50%)`
                : `translateX(-${box.posXPct}%)`,
            maxWidth: 'calc(100% - 8px)',
            maxHeight: '88%',
          };

    const effectiveContainerW =
      stageSize.width > 40
        ? Math.min(box.widthPx, Math.max(24, stageSize.width - 8))
        : box.widthPx;
    const effectiveContainerH =
      stageSize.height > 40
        ? Math.min(box.heightPx, Math.max(24, Math.round(stageSize.height * 0.88)))
        : box.heightPx;
    const iframeTransform = resolveLivePixIframeTransform(effectiveContainerW, effectiveContainerH);

    return (
      <div
        key={kind}
        data-testid={testId}
        data-widget-kind={kind}
        data-hide-currency={hideCurrency ? 'true' : 'false'}
        data-size-mode={box.sizeMode}
        data-auto-size={`${box.widthPx}x${box.heightPx}`}
        data-stage-mode={box.mode}
        data-pos-x={box.posXPct}
        data-pos-y={clampedFreeY === null ? box.alertPosition : String(clampedFreeY)}
        aria-hidden="true"
        style={outerStyle}
        className={`pointer-events-none absolute z-25 ${
          hasFreeY || box.posXPct !== 50 ? '' : 'inset-x-2 flex justify-center'
        } ${positionClass}`}
      >
        <div
          className="relative pointer-events-none max-w-full overflow-hidden bg-transparent transition-[width,height] duration-200"
          style={{
            width: `${box.widthPx}px`,
            maxWidth: '100%',
            height: `${effectiveContainerH}px`,
            maxHeight: '88%',
          }}
        >
          <iframe
            key={`${kind}:${iframeSrc}:${reloadNonce}`}
            src={iframeSrc}
            title={title}
            allow="autoplay"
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
            className="block border-0 bg-transparent pointer-events-none"
          />
        </div>
      </div>
    );
  };

  const alertBox = safeAlertUrl
    ? resolveLivePixOverlayBox(settings, stageSize.width, stageSize.height, {
        screenAspect,
        compact,
      })
    : null;

  const goalBox = safeGoalUrl
    ? resolveLivePixGoalOverlayBox(settings, stageSize.width, stageSize.height, {
        screenAspect,
        compact,
      })
    : null;

  const qrBox = safeQrUrl
    ? resolveLivePixQrOverlayBox(settings, stageSize.width, stageSize.height, {
        screenAspect,
        compact,
      })
    : null;

  return (
    <>
      <div ref={hostProbeRef} aria-hidden="true" className="hidden" />
      {safeAlertUrl &&
        alertBox &&
        renderOverlayFrame(
          'alert',
          safeAlertUrl,
          alertBox,
          'livepix-widget-overlay',
          'Widget LivePix Alerta',
        )}
      {safeGoalUrl &&
        goalBox &&
        renderOverlayFrame(
          'goal',
          safeGoalUrl,
          goalBox,
          'livepix-goal-widget-overlay',
          'Widget LivePix Meta',
        )}
      {safeQrUrl &&
        qrBox &&
        renderOverlayFrame(
          'qr',
          safeQrUrl,
          qrBox,
          'livepix-qr-widget-overlay',
          'Widget LivePix QR Code',
        )}
    </>
  );
}
