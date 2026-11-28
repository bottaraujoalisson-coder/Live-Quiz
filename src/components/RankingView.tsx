import { useState } from 'react';
import { Check, Copy, Maximize2, PlugZap, Trash2 } from 'lucide-react';
import type {
  CoinRankingEntry,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveQuizState,
  QuizQuestion,
  QuizTtsVoiceName,
  RecentFollowerRecord,
  RecentGiftRecord,
  RecentMemberRecord,
  RoomMetadata,
  SessionStats,
} from '../types/tiktok';
import { DEFAULT_GAME_TITLE } from '../utils/quizHelpers';
import { formatNumberPtBr } from '../utils/tiktokHelpers';
import { PWAInstallButton } from './PWAInstallButton';
import { QuizStudioPanel } from './QuizStudioPanel';
import {
  RankingBroadcastCanvas,
  type BroadcastPosition,
  type BroadcastTheme,
} from './RankingBroadcastCanvas';
import { Button, Input, Tabs, TabsList, TabsTrigger } from './ui/primitives';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';

interface RankingViewProps {
  authToken?: string | null;
  likeRankings: LikeRankingEntry[];
  coinRankings: CoinRankingEntry[];
  recentGifts: RecentGiftRecord[];
  recentFollowers: RecentFollowerRecord[];
  recentMembers: RecentMemberRecord[];
  quiz: LiveQuizState;
  quizNotice: string | null;
  voiceEnabled: boolean;
  voiceName: QuizTtsVoiceName;
  autoplayBlocked: boolean;
  ttsError: string | null;
  onToggleVoice: () => void;
  onVoiceNameChange: (voice: QuizTtsVoiceName) => void;
  onUnlockAudio: () => void;
  onSpeakQuestionNow: () => void;
  status: LiveConnectionStatus;
  stats: SessionStats;
  roomMetadata: RoomMetadata | null;
  activeUsername: string;
  broadcastTitle: string;
  onBroadcastTitleChange: (val: string) => void;
  broadcastTheme: BroadcastTheme;
  onBroadcastThemeChange: (theme: BroadcastTheme) => void;
  broadcastPosition: BroadcastPosition;
  onBroadcastPositionChange: (pos: BroadcastPosition) => void;
  antiIdleEnabled: boolean;
  onAntiIdleEnabledChange: (enabled: boolean) => void;
  antiIdleSoundEnabled: boolean;
  onAntiIdleSoundEnabledChange: (enabled: boolean) => void;
  onSelectQuizQuestion: (question: QuizQuestion, startTimer?: boolean) => void;
  onSyncQuizPool: (questions: QuizQuestion[]) => void;
  onStartQuizBattery: () => void;
  onPauseQuizBattery: () => void;
  onTriggerQuizIntermission: () => void;
  onToggleQuizReveal: (revealed: boolean) => void;
  onResetQuizVotes: () => void;
  onResetQuizScoreboard: () => void;
  onEnterCaptureMode: () => void;
  onResetRankings: () => void;
  onQuickConnect: () => void;
}

type StudioSubTab = 'quiz' | 'screen';

