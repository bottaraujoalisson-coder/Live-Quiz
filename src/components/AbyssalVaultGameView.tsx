import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Anchor, Minimize2 } from 'lucide-react';
import type { LiveConnectionStatus, LiveEventItem } from '../types/tiktok';
import {
  buildGameLiveBroadcastUrl,
  copyLiveUrlToClipboard,
} from '../utils/liveCaptureHelpers';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import { resolveGameCameraLayout } from '../utils/gameCameraPresets';
import { GameCameraToggleButton, GameTabHeader } from './GameTabHeader';
import { GameTikTokLiveCaptureSection } from './GameTikTokLiveCaptureSection';
import { LiveCameraStage } from './LiveCameraStage';
import { useLiveMirrorPublisher } from '../hooks/useLiveMirrorSync';
import { AbyssalAudioEngine } from '../game/abyssalVault/vaultAudio';
import { DEFAULT_VAULT_SETTINGS, VAULT_DEMO_HANDLES } from '../game/abyssalVault/vaultConfig';
import {
  advancePhase,
  applyChatMessage,
  applyFollowOrSubEvent,
  applyLikesBatch,
  applyShareEvent,
  applyVaultGift,
  boardCrewMember,
  createInitialVaultState,
  ejectCrewMember,
  pauseExpedition,
  resolveGiftTierFromDiamonds,
  resumeExpedition,
  seedDemoCrewIntoVault,
  selectBifurcationRoute,
  startExpedition,
  tickVaultState,
  triggerGoldenOxygenBubble,
} from '../game/abyssalVault/vaultEngine';
import type {
  VaultGiftTier,
  VaultIncomingUser,
  VaultRouteChoice,
  VaultSettings,
  VaultState,
} from '../game/abyssalVault/types';
import { AbyssalCanvas2D } from './abyssalVault/AbyssalCanvas2D';
import { AbyssalBroadcastHud } from './abyssalVault/AbyssalBroadcastHud';
import { AbyssalControlDrawer } from './abyssalVault/AbyssalControlDrawer';

export interface AbyssalVaultGameViewProps {
  authToken?: string | null;
  accountId?: string | null;
  status?: LiveConnectionStatus;
  activeUsername?: string;
  subscribeLiveEvents?: (listener: (event: LiveEventItem) => void) => () => void;
  isFullscreen?: boolean;
  onEnterFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onBackToGames?: () => void;
  captureMode?: boolean;
  isAdmin?: boolean;
  mirrorState?: Record<string, unknown> | null;
  camera?: LiveCameraController;
}

const STORAGE_KEY = 'levelup_abyssal_vault_settings_v1';

function loadSavedSettings(): VaultSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VaultSettings>;
    return {
      ...DEFAULT_VAULT_SETTINGS,
      ...parsed,
      likesGoal: Math.max(20, Math.min(500, Number(parsed.likesGoal) || DEFAULT_VAULT_SETTINGS.likesGoal)),
      giftPreset: {
        ...DEFAULT_VAULT_SETTINGS.giftPreset,
        ...(parsed.giftPreset ?? {}),
      },
    };
  } catch {
    return DEFAULT_VAULT_SETTINGS;
  }
}

function isAutostartQuery(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('autostart') === '1';
}

