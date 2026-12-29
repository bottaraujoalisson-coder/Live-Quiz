import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Toaster, toast } from 'sonner';
import { applyNoIndexSeo } from '../seo/applySeoHead';
import { lazyWithRetry } from '../utils/lazyWithRetry';
import '../styles/app-tailwind.css';
import { ConnectionToolbar } from './ConnectionToolbar';
import { ErrorBoundary } from './ErrorBoundary';
import { PlatformGlobalChrome } from './GlobalChrome';
import { OfflineIndicator } from './PWAInstallButton';
import { TikTokBindingModal } from './TikTokBindingModal';
import type {
  BroadcastPosition,
  BroadcastTheme,
} from './RankingBroadcastCanvas';
import { SidebarNav, type AppTab } from './SidebarNav';
import { PlatformTutorialModal } from './tutorial/PlatformTutorialModal';
import type { TutorialActionTarget, TutorialTopicId } from './tutorial/tutorialData';
import { FadeSlideIn, GridPatternBackground } from './ui/effects';
import { useLiveCamera } from '../hooks/useLiveCamera';
import { useQuizSpeech } from '../hooks/useQuizSpeech';
import { useTikTokLive } from '../hooks/useTikTokLive';
import type {
  AccountDefaultGameTab,
  AccountStudioSceneGame,
  LiveControlButtonsSettings,
  UserAccountPublic,
  UserAccountSettings,
} from '../types/account';
import type { LivePixUserSettings } from '../types/livepix';
import type { QuizTtsVoiceName } from '../types/tiktok';
import {
  bindAccountTikTokUsername,
  deleteUserAccount,
  logoutAccount,
  updateAccountProfile,
  updateAccountSettings,
} from '../utils/accountApi';
import {
  sanitizeLiveControlButtonsSettings,
} from '../utils/authHelpers';
import {
  SIGNUP_BONUS_WELCOME_MESSAGE,
  createEmptyTimeWallet,
} from '../utils/hoursHelpers';
import {
  isAnyLivePixWidgetEnabled,
  sanitizeLivePixSettings,
} from '../utils/livepixHelpers';
import {
  sanitizeGlobalGiftConfigs,
  type GlobalGiftConfigItem,
} from '../utils/globalGiftConfig';
import {
  sanitizeStudioGameLayoutSettings,
  type StudioGameLayoutSettings,
} from '../utils/gameLayoutHelpers';
import { DEFAULT_GAME_TITLE } from '../utils/quizHelpers';
import { fetchQuizQuestionsFromSupabase } from '../utils/quizRepository';
import {
  PERMANENT_TIKTOK_BINDING_LOCK_MESSAGE,
  REQUIRE_TIKTOK_BINDING_FIRST_MESSAGE,
  extractBoundTikTokHandle,
  resolveAccountBoundHandle,
} from '../utils/tiktokBindingRules';
import { sanitizeUsername } from '../utils/tiktokHelpers';
import {
  emitPlatformGiftFirework,
  shouldTriggerGiftFireworkForLiveEvent,
} from '../game/battleTikTok/giftFireworks';
import { PlatformGiftFireworksLayer } from './battleTikTok/GiftFireworksOverlay';

const AdminAuditView = lazyWithRetry(() =>
  import('./AdminAuditView').then((m) => ({
    default: m.AdminAuditView,
  })),
);
const CreditsPaymentsView = lazyWithRetry(() =>
  import('./CreditsPaymentsView').then((m) => ({
    default: m.CreditsPaymentsView,
  })),
);
const GamesHubView = lazyWithRetry(() =>
  import('./GamesHubView').then((m) => ({
    default: m.GamesHubView,
  })),
);
const LiveConfigView = lazyWithRetry(() =>
  import('./LiveConfigView').then((m) => ({
    default: m.LiveConfigView,
  })),
);
const PartnershipSection = lazyWithRetry(() =>
  import('./PartnershipSection').then((m) => ({
    default: m.PartnershipSection,
  })),
);
const PartnerDashboardView = lazyWithRetry(() =>
  import('./PartnerDashboardView').then((m) => ({
    default: m.PartnerDashboardView,
  })),
);
const RankingView = lazyWithRetry(() =>
  import('./RankingView').then((m) => ({
    default: m.RankingView,
  })),
);
const SpiralTowerGameView = lazyWithRetry(() =>
  import('./SpiralTowerGameView').then((m) => ({
    default: m.SpiralTowerGameView,
  })),
);
const CommunityTowerGameView = lazyWithRetry(() =>
  import('./CommunityTowerGameView').then((m) => ({
    default: m.CommunityTowerGameView,
  })),
);
const FarmFuryGameView = lazyWithRetry(() =>
  import('./FarmFuryGameView').then((m) => ({
    default: m.FarmFuryGameView,
  })),
);
const RankingArenaGameView = lazyWithRetry(() =>
  import('./RankingArenaGameView').then((m) => ({
    default: m.RankingArenaGameView,
  })),
);
const BattleTikTokGameView = lazyWithRetry(() =>
  import('./BattleTikTokGameView').then((m) => ({
    default: m.BattleTikTokGameView,
  })),
);

function StudioViewFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[320px] w-full flex flex-col items-center justify-center gap-3 rounded-2xl border bg-[#121726]/95 border-white/10 text-slate-300 p-8"
    >
      <div
        className="h-8 w-8 rounded-full border-2 border-rose-500 border-t-transparent animate-spin"
        aria-hidden="true"
      />
      <span className="text-xs font-medium tracking-wide">Carregando módulo...</span>
    </div>
  );
}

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

export interface AuthenticatedStudioProps {
  token: string | null;
  account: UserAccountPublic;
  recentSignupBonusGranted?: boolean;
  onDismissSignupBonusBanner?: () => void;
  replaceAccount: (account: UserAccountPublic) => void;
  clearSession: () => void;
  onSignedOut: () => void;
}

