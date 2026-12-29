import type { ReactNode } from 'react';
import type { LiveCameraController } from '../../hooks/useLiveCamera';
import type { LiveConnectionStatus } from '../../types/tiktok';
import {
  FIXED_FOOTER_HEIGHT_PCT,
  FIXED_HEADER_HEIGHT_PCT,
  buildSafePlayAreaOverlayStyle,
  resolveGameElementRect,
  type GameLayoutElementId,
  type GameLayoutGameId,
  type StudioGameLayoutSettings,
} from '../../utils/gameLayoutHelpers';
import { GameFooterWatermark } from '../BrandMark';
import { LiveCameraStage } from '../LiveCameraStage';

interface StudioFreeElementSlotProps {
  layout?: StudioGameLayoutSettings | null;
  gameId: GameLayoutGameId;
  elementId: GameLayoutElementId;
  className?: string;
  children: ReactNode;
}

/**
 * Positions a game HUD block at the user's configured Level Up Studio coordinates
 * (strictly clamped inside the 5%–95% playable zone) when custom layout is active.
 */
export function StudioFreeElementSlot({
  layout,
  gameId,
  elementId,
  className = '',
  children,
}: StudioFreeElementSlotProps) {
  if (!layout?.enabled) {
    return <>{children}</>;
  }

  const rect = resolveGameElementRect(layout, gameId, elementId);
  if (!rect.visible) {
    return null;
  }

  return (
    <div
      data-testid={`studio-positioned-${elementId}`}
      data-studio-element={elementId}
      data-x-pct={rect.xPct}
      data-y-pct={rect.yPct}
      data-width-pct={rect.widthPct}
      data-height-pct={rect.heightPct}
      style={buildSafePlayAreaOverlayStyle(rect)}
      className={`pointer-events-auto overflow-hidden flex flex-col min-w-0 min-h-0 ${className}`}
    >
      {children}
    </div>
  );
}

interface StudioFloatingCameraOverlayProps {
  layout?: StudioGameLayoutSettings | null;
  gameId: GameLayoutGameId;
  camera?: LiveCameraController;
  username: string;
  liveStatus: LiveConnectionStatus;
  viewerCount?: number;
}

export function StudioFloatingCameraOverlay({
  layout,
  gameId,
  camera,
  username,
  liveStatus,
  viewerCount = 0,
}: StudioFloatingCameraOverlayProps) {
  if (!layout?.enabled || !camera?.enabled) {
    return null;
  }

  const rect = resolveGameElementRect(layout, gameId, 'camera');
  if (!rect.visible) {
    return null;
  }

  return (
    <div
      data-testid="studio-positioned-camera"
      data-studio-element="camera"
      data-x-pct={rect.xPct}
      data-y-pct={rect.yPct}
      data-width-pct={rect.widthPct}
      data-height-pct={rect.heightPct}
      style={buildSafePlayAreaOverlayStyle(rect)}
      className="pointer-events-auto min-w-[136px] min-h-[96px] rounded-xl border border-white/25 overflow-hidden shadow-2xl bg-[#060912]"
    >
      <LiveCameraStage
        camera={camera}
        username={username}
        liveStatus={liveStatus}
        viewerCount={viewerCount}
        compact
      />
    </div>
  );
}

interface StudioFixedHeaderBarProps {
  testId?: string;
  className?: string;
  children: ReactNode;
}

export function StudioFixedHeaderBar({
  testId = 'game-fixed-header-5pct',
  className = '',
  children,
}: StudioFixedHeaderBarProps) {
  return (
    <header
      data-testid={testId}
      data-fixed-zone="header-5pct"
      style={{
        height: `${FIXED_HEADER_HEIGHT_PCT}%`,
        paddingTop: 'env(safe-area-inset-top, 0px)',
      }}
      className={`pointer-events-auto absolute inset-x-0 top-0 z-30 min-h-[38px] sm:min-h-[28px] px-2 flex items-center justify-between gap-1.5 overflow-x-auto no-scrollbar ${className}`}
    >
      {children}
    </header>
  );
}

interface StudioFixedFooterBarProps {
  testId?: string;
  watermarkTestId?: string;
  livePixAddress?: string | null;
  compact?: boolean;
  variant?: 'pixel' | 'esports';
  className?: string;
}

export function StudioFixedFooterBar({
  testId = 'game-fixed-footer-5pct',
  watermarkTestId = 'game-site-watermark',
  livePixAddress = null,
  compact = true,
  variant = 'pixel',
  className = '',
}: StudioFixedFooterBarProps) {
  return (
    <footer
      data-testid={testId}
      data-fixed-zone="footer-5pct"
      style={{
        height: `${FIXED_FOOTER_HEIGHT_PCT}%`,
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
      }}
      className={`pointer-events-none absolute inset-x-0 bottom-0 z-30 min-h-[calc(26px+env(safe-area-inset-bottom,0px))] px-2 flex items-center justify-center overflow-hidden ${className}`}
    >
      <GameFooterWatermark
        tone="dark"
        testId={watermarkTestId}
        livePixAddress={livePixAddress}
        compact={compact}
        variant={variant}
      />
    </footer>
  );
}