export const AbyssalVaultGameView: React.FC<AbyssalVaultGameViewProps> = ({
  authToken = null,
  accountId = null,
  status = 'disconnected',
  activeUsername = '',
  subscribeLiveEvents,
  isFullscreen = false,
  onEnterFullscreen,
  onExitFullscreen,
  onBackToGames,
  captureMode = false,
  isAdmin = false,
  mirrorState = null,
  camera,
}) => {
  const [settings, setSettings] = useState<VaultSettings>(() => loadSavedSettings());
  const [vaultState, setVaultState] = useState<VaultState>(() => {
    const saved = loadSavedSettings();
    const shouldAuto = isAutostartQuery() || captureMode;
    let init = createInitialVaultState(saved, Date.now(), shouldAuto);
    if (shouldAuto && saved.autoFillDemoBots) {
      init = seedDemoCrewIntoVault(init, 14, Date.now());
    }
    return init;
  });
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);

  const audioRef = useRef<AbyssalAudioEngine | null>(null);
  const settingsRef = useRef<VaultSettings>(settings);
  const stateRef = useRef<VaultState>(vaultState);
  const demoCursorRef = useRef(15);
  const likeBufferRef = useRef<{ count: number; lastUser: VaultIncomingUser | null }>({
    count: 0,
    lastUser: null,
  });
  const prevHullRef = useRef(vaultState.hull);
  const prevDepthRef = useRef(vaultState.depthLevel);
  const prevPhaseRef = useRef(vaultState.phase);
  const hasMirrorSync = Boolean(captureMode && mirrorState);

  settingsRef.current = settings;
  stateRef.current = vaultState;

  // Mount Web Audio synthesizer once
  useEffect(() => {
    const audio = new AbyssalAudioEngine();
    audio.setMuted(!settingsRef.current.soundEnabled);
    audioRef.current = audio;
    return () => {
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(!settings.soundEnabled);
  }, [settings.soundEnabled]);

  // Persist Studio settings
  useEffect(() => {
    if (captureMode) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [captureMode, settings]);

  // Sync body dataset state for verifiable testability
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.body.dataset.state = vaultState.screenState;
    }
    return () => {
      if (typeof document !== 'undefined') {
        delete document.body.dataset.state;
      }
    };
  }, [vaultState.screenState]);

  // Trigger state-driven SFX
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (vaultState.phase === 'podium' && prevPhaseRef.current !== 'podium') {
      audio.play(vaultState.podium?.outcome === 'implosion' ? 'implosion' : 'victory');
    } else if (vaultState.depthLevel > prevDepthRef.current) {
      audio.play('descent');
      if (vaultState.hull < prevHullRef.current) {
        window.setTimeout(() => audio.play('impact'), 140);
      }
    } else if (vaultState.hull > prevHullRef.current) {
      audio.play('weld');
    }

    if (vaultState.abyssalTensionActive && vaultState.screenState === 'playing') {
      audio.play('alarm');
    }

    prevHullRef.current = vaultState.hull;
    prevDepthRef.current = vaultState.depthLevel;
    prevPhaseRef.current = vaultState.phase;
  }, [vaultState.abyssalTensionActive, vaultState.depthLevel, vaultState.hull, vaultState.phase, vaultState.podium, vaultState.screenState]);

  // Studio -> Capture real-time mirror publisher
  useLiveMirrorPublisher({
    gameId: 'abyssal-vault',
    enabled: !captureMode,
    authToken,
    accountId,
    username: activeUsername,
    getState: () => ({
      settings: settingsRef.current,
      vaultState: stateRef.current,
    }),
    deps: [settings, vaultState],
    intervalMs: 450,
    httpThrottleMs: 220,
  });

  // Capture consumer: apply Studio mirror state live
  useEffect(() => {
    if (!captureMode || !mirrorState) return;
    const mirroredSettings = mirrorState.settings as Partial<VaultSettings> | undefined;
    if (mirroredSettings && typeof mirroredSettings === 'object') {
      setSettings((prev) => ({
        ...prev,
        ...mirroredSettings,
        cleanLiveMode: false,
      }));
    }
    const mirroredState = mirrorState.vaultState as VaultState | undefined;
    if (mirroredState && typeof mirroredState === 'object' && Array.isArray(mirroredState.crew)) {
      setVaultState(mirroredState);
    }
  }, [captureMode, mirrorState]);

  const unlockAudio = useCallback(() => {
    audioRef.current?.unlock();
  }, []);

  const updateSettings = useCallback((patch: Partial<VaultSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleStart = useCallback(() => {
    unlockAudio();
    const activeEl = document.activeElement as HTMLElement | null;
    activeEl?.blur?.();
    const now = Date.now();
    const curSettings = settingsRef.current;
    setVaultState((prev) => {
      let next = startExpedition(prev, curSettings, now);
      if (curSettings.autoFillDemoBots) {
        next = seedDemoCrewIntoVault(next, 14, now);
      }
      return next;
    });
    audioRef.current?.play('board');
  }, [unlockAudio]);

  const handlePauseToggle = useCallback(() => {
    unlockAudio();
    const now = Date.now();
    setVaultState((prev) => {
      if (prev.screenState === 'title') {
        let next = startExpedition(prev, settingsRef.current, now);
        if (settingsRef.current.autoFillDemoBots) {
          next = seedDemoCrewIntoVault(next, 14, now);
        }
        return next;
      }
      if (prev.screenState === 'playing') return pauseExpedition(prev, now);
      if (prev.screenState === 'paused') return resumeExpedition(prev, now);
      return prev;
    });
  }, [unlockAudio]);

  const handleRestart = useCallback(() => {
    unlockAudio();
    const now = Date.now();
    const curSettings = settingsRef.current;
    setVaultState((prev) => {
      let next = startExpedition({ ...prev, roundNumber: prev.roundNumber + 1 }, curSettings, now);
      if (curSettings.autoFillDemoBots) {
        next = seedDemoCrewIntoVault(next, 14, now);
      }
      return next;
    });
  }, [unlockAudio]);

  const handleAdvanceDepth = useCallback(() => {
    unlockAudio();
    setVaultState((prev) => advancePhase(prev, settingsRef.current, Date.now()));
  }, [unlockAudio]);

  const handleVoteRoute = useCallback(
    (choice: VaultRouteChoice) => {
      unlockAudio();
      setVaultState((prev) => selectBifurcationRoute(prev, choice, settingsRef.current, Date.now()));
    },
    [unlockAudio],
  );

  // Main deterministic simulation loop (250ms tick in Studio or standalone Capture)
  useEffect(() => {
    if (hasMirrorSync) return;
    const timer = window.setInterval(() => {
      setVaultState((prev) => tickVaultState(prev, settingsRef.current, Date.now()));
    }, 250);
    return () => window.clearInterval(timer);
  }, [hasMirrorSync]);

  // Batch collective likes every 500ms per GDD performance specification
  useEffect(() => {
    if (hasMirrorSync) return;
    const timer = window.setInterval(() => {
      const buf = likeBufferRef.current;
      if (buf.count <= 0) return;
      const count = buf.count;
      const user = buf.lastUser;
      buf.count = 0;
      setVaultState((prev) => applyLikesBatch(prev, user, count, settingsRef.current, Date.now()));
    }, 500);
    return () => window.clearInterval(timer);
  }, [hasMirrorSync]);

  // Offline Demo Bot Activity (when not connected live & autoFillDemoBots enabled)
  useEffect(() => {
    if (hasMirrorSync || status === 'connected' || !settings.autoFillDemoBots) return;
    const timer = window.setInterval(() => {
      const cur = stateRef.current;
      if (cur.screenState !== 'playing') return;
      const now = Date.now();
      demoCursorRef.current += 1;
      const idx = demoCursorRef.current % VAULT_DEMO_HANDLES.length;
      const handle = VAULT_DEMO_HANDLES[idx];
      const botUser: VaultIncomingUser = {
        userId: `demo_${handle.username}`,
        username: handle.username,
        nickname: handle.nickname,
        avatarUrl: null,
      };

      if (cur.phase === 'boarding' && cur.crew.length < 22) {
        setVaultState((prev) => boardCrewMember(prev, botUser, now).state);
      } else if (cur.phase === 'decision') {
        const aboard = cur.crew.filter((m) => m.status === 'aboard');
        if (aboard.length > 3 && cur.depthLevel >= 3 && idx % 3 === 0) {
          const leaver = aboard[idx % aboard.length];
          setVaultState((prev) => ejectCrewMember(prev, leaver.userId, settingsRef.current, now).state);
        } else if (cur.bifurcation.active && aboard.length > 0) {
          const voter = aboard[idx % aboard.length];
          setVaultState((prev) =>
            applyChatMessage(
              prev,
              voter,
              idx % 2 === 0 ? 'DIR' : 'ESQ',
              settingsRef.current,
              now,
            ),
          );
        } else if (idx % 4 === 0) {
          likeBufferRef.current.count += 18;
          likeBufferRef.current.lastUser = botUser;
        }
      }
    }, 1600);
    return () => window.clearInterval(timer);
  }, [hasMirrorSync, settings.autoFillDemoBots, status]);

  // Live TikTok Events Subscription
  useEffect(() => {
    if (!subscribeLiveEvents || hasMirrorSync) return;
    return subscribeLiveEvents((ev) => {
      const now = Date.now();
      const username = String(ev.user?.uniqueId || ev.user?.nickname || '').replace(/^@+/, '').trim();
      const userId = String(ev.user?.userId || ev.user?.uniqueId || username || `anon_${now}`);
      if (!username) return;

      const incoming: VaultIncomingUser = {
        userId,
        username,
        nickname: ev.user?.nickname || username,
        avatarUrl: ev.user?.avatarUrl ?? null,
        isSubscriber: Boolean(ev.user?.isSubscriber),
      };

      if (ev.type === 'chat' && ev.message) {
        setVaultState((prev) =>
          applyChatMessage(prev, incoming, ev.message, settingsRef.current, now),
        );
      } else if (ev.type === 'like') {
        likeBufferRef.current.count += Math.max(1, Number(ev.meta?.likeCount) || 1);
        likeBufferRef.current.lastUser = incoming;
      } else if (ev.type === 'social') {
        const actionRaw = `${ev.meta?.socialAction || ''} ${ev.eventName || ''} ${ev.message || ''}`.toLowerCase();
        if (actionRaw.includes('share') || actionRaw.includes('compartilh')) {
          setVaultState((prev) => applyShareEvent(prev, incoming, settingsRef.current, now));
        } else {
          const kind =
            actionRaw.includes('sub') || actionRaw.includes('inscr') || ev.user?.isSubscriber
              ? 'subscribe'
              : 'follow';
          setVaultState((prev) => applyFollowOrSubEvent(prev, incoming, kind, settingsRef.current, now));
        }
      } else if (ev.type === 'gift') {
        const deltaDiamonds =
          ev.meta?.deltaDiamonds ??
          (ev.meta?.diamondCount ?? 1) * Math.max(1, Number(ev.meta?.repeatCount) || 1);
        const coins = Math.max(1, Math.round(deltaDiamonds));
        const tier = resolveGiftTierFromDiamonds(coins);
        setVaultState((prev) => {
          const res = applyVaultGift(prev, incoming, tier, settingsRef.current, undefined, now);
          if (res.applied) {
            if (res.action === 'sonar_scan') audioRef.current?.play('sonar');
            else if (res.action === 'titanium_shield') audioRef.current?.play('shield');
            else if (res.action === 'invoke_leviathan') audioRef.current?.play('leviathan');
            else audioRef.current?.play('weld');
          }
          return res.state;
        });
      }
    });
  }, [hasMirrorSync, subscribeLiveEvents]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (stateRef.current.screenState === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        handleStart();
        return;
      }

      if (e.key === 'h' || e.key === 'H') {
        if (settingsRef.current.cleanLiveMode) {
          updateSettings({ cleanLiveMode: false });
          setDrawerOpen(true);
        } else {
          setDrawerOpen((prev) => !prev);
        }
      } else if (e.key === 'p' || e.key === 'P') {
        handlePauseToggle();
      } else if (e.key === 'm' || e.key === 'M') {
        updateSettings({ soundEnabled: !settingsRef.current.soundEnabled });
      } else if (e.key === 'Escape') {
        if (settingsRef.current.cleanLiveMode) {
          updateSettings({ cleanLiveMode: false });
        } else if (!captureMode) {
          handlePauseToggle();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [captureMode, handlePauseToggle, handleStart, updateSettings]);

  // Simulator Callbacks
  const nextBotUser = useCallback((): VaultIncomingUser => {
    demoCursorRef.current += 1;
    const h = VAULT_DEMO_HANDLES[demoCursorRef.current % VAULT_DEMO_HANDLES.length];
    return {
      userId: `sim_${demoCursorRef.current}_${h.username}`,
      username: h.username,
      nickname: h.nickname,
      avatarUrl: null,
    };
  }, []);

  const handleSimulateJoin = useCallback(() => {
    unlockAudio();
    const bot = nextBotUser();
    setVaultState((prev) => boardCrewMember(prev, bot, Date.now()).state);
    audioRef.current?.play('board');
  }, [nextBotUser, unlockAudio]);

  const handleSimulateEject = useCallback(() => {
    unlockAudio();
    const aboard = stateRef.current.crew.filter((m) => m.status === 'aboard');
    if (aboard.length === 0) return;
    const target = aboard[demoCursorRef.current % aboard.length];
    setVaultState((prev) => ejectCrewMember(prev, target.userId, settingsRef.current, Date.now()).state);
    audioRef.current?.play('eject');
  }, [unlockAudio]);

  const handleSimulateLikes = useCallback(
    (amount: number) => {
      unlockAudio();
      const bot = nextBotUser();
      setVaultState((prev) => applyLikesBatch(prev, bot, amount, settingsRef.current, Date.now()));
    },
    [nextBotUser, unlockAudio],
  );

  const handleSimulateShare = useCallback(() => {
    unlockAudio();
    setVaultState((prev) => applyShareEvent(prev, nextBotUser(), settingsRef.current, Date.now()));
  }, [nextBotUser, unlockAudio]);

  const handleSimulateFollow = useCallback(
    (kind: 'follow' | 'subscribe') => {
      unlockAudio();
      setVaultState((prev) =>
        applyFollowOrSubEvent(prev, nextBotUser(), kind, settingsRef.current, Date.now()),
      );
      audioRef.current?.play('oxygen');
    },
    [nextBotUser, unlockAudio],
  );

  const handleSimulateGiftTier = useCallback(
    (tier: VaultGiftTier) => {
      unlockAudio();
      setVaultState((prev) => {
        const res = applyVaultGift(prev, nextBotUser(), tier, settingsRef.current, undefined, Date.now());
        if (res.applied) {
          if (res.action === 'sonar_scan') audioRef.current?.play('sonar');
          else if (res.action === 'titanium_shield') audioRef.current?.play('shield');
          else if (res.action === 'invoke_leviathan') audioRef.current?.play('leviathan');
          else audioRef.current?.play('weld');
        }
        return res.state;
      });
    },
    [nextBotUser, unlockAudio],
  );

  const handleSimulateOxygen = useCallback(() => {
    unlockAudio();
    setVaultState((prev) => triggerGoldenOxygenBubble(prev, settingsRef.current, Date.now()));
    audioRef.current?.play('oxygen');
  }, [unlockAudio]);

  const handleSimulateVote = useCallback(
    (side: 'left' | 'right') => {
      unlockAudio();
      const bot = nextBotUser();
      setVaultState((prev) =>
        applyChatMessage(prev, bot, side === 'left' ? 'ESQ' : 'DIR', settingsRef.current, Date.now()),
      );
    },
    [nextBotUser, unlockAudio],
  );

  const handleSimulateTaunt = useCallback(() => {
    unlockAudio();
    const aboard = stateRef.current.crew.filter((m) => m.status === 'aboard');
    if (aboard.length === 0) return;
    const target = aboard[demoCursorRef.current % aboard.length];
    demoCursorRef.current += 1;
    setVaultState((prev) =>
      applyChatMessage(prev, target, 'DESCER!', settingsRef.current, Date.now()),
    );
  }, [unlockAudio]);

  const handleCopyTikTokLiveLink = useCallback(() => {
    const url = buildGameLiveBroadcastUrl({
      origin:
        typeof window !== 'undefined' ? window.location.origin : 'https://leveluplive.com.br',
      gameId: 'abyssal-vault',
      tiktokUsername: activeUsername,
      accountId,
    });
    void copyLiveUrlToClipboard(url);
    setCopiedLiveLink(true);
    window.setTimeout(() => setCopiedLiveLink(false), 2400);
  }, [activeUsername, accountId]);

  const cameraLayout = resolveGameCameraLayout('abyssal-vault', Boolean(camera?.enabled));

  const stageViewport = (
    <div
      onPointerDown={unlockAudio}
      className={
        captureMode
          ? 'relative w-full h-full bg-[#04182b] overflow-hidden flex flex-col'
          : isFullscreen
            ? 'relative w-full h-full max-w-[56.25vh] aspect-[9/16] mx-auto bg-[#04182b] overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.9)] flex flex-col'
            : 'relative w-full max-w-[430px] aspect-[9/16] mx-auto rounded-2xl bg-[#04182b] overflow-hidden border border-cyan-500/35 shadow-[0_20px_60px_rgba(0,0,0,0.72)] flex flex-col'
      }
      data-testid="abyssal-vault-stage"
      data-camera-active={cameraLayout.active ? 'true' : 'false'}
    >
      {/* Predefined Split-Top 24% Streamer Camera Slot */}
      {cameraLayout.isSplitTop && camera && (
        <div
          data-testid="av-camera-split-top"
          style={{ height: `${cameraLayout.splitHeightPct}%` }}
          className="relative w-full shrink-0 overflow-hidden bg-black border-b border-cyan-400/35 z-30"
        >
          <LiveCameraStage
            camera={camera}
            username={activeUsername}
            liveStatus={status}
            compact
            onExitFullscreen={isFullscreen && !captureMode ? onExitFullscreen : undefined}
          />
        </div>
      )}

      {/* 2D Canvas + Broadcast HUD */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <AbyssalCanvas2D
          vaultState={vaultState}
          cleanLiveMode={settings.cleanLiveMode}
        />

        <AbyssalBroadcastHud
          vaultState={vaultState}
          language={settings.language}
          soundEnabled={settings.soundEnabled}
          cleanLiveMode={settings.cleanLiveMode}
          captureMode={captureMode}
          onStart={handleStart}
          onPauseToggle={handlePauseToggle}
          onRestart={handleRestart}
          onToggleSound={() => updateSettings({ soundEnabled: !settings.soundEnabled })}
          onVoteRoute={handleVoteRoute}
          onQuickJoinBot={handleSimulateJoin}
          onQuickEjectBot={handleSimulateEject}
          onQuickAdvanceDepth={handleAdvanceDepth}
        />

        {!captureMode && (
          <AbyssalControlDrawer
            open={drawerOpen}
            onToggleOpen={() => {
              unlockAudio();
              setDrawerOpen((prev) => !prev);
            }}
            settings={settings}
            vaultState={vaultState}
            onChangeSettings={updateSettings}
            onStartExpedition={handleStart}
            onPauseToggle={handlePauseToggle}
            onAdvanceDepth={handleAdvanceDepth}
            onRestart={handleRestart}
            onSimulateJoin={handleSimulateJoin}
            onSimulateEject={handleSimulateEject}
            onSimulateLikes={handleSimulateLikes}
            onSimulateShare={handleSimulateShare}
            onSimulateFollow={handleSimulateFollow}
            onSimulateGiftTier={handleSimulateGiftTier}
            onSimulateOxygenBubble={handleSimulateOxygen}
            onSimulateVote={handleSimulateVote}
            onSimulateTaunt={handleSimulateTaunt}
          />
        )}

        {isFullscreen && !captureMode && (
          <div className="absolute right-3 top-3 z-50 flex items-center gap-1.5">
            {camera && (
              <GameCameraToggleButton
                camera={camera}
                presetSpec={cameraLayout.preset.shortSpec}
                testId="av-fullscreen-camera-toggle-btn"
                compact
              />
            )}
            {onExitFullscreen && (
              <button
                type="button"
                onClick={onExitFullscreen}
                title="Sair da tela cheia"
                className="flex items-center gap-1 rounded-full bg-black/75 border border-white/25 px-2.5 py-1 text-[10px] font-bold text-white hover:bg-black/90 cursor-pointer"
              >
                <Minimize2 className="w-3 h-3" />
                <span>Sair</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (captureMode) {
    return (
      <div className="relative w-full h-full bg-[#040914] flex items-center justify-center overflow-hidden">
        {stageViewport}
      </div>
    );
  }

  if (isFullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-[#040914] flex items-center justify-center overflow-hidden">
        {stageViewport}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <GameTabHeader
        title="Abismo do Ouro"
        subtitle="Extração submarina em 9:16 até 1.000m de profundidade: espectadores embarcam (ENTRAR), curtem para soldar o casco e decidem quando ejetar (SAIR) antes da implosão."
        status={status}
        activeUsername={activeUsername}
        onBackToGames={onBackToGames}
        onCopyTikTokLiveLink={handleCopyTikTokLiveLink}
        copiedLiveLink={copiedLiveLink}
        onEnterFullscreen={onEnterFullscreen}
        camera={camera}
        cameraPresetSpec={cameraLayout.preset.shortSpec}
        cameraToggleTestId="av-camera-toggle-btn"
        isAdmin={isAdmin}
        adminTestBar={
          <>
            <button
              type="button"
              onClick={handleSimulateJoin}
              className="rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 px-2.5 py-1 text-[11px] font-bold text-cyan-100 cursor-pointer"
            >
              + Bot Entrar
            </button>
            <button
              type="button"
              onClick={() => handleSimulateLikes(50)}
              className="rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 px-2.5 py-1 text-[11px] font-bold text-emerald-100 cursor-pointer"
            >
              +50 Curtidas (Solda)
            </button>
            <button
              type="button"
              onClick={() => handleSimulateGiftTier('high')}
              className="rounded-lg bg-fuchsia-500/25 hover:bg-fuchsia-500/35 border border-fuchsia-300/60 px-2.5 py-1 text-[11px] font-extrabold text-fuchsia-100 cursor-pointer"
            >
              + Leviatã / Escudo
            </button>
            <button
              type="button"
              onClick={handleAdvanceDepth}
              className="rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 px-2.5 py-1 text-[11px] font-bold text-amber-100 cursor-pointer"
            >
              Descer Nível →
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,450px)_minmax(0,1fr)] gap-6 items-start">
        <div className="flex flex-col items-center">{stageViewport}</div>

        <div className="space-y-4">
          <div className="rounded-2xl border border-cyan-500/25 bg-[#081324] p-5 space-y-3">
            <div className="flex items-center gap-2 text-amber-300">
              <Anchor className="w-4 h-4" />
              <h2 className="text-sm font-black uppercase tracking-wide">
                Como funciona na Live
              </h2>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              O batiscafo desce por 10 profundidades (100m a 1.000m) com prêmio exponencial até 18.000 de ouro — ou 2x bônus se chegar intacto à Fossa do Cofre! Quem comenta <strong>ENTRAR</strong> (ou 1) embarca de graça. Curtidas enchem a barra de solda coletiva (+8% de casco e Pontos de Engenheiro). Quem comenta <strong>SAIR</strong> (ou 2) ejeta em cápsula salvando 100% do ouro atual e concorre a +20% de Bônus de Coragem se for o último antes da implosão. Presentes ativam Sonar, Cápsula Blindada, Escudo de Titânio ou o Leviatã Abissal!
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  unlockAudio();
                  setDrawerOpen((prev) => !prev);
                }}
                className="rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 px-3.5 py-2 text-xs font-bold text-amber-100 cursor-pointer"
              >
                Abrir Painel & Simulador (Tecla H)
              </button>
              <button
                type="button"
                onClick={handleAdvanceDepth}
                className="rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 px-3.5 py-2 text-xs font-bold text-cyan-100 cursor-pointer"
              >
                Descer Próxima Profundidade
              </button>
              <button
                type="button"
                onClick={handleSimulateOxygen}
                className="rounded-xl bg-yellow-500/20 hover:bg-yellow-500/30 border border-yellow-400/45 px-3.5 py-2 text-xs font-bold text-yellow-100 cursor-pointer"
              >
                Bolha O₂ Dourada (+15% Casco / 2x Ouro)
              </button>
            </div>
          </div>
        </div>
      </div>

      <GameTikTokLiveCaptureSection
        gameId="abyssal-vault"
        activeUsername={activeUsername}
        accountId={accountId}
        status={status}
      />
    </div>
  );
};
