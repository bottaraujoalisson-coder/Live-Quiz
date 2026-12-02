import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { ConnectionToolbar } from './components/ConnectionToolbar';
import { PlatformGlobalChrome } from './components/GlobalChrome';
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
import type {
  AccountDefaultGameTab,
  UserAccountPublic,
  UserAccountSettings,
} from './types/account';
import type { LivePixUserSettings } from './types/livepix';
import type { QuizTtsVoiceName } from './types/tiktok';
import { createEmptyTimeWallet } from './utils/hoursHelpers';
import {
  createDefaultLivePixSettings,
  sanitizeLivePixSettings,
} from './utils/livepixHelpers';
import { DEFAULT_GAME_TITLE } from './utils/quizHelpers';
import { fetchQuizQuestionsFromSupabase } from './utils/quizRepository';
import { DEFAULT_TIKTOK_USERNAME, sanitizeUsername } from './utils/tiktokHelpers';

const AdminAuditView = lazy(() =>
  import('./components/AdminAuditView').then((m) => ({
    default: m.AdminAuditView,
  })),
);
const AuthView = lazy(() =>
  import('./components/AuthView').then((m) => ({ default: m.AuthView })),
);
const CreditsPaymentsView = lazy(() =>
  import('./components/CreditsPaymentsView').then((m) => ({
    default: m.CreditsPaymentsView,
  })),
);
const GamesHubView = lazy(() =>
  import('./components/GamesHubView').then((m) => ({
    default: m.GamesHubView,
  })),
);
const LiveConfigView = lazy(() =>
  import('./components/LiveConfigView').then((m) => ({
    default: m.LiveConfigView,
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

  const [livepixSettings, setLivepixSettings] = useState<LivePixUserSettings>(() =>
    createDefaultLivePixSettings(),
  );
  const [livepixReloadNonce, setLivepixReloadNonce] = useState(0);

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
    subscribeLiveEvents,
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
  const [defaultGameTab, setDefaultGameTab] = useState<AccountDefaultGameTab>('ranking');
  const [cameraEnabledByDefault, setCameraEnabledByDefault] = useState(false);
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [processInitialData, setProcessInitialData] = useState(true);
  const [towerAutoPlay, setTowerAutoPlay] = useState(false);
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

  const { setSplitPreset: setLiveCameraSplitPreset, setMirrored: setLiveCameraMirrored } = liveCamera;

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
    setDefaultGameTab(account.settings.defaultGameTab === 'tower' ? 'tower' : 'ranking');
    setCameraEnabledByDefault(Boolean(account.settings.cameraEnabledByDefault));
    setAutoReconnect(account.settings.autoReconnect ?? true);
    setProcessInitialData(account.settings.processInitialData ?? true);
    setTowerAutoPlay(Boolean(account.settings.towerAutoPlay));
    setLivepixSettings(sanitizeLivePixSettings(account.settings.livepix, undefined));
    if (
      account.settings.cameraSplitPreset === 'compact' ||
      account.settings.cameraSplitPreset === 'standard' ||
      account.settings.cameraSplitPreset === 'balanced'
    ) {
      setLiveCameraSplitPreset(account.settings.cameraSplitPreset);
    }
    if (typeof account.settings.cameraMirrored === 'boolean') {
      setLiveCameraMirrored(account.settings.cameraMirrored);
    }
    if (account.isAdmin && account.id === 'usr_admin_auditor') {
      setActiveTab('admin');
    }
  }, [account, setLiveCameraSplitPreset, setLiveCameraMirrored]);

  const buildCurrentSettingsPatch = useCallback(
    (extra?: Partial<UserAccountSettings>): Partial<UserAccountSettings> => ({
      tiktokUsername: usernameInput.replace(/^@+/, '').trim() || DEFAULT_TIKTOK_USERNAME,
      broadcastTitle: broadcastTitle.trim() || DEFAULT_GAME_TITLE,
      broadcastTheme,
      broadcastPosition,
      voiceEnabled,
      voiceName,
      antiIdleEnabled,
      antiIdleSoundEnabled,
      defaultGameTab,
      cameraEnabledByDefault,
      cameraSplitPreset: liveCamera.splitPreset,
      cameraMirrored: liveCamera.mirrored,
      autoReconnect,
      processInitialData,
      towerAutoPlay,
      livepix: livepixSettings,
      ...(extra ?? {}),
    }),
    [
      usernameInput,
      broadcastTitle,
      broadcastTheme,
      broadcastPosition,
      voiceEnabled,
      voiceName,
      antiIdleEnabled,
      antiIdleSoundEnabled,
      defaultGameTab,
      cameraEnabledByDefault,
      liveCamera.splitPreset,
      liveCamera.mirrored,
      autoReconnect,
      processInitialData,
      towerAutoPlay,
      livepixSettings,
    ],
  );

  const handleSaveAllSettings = useCallback(
    async (extra?: Partial<UserAccountSettings>): Promise<boolean> => {
      if (!isAuthenticated) return false;
      const ok = await updateSettings(buildCurrentSettingsPatch(extra));
      return Boolean(ok);
    },
    [isAuthenticated, updateSettings, buildCurrentSettingsPatch],
  );

  useEffect(() => {
    if (!isAuthenticated) return;
    if (skipNextSettingsSyncRef.current) {
      skipNextSettingsSyncRef.current = false;
      return;
    }

    const timer = window.setTimeout(() => {
      void updateSettings(buildCurrentSettingsPatch());
    }, 450);

    return () => window.clearTimeout(timer);
  }, [isAuthenticated, buildCurrentSettingsPatch, updateSettings]);

  const prevStatusRef = useRef(snapshot.status);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = snapshot.status;

    if (snapshot.status === 'connected' && prev !== 'connected') {
      void refreshAccountSnapshot();
      return;
    }

    if (prev === 'connected' && snapshot.status !== 'connected' && isAuthenticated) {
      void refreshAccountSnapshot();
    }
  }, [snapshot.status, isAuthenticated, refreshAccountSnapshot]);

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

    if (!hasValidSync) {
      setValidationError(
        'Sincronize seu perfil primeiro clicando em SINCRONIZAR TIKTOK para confirmar que a live está efetivamente ao vivo.',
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
      processInitialData,
      enableExtendedGiftInfo: false,
      authToken: token,
      ...(verifiedSync ? { liveSyncToken: verifiedSync.syncToken } : {}),
    });
  };

  const handleDisconnectLive = useCallback(
    async (customReason?: string) => {
      await disconnect();
      clearSyncVerification();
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
            body: JSON.stringify({
              reason: customReason || 'Sessão encerrada pelo streamer.',
            }),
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
    },
    [disconnect, clearSyncVerification, isAuthenticated, token, replaceAccount],
  );

  const isGameTab = (tab: AppTab): boolean => tab === 'ranking' || tab === 'tower';

  const handleTabChange = useCallback(
    (nextTab: AppTab) => {
      if (nextTab === activeTab) return;
      const leavingActiveGameTab = isGameTab(activeTab) && nextTab !== activeTab;
      const hasLiveSession =
        snapshot.status === 'connected' ||
        snapshot.status === 'connecting' ||
        snapshot.status === 'reconnecting';

      if (leavingActiveGameTab) {
        setTowerFullscreenMode(false);
        if (hasLiveSession) {
          void handleDisconnectLive('Transmissão encerrada automaticamente ao sair da aba do jogo.');
          toast.info('A transmissão vinculada ao jogo foi encerrada com segurança ao sair da aba.');
        }
      }
      setActiveTab(nextTab);
    },
    [activeTab, snapshot.status, handleDisconnectLive],
  );

  // Automatic safety guard: if activeTab is ever outside a game tab while a live session is active, terminate it cleanly
  useEffect(() => {
    if (isGameTab(activeTab)) return;
    if (
      snapshot.status === 'connected' ||
      snapshot.status === 'connecting' ||
      snapshot.status === 'reconnecting'
    ) {
      void handleDisconnectLive('Transmissão encerrada automaticamente fora da aba do jogo.');
    }
  }, [activeTab, snapshot.status, handleDisconnectLive]);

  const handleLogout = async () => {
    if (
      snapshot.status === 'connected' ||
      snapshot.status === 'connecting' ||
      snapshot.status === 'reconnecting'
    ) {
      await handleDisconnectLive('Sessão encerrada ao sair da conta.');
    }
    setTowerFullscreenMode(false);
    liveCamera.disableCamera();
    await logout();
    setPublicScreen('landing');
    setActiveTab('games');
  };

  const handleDeleteAccount = async (): Promise<boolean> => {
    const ok = await deleteAccount();
    if (ok) {
      setTowerFullscreenMode(false);
      liveCamera.disableCamera();
      setPublicScreen('landing');
      setActiveTab('games');
    }
    return ok;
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
        onTabChange={handleTabChange}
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
        {(activeTab === 'ranking' || activeTab === 'tower') && (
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
            onNavigateCredits={() => handleTabChange('credits')}
            onOpenLiveConfig={() => handleTabChange('live-config')}
            livepixEnabled={livepixSettings.enabled}
            isAdmin={Boolean(account.isAdmin || account.unlimitedAccess)}
          />
        )}

        <FadeSlideIn keyId={activeTab}>
          <Suspense fallback={<ViewLoadingFallback />}>
            {activeTab === 'live-config' && (
              <LiveConfigView
                authToken={token}
                account={account}
                usernameInput={usernameInput}
                onUsernameChange={handleUsernameChange}
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                browserOnline={browserOnline}
                checkingStatus={checkingStatus}
                syncState={syncState}
                verifiedSync={verifiedSync}
                validationError={validationError}
                onSyncTikTok={() => void handleSyncTikTok()}
                onConnect={() => void handleConnect()}
                onDisconnect={() => void handleDisconnectLive()}
                onOpenGame={(tab) => handleTabChange(tab)}
                camera={liveCamera}
                broadcastTitle={broadcastTitle}
                onBroadcastTitleChange={setBroadcastTitle}
                broadcastTheme={broadcastTheme}
                onBroadcastThemeChange={setBroadcastTheme}
                broadcastPosition={broadcastPosition}
                onBroadcastPositionChange={setBroadcastPosition}
                voiceEnabled={voiceEnabled}
                onVoiceEnabledChange={setVoiceEnabled}
                voiceName={voiceName}
                onVoiceNameChange={setVoiceName}
                antiIdleEnabled={antiIdleEnabled}
                onAntiIdleEnabledChange={setAntiIdleEnabled}
                antiIdleSoundEnabled={antiIdleSoundEnabled}
                onAntiIdleSoundEnabledChange={setAntiIdleSoundEnabled}
                defaultGameTab={defaultGameTab}
                onDefaultGameTabChange={setDefaultGameTab}
                cameraEnabledByDefault={cameraEnabledByDefault}
                onCameraEnabledByDefaultChange={setCameraEnabledByDefault}
                autoReconnect={autoReconnect}
                onAutoReconnectChange={setAutoReconnect}
                processInitialData={processInitialData}
                onProcessInitialDataChange={setProcessInitialData}
                towerAutoPlay={towerAutoPlay}
                onTowerAutoPlayChange={setTowerAutoPlay}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
                onReloadLivePixWidget={() => setLivepixReloadNonce((n) => n + 1)}
                onLivePixSettingsChange={(patch) =>
                  setLivepixSettings((prev) => sanitizeLivePixSettings(prev, patch))
                }
                onSaveAllSettings={handleSaveAllSettings}
                onUpdateProfile={updateProfile}
                onDeleteAccount={handleDeleteAccount}
              />
            )}

            {activeTab === 'games' && (
              <GamesHubView
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                onSelectGame={(gameId) => handleTabChange(gameId)}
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
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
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
                maxLoveCombo={snapshot.maxLoveCombo}
                availableGifts={snapshot.roomMetadata?.availableGifts}
                isFullscreen={towerFullscreenMode}
                onEnterFullscreen={() => setTowerFullscreenMode(true)}
                onExitFullscreen={() => setTowerFullscreenMode(false)}
                subscribeLiveEvents={subscribeLiveEvents}
                onOpenLiveConfig={() => handleTabChange('live-config')}
                camera={liveCamera}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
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
          </Suspense>
        </FadeSlideIn>
      </main>

      <OfflineIndicator />
      <PlatformGlobalChrome hideWhatsApp={towerFullscreenMode} hideFooter={towerFullscreenMode} />
      <Toaster position="bottom-right" richColors theme="dark" />
    </div>
  );
}
