import { useState } from 'react';
import { Eye, EyeOff, ListChecks, Pause, Play, PlugZap, Trash2 } from 'lucide-react';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LiveControlButtonsSettings } from '../types/account';
import type { LivePixUserSettings } from '../types/livepix';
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
import { DEFAULT_GAME_TITLE, checkQuizStartEligibility } from '../utils/quizHelpers';
import { formatNumberPtBr } from '../utils/tiktokHelpers';
import { QuizStudioPanel } from './QuizStudioPanel';
import {
  RankingBroadcastCanvas,
  type BroadcastPosition,
  type BroadcastTheme,
} from './RankingBroadcastCanvas';
import { GameCameraToggleButton } from './GameTabHeader';
import { GameTikTokLiveCaptureSection } from './GameTikTokLiveCaptureSection';
import { getGameCameraPreset } from '../utils/gameCameraPresets';
import { useLiveMirrorPublisher } from '../hooks/useLiveMirrorSync';
import { Button, Input, Select, Tabs, TabsList, TabsTrigger } from './ui/primitives';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';

interface RankingViewProps {
  authToken?: string | null;
  accountId?: string | null;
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
  onResumeQuizBattery?: () => void;
  onTriggerQuizIntermission: () => void;
  onToggleQuizReveal: (revealed: boolean) => void;
  onResetQuizVotes: () => void;
  onResetQuizScoreboard: () => void;
  onResetRankings: () => void;
  onQuickConnect: () => void;
  camera?: LiveCameraController;
  livepixSettings?: LivePixUserSettings;
  livepixReloadNonce?: number;
  onReloadLivePixWidget?: () => void;
  liveControlButtons?: LiveControlButtonsSettings;
  onBackToGames?: () => void;
  isAdmin?: boolean;
}

type StudioSubTab = 'quiz' | 'screen';

