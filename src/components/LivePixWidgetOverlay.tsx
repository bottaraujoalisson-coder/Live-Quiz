import { useEffect, useRef, useState } from 'react';
import type { LivePixUserSettings } from '../types/livepix';
import {
  getLivePixAlertPositionClass,
  resolveAutoLivePixWidgetDimensions,
  sanitizeLivePixWidgetUrl,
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
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });

  const safeUrl = settings?.enabled ? sanitizeLivePixWidgetUrl(settings.widgetUrl) : null;

  useEffect(() => {
    if (!safeUrl) return;
    const host = overlayRef.current?.parentElement;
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
  }, [safeUrl, screenAspect, compact]);

  if (!settings || !settings.enabled || !safeUrl) return null;

  const autoDims = resolveAutoLivePixWidgetDimensions(stageSize.width, stageSize.height, {
    screenAspect,
    compact,
  });
  const positionClass = getLivePixAlertPositionClass(settings.alertPosition);

  return (
    <div
      ref={overlayRef}
      data-testid="livepix-widget-overlay"
      data-auto-size={`${autoDims.widthPx}x${autoDims.heightPx}`}
      data-stage-mode={autoDims.mode}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-2 z-40 flex justify-center ${positionClass}`}
    >
      <div
        className="pointer-events-none max-w-full overflow-hidden bg-transparent transition-[width,height] duration-200"
        style={{
          width: `${autoDims.widthPx}px`,
          height: `${autoDims.heightPx}px`,
        }}
      >
        <iframe
          key={`${safeUrl}:${reloadNonce}`}
          src={safeUrl}
          title="Widget LivePix"
          allow="autoplay"
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin"
          className="w-full h-full border-0 bg-transparent pointer-events-none"
        />
      </div>
    </div>
  );
}
