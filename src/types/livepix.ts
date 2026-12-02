export type LivePixAlertPosition = 'top' | 'center' | 'bottom';

export interface LivePixUserSettings {
  enabled: boolean;
  widgetUrl: string;
  widgetWidthPx: number;
  widgetHeightPx: number;
  alertPosition: LivePixAlertPosition;
}

export interface LivePixStatusPayload {
  ok: true;
  settings: LivePixUserSettings;
}