export function RankingView({
  authToken,
  accountId = null,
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
  onResumeQuizBattery,
  onTriggerQuizIntermission,
  onToggleQuizReveal,
  onResetQuizVotes,
  onResetQuizScoreboard,
  onResetRankings,
  onQuickConnect,
  camera,
  livepixSettings,
  livepixReloadNonce,
  onReloadLivePixWidget,
  liveControlButtons,
  onBackToGames,
  isAdmin = false,
}: RankingViewProps) {
  const [studioTab, setStudioTab] = useState<StudioSubTab>('quiz');
  const hasAnyData =
    likeRankings.length > 0 ||
    coinRankings.length > 0 ||
    recentGifts.length > 0 ||
    recentFollowers.length > 0;
  const isConnected = status === 'connected';
  const isLiveActive = isConnected || Boolean(isAdmin);
  const quizEligibility = checkQuizStartEligibility(status, stats.viewerCount, Boolean(isAdmin));
  const isBatteryRunning =
    quiz.autoLoop &&
    (quiz.phase === 'question' || quiz.phase === 'reveal' || quiz.phase === 'intermission');

  const scrollToStudioControls = () => {
    const el = document.getElementById('quiz-studio-controls');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Studio -> TikTok LIVE real-time mirror publisher for Quiz & Ranking visual + live data
  useLiveMirrorPublisher({
    gameId: 'ranking',
    enabled: true,
    authToken,
    accountId,
    username: activeUsername,
    getState: () => ({
      broadcastTitle,
      broadcastTheme,
      broadcastPosition,
      antiIdleEnabled,
      status,
      stats,
      roomMetadata,
      likeRankings,
      coinRankings,
      recentGifts,
      recentFollowers,
      recentMembers,
      quiz,
    }),
    deps: [
      broadcastTitle,
      broadcastTheme,
      broadcastPosition,
      antiIdleEnabled,
      status,
      stats,
      roomMetadata,
      likeRankings,
      coinRankings,
      recentGifts,
      recentFollowers,
      recentMembers,
      quiz,
    ],
    intervalMs: 400,
    httpThrottleMs: 180,
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start w-full min-w-0">
      {/* Left/Center Stage: Integrated Live Quiz + Podium Arena Canvas (7 cols) */}
      <SpotlightCard
        as="section"
        aria-label="Arena do Quiz Heróis contra Vilão"
        className="lg:col-span-7 w-full min-w-0 p-2.5 sm:p-6 flex flex-col items-center"
      >
        <SubtleTopBeam />
        <div className="w-full flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 mb-3 sm:mb-5">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
              Quiz Heróis × Vilão + Pódios
            </h2>
            <p className="hidden sm:block text-xs text-slate-400 mt-0.5">
              Votação por letra (A, B ou C) no chat, placar por baterias e pódios ao vivo
            </p>
          </div>
          {camera && (
            <GameCameraToggleButton
              camera={camera}
              presetSpec={getGameCameraPreset('ranking').shortSpec}
              testId="ranking-camera-toggle-btn"
            />
          )}
        </div>

        {/* Mobile Quick Controls Bar: control live quiz right beside the canvas without scrolling 700px */}
        <div
          aria-label="Atalhos rápidos do Quiz no celular"
          className="lg:hidden w-full mb-3 rounded-xl border border-white/10 bg-[#090C15]/90 p-2 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 px-1 text-[11px]">
            <span className="font-semibold text-slate-300 truncate">
              {quiz.phase === 'intermission'
                ? `Intervalo · Bateria #${quiz.batteryNumber}`
                : `Bateria #${quiz.batteryNumber} · ${quiz.batteryIndex}/${quiz.batterySize}`}
            </span>
            <span
              className={`font-mono text-[10px] font-bold shrink-0 ${
                isBatteryRunning
                  ? 'text-emerald-400'
                  : quiz.waitingForViewers && isConnected
                    ? 'text-amber-300'
                    : 'text-slate-400'
              }`}
            >
              {isBatteryRunning
                ? 'Automático'
                : quiz.waitingForViewers && isConnected
                  ? '0 na live'
                  : isConnected
                    ? 'Pausado'
                    : 'Offline'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            <Button
              type="button"
              variant={isBatteryRunning ? 'amber' : 'primary'}
              size="sm"
              onClick={isBatteryRunning ? onPauseQuizBattery : onStartQuizBattery}
              disabled={!isBatteryRunning && !quizEligibility.ok}
              className="min-h-[44px] px-2 text-xs"
            >
              {isBatteryRunning ? (
                <>
                  <Pause className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Pausar</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{quiz.roundId > 0 ? 'Retomar' : 'Iniciar'}</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant={quiz.revealed ? 'emerald' : 'secondary'}
              size="sm"
              onClick={() => onToggleQuizReveal(!quiz.revealed)}
              disabled={!isLiveActive || quiz.phase === 'intermission'}
              className="min-h-[44px] px-2 text-xs"
            >
              {quiz.revealed ? (
                <>
                  <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Ocultar</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Revelar</span>
                </>
              )}
            </Button>

            <Button
              type="button"
              variant={voiceEnabled ? 'secondary' : 'outline'}
              size="sm"
              onClick={onToggleVoice}
              className="min-h-[44px] px-2 text-xs"
            >
              <span>{voiceEnabled ? 'Voz: ON' : 'Voz: OFF'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={scrollToStudioControls}
              className="min-h-[44px] px-2 text-xs"
            >
              <ListChecks className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Painel</span>
            </Button>
          </div>
        </div>

        <div className="w-full min-w-0 flex justify-center py-1 sm:py-2">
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
            camera={camera}
            livepixSettings={livepixSettings}
            livepixReloadNonce={livepixReloadNonce}
            onReloadLivePixWidget={onReloadLivePixWidget}
            liveControlButtons={liveControlButtons}
            onPauseQuizBattery={onPauseQuizBattery}
            onResumeQuizBattery={onResumeQuizBattery ?? onStartQuizBattery}
            onBack={onBackToGames}
          />
        </div>
      </SpotlightCard>

      {/* Right Column: Quiz Studio & Visual Controls (5 cols) */}
      <aside id="quiz-studio-controls" className="lg:col-span-5 w-full min-w-0 space-y-6 scroll-mt-20">
        <SpotlightCard
          as="section"
          aria-label="Painel de controle do Quiz"
          className="p-3.5 sm:p-5 space-y-4"
        >
          <Tabs
            value={studioTab}
            onValueChange={(val) => setStudioTab(val as StudioSubTab)}
          >
            <TabsList aria-label="Controles do estúdio" className="grid grid-cols-2 w-full">
              <TabsTrigger value="quiz">Quiz ao Vivo</TabsTrigger>
              <TabsTrigger value="screen">Ajustes do Jogo</TabsTrigger>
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
              isAdmin={isAdmin}
            />
          ) : (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="broadcast-title"
                  className="block text-xs font-semibold text-slate-300 mb-1.5"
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
                <span className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Fundo da tela
                </span>
                <div
                  role="group"
                  aria-label="Escolher fundo do jogo"
                  className="grid grid-cols-3 gap-1 p-1 bg-[#090C15] rounded-xl border border-white/10"
                >
                  {(['dark', 'light', 'chroma'] as const).map((themeKey) => (
                    <button
                      key={themeKey}
                      type="button"
                      onClick={() => onBroadcastThemeChange(themeKey)}
                      aria-pressed={broadcastTheme === themeKey}
                      className={`min-h-[44px] sm:min-h-0 py-2 sm:py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        broadcastTheme === themeKey
                          ? 'bg-slate-800 text-white shadow-sm font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {themeKey === 'dark' ? 'Escuro' : themeKey === 'light' ? 'Claro' : 'Chroma'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Posição do placar
                </span>
                <div
                  role="group"
                  aria-label="Posição vertical do bloco do jogo"
                  className="grid grid-cols-3 gap-1 p-1 bg-[#090C15] rounded-xl border border-white/10"
                >
                  {(['top', 'center', 'bottom'] as const).map((posKey) => (
                    <button
                      key={posKey}
                      type="button"
                      onClick={() => onBroadcastPositionChange(posKey)}
                      aria-pressed={broadcastPosition === posKey}
                      className={`min-h-[44px] sm:min-h-0 py-2 sm:py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                        broadcastPosition === posKey
                          ? 'bg-slate-800 text-white shadow-sm font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {posKey === 'top' ? 'Topo' : posKey === 'center' ? 'Centro' : 'Base'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-3">
                <span className="block text-xs font-semibold text-slate-300">
                  Narração por Voz (Quiz Interativo)
                </span>
                <label className="flex items-start gap-3 min-h-[44px] rounded-xl border border-white/10 bg-[#090C15]/75 px-3 py-2.5 cursor-pointer select-none hover:border-white/20 transition-colors">
                  <input
                    type="checkbox"
                    data-testid="quiz-settings-voice-toggle"
                    checked={voiceEnabled}
                    onChange={() => onToggleVoice()}
                    className="mt-0.5 h-5 w-5 sm:h-4 sm:w-4 shrink-0 rounded border-white/25 bg-[#090C15] text-rose-600 focus:ring-rose-500 accent-rose-500"
                  />
                  <span className="text-xs text-slate-400 leading-snug">
                    <strong className="text-slate-200">Narração por voz ativada</strong> — lê
                    perguntas, respostas corretas e placares automaticamente no Quiz.
                  </span>
                </label>
                <div>
                  <label
                    htmlFor="quiz-settings-voice-select"
                    className="block text-xs font-semibold text-slate-300 mb-1.5"
                  >
                    Voz do Narrador (TTS)
                  </label>
                  <Select
                    id="quiz-settings-voice-select"
                    data-testid="quiz-settings-voice-select"
                    value={voiceName}
                    onChange={(e) => onVoiceNameChange(e.target.value as QuizTtsVoiceName)}
                    disabled={!voiceEnabled}
                  >
                    <option value="antonio_normal">Antônio — Normal</option>
                    <option value="antonio_grave">Antônio — Grave</option>
                    <option value="antonio_animado">Antônio — Animado</option>
                  </Select>
                </div>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2.5">
                <span className="block text-xs font-semibold text-slate-300">
                  Proteção Anti-Ociosidade (Quiz Interativo)
                </span>
                <label className="flex items-start gap-3 min-h-[44px] rounded-xl border border-white/10 bg-[#090C15]/75 px-3 py-2.5 cursor-pointer select-none hover:border-white/20 transition-colors">
                  <input
                    type="checkbox"
                    checked={antiIdleEnabled}
                    onChange={(e) => onAntiIdleEnabledChange(e.target.checked)}
                    className="mt-0.5 h-5 w-5 sm:h-4 sm:w-4 shrink-0 rounded border-white/25 bg-[#090C15] text-rose-600 focus:ring-rose-500 accent-rose-500"
                  />
                  <span className="text-xs text-slate-400 leading-snug">
                    <strong className="text-slate-200">Movimento contínuo na tela</strong> — equalizador ao vivo, relógio de transmissão e chamadas rotativas enquanto não há participantes.
                  </span>
                </label>
                <label className={`flex items-start gap-3 min-h-[44px] rounded-xl border border-white/10 bg-[#090C15]/75 px-3 py-2.5 select-none transition-colors ${antiIdleEnabled ? 'cursor-pointer hover:border-white/20' : 'opacity-60 cursor-not-allowed'}`}>
                  <input
                    type="checkbox"
                    checked={antiIdleSoundEnabled}
                    disabled={!antiIdleEnabled}
                    onChange={(e) => onAntiIdleSoundEnabledChange(e.target.checked)}
                    className="mt-0.5 h-5 w-5 sm:h-4 sm:w-4 shrink-0 rounded border-white/25 bg-[#090C15] text-rose-600 focus:ring-rose-500 accent-rose-500 disabled:opacity-45"
                  />
                  <span className="text-xs text-slate-400 leading-snug">
                    <strong className="text-slate-200">Áudio ambiente e convites por voz</strong> — pulso sonoro suave e convites periódicos para manter presença ativa.
                  </span>
                </label>
              </div>

              <div className="pt-2 border-t border-white/10 flex flex-col gap-2.5">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  {!isConnected && status !== 'connecting' && (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={onQuickConnect}
                      className="flex-1 min-w-0 max-w-full min-h-[44px] text-xs"
                    >
                      <PlugZap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">Conectar @{activeUsername}</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    onClick={onResetRankings}
                    disabled={!hasAnyData}
                    className="flex-1 min-h-[44px] text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Zerar placares
                  </Button>
                </div>
              </div>

              <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs text-slate-400 tabular-nums">
                <span>
                  Em curtidas: <strong className="text-white">{formatNumberPtBr(likeRankings.length)}</strong>
                </span>
                <span>
                  Em moedas: <strong className="text-white">{formatNumberPtBr(coinRankings.length)}</strong>
                </span>
              </div>
            </div>
          )}
        </SpotlightCard>
      </aside>
      <div className="lg:col-span-12">
        <GameTikTokLiveCaptureSection
          gameId="ranking"
          activeUsername={activeUsername}
          accountId={accountId}
          status={status}
        />
      </div>
    </div>
  );
}