export function AuthenticatedStudio({
  token,
  account,
  recentSignupBonusGranted = false,
  onDismissSignupBonusBanner,
  replaceAccount,
  clearSession,
  onSignedOut,
}: AuthenticatedStudioProps) {
  const sessionExpiredHandledRef = useRef(false);
  const signupBonusToastShownRef = useRef(false);

  useEffect(() => {
    if (recentSignupBonusGranted && !signupBonusToastShownRef.current) {
      signupBonusToastShownRef.current = true;
      toast.success(SIGNUP_BONUS_WELCOME_MESSAGE, { duration: 8000 });
    }
  }, [recentSignupBonusGranted]);

  const handleSessionExpired = useCallback(() => {
    if (sessionExpiredHandledRef.current) return;
    sessionExpiredHandledRef.current = true;
    clearSession();
    toast.error('Sua sessão expirou. Faça login novamente para continuar.');
    onSignedOut();
  }, [clearSession, onSignedOut]);

  useEffect(() => {
    applyNoIndexSeo({
      title: 'Estúdio — Level Up Live',
      description: 'Painel autenticado do estúdio interativo Level Up Live.',
    });
  }, []);

  const refreshAccountSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        authenticated?: boolean;
        account?: UserAccountPublic | null;
      } | null;
      if (data?.authenticated === false || data?.account === null) {
        handleSessionExpired();
        return;
      }
      if (data?.ok && data.account) {
        replaceAccount(data.account);
      }
    } catch {
      // Ignore transient network hiccup
    }
  }, [token, replaceAccount, handleSessionExpired]);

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
    sanitizeLivePixSettings(account.settings.livepix, undefined),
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
    refreshSyncVerification,
    syncTikTokValidate,
    connect,
    disconnect,
    clearEvents,
    setQuizQuestion,
    setQuizPool,
    startQuizBattery,
    pauseQuizBattery,
    resumeQuizBattery,
    triggerQuizIntermission,
    setQuizRevealed,
    resetQuizVotes,
    resetQuizScoreboard,
    subscribeLiveEvents,
  } = useTikTokLive({
    enabled: true,
    authToken: token,
    onTimeStatus: handleTimeStatusEvent,
  });

  const liveCamera = useLiveCamera({ ...account.settings, cameraEnabledByDefault: false });

  const initialBroadcast = readInitialBroadcastParams();
  const [paymentReturnParams] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      tab: params.get('tab'),
      orderId: params.get('order'),
      paymentId: params.get('payment_id') || params.get('collection_id'),
    };
  });
  const STUDIO_ACTIVE_TAB_STORAGE_KEY = `levelup_studio_active_tab_v1_${account.id}`;
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (paymentReturnParams.tab === 'credits') return 'credits';
    if (account.isAdmin && account.id === 'usr_admin_auditor') return 'admin';
    try {
      const saved = window.sessionStorage.getItem(STUDIO_ACTIVE_TAB_STORAGE_KEY);
      if (
        saved === 'games' ||
        saved === 'battle-tiktok' ||
        saved === 'community-tower' ||
        saved === 'farm-fury' ||
        saved === 'ranking-arena' ||
        saved === 'ranking' ||
        saved === 'tower' ||
        saved === 'live-config' ||
        saved === 'credits' ||
        saved === 'partnership' ||
        (saved === 'partner-panel' && account.isPartner) ||
        (saved === 'admin-games' && account.isAdmin) ||
        (saved === 'admin' && account.isAdmin)
      ) {
        return saved;
      }
    } catch {
      // Ignore storage access errors
    }
    return 'games';
  });

  useEffect(() => {
    if (activeTab === 'partner-panel' && !account.isPartner) {
      setActiveTab('games');
    }
  }, [activeTab, account.isPartner]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STUDIO_ACTIVE_TAB_STORAGE_KEY, activeTab);
    } catch {
      // Ignore storage quota/access errors
    }
  }, [STUDIO_ACTIVE_TAB_STORAGE_KEY, activeTab]);
  const [towerFullscreenMode, setTowerFullscreenMode] = useState(false);
  const [broadcastTheme, setBroadcastTheme] = useState<BroadcastTheme>(
    () => account.settings.broadcastTheme || initialBroadcast.theme,
  );
  const [broadcastPosition, setBroadcastPosition] = useState<BroadcastPosition>(
    () => account.settings.broadcastPosition || initialBroadcast.position,
  );
  const [broadcastTitle, setBroadcastTitle] = useState(() => {
    const savedTitle = account.settings.broadcastTitle?.trim();
    return !savedTitle || savedTitle === 'Ranking ao Vivo'
      ? initialBroadcast.title || DEFAULT_GAME_TITLE
      : savedTitle;
  });
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(
    () => account.settings.voiceEnabled ?? true,
  );
  const [voiceName, setVoiceName] = useState<QuizTtsVoiceName>(
    () => account.settings.voiceName || 'antonio_normal',
  );
  const [antiIdleEnabled, setAntiIdleEnabled] = useState<boolean>(
    () => account.settings.antiIdleEnabled ?? true,
  );
  const [antiIdleSoundEnabled, setAntiIdleSoundEnabled] = useState<boolean>(
    () => account.settings.antiIdleSoundEnabled ?? true,
  );
  const [defaultGameTab, setDefaultGameTab] = useState<AccountDefaultGameTab>(() =>
    account.settings.defaultGameTab === 'tower' ? 'tower' : 'tower',
  );
  const [broadcastFormat, setBroadcastFormat] = useState<'9:16' | '16:9'>(() =>
    account.settings.broadcastFormat === '16:9' ? '16:9' : '9:16',
  );
  const [previewFormatMode, setPreviewFormatMode] = useState<'device' | '9:16' | '16:9'>(() =>
    account.settings.previewFormatMode === '9:16' || account.settings.previewFormatMode === '16:9'
      ? account.settings.previewFormatMode
      : 'device',
  );
  const [studioSceneGame, setStudioSceneGame] = useState<AccountStudioSceneGame>(() =>
    account.settings.studioSceneGame === 'community' ? 'community' : 'spiral',
  );
  const [studioShowGuides, setStudioShowGuides] = useState<boolean>(() =>
    typeof account.settings.studioShowGuides === 'boolean'
      ? account.settings.studioShowGuides
      : true,
  );
  const [autoReconnect, setAutoReconnect] = useState<boolean>(
    () => account.settings.autoReconnect ?? true,
  );
  const [processInitialData, setProcessInitialData] = useState<boolean>(
    () => account.settings.processInitialData ?? true,
  );
  const [towerAutoPlay, setTowerAutoPlay] = useState<boolean>(() =>
    Boolean(account.settings.towerAutoPlay),
  );
  const [liveControlButtons, setLiveControlButtons] = useState<LiveControlButtonsSettings>(() =>
    sanitizeLiveControlButtonsSettings(account.settings.liveControlButtons),
  );
  const [globalGiftConfigs, setGlobalGiftConfigs] = useState<GlobalGiftConfigItem[]>(() =>
    sanitizeGlobalGiftConfigs(account.settings.globalGiftConfigs),
  );
  const [studioGameLayout, setStudioGameLayout] = useState<StudioGameLayoutSettings>(() =>
    sanitizeStudioGameLayoutSettings(account.settings.studioGameLayout),
  );
  const isAdminAccount = Boolean(account.isAdmin || account.unlimitedAccess);
  const boundTikTokUsername = resolveAccountBoundHandle({
    tiktokBinding: account.tiktokBinding,
    tiktokUsername: account.tiktokUsername,
    settingsTikTokUsername: account.settings.tiktokUsername,
  });
  const [handleInput, setHandleInput] = useState<string>(() => boundTikTokUsername ?? '');
  const [pendingBindUsername, setPendingBindUsername] = useState<string | null>(null);
  const [bindingSubmitting, setBindingSubmitting] = useState(false);
  const [bindingError, setBindingError] = useState<string | null>(null);

  const hydratedAccountIdRef = useRef<string | null>(account.id);
  const lastBoundHandleRef = useRef<string | null>(boundTikTokUsername);

  useEffect(() => {
    if (lastBoundHandleRef.current !== boundTikTokUsername) {
      lastBoundHandleRef.current = boundTikTokUsername;
      setHandleInput(boundTikTokUsername ?? '');
      clearSyncVerification();
    }
  }, [boundTikTokUsername, clearSyncVerification]);
  const skipNextSettingsSyncRef = useRef(true);
  const lastSyncedPatchJsonRef = useRef<string | null>(null);

  const {
    setLayoutEnabled: setLiveCameraLayoutEnabled,
    setFacingModePref: setLiveCameraFacingModePref,
    setSplitPreset: setLiveCameraSplitPreset,
    setMirrored: setLiveCameraMirrored,
    setPosition: setLiveCameraPosition,
    setPipSizePct: setLiveCameraPipSizePct,
    setPipHeightPct: setLiveCameraPipHeightPct,
    setSplitHeightPct: setLiveCameraSplitHeightPct,
    setFloatingCoords: setLiveCameraFloatingCoords,
  } = liveCamera;

  useEffect(() => {
    if (hydratedAccountIdRef.current === account.id) return;

    hydratedAccountIdRef.current = account.id;
    skipNextSettingsSyncRef.current = true;
    lastSyncedPatchJsonRef.current = null;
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
    setDefaultGameTab('tower');
    if (account.settings.broadcastFormat === '16:9' || account.settings.broadcastFormat === '9:16') {
      setBroadcastFormat(account.settings.broadcastFormat);
    }
    if (
      account.settings.previewFormatMode === 'device' ||
      account.settings.previewFormatMode === '9:16' ||
      account.settings.previewFormatMode === '16:9'
    ) {
      setPreviewFormatMode(account.settings.previewFormatMode);
    }
    setStudioSceneGame(account.settings.studioSceneGame === 'community' ? 'community' : 'spiral');
    if (typeof account.settings.studioShowGuides === 'boolean') {
      setStudioShowGuides(account.settings.studioShowGuides);
    }
    setLiveCameraLayoutEnabled(false);
    if (account.settings.cameraFacingMode === 'user' || account.settings.cameraFacingMode === 'environment') {
      setLiveCameraFacingModePref(account.settings.cameraFacingMode);
    }
    setAutoReconnect(account.settings.autoReconnect ?? true);
    setProcessInitialData(account.settings.processInitialData ?? true);
    setTowerAutoPlay(Boolean(account.settings.towerAutoPlay));
    setLivepixSettings(sanitizeLivePixSettings(account.settings.livepix, undefined));
    setLiveControlButtons(
      sanitizeLiveControlButtonsSettings(account.settings.liveControlButtons),
    );
    setGlobalGiftConfigs(sanitizeGlobalGiftConfigs(account.settings.globalGiftConfigs));
    setStudioGameLayout(sanitizeStudioGameLayoutSettings(account.settings.studioGameLayout));
    if (
      account.settings.cameraSplitPreset === 'compact' ||
      account.settings.cameraSplitPreset === 'standard' ||
      account.settings.cameraSplitPreset === 'balanced'
    ) {
      setLiveCameraSplitPreset(account.settings.cameraSplitPreset);
    }
    if (
      account.settings.cameraPosition === 'top' ||
      account.settings.cameraPosition === 'bottom' ||
      account.settings.cameraPosition === 'pip-top-left' ||
      account.settings.cameraPosition === 'pip-top-right' ||
      account.settings.cameraPosition === 'pip-bottom-left' ||
      account.settings.cameraPosition === 'pip-bottom-right'
    ) {
      const hasCoords =
        typeof account.settings.cameraPosXPct === 'number' &&
        typeof account.settings.cameraPosYPct === 'number';
      setLiveCameraPosition(account.settings.cameraPosition, hasCoords);
    }
    if (typeof account.settings.cameraPipSizePct === 'number') {
      setLiveCameraPipSizePct(account.settings.cameraPipSizePct);
    }
    if (account.settings.cameraHeightPct === null || typeof account.settings.cameraHeightPct === 'number') {
      setLiveCameraPipHeightPct(account.settings.cameraHeightPct ?? null);
    }
    if (
      account.settings.cameraSplitHeightPct === null ||
      typeof account.settings.cameraSplitHeightPct === 'number'
    ) {
      setLiveCameraSplitHeightPct(account.settings.cameraSplitHeightPct ?? null);
    }
    setLiveCameraFloatingCoords(
      typeof account.settings.cameraPosXPct === 'number' ? account.settings.cameraPosXPct : null,
      typeof account.settings.cameraPosYPct === 'number' ? account.settings.cameraPosYPct : null,
    );
    if (typeof account.settings.cameraMirrored === 'boolean') {
      setLiveCameraMirrored(account.settings.cameraMirrored);
    }
    if (account.isAdmin && account.id === 'usr_admin_auditor') {
      setActiveTab('admin');
    }
  }, [
    account,
    setLiveCameraLayoutEnabled,
    setLiveCameraFacingModePref,
    setLiveCameraSplitPreset,
    setLiveCameraMirrored,
    setLiveCameraPosition,
    setLiveCameraPipSizePct,
    setLiveCameraPipHeightPct,
    setLiveCameraSplitHeightPct,
    setLiveCameraFloatingCoords,
  ]);

  const buildCurrentSettingsPatch = useCallback(
    (extra?: Partial<UserAccountSettings>): Partial<UserAccountSettings> => ({
      broadcastTitle: broadcastTitle.trim() || DEFAULT_GAME_TITLE,
      broadcastTheme,
      broadcastPosition,
      broadcastFormat,
      previewFormatMode,
      studioSceneGame,
      studioShowGuides,
      voiceEnabled,
      voiceName,
      antiIdleEnabled,
      antiIdleSoundEnabled,
      defaultGameTab,
      cameraEnabledByDefault: false,
      cameraSplitPreset: liveCamera.splitPreset,
      cameraPosition: liveCamera.position,
      cameraPipSizePct: liveCamera.pipSizePct,
      cameraHeightPct: liveCamera.pipHeightPct,
      cameraSplitHeightPct: liveCamera.splitHeightPct,
      cameraPosXPct: liveCamera.posXPct,
      cameraPosYPct: liveCamera.posYPct,
      cameraMirrored: liveCamera.mirrored,
      cameraFacingMode: liveCamera.facingMode,
      autoReconnect,
      processInitialData,
      towerAutoPlay,
      livepix: livepixSettings,
      liveControlButtons,
      globalGiftConfigs,
      studioGameLayout,
      ...(extra ?? {}),
    }),
    [
      broadcastTitle,
      broadcastTheme,
      broadcastPosition,
      broadcastFormat,
      previewFormatMode,
      studioSceneGame,
      studioShowGuides,
      voiceEnabled,
      voiceName,
      antiIdleEnabled,
      antiIdleSoundEnabled,
      defaultGameTab,
      liveCamera.enabled,
      liveCamera.splitPreset,
      liveCamera.position,
      liveCamera.pipSizePct,
      liveCamera.pipHeightPct,
      liveCamera.splitHeightPct,
      liveCamera.posXPct,
      liveCamera.posYPct,
      liveCamera.mirrored,
      liveCamera.facingMode,
      autoReconnect,
      processInitialData,
      towerAutoPlay,
      livepixSettings,
      liveControlButtons,
      globalGiftConfigs,
      studioGameLayout,
    ],
  );

  const handleUpdateSettings = useCallback(
    async (patch: Partial<UserAccountSettings>): Promise<UserAccountPublic | null> => {
      const next = await updateAccountSettings(token, patch);
      if (next) {
        replaceAccount(next);
      }
      return next;
    },
    [token, replaceAccount],
  );

  const handleSaveAllSettings = useCallback(
    async (extra?: Partial<UserAccountSettings>): Promise<boolean> => {
      const patch = buildCurrentSettingsPatch(extra);
      lastSyncedPatchJsonRef.current = JSON.stringify(patch);
      const ok = await handleUpdateSettings(patch);
      return Boolean(ok);
    },
    [handleUpdateSettings, buildCurrentSettingsPatch],
  );

  useEffect(() => {
    const patch = buildCurrentSettingsPatch();
    const serialized = JSON.stringify(patch);

    if (skipNextSettingsSyncRef.current || lastSyncedPatchJsonRef.current === null) {
      skipNextSettingsSyncRef.current = false;
      lastSyncedPatchJsonRef.current = serialized;
      return;
    }

    if (serialized === lastSyncedPatchJsonRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      lastSyncedPatchJsonRef.current = serialized;
      void handleUpdateSettings(patch);
    }, 350);

    return () => window.clearTimeout(timer);
  }, [buildCurrentSettingsPatch, handleUpdateSettings]);

  const prevStatusRef = useRef(snapshot.status);

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = snapshot.status;

    if (snapshot.status === 'connected' && prev !== 'connected') {
      void refreshAccountSnapshot();
      return;
    }

    if (prev === 'connected' && snapshot.status !== 'connected') {
      void refreshAccountSnapshot();
    }
  }, [snapshot.status, refreshAccountSnapshot]);

  // 15-second authoritative server heartbeat for real-time hour billing & balance HUD
  useEffect(() => {
    if (
      snapshot.status !== 'connected' &&
      snapshot.status !== 'reconnecting' &&
      snapshot.status !== 'connecting'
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
            'X-Requested-With': 'XMLHttpRequest',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ activeGame: activeTab }),
        });
        if (res.status === 401) {
          await disconnect();
          handleSessionExpired();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          account?: UserAccountPublic;
          exhausted?: boolean;
          syncToken?: string;
          syncExpiresAt?: number;
        } | null;
        if (data?.ok && data.account) {
          replaceAccount(data.account);
        }
        if (data?.syncToken && data?.syncExpiresAt) {
          refreshSyncVerification(
            data.syncToken,
            data.syncExpiresAt,
            snapshot.username,
            snapshot.roomId,
          );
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
    }, 30_000);
    return () => window.clearInterval(intervalId);
  }, [
    snapshot.status,
    snapshot.username,
    snapshot.roomId,
    activeTab,
    token,
    replaceAccount,
    refreshSyncVerification,
    disconnect,
    handleSessionExpired,
  ]);

  const shouldSpeakHere = activeTab === 'ranking';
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

  // Only hydrate the server quiz pool if the server snapshot reports an empty or unhydrated pool (< 500 questions)
  useEffect(() => {
    if ((snapshot.quiz?.poolSize ?? 0) >= 500) return;
    let active = true;
    void fetchQuizQuestionsFromSupabase(token).then((res) => {
      if (!active) return;
      if (res.questions.length > 0 && (snapshot.quiz?.poolSize ?? 0) === 0) {
        void setQuizPool(res.questions);
      }
    });
    return () => {
      active = false;
    };
  }, [token, snapshot.quiz?.poolSize, setQuizPool]);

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

  // Efeito global de fogos de artifício para presentes recebidos em qualquer módulo/jogo da plataforma
  useEffect(() => {
    if (!subscribeLiveEvents || activeTab === 'battle-tiktok' || activeTab === 'admin-games') return;
    const subscribedAtMs = Date.now();
    const unsubscribe = subscribeLiveEvents((event) => {
      if (event.type !== 'gift') return;
      if (!shouldTriggerGiftFireworkForLiveEvent(event.timestamp, subscribedAtMs)) return;
      const unitDiamonds = Math.max(
        1,
        Number(event.meta?.unitDiamonds ?? event.meta?.diamondCount ?? 1),
      );
      const count = Math.max(1, Number(event.meta?.deltaCount ?? event.meta?.repeatCount ?? 1));
      const coins = Math.max(1, Number(event.meta?.deltaDiamonds ?? unitDiamonds * count));
      const comboCount = Math.max(
        1,
        Number(event.meta?.repeatCount ?? event.meta?.groupCount ?? count),
      );
      emitPlatformGiftFirework({
        userKey: event.user?.uniqueId?.trim().toLowerCase(),
        nickname: event.user?.nickname?.trim() || event.user?.uniqueId?.trim() || 'Espectador',
        avatarUrl: event.user?.avatarUrl ?? null,
        giftName: event.meta?.giftName?.trim() || 'Presente',
        giftImageUrl: event.meta?.giftImageUrl ?? null,
        coins,
        comboCount,
      });
    });
    return unsubscribe;
  }, [subscribeLiveEvents, activeTab]);

  const handleRequestBindHandle = useCallback(
    async (rawHandle: string) => {
      setValidationError(null);
      setBindingError(null);

      const trimmed = rawHandle.trim();
      if (isAdminAccount && !trimmed) {
        setBindingSubmitting(true);
        const res = await bindAccountTikTokUsername(token, '', true);
        setBindingSubmitting(false);
        if (!res.ok) {
          setValidationError(res.error);
          return;
        }
        replaceAccount(res.account);
        setHandleInput('');
        clearSyncVerification();
        toast.success('@ da conta ADM limpo com sucesso.');
        return;
      }

      const sanitized = sanitizeUsername(trimmed);
      if (!sanitized.ok) {
        setValidationError(sanitized.error);
        return;
      }

      const clean = extractBoundTikTokHandle(sanitized.username);
      if (!clean) {
        setValidationError('Informe o seu @ real do TikTok para continuar.');
        return;
      }

      if (isAdminAccount) {
        setBindingSubmitting(true);
        const res = await bindAccountTikTokUsername(token, clean, true);
        setBindingSubmitting(false);
        if (!res.ok) {
          setValidationError(res.error);
          return;
        }
        replaceAccount(res.account);
        setHandleInput(clean);
        clearSyncVerification();
        toast.success(`@${clean} salvo na conta ADM (troca livre ativa).`);
        return;
      }

      if (boundTikTokUsername) {
        setValidationError(PERMANENT_TIKTOK_BINDING_LOCK_MESSAGE);
        return;
      }

      setPendingBindUsername(clean);
    },
    [
      isAdminAccount,
      token,
      replaceAccount,
      clearSyncVerification,
      boundTikTokUsername,
      setValidationError,
    ],
  );

  const handleConfirmBindHandle = useCallback(async () => {
    if (!pendingBindUsername || bindingSubmitting) return;
    setBindingSubmitting(true);
    setBindingError(null);
    const res = await bindAccountTikTokUsername(token, pendingBindUsername, true);
    setBindingSubmitting(false);
    if (!res.ok) {
      setBindingError(res.error);
      return;
    }
    const cleanBound = resolveAccountBoundHandle({
      tiktokBinding: res.account.tiktokBinding,
      tiktokUsername: res.account.tiktokUsername,
      settingsTikTokUsername: res.account.settings.tiktokUsername,
    });
    replaceAccount(res.account);
    setHandleInput(cleanBound ?? pendingBindUsername);
    setPendingBindUsername(null);
    setBindingError(null);
    setValidationError(null);
    clearSyncVerification();
    toast.success(
      `@${cleanBound ?? pendingBindUsername} vinculado com sucesso! Agora clique em SINCRONIZAR LIVE.`,
    );
  }, [
    pendingBindUsername,
    bindingSubmitting,
    token,
    replaceAccount,
    setValidationError,
    clearSyncVerification,
  ]);

  const executeLiveConnect = useCallback(
    async (cleanUsername: string) => {
      const hasActiveOrRecentSession = Boolean(
        account.timeWallet?.activeSession &&
          account.timeWallet.activeSession.tiktokUsername.toLowerCase() ===
            cleanUsername.toLowerCase(),
      );
      let effectiveSyncToken =
        verifiedSync &&
        verifiedSync.username.toLowerCase() === cleanUsername.toLowerCase() &&
        verifiedSync.expiresAt > Date.now()
          ? verifiedSync.syncToken
          : undefined;

      if (!isAdminAccount && !effectiveSyncToken && !hasActiveOrRecentSession) {
        setValidationError(
          'Sincronize sua live primeiro clicando em SINCRONIZAR LIVE para confirmar que o perfil está ao vivo.',
        );
        return;
      }
      if (!isAdminAccount && (account.timeWallet?.availableSeconds ?? 0) <= 0) {
        setValidationError(
          'Saldo de horas insuficiente (00:00:00). Acesse Horas e Créditos para recarregar.',
        );
        return;
      }

      await connect(cleanUsername, {
        processInitialData,
        enableExtendedGiftInfo: false,
        authToken: token,
        ...(effectiveSyncToken ? { liveSyncToken: effectiveSyncToken } : {}),
      });
    },
    [
      isAdminAccount,
      account.timeWallet,
      verifiedSync,
      setValidationError,
      connect,
      processInitialData,
      token,
    ],
  );

  const handleSyncTikTok = async (overrideHandle?: string) => {
    setValidationError(null);
    if (!isAdminAccount) {
      if (!boundTikTokUsername) {
        setValidationError(REQUIRE_TIKTOK_BINDING_FIRST_MESSAGE);
        return;
      }
      const sanitized = sanitizeUsername(boundTikTokUsername);
      if (!sanitized.ok) {
        setValidationError(sanitized.error);
        return;
      }
      await syncTikTokValidate(sanitized.username);
      return;
    }

    const rawTarget = (overrideHandle ?? handleInput ?? boundTikTokUsername ?? '').trim();
    const sanitized = sanitizeUsername(rawTarget);
    if (!sanitized.ok) {
      setValidationError(sanitized.error);
      return;
    }
    const clean = extractBoundTikTokHandle(sanitized.username);
    if (!clean) {
      setValidationError('Informe um @ válido do TikTok para sincronizar.');
      return;
    }
    await syncTikTokValidate(clean);
  };

  const handleConnect = async (overrideHandle?: string) => {
    setValidationError(null);
    if (!isAdminAccount) {
      if (!boundTikTokUsername) {
        setValidationError(REQUIRE_TIKTOK_BINDING_FIRST_MESSAGE);
        return;
      }
      const sanitized = sanitizeUsername(boundTikTokUsername);
      if (!sanitized.ok) {
        setValidationError(sanitized.error);
        return;
      }
      await executeLiveConnect(sanitized.username);
      return;
    }

    const rawTarget = (overrideHandle ?? handleInput ?? boundTikTokUsername ?? '').trim();
    const sanitized = sanitizeUsername(rawTarget);
    if (!sanitized.ok) {
      setValidationError(sanitized.error);
      return;
    }
    const clean = extractBoundTikTokHandle(sanitized.username);
    if (!clean) {
      setValidationError('Informe um @ válido do TikTok para iniciar a live.');
      return;
    }
    if (clean.toLowerCase() !== (boundTikTokUsername ?? '').toLowerCase()) {
      const saved = await bindAccountTikTokUsername(token, clean, true);
      if (saved.ok) {
        replaceAccount(saved.account);
      }
    }
    await executeLiveConnect(clean);
  };

  const handleDisconnectLive = useCallback(
    async (customReason?: string) => {
      await disconnect();
      clearSyncVerification();
      try {
        const res = await fetch('/api/live/end', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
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
    },
    [disconnect, clearSyncVerification, token, replaceAccount],
  );

  const isGameTab = (tab: AppTab): boolean =>
    tab === 'battle-tiktok' ||
    tab === 'admin-games' ||
    tab === 'ranking' ||
    tab === 'tower' ||
    tab === 'community-tower' ||
    tab === 'farm-fury' ||
    tab === 'ranking-arena';

  const handleTabChange = useCallback(
    (nextTab: AppTab) => {
      if (nextTab === activeTab) return;
      if (isGameTab(activeTab) && nextTab !== activeTab) {
        setTowerFullscreenMode(false);
        liveCamera.disableCamera();
      }
      setActiveTab(nextTab);
    },
    [activeTab, liveCamera],
  );

  const handleLogout = async () => {
    if (
      snapshot.status === 'connected' ||
      snapshot.status === 'connecting' ||
      snapshot.status === 'reconnecting'
    ) {
      await handleDisconnectLive('Sessão encerrada ao sair da conta.');
    }
    try {
      window.sessionStorage.removeItem(STUDIO_ACTIVE_TAB_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setTowerFullscreenMode(false);
    liveCamera.disableCamera();
    await logoutAccount(token);
    clearSession();
    onSignedOut();
  };

  const handleUpdateProfile = useCallback(
    async (displayName: string) => {
      const res = await updateAccountProfile(token, displayName);
      if (res.ok) {
        replaceAccount(res.account);
      }
      return res;
    },
    [token, replaceAccount],
  );

  const handleDeleteAccount = async (): Promise<boolean> => {
    const ok = await deleteUserAccount(token);
    if (ok) {
      setTowerFullscreenMode(false);
      liveCamera.disableCamera();
      clearSession();
      onSignedOut();
    }
    return ok;
  };

  const effectiveActiveUsername =
    snapshot.status === 'connected' ||
    snapshot.status === 'connecting' ||
    snapshot.status === 'reconnecting'
      ? snapshot.username || boundTikTokUsername || ''
      : boundTikTokUsername || '';

  const accountTimeWallet = account.timeWallet ?? createEmptyTimeWallet();
  const [studioTutorialOpen, setStudioTutorialOpen] = useState(false);
  const [studioTutorialTopic, setStudioTutorialTopic] =
    useState<TutorialTopicId>('primeiro-acesso');

  const resolveContextualTutorialTopic = useCallback((tab: AppTab): TutorialTopicId => {
    if (tab === 'live-config') return 'studio-config';
    if (tab === 'credits') return 'horas-pix';
    if (
      tab === 'battle-tiktok' ||
      tab === 'community-tower' ||
      tab === 'farm-fury' ||
      tab === 'ranking-arena' ||
      tab === 'ranking' ||
      tab === 'tower' ||
      tab === 'admin-games'
    ) {
      return 'conectar-live';
    }
    return 'primeiro-acesso';
  }, []);

  const openStudioTutorial = useCallback(
    (topic?: TutorialTopicId) => {
      setStudioTutorialTopic(topic ?? resolveContextualTutorialTopic(activeTab));
      setStudioTutorialOpen(true);
    },
    [activeTab, resolveContextualTutorialTopic],
  );

  const handleStudioTutorialAction = useCallback(
    (target: TutorialActionTarget) => {
      if (target === 'games') {
        handleTabChange('games');
      } else if (target === 'live-config') {
        handleTabChange('live-config');
      } else if (target === 'credits' || target === 'plans') {
        handleTabChange('credits');
      }
    },
    [handleTabChange],
  );

  const hasPlayedOrConfigured = Boolean(
    accountTimeWallet.totalUsedSeconds > 0 ||
      isAnyLivePixWidgetEnabled(livepixSettings) ||
      snapshot.status === 'connected',
  );

  return (
    <div id="top" className="relative min-h-screen flex bg-[#090C15] text-slate-100">
      <GridPatternBackground />

      <SidebarNav
        activeTab={activeTab}
        onTabChange={handleTabChange}
        onOpenTutorial={() => openStudioTutorial()}
        accountDisplayName={account.displayName}
        isAdmin={Boolean(account.isAdmin)}
        isPartner={Boolean(account.isPartner)}
        activeUsername={effectiveActiveUsername}
        connectionStatus={snapshot.status}
        availableSeconds={accountTimeWallet.availableSeconds}
        onLogout={() => void handleLogout()}
        hidden={towerFullscreenMode}
      />

      <main
        className={`relative flex-1 min-w-0 w-full max-w-7xl mx-auto px-3 sm:px-6 pt-[calc(4rem+env(safe-area-inset-top,0px))] lg:pt-6 pb-[calc(5.75rem+env(safe-area-inset-bottom,0px))] lg:pb-20 space-y-4 sm:space-y-6 ${
          towerFullscreenMode ? 'z-50' : 'z-10'
        }`}
      >
        {recentSignupBonusGranted && !towerFullscreenMode && (
          <div
            role="status"
            data-testid="signup-bonus-welcome-banner"
            className="rounded-2xl border border-emerald-400/35 bg-[#121726] p-4 sm:p-5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-emerald-400">
                Bônus de Primeiro Acesso Ativado
              </p>
              <p className="text-sm sm:text-base font-extrabold text-white">
                {SIGNUP_BONUS_WELCOME_MESSAGE}
              </p>
              <p className="text-xs text-slate-400">
                Seu saldo de 01:00:00 já está disponível para iniciar suas lives interativas.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto">
              <button
                type="button"
                data-testid="signup-bonus-view-wallet-btn"
                onClick={() => handleTabChange('credits')}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Ver Saldo e Planos
              </button>
              <button
                type="button"
                onClick={() => openStudioTutorial('primeiro-acesso')}
                className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border border-[#00D8FF]/35 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-[#7CEBFF] text-xs font-bold transition-colors cursor-pointer"
              >
                Ver Tutorial
              </button>
              {onDismissSignupBonusBanner && (
                <button
                  type="button"
                  data-testid="signup-bonus-dismiss-btn"
                  onClick={onDismissSignupBonusBanner}
                  className="col-span-2 sm:col-span-1 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-white/15 bg-[#090C15] hover:bg-[#1A2136] text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
                >
                  Fechar
                </button>
              )}
            </div>
          </div>
        )}
        {(activeTab === 'battle-tiktok' ||
          activeTab === 'admin-games' ||
          activeTab === 'ranking' ||
          activeTab === 'tower' ||
          activeTab === 'community-tower' ||
          activeTab === 'farm-fury' ||
          activeTab === 'ranking-arena') && (
          <ConnectionToolbar
            boundTikTokUsername={boundTikTokUsername}
            handleInput={handleInput}
            onHandleInputChange={(val) => {
              setHandleInput(val);
              if (validationError) setValidationError(null);
            }}
            onRequestBindHandle={(raw) => void handleRequestBindHandle(raw)}
            bindingSubmitting={bindingSubmitting}
            accountDisplayName={account.displayName}
            accountAvatarUrl={account.avatarUrl ?? null}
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
            onConnect={(overrideHandle) => void handleConnect(overrideHandle)}
            onDisconnect={() => void handleDisconnectLive()}
            onSyncTikTok={(overrideHandle) => void handleSyncTikTok(overrideHandle)}
            onDismissCheckResult={clearCheckResult}
            onNavigateCredits={() => handleTabChange('credits')}
            onOpenLiveConfig={() => handleTabChange('live-config')}
            onOpenTutorial={() => openStudioTutorial('conectar-live')}
            livepixEnabled={isAnyLivePixWidgetEnabled(livepixSettings)}
            isAdmin={isAdminAccount}
          />
        )}

        <FadeSlideIn keyId={activeTab}>
          <Suspense fallback={<StudioViewFallback />}>
            {activeTab === 'live-config' && (
              <LiveConfigView
                authToken={token}
                account={account}
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                onOpenGamesHub={() => handleTabChange('games')}
                onOpenTutorial={() => openStudioTutorial('studio-config')}
                camera={liveCamera}
                broadcastFormat={broadcastFormat}
                onBroadcastFormatChange={setBroadcastFormat}
                previewFormatMode={previewFormatMode}
                onPreviewFormatModeChange={setPreviewFormatMode}
                studioSceneGame={studioSceneGame}
                onStudioSceneGameChange={setStudioSceneGame}
                studioShowGuides={studioShowGuides}
                onStudioShowGuidesChange={setStudioShowGuides}
                studioGameLayout={studioGameLayout}
                onStudioGameLayoutChange={setStudioGameLayout}
                autoReconnect={autoReconnect}
                onAutoReconnectChange={setAutoReconnect}
                processInitialData={processInitialData}
                onProcessInitialDataChange={setProcessInitialData}
                livepixSettings={livepixSettings}
                onReloadLivePixWidget={() => setLivepixReloadNonce((n) => n + 1)}
                onLivePixSettingsChange={(patch) =>
                  setLivepixSettings((prev) => sanitizeLivePixSettings(prev, patch))
                }
                liveControlButtons={liveControlButtons}
                onLiveControlButtonsChange={setLiveControlButtons}
                globalGiftConfigs={globalGiftConfigs}
                onGlobalGiftConfigsChange={setGlobalGiftConfigs}
                onSaveAllSettings={handleSaveAllSettings}
                onUpdateProfile={handleUpdateProfile}
                onDeleteAccount={handleDeleteAccount}
              />
            )}

            {activeTab === 'games' && (
              <GamesHubView
                authToken={token}
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                onSelectGame={(gameId) => handleTabChange(gameId)}
                isAdmin={Boolean(account.isAdmin)}
                hasHoursAvailable={accountTimeWallet.availableSeconds > 0 || isAdminAccount}
                boundTikTokUsername={boundTikTokUsername}
                hasPlayedOrConfigured={hasPlayedOrConfigured}
                onOpenTutorial={(topic) => openStudioTutorial(topic)}
                onOpenStudioConfig={() => handleTabChange('live-config')}
                onOpenCredits={() => handleTabChange('credits')}
              />
            )}

            {activeTab === 'ranking' && (
              <RankingView
                authToken={token}
                accountId={account.id}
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
                onResumeQuizBattery={() => void resumeQuizBattery()}
                onTriggerQuizIntermission={() => void triggerQuizIntermission()}
                onToggleQuizReveal={(revealed) => void setQuizRevealed(revealed)}
                onResetQuizVotes={() => void resetQuizVotes()}
                onResetQuizScoreboard={() => void resetQuizScoreboard()}
                onResetRankings={() => void clearEvents()}
                onQuickConnect={handleConnect}
                camera={liveCamera}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
                onReloadLivePixWidget={() => setLivepixReloadNonce((n) => n + 1)}
                liveControlButtons={liveControlButtons}
                onBackToGames={() => handleTabChange('games')}
                isAdmin={Boolean(account.isAdmin)}
              />
            )}

            {activeTab === 'tower' && (
              <SpiralTowerGameView
                authToken={token}
                accountId={account.id}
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
                onBackToGames={() => handleTabChange('games')}
                subscribeLiveEvents={subscribeLiveEvents}
                onOpenLiveConfig={() => handleTabChange('live-config')}
                camera={liveCamera}
                preferredAspect={broadcastFormat}
                onScreenAspectChange={setBroadcastFormat}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
                onReloadLivePixWidget={() => setLivepixReloadNonce((n) => n + 1)}
                liveControlButtons={liveControlButtons}
                studioGameLayout={studioGameLayout}
                towerAutoPlay={towerAutoPlay}
                onTowerAutoPlayChange={setTowerAutoPlay}
                isAdmin={Boolean(account.isAdmin)}
              />
            )}

            {activeTab === 'community-tower' && (
              <CommunityTowerGameView
                authToken={token}
                accountId={account.id}
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                likeRankings={snapshot.likeRankings}
                coinRankings={snapshot.coinRankings}
                maxLoveCombo={snapshot.maxLoveCombo}
                availableGifts={snapshot.roomMetadata?.availableGifts}
                subscribeLiveEvents={subscribeLiveEvents}
                isFullscreen={towerFullscreenMode}
                onEnterFullscreen={() => setTowerFullscreenMode(true)}
                onExitFullscreen={() => setTowerFullscreenMode(false)}
                onBackToGames={() => handleTabChange('games')}
                onOpenLiveConfig={() => handleTabChange('live-config')}
                camera={liveCamera}
                preferredAspect={broadcastFormat}
                onAspectChange={setBroadcastFormat}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
                liveControlButtons={liveControlButtons}
                studioGameLayout={studioGameLayout}
                globalGiftConfigs={globalGiftConfigs}
                isAdmin={Boolean(account.isAdmin)}
              />
            )}

            {activeTab === 'farm-fury' && (
              <FarmFuryGameView
                authToken={token}
                accountId={account.id}
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                likeRankings={snapshot.likeRankings}
                coinRankings={snapshot.coinRankings}
                maxLoveCombo={snapshot.maxLoveCombo}
                availableGifts={snapshot.roomMetadata?.availableGifts}
                subscribeLiveEvents={subscribeLiveEvents}
                isFullscreen={towerFullscreenMode}
                onEnterFullscreen={() => setTowerFullscreenMode(true)}
                onExitFullscreen={() => setTowerFullscreenMode(false)}
                onBackToGames={() => handleTabChange('games')}
                onOpenLiveConfig={() => handleTabChange('live-config')}
                camera={liveCamera}
                preferredAspect={broadcastFormat}
                onAspectChange={setBroadcastFormat}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
                liveControlButtons={liveControlButtons}
                studioGameLayout={studioGameLayout}
                globalGiftConfigs={globalGiftConfigs}
                isAdmin={Boolean(account.isAdmin)}
              />
            )}

            {activeTab === 'ranking-arena' && (
              <RankingArenaGameView
                authToken={token}
                accountId={account.id}
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                stats={snapshot.stats}
                likeRankings={snapshot.likeRankings}
                shareRankings={snapshot.shareRankings}
                coinRankings={snapshot.coinRankings}
                availableGifts={snapshot.roomMetadata?.availableGifts}
                subscribeLiveEvents={subscribeLiveEvents}
                onResetServerRankings={() => void clearEvents()}
                isFullscreen={towerFullscreenMode}
                onEnterFullscreen={() => setTowerFullscreenMode(true)}
                onExitFullscreen={() => setTowerFullscreenMode(false)}
                onBackToGames={() => handleTabChange('games')}
                onOpenLiveConfig={() => handleTabChange('live-config')}
                camera={liveCamera}
                preferredAspect={broadcastFormat}
                onAspectChange={setBroadcastFormat}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
                liveControlButtons={liveControlButtons}
                studioGameLayout={studioGameLayout}
                isAdmin={Boolean(account.isAdmin)}
              />
            )}

            {activeTab === 'battle-tiktok' && (
              <BattleTikTokGameView
                authToken={token}
                accountId={account.id}
                boundTikTokUsername={boundTikTokUsername}
                initialWeeklyTop={account.metrics.battleTikTokWeeklyTop ?? null}
                initialDailyState={account.metrics.battleTikTokDailyState ?? null}
                status={snapshot.status}
                activeUsername={effectiveActiveUsername}
                likeRankings={snapshot.likeRankings}
                coinRankings={snapshot.coinRankings}
                stats={snapshot.stats}
                recentGifts={snapshot.recentGifts}
                maxLoveCombo={snapshot.maxLoveCombo}
                subscribeLiveEvents={subscribeLiveEvents}
                onResetServerRankings={() => void clearEvents()}
                onAccountUpdated={replaceAccount}
                isFullscreen={towerFullscreenMode}
                onEnterFullscreen={() => setTowerFullscreenMode(true)}
                onExitFullscreen={() => setTowerFullscreenMode(false)}
                onBackToGames={() => handleTabChange('games')}
                camera={liveCamera}
                livepixSettings={livepixSettings}
                livepixReloadNonce={livepixReloadNonce}
                studioGameLayout={studioGameLayout}
                isAdmin={Boolean(account.isAdmin)}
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
                onOpenTutorial={() => openStudioTutorial('horas-pix')}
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

            {activeTab === 'partner-panel' && account.isPartner && (
              <PartnerDashboardView
                authToken={token ?? ''}
                account={account}
                onPartnerAccessRevoked={() => {
                  void refreshAccountSnapshot();
                  setActiveTab('games');
                }}
                onOpenTutorial={() => openStudioTutorial('primeiro-acesso')}
              />
            )}

            {activeTab === 'admin-games' && account.isAdmin && (
              <div className="space-y-3" data-testid="admin-games-panel">
                <div className="rounded-2xl border border-[#00D8FF]/30 bg-[#121726] px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-md bg-[#00D8FF]/15 border border-[#00D8FF]/35 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#7CEBFF]">
                        Jogos ADM · Acesso Exclusivo
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-white truncate">
                        Batle Tik Tok — Controle do Ranking Semanal
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Somente o Administrador visualiza esta aba e pode editar Top Presente, quantidade, Top Combo, Campeão de Moedas e Campeão de Curtidas diretamente no Ranking Semanal (zera domingo 00:00).
                    </p>
                  </div>
                </div>

                <BattleTikTokGameView
                  authToken={token}
                  accountId={account.id}
                  boundTikTokUsername={boundTikTokUsername}
                  initialWeeklyTop={account.metrics.battleTikTokWeeklyTop ?? null}
                  initialDailyState={account.metrics.battleTikTokDailyState ?? null}
                  status={snapshot.status}
                  activeUsername={effectiveActiveUsername}
                  likeRankings={snapshot.likeRankings}
                  coinRankings={snapshot.coinRankings}
                  stats={snapshot.stats}
                  recentGifts={snapshot.recentGifts}
                  maxLoveCombo={snapshot.maxLoveCombo}
                  subscribeLiveEvents={subscribeLiveEvents}
                  onResetServerRankings={() => void clearEvents()}
                  onAccountUpdated={replaceAccount}
                  isFullscreen={towerFullscreenMode}
                  onEnterFullscreen={() => setTowerFullscreenMode(true)}
                  onExitFullscreen={() => setTowerFullscreenMode(false)}
                  onBackToGames={() => handleTabChange('games')}
                  camera={liveCamera}
                  livepixSettings={livepixSettings}
                  livepixReloadNonce={livepixReloadNonce}
                  studioGameLayout={studioGameLayout}
                  isAdmin={true}
                  adminMvpEditorEnabled={true}
                />
              </div>
            )}

            {activeTab === 'admin' && account.isAdmin && (
              <AdminAuditView
                authToken={token}
                currentAdminId={account.id}
                onAccountUpdated={replaceAccount}
              />
            )}
          </Suspense>
        </FadeSlideIn>
      </main>

      <PlatformTutorialModal
        open={studioTutorialOpen}
        initialTopic={studioTutorialTopic}
        isAuthenticated={true}
        onClose={() => setStudioTutorialOpen(false)}
        onAction={handleStudioTutorialAction}
      />

      {pendingBindUsername && (
        <TikTokBindingModal
          username={pendingBindUsername}
          submitting={bindingSubmitting}
          error={bindingError}
          onConfirm={() => void handleConfirmBindHandle()}
          onCancel={() => {
            if (bindingSubmitting) return;
            setPendingBindUsername(null);
            setBindingError(null);
          }}
        />
      )}

      <PlatformGiftFireworksLayer
        disabled={activeTab === 'battle-tiktok' || activeTab === 'admin-games'}
      />
      <OfflineIndicator />
      <PlatformGlobalChrome
        hideWhatsApp={towerFullscreenMode || isGameTab(activeTab)}
        hideFooter={towerFullscreenMode}
        hasMobileBottomNav={!towerFullscreenMode}
      />
      <Toaster
        position="bottom-right"
        richColors
        theme="dark"
        toastOptions={{ className: 'mb-16 lg:mb-0' }}
      />
    </div>
  );
}
