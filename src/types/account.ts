import type { QuizTtsVoiceName } from './tiktok.ts';

export type AccountBroadcastTheme = 'dark' | 'light' | 'chroma';
export type AccountBroadcastPosition = 'top' | 'center' | 'bottom';

export interface UserAccountSettings {
  tiktokUsername: string;
  broadcastTitle: string;
  broadcastTheme: AccountBroadcastTheme;
  broadcastPosition: AccountBroadcastPosition;
  voiceEnabled: boolean;
  voiceName: QuizTtsVoiceName;
  antiIdleEnabled: boolean;
  antiIdleSoundEnabled: boolean;
}

export interface LiveSessionMetricRecord {
  id: string;
  tiktokUsername: string;
  startedAt: number;
  endedAt: number;
  durationMinutes: number;
  peakViewers: number;
  roundsPlayed: number;
  heroesWins: number;
  villainWins: number;
  giftsReceived: number;
  diamondsEarned: number;
  likesReceived: number;
  newFollowers: number;
}

export interface UserPerformanceMetrics {
  totalSessions: number;
  totalLiveMinutes: number;
  totalRoundsPlayed: number;
  totalHeroesWins: number;
  totalVillainWins: number;
  totalGiftsReceived: number;
  totalDiamondsEarned: number;
  totalLikesReceived: number;
  totalNewFollowers: number;
  peakViewers: number;
  lastLiveAt: number | null;
  totalTowerVictories?: number;
  sessionHistory: LiveSessionMetricRecord[];
}

export interface TikTokAccountBinding {
  username: string;
  boundAt: number;
  unlockAt: number;
}

export interface UserAccountPublic {
  id: string;
  email: string;
  displayName: string;
  createdAt: number;
  tiktokOpenId?: string;
  avatarUrl?: string;
  tiktokBinding: TikTokAccountBinding | null;
  settings: UserAccountSettings;
  metrics: UserPerformanceMetrics;
}

export interface AuthSessionResponse {
  ok: true;
  token: string;
  account: UserAccountPublic;
}
