import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Toaster } from 'sonner';
import { BrandMark } from './components/BrandMark';
import { ConnectionToolbar } from './components/ConnectionToolbar';
import { MetricsStrip } from './components/MetricsStrip';
import { OfflineIndicator } from './components/PWAInstallButton';
import type {
  BroadcastPosition,
  BroadcastTheme,
} from './components/RankingBroadcastCanvas';
import { ServiceLandingView } from './components/ServiceLandingView';
import { SidebarNav, type AppTab } from './components/SidebarNav';
import { FadeSlideIn, GridPatternBackground } from './components/ui/effects';

const AccountPerformanceView = lazy(() =>
  import('./components/AccountPerformanceView').then((m) => ({
    default: m.AccountPerformanceView,
  })),
);
const AdminAuditView = lazy(() =>
  import('./components/AdminAuditView').then((m) => ({
    default: m.AdminAuditView,
  })),
);
const AuthView = lazy(() =>
  import('./components/AuthView').then((m) => ({ default: m.AuthView })),
);
const ChatAndGiftsView = lazy(() =>
  import('./components/ChatAndGiftsView').then((m) => ({
    default: m.ChatAndGiftsView,
  })),
);
const CreditsPaymentsView = lazy(() =>
  import('./components/CreditsPaymentsView').then((m) => ({
    default: m.CreditsPaymentsView,
  })),
);
const EventFeedView = lazy(() =>
  import('./components/EventFeedView').then((m) => ({
    default: m.EventFeedView,
  })),
);
const GamesHubView = lazy(() =>
  import('./components/GamesHubView').then((m) => ({
    default: m.GamesHubView,
  })),
);
const RankingView = lazy(() =>
  import('./components/RankingView').then((m) => ({
    default: m.RankingView,
  })),
);
const RoomInfoView = lazy(() =>
  import('./components/RoomInfoView').then((m) => ({
    default: m.RoomInfoView,
  })),
);
const SpiralTowerGameView = lazy(() =>
  import('./components/SpiralTowerGameView').then((m) => ({
    default: m.SpiralTowerGameView,
  })),
);

function ViewLoadingFallback({ dark = false }: { dark?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`min-h-[320px] w-full flex flex-col items-center justify-center gap-3 rounded-2xl border p-8 ${
        dark
          ? 'bg-slate-950/90 border-slate-800 text-slate-300'
          : 'bg-white/90 border-slate-200 text-slate-600'
      }`}
    >
      <div
        className={`h-8 w-8 rounded-full border-2 border-t-transparent animate-spin ${
          dark ? 'border-sky-400' : 'border-slate-900'
        }`}
        aria-hidden="true"
      />
      <span className="text-xs font-medium tracking-wide">Carregando módulo...</span>
    </div>
  );
}
import { useAccountAuth } from './hooks/useAccountAuth';
import { useQuizSpeech } from './hooks/useQuizSpeech';
import { useTikTokLive } from './hooks/useTikTokLive';
import type { QuizTtsVoiceName } from './types/tiktok';
import { DEFAULT_GAME_TITLE } from './utils/quizHelpers';
import { fetchQuizQuestionsFromSupabase } from './utils/quizRepository';
import { DEFAULT_TIKTOK_USERNAME, sanitizeUsername } from './utils/tiktokHelpers';

type PublicScreen = 'landing' | 'login' | 'register';

function readInitialBroadcastParams() {
  const params = new URLSearchParams(window.location.search);
  const tower3DMode = params.get('view') === 'tower-3d';
  const towerFullscreenMode = params.get('view') === 'tower-fullscreen';
  const themeParam = params.get('theme');
  const posParam = params.get('pos');
  const titleParam = params.get('title');

  const theme: BroadcastTheme =
    themeParam === 'light' || themeParam === 'chroma' ? themeParam : 'dark';
  const position: BroadcastPosition =
    posParam === 'center' || posParam === 'bottom' ? posParam : 'top';

  return {
    tower3DMode,
    towerFullscreenMode,
    theme,
    position,
    title: titleParam?.trim().slice(0, 40) || DEFAULT_GAME_TITLE,
  };
}

