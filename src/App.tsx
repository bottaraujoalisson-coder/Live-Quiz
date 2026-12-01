import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { ConnectionToolbar } from './components/ConnectionToolbar';
import { PlatformGlobalChrome } from './components/GlobalChrome';
import { MetricsStrip } from './components/MetricsStrip';
import { OfflineIndicator } from './components/PWAInstallButton';
import type {
  BroadcastPosition,
  BroadcastTheme,
} from './components/RankingBroadcastCanvas';
import { ServiceLandingView } from './components/ServiceLandingView';
import { SidebarNav, type AppTab } from './components/SidebarNav';
import { FadeSlideIn, GridPatternBackground } from './components/ui/effects';
import { useAccountAuth } from './hooks/useAccountAuth';
import { useLiveCamera } from './hooks/useLiveCamera';
import { useQuizSpeech } from './hooks/useQuizSpeech';
import { useTikTokLive } from './hooks/useTikTokLive';
import type { UserAccountPublic } from './types/account';
import type { QuizTtsVoiceName } from './types/tiktok';
import { createEmptyTimeWallet } from './utils/hoursHelpers';
import { DEFAULT_GAME_TITLE } from './utils/quizHelpers';
import { fetchQuizQuestionsFromSupabase } from './utils/quizRepository';
import { DEFAULT_TIKTOK_USERNAME, sanitizeUsername } from './utils/tiktokHelpers';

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
const PartnershipSection = lazy(() =>
  import('./components/PartnershipSection').then((m) => ({
    default: m.PartnershipSection,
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

function ViewLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[320px] w-full flex flex-col items-center justify-center gap-3 rounded-2xl border bg-[#0F172A]/95 border-white/10 text-slate-300 p-8"
    >
      <div
        className="h-8 w-8 rounded-full border-2 border-rose-500 border-t-transparent animate-spin"
        aria-hidden="true"
      />
      <span className="text-xs font-medium tracking-wide">Carregando módulo...</span>
    </div>
  );
}

type PublicScreen = 'landing' | 'login' | 'register';

function readInitialBroadcastParams() {
  const params = new URLSearchParams(window.location.search);
  const themeParam = params.get('theme');
  const posParam = params.get('pos');
  const titleParam = params.get('title');

  const theme: BroadcastTheme =
    themeParam === 'light' || themeParam === 'chroma' ? themeParam : 'dark';
  const position: BroadcastPosition =
    posParam === 'center' || posParam === 'bottom' ? posParam : 'top';

  return {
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

  const refreshAccountSnapshot = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        account?: UserAccountPublic;
      } | null;
      if (data?.ok && data.account) {
        replaceAccount(data.account);
      }
    } catch {
      // Ignore transient network hiccup
    }
  }, [isAuthenticated, token, replaceAccount]);

  const handleTimeStatusEvent = useCallback(
    (payload: { userId: string; exhausted?: boolean; paused?: boolean; message?: string }) => {
      void refreshAccountSnapshot();
      if (payload.exhausted) {
        toast.error(payload.message || 'Seu saldo de horas disponíveis chegou a zero.');
      } else if (payload.paused) {
        toast.info(
          payload.message ||
            'Oscilação detectada na transmissão. Contagem de horas pausada automaticamente.',
        );
      }
    },
    [refreshAccountSnapshot],
  );

  const {
    snapshot,
    browserOnline,
    checkingStatus,
    syncState,
    verifiedSync,
    checkResult,
    validationError,
    setValidationError,
    quizNotice,
    clearCheckResult,
    clearSyncVerification,
    syncTikTokValidate,
    connect,
    disconnect,
    clearEvents,
    setQuizQuestion,
    setQuizPool,
    startQuizBattery,
    pauseQuizBattery,
    triggerQuizIntermission,
    setQuizRevealed,
    resetQuizVotes,
    resetQuizScoreboard,
  } = useTikTokLive({
    enabled: isAuthenticated,
    authToken: token,
    onTimeStatus: handleTimeStatusEvent,
  });

  const liveCamera = useLiveCamera();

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
    return params.has('tiktok_oauth_error') ||
      params.get('tab') === 'credits' ||
      params.get('view') === 'tower-3d' ||
      params.get('view') === 'tower-fullscreen'
      ? 'login'
      : 'landing';
  });
  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    paymentReturnParams.tab === 'credits' ? 'credits' : 'games',
  );
  const [towerFullscreenMode, setTowerFullscreenMode] = useState(false);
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

  // Clear direct tower bypass params from URL if not authenticated
  useEffect(() => {
    if (isAuthenticated) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('view')) {
      params.delete('view');
      const next = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`,
      );
    }
  }, [isAuthenticated]);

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
    setUsernameInput(account.settings.tiktokUsername || DEFAULT_TIKTOK_USERNAME);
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
    const elapsedMin = Math.max(1, Math.round((Date.now() - startedAt) / 60_000));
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

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = snapshot.status;

    if (snapshot.status === 'connected' && prev !== 'connected') {
      liveSessionIdRef.current = createLiveSessionId();
      liveSessionStartedAtRef.current = snapshot.connectedAt ?? Date.now();
      peakViewersRef.current = snapshot.stats.viewerCount;
      void refreshAccountSnapshot();
      return;
    }

    if (prev === 'connected' && snapshot.status !== 'connected' && isAuthenticated) {
      void syncLiveSessionMetrics(buildCurrentSessionPayload());
      void refreshAccountSnapshot();
    }
  }, [
    snapshot.status,
    snapshot.connectedAt,
    snapshot.stats.viewerCount,
    isAuthenticated,
    syncLiveSessionMetrics,
    buildCurrentSessionPayload,
    refreshAccountSnapshot,
  ]);

  // 15-second authoritative server heartbeat for real-time hour billing & balance HUD
  useEffect(() => {
    if (
      !isAuthenticated ||
      (snapshot.status !== 'connected' &&
        snapshot.status !== 'reconnecting' &&
        snapshot.status !== 'connecting')
    ) {
      return;
    }
    const tick = async () => {
      try {
        const res = await fetch('/api/live/heartbeat', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({}),
        });
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
          exhausted?: boolean;
        } | null;
        if (data?.ok && data.account) {
          replaceAccount(data.account);
        }
        if (data?.exhausted) {
          await disconnect();
          toast.error('Seu saldo de horas chegou a zero e a live foi encerrada automaticamente.');
        }
      } catch {
        // Reconnect loop handles offline gaps safely without charging
      }
    };

    const intervalId = window.setInterval(() => {
      void tick();
    }, 15_000);
    return () => window.clearInterval(intervalId);
  }, [isAuthenticated, snapshot.status, token, replaceAccount, disconnect]);

  // Auto-sync live metrics every 60s while connected
  useEffect(() => {
    if (!isAuthenticated || snapshot.status !== 'connected') return;
    const id = window.setInterval(() => {
      void syncLiveSessionMetrics(buildCurrentSessionPayload());
    }, 60_000);
    return () => window.clearInterval(id);
  }, [isAuthenticated, snapshot.status, syncLiveSessionMetrics, buildCurrentSessionPayload]);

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
  const { speakCurrentQuestion, unlockAudio, autoplayBlocked, ttsError } = useQuizSpeech(
    snapshot.quiz,
    voiceEnabled && shouldSpeakHere,
    voiceName,
    {
      enabled: antiIdleEnabled,
      soundEnabled: antiIdleSoundEnabled,
      connected: snapshot.status === 'connected',
      authToken: token,
    },
  );

  useEffect(() => {
    document.body.dataset.liveStatus = snapshot.status;
  }, [snapshot.status]);

  // Hydrate Supabase question bank into the server quiz pool ONLY when authenticated
  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    void fetchQuizQuestionsFromSupabase(token).then((res) => {
      if (!active) return;
      if (res.questions.length > 0) {
        void setQuizPool(res.questions);
      }
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, token, setQuizPool]);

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
    clearSyncVerification();
  };

  const handleSyncTikTok = async () => {
    const sanitized = sanitizeUsername(usernameInput);
    if (!sanitized.ok) {
      setValidationError(sanitized.error);
      return;
    }
    await syncTikTokValidate(sanitized.username);
  };

  const handleConnect = async () => {
    const sanitized = sanitizeUsername(usernameInput);
    if (!sanitized.ok) {
      setValidationError(sanitized.error);
      return;
    }
    const cleanUsername = sanitized.username;
    const isAdminUser = Boolean(account?.isAdmin || account?.unlimitedAccess);
    const hasValidSync = Boolean(
      verifiedSync &&
        verifiedSync.username.toLowerCase() === cleanUsername.toLowerCase() &&
        verifiedSync.expiresAt > Date.now(),
    );

    if (!isAdminUser && !hasValidSync) {
      setValidationError(
        'Sincronize seu perfil primeiro clicando em SINCRONIZAR TIKTOK para confirmar que a live está ao vivo.',
      );
      return;
    }
    if (!isAdminUser && (account?.timeWallet?.availableSeconds ?? 0) <= 0) {
      setValidationError(
        'Saldo de horas insuficiente (00:00:00). Acesse Horas e Créditos para recarregar.',
      );
      return;
    }

    await connect(cleanUsername, {
      processInitialData: true,
      enableExtendedGiftInfo: false,
      authToken: token,
      ...(hasValidSync && verifiedSync ? { liveSyncToken: verifiedSync.syncToken } : {}),
    });
  };

  const handleDisconnectLive = async () => {
    await disconnect();
    if (isAuthenticated) {
      try {
        const res = await fetch('/api/live/end', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ reason: 'Sessão encerrada pelo streamer.' }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
        } | null;
        if (res.ok && data?.ok && data.account) {
          replaceAccount(data.account);
        }
      } catch {
        // Ignore transient network hiccup on close
      }
    }
  };

  const handleLogout = async () => {
    if (
      snapshot.status === 'connected' ||
      snapshot.status === 'connecting' ||
      snapshot.status === 'reconnecting'
    ) {
      await handleDisconnectLive();
    }
    setTowerFullscreenMode(false);
    liveCamera.disableCamera();
    await logout();
    setPublicScreen('landing');
    setActiveTab('games');
  };

  const normalizedInputUsername =
    usernameInput.replace(/^@+/, '').trim() || DEFAULT_TIKTOK_USERNAME;

  // 1. Mandatory Authentication Gate: Visitors NEVER enter games or test modes without logging in
  if (!isAuthenticated || !account) {
    return (
      <>
        {publicScreen === 'landing' ? (
          <ServiceLandingView
            onOpenLogin={() => setPublicScreen('login')}
            onOpenRegister={() => setPublicScreen('register')}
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
        <PlatformGlobalChrome />
        <Toaster position="bottom-right" richColors theme="dark" />
      </>
    );
  }

  const effectiveActiveUsername =
    snapshot.status === 'connected' ||
    snapshot.status === 'connecting' ||
    snapshot.status === 'reconnecting'
      ? snapshot.username || normalizedInputUsername
      : normalizedInputUsername;

  const accountTimeWallet = account.timeWallet ?? createEmptyTimeWallet();

  // 2. Authenticated Studio Dashboard (Unified Dark Obsidian Visual System)
  return (
    <div id="top" className="relative min-h-screen flex bg-[#070B14] text-slate-100">
      <GridPatternBackground />

      <SidebarNav
        activeTab={activeTab}
        onTabChange={setActiveTab}
        accountDisplayName={account.displayName}
        isAdmin={Boolean(account.isAdmin)}
        activeUsername={effectiveActiveUsername}
        connectionStatus={snapshot.status}
        availableSeconds={accountTimeWallet.availableSeconds}
        onLogout={() => void handleLogout()}
        hidden={towerFullscreenMode}
      />

      <main
        className={`relative flex-1 min-w-0 w-full max-w-7xl mx-auto px-4 sm:px-6 pt-[72px] lg:pt-6 pb-28 sm:pb-24 space-y-6 ${
          towerFullscreenMode ? 'z-50' : 'z-10'
        }`}
      >
        {activeTab !== 'credits' && activeTab !== 'partnership' && activeTab !== 'admin' && (
          <>
            <ConnectionToolbar
              usernameInput={usernameInput}
              onUsernameChange={handleUsernameChange}
              tiktokBinding={account.tiktokBinding}
              timeWallet={accountTimeWallet}
              status={snapshot.status}
              activeUsername={effectiveActiveUsername}
              connectedAt={snapshot.connectedAt}
              browserOnline={browserOnline}
              checkingStatus={checkingStatus}
              syncState={syncState}
              verifiedSync={verifiedSync}
              checkResult={checkResult}
              validationError={validationError}
              lastError={snapshot.lastError}
              onConnect={() => void handleConnect()}
              onDisconnect={() => void handleDisconnectLive()}
              onSyncTikTok={() => void handleSyncTikTok()}
              onDismissCheckResult={clearCheckResult}
              onNavigateCredits={() => setActiveTab('credits')}
              isAdmin={Boolean(account.isAdmin || account.unlimitedAccess)}
              camera={liveCamera}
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
                camera={liveCamera}
              />
            )}

            {activeTab === 'tower' && (
              <SpiralTowerGameView
                authToken={token}
                status={snapshot.status}
                stats={snapshot.stats}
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
                camera={liveCamera}
              />
            )}

            {activeTab === 'credits' && (
              <CreditsPaymentsView
                authToken={token}
                account={account}
                liveStatus={snapshot.status}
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

            {activeTab === 'partnership' && (
              <PartnershipSection
                defaultEmail={account.email}
                defaultDisplayName={account.displayName}
                defaultTikTokUsername={account.settings.tiktokUsername}
                compact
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
      <PlatformGlobalChrome hideWhatsApp={towerFullscreenMode} hideFooter={towerFullscreenMode} />
      <Toaster position="bottom-right" richColors theme="dark" />
    </div>
  );
}
