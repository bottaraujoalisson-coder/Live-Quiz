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

interface LivePixWidgetOverlayProps {
  settings?: LivePixUserSettings | null;
  reloadNonce?: number;
  screenAspect?: '16:9' | '9:16';
  compact?: boolean;
}

export function LivePixWidgetOverlay({
  settings,
  reloadNonce = 0,
  screenAspect = '16:9',
  compact = false,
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
    attachRef: boolean,
  ) => {
    const iframeSrc = resolveLivePixEmbedIframeSrc(safeUrl, hideCurrency) ?? safeUrl;
    const hasFreeY = box.posYPct !== null;
    const positionClass = hasFreeY ? '' : getLivePixAlertPositionClass(box.alertPosition);

    const outerStyle: CSSProperties = hasFreeY
      ? {
          left: `${box.posXPct}%`,
          top: `${box.posYPct}%`,
          transform: `translate(-${box.posXPct}%, -${box.posYPct}%)`,
          maxWidth: 'calc(100% - 8px)',
        }
      : box.posXPct === 50
        ? {}
        : {
            left: `${box.posXPct}%`,
            transform:
              box.alertPosition === 'center'
                ? `translate(-${box.posXPct}%, -50%)`
                : `translateX(-${box.posXPct}%)`,
            maxWidth: 'calc(100% - 8px)',
          };

    const effectiveContainerW =
      stageSize.width > 40
        ? Math.min(box.widthPx, Math.max(24, stageSize.width - 8))
        : box.widthPx;
    const iframeTransform = resolveLivePixIframeTransform(effectiveContainerW, box.heightPx);

    return (
      <div
        key={kind}
        ref={attachRef ? hostProbeRef : undefined}
        data-testid={testId}
        data-widget-kind={kind}
        data-hide-currency={hideCurrency ? 'true' : 'false'}
        data-size-mode={box.sizeMode}
        data-auto-size={`${box.widthPx}x${box.heightPx}`}
        data-stage-mode={box.mode}
        data-pos-x={box.posXPct}
        data-pos-y={box.posYPct === null ? box.alertPosition : String(box.posYPct)}
        aria-hidden="true"
        style={outerStyle}
        className={`pointer-events-none absolute z-50 ${
          hasFreeY || box.posXPct !== 50 ? '' : 'inset-x-2 flex justify-center'
        } ${positionClass}`}
      >
        <div
          className="relative pointer-events-none max-w-full overflow-hidden bg-transparent transition-[width,height] duration-200"
          style={{
            width: `${box.widthPx}px`,
            maxWidth: '100%',
            height: `${box.heightPx}px`,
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
      {safeAlertUrl &&
        alertBox &&
        renderOverlayFrame(
          'alert',
          safeAlertUrl,
          alertBox,
          'livepix-widget-overlay',
          'Widget LivePix Alerta',
          true,
        )}
      {safeGoalUrl &&
        goalBox &&
        renderOverlayFrame(
          'goal',
          safeGoalUrl,
          goalBox,
          'livepix-goal-widget-overlay',
          'Widget LivePix Meta',
          !safeAlertUrl,
        )}
      {safeQrUrl &&
        qrBox &&
        renderOverlayFrame(
          'qr',
          safeQrUrl,
          qrBox,
          'livepix-qr-widget-overlay',
          'Widget LivePix QR Code',
          !safeAlertUrl && !safeGoalUrl,
        )}
    </>
  );
}
