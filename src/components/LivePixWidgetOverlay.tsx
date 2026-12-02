import type { LivePixUserSettings } from '../types/livepix';
import {
  getLivePixAlertPositionClass,
  sanitizeLivePixWidgetUrl,
} from '../utils/livepixHelpers';

interface LivePixWidgetOverlayProps {
  settings?: LivePixUserSettings | null;
  reloadNonce?: number;
  compact?: boolean;
}

export function LivePixWidgetOverlay({
  settings,
  reloadNonce = 0,
  compact = false,
}: LivePixWidgetOverlayProps) {
  if (!settings || !settings.enabled) return null;

  const safeUrl = sanitizeLivePixWidgetUrl(settings.widgetUrl);
  if (!safeUrl) return null;

  const widthPx = Math.max(320, Math.min(1920, Math.round(settings.widgetWidthPx || 800)));
  const heightPx = Math.max(240, Math.min(1080, Math.round(settings.widgetHeightPx || 600)));
  const positionClass = getLivePixAlertPositionClass(settings.alertPosition);

  return (
    <div
      data-testid="livepix-widget-overlay"
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-2 z-40 flex justify-center ${positionClass}`}
    >
      <div
        className={`pointer-events-none w-full overflow-hidden bg-transparent ${
          compact ? 'max-w-[min(94%,340px)]' : 'max-w-[min(86%,520px)]'
        }`}
        style={{ aspectRatio: `${widthPx} / ${heightPx}` }}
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