export function RankingView({
  authToken,
  likeRankings,
  coinRankings,
  recentGifts,
  recentFollowers,
  recentMembers,
  quiz,
  quizNotice,
  voiceEnabled,
  voiceName,
  autoplayBlocked,
  ttsError,
  onToggleVoice,
  onVoiceNameChange,
  onUnlockAudio,
  onSpeakQuestionNow,
  status,
  stats,
  roomMetadata,
  activeUsername,
  broadcastTitle,
  onBroadcastTitleChange,
  broadcastTheme,
  onBroadcastThemeChange,
  broadcastPosition,
  onBroadcastPositionChange,
  antiIdleEnabled,
  onAntiIdleEnabledChange,
  antiIdleSoundEnabled,
  onAntiIdleSoundEnabledChange,
  onSelectQuizQuestion,
  onSyncQuizPool,
  onStartQuizBattery,
  onPauseQuizBattery,
  onTriggerQuizIntermission,
  onToggleQuizReveal,
  onResetQuizVotes,
  onResetQuizScoreboard,
  onEnterCaptureMode,
  onResetRankings,
  onQuickConnect,
}: RankingViewProps) {
  const [studioTab, setStudioTab] = useState<StudioSubTab>('quiz');
  const [copiedLink, setCopiedLink] = useState(false);
  const hasAnyData =
    likeRankings.length > 0 ||
    coinRankings.length > 0 ||
    recentGifts.length > 0 ||
    recentFollowers.length > 0;
  const isConnected = status === 'connected';

  const buildStandaloneUrl = () => {
    const params = new URLSearchParams();
    params.set('view', 'ranking-916');
    params.set('theme', broadcastTheme);
    params.set('pos', broadcastPosition);
    if (broadcastTitle.trim() && broadcastTitle.trim() !== DEFAULT_GAME_TITLE) {
      params.set('title', broadcastTitle.trim());
    }
    return `${window.location.origin}${window.location.pathname}?${params.toString()}`;
  };

  const standaloneUrl = buildStandaloneUrl();

  const handleCopyBroadcastUrl = async () => {
    try {
      await navigator.clipboard.writeText(standaloneUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left/Center Stage: True 9:16 Live Quiz + Podium Preview Canvas (7 cols) */}
      <SpotlightCard
        as="section"
        aria-label="Pré-visualização da tela 9:16 para live"
        className="lg:col-span-7 p-5 sm:p-6 flex flex-col items-center"
      >
        <SubtleTopBeam />
        <div className="w-full flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-950">
              Quiz Heróis × Vilão + Pódios (9:16)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Votação por letra (A, B ou C) no chat, placar por baterias e barra ativa fixa no rodapé
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={onEnterCaptureMode}
          >
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
            Abrir Tela 9:16 Limpa
          </Button>
        </div>

        <div className="w-full flex justify-center py-2">
          <RankingBroadcastCanvas
            username={activeUsername}
            title={broadcastTitle}
            status={status}
            stats={stats}
            roomMetadata={roomMetadata}
            likeRankings={likeRankings}
            coinRankings={coinRankings}
            recentGifts={recentGifts}
            recentFollowers={recentFollowers}
            recentMembers={recentMembers}
            quiz={quiz}
            theme={broadcastTheme}
            position={broadcastPosition}
            antiIdleEnabled={antiIdleEnabled}
          />
        </div>
      </SpotlightCard>

      {/* Right Column: Quiz Studio & Broadcast Controls (5 cols) */}
      <aside className="lg:col-span-5 space-y-6">
        <SpotlightCard
          as="section"
          aria-label="Painel de controle do Quiz e da tela 9:16"
          className="p-5 space-y-4"
        >
          <Tabs
            value={studioTab}
            onValueChange={(val) => setStudioTab(val as StudioSubTab)}
          >
            <TabsList aria-label="Controles do estúdio" className="grid grid-cols-2 w-full">
              <TabsTrigger value="quiz">Quiz ao Vivo</TabsTrigger>
              <TabsTrigger value="screen">Ajustes da Tela 9:16</TabsTrigger>
            </TabsList>
          </Tabs>

          {studioTab === 'quiz' ? (
            <QuizStudioPanel
              authToken={authToken}
              status={status}
              viewerCount={stats.viewerCount}
              quizNotice={quizNotice}
              quiz={quiz}
              voiceEnabled={voiceEnabled}
              voiceName={voiceName}
              autoplayBlocked={autoplayBlocked}
              ttsError={ttsError}
              onToggleVoice={onToggleVoice}
              onVoiceNameChange={onVoiceNameChange}
              onUnlockAudio={onUnlockAudio}
              onSpeakQuestionNow={onSpeakQuestionNow}
              onSelectQuestion={onSelectQuizQuestion}
              onSyncPool={onSyncQuizPool}
              onStartBattery={onStartQuizBattery}
              onPauseBattery={onPauseQuizBattery}
              onTriggerIntermission={onTriggerQuizIntermission}
              onToggleReveal={onToggleQuizReveal}
              onResetVotes={onResetQuizVotes}
              onResetScoreboard={onResetQuizScoreboard}
            />
          ) : (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="broadcast-title"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Título no topo da tela
                </label>
                <Input
                  id="broadcast-title"
                  type="text"
                  maxLength={40}
                  value={broadcastTitle}
                  onChange={(e) => onBroadcastTitleChange(e.target.value)}
                  placeholder={DEFAULT_GAME_TITLE}
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Fundo da tela
                </span>
                <div
                  role="group"
                  aria-label="Escolher fundo da tela 9:16"
                  className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/60"
                >
                  {(['dark', 'light', 'chroma'] as const).map((themeKey) => (
                    <button
                      key={themeKey}
                      type="button"
                      onClick={() => onBroadcastThemeChange(themeKey)}
                      aria-pressed={broadcastTheme === themeKey}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        broadcastTheme === themeKey
                          ? 'bg-white text-slate-950 shadow-2xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {themeKey === 'dark' ? 'Escuro' : themeKey === 'light' ? 'Claro' : 'Chroma'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Posição na tela 9:16
                </span>
                <div
                  role="group"
                  aria-label="Posição vertical do bloco na tela 9:16"
                  className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/60"
                >
                  {(['top', 'center', 'bottom'] as const).map((posKey) => (
                    <button
                      key={posKey}
                      type="button"
                      onClick={() => onBroadcastPositionChange(posKey)}
                      aria-pressed={broadcastPosition === posKey}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        broadcastPosition === posKey
                          ? 'bg-white text-slate-950 shadow-2xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {posKey === 'top' ? 'Topo' : posKey === 'center' ? 'Centro' : 'Base'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-2.5">
                <span className="block text-xs font-semibold text-slate-700">
                  Proteção Anti-Ociosidade (TikTok Live)
                </span>
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={antiIdleEnabled}
                    onChange={(e) => onAntiIdleEnabledChange(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                  />
                  <span className="text-xs text-slate-600 leading-snug">
                    <strong className="text-slate-900">Movimento contínuo na tela</strong> — equalizador ao vivo, relógio de transmissão e chamadas rotativas enquanto não há participantes.
                  </span>
                </label>
                <label className="flex items-start gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={antiIdleSoundEnabled}
                    disabled={!antiIdleEnabled}
                    onChange={(e) => onAntiIdleSoundEnabledChange(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 disabled:opacity-45"
                  />
                  <span className="text-xs text-slate-600 leading-snug">
                    <strong className="text-slate-900">Áudio ambiente e convites por voz</strong> — pulso sonoro suave e convites periódicos para manter presença ativa.
                  </span>
                </label>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-col gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleCopyBroadcastUrl}
                  className="w-full"
                >
                  {copiedLink ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                      Link 9:16 copiado para OBS
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" aria-hidden="true" />
                      Copiar link direto 9:16 (OBS)
                    </>
                  )}
                </Button>

                <PWAInstallButton
                  variant="outline"
                  label="Instalar Tela 9:16 como atalho"
                  standaloneUrl={standaloneUrl}
                  className="w-full h-10"
                />

                <div className="flex items-center gap-2.5">
                  {!isConnected && status !== 'connecting' && (
                    <Button
                      type="button"
                      variant="default"
                      onClick={onQuickConnect}
                      className="flex-1 text-xs"
                    >
                      <PlugZap className="w-3.5 h-3.5" aria-hidden="true" />
                      Conectar @{activeUsername}
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    onClick={onResetRankings}
                    disabled={!hasAnyData}
                    className="flex-1 text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Zerar placares
                  </Button>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                <span>
                  Em curtidas: <strong className="text-slate-900">{formatNumberPtBr(likeRankings.length)}</strong>
                </span>
                <span>
                  Em moedas: <strong className="text-slate-900">{formatNumberPtBr(coinRankings.length)}</strong>
                </span>
              </div>
            </div>
          )}
        </SpotlightCard>
      </aside>
    </div>
  );
}
