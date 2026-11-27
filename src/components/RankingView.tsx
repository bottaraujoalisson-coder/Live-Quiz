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
      <section
        aria-label="Pré-visualização da tela 9:16 para live"
        className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col items-center"
      >
        <div className="w-full flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Quiz Heróis × Vilão + Pódios (9:16)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Votação por letra (A, B ou C) no chat, placar por baterias e barra ativa fixa no rodapé
            </p>
          </div>
          <button
            type="button"
            onClick={onEnterCaptureMode}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-600 text-xs sm:text-sm font-semibold text-white hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2"
          >
            <Maximize2 className="w-4 h-4" aria-hidden="true" />
            Abrir Tela 9:16 Limpa
          </button>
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
      </section>

      {/* Right Column: Quiz Studio & Broadcast Controls (5 cols) */}
      <aside className="lg:col-span-5 space-y-6">
        <section
          aria-label="Painel de controle do Quiz e da tela 9:16"
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div
            role="tablist"
            aria-label="Controles do estúdio"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'quiz'}
              onClick={() => setStudioTab('quiz')}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                studioTab === 'quiz'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Quiz ao Vivo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === 'screen'}
              onClick={() => setStudioTab('screen')}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                studioTab === 'screen'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Ajustes da Tela 9:16
            </button>
          </div>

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
                <input
                  id="broadcast-title"
                  type="text"
                  maxLength={40}
                  value={broadcastTitle}
                  onChange={(e) => onBroadcastTitleChange(e.target.value)}
                  placeholder={DEFAULT_GAME_TITLE}
                  className="w-full h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
                />
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Fundo da tela
                </span>
                <div
                  role="group"
                  aria-label="Escolher fundo da tela 9:16"
                  className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => onBroadcastThemeChange('dark')}
                    aria-pressed={broadcastTheme === 'dark'}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      broadcastTheme === 'dark'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Escuro
                  </button>
                  <button
                    type="button"
                    onClick={() => onBroadcastThemeChange('light')}
                    aria-pressed={broadcastTheme === 'light'}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      broadcastTheme === 'light'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Claro
                  </button>
                  <button
                    type="button"
                    onClick={() => onBroadcastThemeChange('chroma')}
                    aria-pressed={broadcastTheme === 'chroma'}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      broadcastTheme === 'chroma'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Chroma
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Posição na tela 9:16
                </span>
                <div
                  role="group"
                  aria-label="Posição vertical do bloco na tela 9:16"
                  className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg"
                >
                  <button
                    type="button"
                    onClick={() => onBroadcastPositionChange('top')}
                    aria-pressed={broadcastPosition === 'top'}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      broadcastPosition === 'top'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Topo
                  </button>
                  <button
                    type="button"
                    onClick={() => onBroadcastPositionChange('center')}
                    aria-pressed={broadcastPosition === 'center'}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      broadcastPosition === 'center'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Centro
                  </button>
                  <button
                    type="button"
                    onClick={() => onBroadcastPositionChange('bottom')}
                    aria-pressed={broadcastPosition === 'bottom'}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      broadcastPosition === 'bottom'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Base
                  </button>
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
                <button
                  type="button"
                  onClick={handleCopyBroadcastUrl}
                  className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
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
                </button>

                <PWAInstallButton
                  variant="outline"
                  label="Instalar Tela 9:16 como atalho"
                  standaloneUrl={standaloneUrl}
                  className="w-full h-10"
                />

                <div className="flex items-center gap-2.5">
                  {!isConnected && status !== 'connecting' && (
                    <button
                      type="button"
                      onClick={onQuickConnect}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <PlugZap className="w-3.5 h-3.5" aria-hidden="true" />
                      Conectar @{activeUsername}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onResetRankings}
                    disabled={!hasAnyData}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Zerar placares
                  </button>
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
        </section>
      </aside>
    </div>
  );
}
