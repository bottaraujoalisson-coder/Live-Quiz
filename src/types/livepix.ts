export type LivePixAlertPosition = 'top' | 'center' | 'bottom';
export type LivePixSizeMode = 'auto' | 'custom';
export type LivePixWidgetKind = 'alert' | 'goal' | 'qr';

export interface LivePixUserSettings {
  /** Whether the Alert widget (Widget de Alerta) is enabled */
  enabled: boolean;
  buttonUrl: string;
  publicUrl: string;
  showPublicAddress?: boolean;
  /** Embed URL for the Alert widget */
  widgetUrl: string;
  sizeMode?: LivePixSizeMode;
  widgetWidthPx: number;
  widgetHeightPx: number;
  alertPosition: LivePixAlertPosition;
  posXPct?: number;
  posYPct?: number | null;
  /** Optional independent Goal widget (Widget de Meta) */
  goalEnabled?: boolean;
  goalWidgetUrl?: string;
  goalSizeMode?: LivePixSizeMode;
  goalWidthPx?: number;
  goalHeightPx?: number;
  goalPosition?: LivePixAlertPosition;
  goalPosXPct?: number;
  goalPosYPct?: number | null;
  /** Optional independent QR Code widget (Widget de QR Code) */
  qrEnabled?: boolean;
  qrWidgetUrl?: string;
  qrSizeMode?: LivePixSizeMode;
  qrWidthPx?: number;
  qrHeightPx?: number;
  qrPosition?: LivePixAlertPosition;
  qrPosXPct?: number;
  qrPosYPct?: number | null;
  /** Optional: automatically detect and hide currency symbols (R$, $, US$, €) in LivePix widgets and texts during live stream */
  hideCurrencySymbol?: boolean;
}

export interface LivePixStatusPayload {
  ok: true;
  settings: LivePixUserSettings;
}