function createLiveSessionId(): string {
  return `live-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function App() {
  const {
    token,
    account,
    isAuthenticated,
    authLoading,
    register,
    login,
    recoverPassword,
    completeExternalSession,
    logout,
    replaceAccount,
    updateSettings,
    updateProfile,
    deleteAccount,
    syncLiveSessionMetrics,
    resetMetrics,
    recordTowerVictory,
  } = useAccountAuth();

  const {
    snapshot,
    checkingStatus,
    checkResult,
    validationError,
    setValidationError,
    quizNotice,
    clearCheckResult,
    connect,
    disconnect,
    clearEvents,
    checkStatus,
    setQuizQuestion,
    setQuizPool,
    startQuizBattery,
    pauseQuizBattery,
    triggerQuizIntermission,
    setQuizRevealed,
    resetQuizVotes,
    resetQuizScoreboard,
  } = useTikTokLive();

  const initialBroadcast = readInitialBroadcastParams();
  const [paymentReturnParams] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      tab: params.get('tab'),
      orderId: params.get('order'),
      paymentId: params.get('payment_id') || params.get('collection_id'),
    };
  });
  const [publicScreen, setPublicScreen] = useState<PublicScreen>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('tiktok_oauth_error') || params.get('tab') === 'credits' ? 'login' : 'landing';
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    paymentReturnParams.tab === 'credits' ? 'credits' : 'games',
  );
  const [standaloneTower3D, setStandaloneTower3D] = useState(initialBroadcast.tower3DMode);
  const [towerFullscreenMode, setTowerFullscreenMode] = useState(
    initialBroadcast.towerFullscreenMode,
  );
  const [broadcastTheme, setBroadcastTheme] = useState<BroadcastTheme>(initialBroadcast.theme);
  const [broadcastPosition, setBroadcastPosition] = useState<BroadcastPosition>(
    initialBroadcast.position,
  );
  const [broadcastTitle, setBroadcastTitle] = useState(initialBroadcast.title);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceName, setVoiceName] = useState<QuizTtsVoiceName>('antonio_normal');
  const [antiIdleEnabled, setAntiIdleEnabled] = useState(true);
  const [antiIdleSoundEnabled, setAntiIdleSoundEnabled] = useState(true);
  const [usernameInput, setUsernameInput] = useState(DEFAULT_TIKTOK_USERNAME);

  // Hydrate studio settings from the authenticated account on login / account switch
  const hydratedAccountIdRef = useRef<string | null>(null);
  const skipNextSettingsSyncRef = useRef(false);

  useEffect(() => {
    if (!account) {
      hydratedAccountIdRef.current = null;
      return;
    }
    if (hydratedAccountIdRef.current === account.id) return;

    hydratedAccountIdRef.current = account.id;
    skipNextSettingsSyncRef.current = true;
    setUsernameInput(
      account.settings.tiktokUsername || DEFAULT_TIKTOK_USERNAME,
    );
    const savedTitle = account.settings.broadcastTitle?.trim();
    setBroadcastTitle(
      !savedTitle || savedTitle === 'Ranking ao Vivo' ? DEFAULT_GAME_TITLE : savedTitle,
    );
    setBroadcastTheme(account.settings.broadcastTheme || 'dark');
    setBroadcastPosition(account.settings.broadcastPosition || 'top');
    setVoiceEnabled(account.settings.voiceEnabled);
    setVoiceName(account.settings.voiceName || 'antonio_normal');
    setAntiIdleEnabled(account.settings.antiIdleEnabled);
    setAntiIdleSoundEnabled(account.settings.antiIdleSoundEnabled);
    if (account.isAdmin && account.id === 'usr_admin_auditor') {
      setActiveTab('admin');
    }
  }, [account]);

  // Persist setting changes back to the logged-in account (debounced)
  useEffect(() => {
    if (!isAuthenticated) return;
    if (skipNextSettingsSyncRef.current) {
      skipNextSettingsSyncRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      void updateSettings({
        tiktokUsername: usernameInput.replace(/^@+/, '').trim() || DEFAULT_TIKTOK_USERNAME,
        broadcastTitle: broadcastTitle.trim() || DEFAULT_GAME_TITLE,
        broadcastTheme,
        broadcastPosition,
        voiceEnabled,
        voiceName,
        antiIdleEnabled,
        antiIdleSoundEnabled,
      });
    }, 450);

    return () => window.clearTimeout(timer);
  }, [
    isAuthenticated,
    usernameInput,
    broadcastTitle,
    broadcastTheme,
    broadcastPosition,
    voiceEnabled,
    voiceName,
    antiIdleEnabled,
    antiIdleSoundEnabled,
    updateSettings,
  ]);

  // Live session tracking refs for per-account performance persistence
  const liveSessionIdRef = useRef<string>(createLiveSessionId());
  const liveSessionStartedAtRef = useRef<number>(Date.now());
  const peakViewersRef = useRef<number>(0);
  const prevStatusRef = useRef(snapshot.status);

  useEffect(() => {
    if (snapshot.stats.viewerCount > peakViewersRef.current) {
      peakViewersRef.current = snapshot.stats.viewerCount;
    }
  }, [snapshot.stats.viewerCount]);

  const buildCurrentSessionPayload = useCallback(() => {
    const startedAt = snapshot.connectedAt ?? liveSessionStartedAtRef.current;
    const elapsedMin = Math.max(
      1,
      Math.round((Date.now() - startedAt) / 60_000),
    );
    return {
      sessionId: liveSessionIdRef.current,
      tiktokUsername:
        snapshot.username ||
        usernameInput.replace(/^@+/, '').trim() ||
        DEFAULT_TIKTOK_USERNAME,
      startedAt,
      durationMinutes: snapshot.status === 'connected' ? elapsedMin : 0,
      peakViewers: Math.max(peakViewersRef.current, snapshot.stats.viewerCount),
      roundsPlayed: snapshot.quiz.heroesTotalRounds + snapshot.quiz.villainTotalRounds,
      heroesWins: snapshot.quiz.heroesTotalRounds,
      villainWins: snapshot.quiz.villainTotalRounds,
      giftsReceived: snapshot.stats.giftCount,
      diamondsEarned: snapshot.stats.diamondCount,
      likesReceived: snapshot.stats.likeCount,
      newFollowers: snapshot.stats.followCount,
    };
  }, [snapshot, usernameInput]);

  // Start fresh session ID upon connecting; sync immediately when disconnecting
  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = snapshot.status;

    if (snapshot.status === 'connected' && prev !== 'connected') {
      liveSessionIdRef.current = createLiveSessionId();
      liveSessionStartedAtRef.current = snapshot.connectedAt ?? Date.now();
      peakViewersRef.current = snapshot.stats.viewerCount;
      return;
    }

    if (prev === 'connected' && snapshot.status !== 'connected' && isAuthenticated) {
      void syncLiveSessionMetrics(buildCurrentSessionPayload());
    }
  }, [
    snapshot.status,
    snapshot.connectedAt,
    snapshot.stats.viewerCount,
    isAuthenticated,
    syncLiveSessionMetrics,
    buildCurrentSessionPayload,
  ]);

  // Auto-sync live metrics every 60s while connected
  useEffect(() => {
    if (!isAuthenticated || snapshot.status !== 'connected') return;
    const id = window.setInterval(() => {
      void syncLiveSessionMetrics(buildCurrentSessionPayload());
    }, 60_000);
    return () => window.clearInterval(id);
  }, [isAuthenticated, snapshot.status, syncLiveSessionMetrics, buildCurrentSessionPayload]);

  // Sync after each scored round finishes
  const scoredTotal = snapshot.quiz.heroesTotalRounds + snapshot.quiz.villainTotalRounds;
  useEffect(() => {
    if (!isAuthenticated || snapshot.status !== 'connected' || scoredTotal === 0) return;
    void syncLiveSessionMetrics(buildCurrentSessionPayload());
  }, [
    isAuthenticated,
    snapshot.status,
    scoredTotal,
    syncLiveSessionMetrics,
    buildCurrentSessionPayload,
  ]);

  const shouldSpeakHere = isAuthenticated && activeTab === 'ranking';
  const {
    speakCurrentQuestion,
    unlockAudio,
    autoplayBlocked,
    ttsError,
  } = useQuizSpeech(snapshot.quiz, voiceEnabled && shouldSpeakHere, voiceName, {
    enabled: antiIdleEnabled,
    soundEnabled: antiIdleSoundEnabled,
    connected: snapshot.status === 'connected',
  });

  useEffect(() => {
    document.body.dataset.liveStatus = snapshot.status;
  }, [snapshot.status]);

  // Hydrate Supabase question bank into the server quiz pool
  useEffect(() => {
    let active = true;
    void fetchQuizQuestionsFromSupabase().then((res) => {
      if (!active) return;
      if (res.questions.length > 0) {
        void setQuizPool(res.questions);
      }
    });
    return () => {
      active = false;
    };
  }, [setQuizPool]);

  useEffect(() => {
    if (!towerFullscreenMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTowerFullscreenMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [towerFullscreenMode]);

  const handleUsernameChange = (value: string) => {
    setUsernameInput(value);
    if (validationError) setValidationError(null);
  };

  const handleConnect = async () => {
    const sanitized = sanitizeUsername(usernameInput);
    if (!sanitized.ok) {
      setValidationError(sanitized.error);
      return;
    }
    const cleanUsername = sanitized.username;

    void connect(cleanUsername, {
      processInitialData: true,
      enableExtendedGiftInfo: false,
      authToken: token,
    });
  };

  const handleCheckStatus = async () => {
    const sanitized = sanitizeUsername(usernameInput);
    if (!sanitized.ok) {
      setValidationError(sanitized.error);
      return;
    }
    const cleanUsername = sanitized.username;
    await checkStatus(cleanUsername);
  };

  const handleLogout = () => {
    void logout();
    setPublicScreen('landing');
    setActiveTab('games');
  };

  const normalizedInputUsername =
    usernameInput.replace(/^@+/, '').trim() || DEFAULT_TIKTOK_USERNAME;

  // 1a. Direct Fullscreen Mode for Torre Espiral 3D (?view=tower-fullscreen outside active tower view)
  const isTowerMountedInPlace =
    standaloneTower3D || (isAuthenticated && Boolean(account) && activeTab === 'tower');
  if (towerFullscreenMode && !isTowerMountedInPlace) {
    return (
      <div className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-slate-950 flex items-center justify-center">
        <Suspense fallback={<ViewLoadingFallback dark />}>
          <SpiralTowerGameView
            status={snapshot.status}
            activeUsername={snapshot.username || account?.tiktokBinding?.username || normalizedInputUsername}
            events={snapshot.events}
            recentGifts={snapshot.recentGifts}
            likeRankings={snapshot.likeRankings}
            coinRankings={snapshot.coinRankings}
            availableGifts={snapshot.roomMetadata?.availableGifts}
            accountVictories={account?.metrics.totalTowerVictories}
            isFullscreen
            onExitFullscreen={() => setTowerFullscreenMode(false)}
            onPersistVictory={(total) => {
              if (isAuthenticated) {
                void recordTowerVictory(total);
              }
            }}
          />
        </Suspense>
        <OfflineIndicator />
      </div>
    );
  }

  // 1b. Standalone 3D Spiral Tower Mode (/?view=tower-3d or opened from Landing Page)
  if (standaloneTower3D) {
    return (
      <div className="min-h-screen bg-[#FAFAFA] text-slate-900 flex flex-col">
        <header className="sticky top-0 z-20 bg-white/95 border-b border-slate-200 px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setStandaloneTower3D(false)}
              className="shrink-0 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Voltar ao site
            </button>
            <BrandMark size="sm" className="hidden sm:inline-flex shrink-0" />
            <span className="text-xs sm:text-sm font-bold text-slate-950 truncate">
              Torre Espiral 3D — 2.000 Degraus
            </span>
          </div>
          <span className="text-xs font-medium text-slate-500 shrink-0 max-w-[110px] sm:max-w-none truncate">
            @{snapshot.username || normalizedInputUsername}
          </span>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6">
          <Suspense fallback={<ViewLoadingFallback />}>
            <SpiralTowerGameView
              status={snapshot.status}
              activeUsername={snapshot.username || normalizedInputUsername}
              events={snapshot.events}
              recentGifts={snapshot.recentGifts}
              likeRankings={snapshot.likeRankings}
              coinRankings={snapshot.coinRankings}
              availableGifts={snapshot.roomMetadata?.availableGifts}
              accountVictories={account?.metrics.totalTowerVictories}
              isFullscreen={towerFullscreenMode}
              onEnterFullscreen={() => setTowerFullscreenMode(true)}
              onExitFullscreen={() => setTowerFullscreenMode(false)}
              onPersistVictory={(total) => {
                if (isAuthenticated) {
                  void recordTowerVictory(total);
                }
              }}
            />
          </Suspense>
        </main>
        <OfflineIndicator />
      </div>
    );
  }

  // 2. Public Views: Service Showcase Landing & Login/Registration
  if (!isAuthenticated || !account) {
    return (
      <>
        {publicScreen === 'landing' ? (
          <ServiceLandingView
            onOpenLogin={() => setPublicScreen('login')}
            onOpenRegister={() => setPublicScreen('register')}
            onOpenTower3D={() => setStandaloneTower3D(true)}
          />
        ) : (
          <Suspense fallback={<ViewLoadingFallback />}>
            <AuthView
              initialMode={publicScreen === 'register' ? 'register' : 'login'}
              loading={authLoading}
              onLogin={login}
              onRegister={register}
              onRecoverPassword={recoverPassword}
              onCompleteExternalAuth={completeExternalSession}
              onBackToServices={() => setPublicScreen('landing')}
            />
          </Suspense>
        )}
        <OfflineIndicator />
      </>
    );
  }

  const effectiveActiveUsername =
    snapshot.status === 'connected' ||
    snapshot.status === 'connecting' ||
    snapshot.status === 'reconnecting'
      ? snapshot.username || normalizedInputUsername
      : normalizedInputUsername;

  // 3. Authenticated Studio Dashboard with Retractable Left Sidebar (no TopBar)
  return (
    <div id="top" className="relative min-h-screen flex bg-[#FAFAFA] text-slate-900">
      <GridPatternBackground />

      <SidebarNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        accountDisplayName={account.displayName}
        isAdmin={Boolean(account.isAdmin)}
        activeUsername={effectiveActiveUsername}
        connectionStatus={snapshot.status}
        onLogout={handleLogout}
        hidden={towerFullscreenMode}
      />

      <main
        className={`relative flex-1 min-w-0 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-[72px] lg:pt-6 pb-8 space-y-6 ${
          towerFullscreenMode ? 'z-50' : 'z-10'
        }`}
      >
        {activeTab !== 'credits' && (
          <>
            <ConnectionToolbar
              usernameInput={usernameInput}
              onUsernameChange={handleUsernameChange}
              tiktokBinding={account.tiktokBinding}
              status={snapshot.status}
              activeUsername={effectiveActiveUsername}
              connectedAt={snapshot.connectedAt}
              checkingStatus={checkingStatus}
              checkResult={checkResult}
              validationError={validationError}
              lastError={snapshot.lastError}
              onConnect={() => void handleConnect()}
              onDisconnect={() => void disconnect()}
              onCheckStatus={() => void handleCheckStatus()}
              onDismissCheckResult={clearCheckResult}
            />

            <MetricsStrip stats={snapshot.stats} />
          </>
        )}

        <FadeSlideIn keyId={activeTab}>
          <Suspense fallback={<ViewLoadingFallback />}>
            {activeTab === 'games' && (
              <GamesHubView
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                totalTowerVictories={account.metrics.totalTowerVictories}
                totalQuizRounds={account.metrics.totalRoundsPlayed}
                onSelectGame={(gameId) => setActiveTab(gameId)}
              />
            )}

            {activeTab === 'ranking' && (
              <RankingView
                authToken={token}
                likeRankings={snapshot.likeRankings}
                coinRankings={snapshot.coinRankings}
                recentGifts={snapshot.recentGifts}
                recentFollowers={snapshot.recentFollowers}
                recentMembers={snapshot.recentMembers}
                quiz={snapshot.quiz}
                quizNotice={quizNotice}
                voiceEnabled={voiceEnabled}
                voiceName={voiceName}
                autoplayBlocked={autoplayBlocked}
                ttsError={ttsError}
                onToggleVoice={() => setVoiceEnabled((prev) => !prev)}
                onVoiceNameChange={setVoiceName}
                onUnlockAudio={unlockAudio}
                onSpeakQuestionNow={speakCurrentQuestion}
                status={snapshot.status}
                stats={snapshot.stats}
                roomMetadata={snapshot.roomMetadata}
                activeUsername={effectiveActiveUsername}
                broadcastTitle={broadcastTitle}
                onBroadcastTitleChange={setBroadcastTitle}
                broadcastTheme={broadcastTheme}
                onBroadcastThemeChange={setBroadcastTheme}
                broadcastPosition={broadcastPosition}
                onBroadcastPositionChange={setBroadcastPosition}
                antiIdleEnabled={antiIdleEnabled}
                onAntiIdleEnabledChange={setAntiIdleEnabled}
                antiIdleSoundEnabled={antiIdleSoundEnabled}
                onAntiIdleSoundEnabledChange={setAntiIdleSoundEnabled}
                onSelectQuizQuestion={(question, startTimer) =>
                  void setQuizQuestion(question, startTimer)
                }
                onSyncQuizPool={(questions) => void setQuizPool(questions)}
                onStartQuizBattery={() => void startQuizBattery()}
                onPauseQuizBattery={() => void pauseQuizBattery()}
                onTriggerQuizIntermission={() => void triggerQuizIntermission()}
                onToggleQuizReveal={(revealed) => void setQuizRevealed(revealed)}
                onResetQuizVotes={() => void resetQuizVotes()}
                onResetQuizScoreboard={() => void resetQuizScoreboard()}
                onResetRankings={() => void clearEvents()}
                onQuickConnect={handleConnect}
              />
            )}

            {activeTab === 'tower' && (
              <SpiralTowerGameView
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                events={snapshot.events}
                recentGifts={snapshot.recentGifts}
                likeRankings={snapshot.likeRankings}
                coinRankings={snapshot.coinRankings}
                availableGifts={snapshot.roomMetadata?.availableGifts}
                accountVictories={account.metrics.totalTowerVictories}
                isFullscreen={towerFullscreenMode}
                onEnterFullscreen={() => setTowerFullscreenMode(true)}
                onExitFullscreen={() => setTowerFullscreenMode(false)}
                onPersistVictory={(total) => void recordTowerVictory(total)}
              />
            )}

            {activeTab === 'credits' && (
              <CreditsPaymentsView
                authToken={token}
                account={account}
                initialReturnOrderId={paymentReturnParams.orderId}
                initialReturnPaymentId={paymentReturnParams.paymentId}
                onAccountUpdated={replaceAccount}
              />
            )}

            {activeTab === 'performance' && (
              <AccountPerformanceView
                account={account}
                currentSessionActive={snapshot.status === 'connected'}
                onSyncCurrentSession={async () => {
                  await syncLiveSessionMetrics(buildCurrentSessionPayload());
                }}
                onResetMyMetrics={resetMetrics}
                onUpdateProfile={updateProfile}
                onDeleteAccount={deleteAccount}
              />
            )}

            {activeTab === 'admin' && account.isAdmin && (
              <AdminAuditView authToken={token} currentAdminId={account.id} />
            )}

            {activeTab === 'feed' && (
              <EventFeedView
                events={snapshot.events}
                topGifters={snapshot.topGifters}
                status={snapshot.status}
                activeUsername={normalizedInputUsername}
                onClearEvents={() => void clearEvents()}
                onQuickConnect={handleConnect}
              />
            )}

            {activeTab === 'chat' && (
              <ChatAndGiftsView
                events={snapshot.events}
                activeUsername={effectiveActiveUsername}
                connectionStatus={snapshot.status}
              />
            )}

            {activeTab === 'room' && (
              <RoomInfoView
                roomMetadata={snapshot.roomMetadata}
                activeUsername={snapshot.username}
              />
            )}
          </Suspense>
        </FadeSlideIn>
      </main>

      <OfflineIndicator />
      <Toaster position="bottom-right" richColors />
    </div>
  );
}
