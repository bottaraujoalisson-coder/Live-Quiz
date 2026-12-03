export type LivePixAlertPosition = 'top' | 'center' | 'bottom';

export interface LivePixUserSettings {
  enabled: boolean;
  buttonUrl: string;
  publicUrl: string;
  widgetUrl: string;
  widgetWidthPx: number;
  widgetHeightPx: number;
  alertPosition: LivePixAlertPosition;
}

export interface LivePixStatusPayload {
  ok: true;
  settings: LivePixUserSettings;
}
