import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Minimize2, Sparkles } from 'lucide-react';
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
import { PartyOverlayHud, type PartyOverlayHudHandle } from './cockroachWedding/PartyOverlayHud';
import { PartyControlDrawer } from './cockroachWedding/PartyControlDrawer';
import { PartyAudioEngine } from '../game/cockroachWedding/partyAudio';
import { PARTY_CONFIG } from '../game/cockroachWedding/partyConfig';
import { CockroachWeddingSceneController } from '../game/cockroachWedding/weddingScene';
import {
  DEFAULT_PARTY_SETTINGS,
  DEMO_LARGE_GIFTS,
  DEMO_MEDIUM_GIFTS,
  DEMO_STANDARD_GIFTS,
  FUNNY_WEDDING_COMMENTS,
  applyCommentToParty,
  applyGiftToParty,
  applyJoinToParty,
  applyLikeToParty,
  applyOutfitChangeToParty,
  applyPartyEventTrigger,
  applySocialToParty,
  clearDemoGuestsFromParty,
  createInitialPartyState,
  getDemoGuestIdentity,
  pruneExpiredPartyItems,
  seedInitialDemoCrowd,
} from '../game/cockroachWedding/partyEngine';
import type {
  ActiveCameraShot,
  CommentPayload,
  ExternalBeatSourceMode,
  FestaBaratasEventName,
  FestaBaratasGlobalApi,
  GiftPayload,
  JoinPayload,
  LikePayload,
  PartyEventData,
  PartyEventType,
  PartyGameBridgeApi,
  PartySettings,
  PartyState,
  PerformanceTelemetry,
  SocialPayload,
} from '../game/cockroachWedding/types';

declare global {
  interface Window {
    PartyGameBridge?: PartyGameBridgeApi;
    festaBaratas?: FestaBaratasGlobalApi;
  }
}

export interface CockroachWeddingGameViewProps {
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

const STORAGE_KEY = 'levelup_cockroach_wedding_settings_v4';

function loadSavedSettings(isAdmin = false): PartySettings {
  try {
    const rawV4 = window.localStorage.getItem(STORAGE_KEY);
    const raw =
      rawV4 ||
      window.localStorage.getItem('levelup_cockroach_wedding_settings_v3') ||
      window.localStorage.getItem('levelup_cockroach_wedding_settings_v2') ||
      window.localStorage.getItem('levelup_cockroach_wedding_settings_v1');
    if (!raw) return DEFAULT_PARTY_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PartySettings>;
    return {
      ...DEFAULT_PARTY_SETTINGS,
      ...parsed,
      // Production default: never carry over legacy autoDemo=true from older versions or allow autoDemo outside admin mode
      autoDemo: rawV4 && isAdmin ? Boolean(parsed.autoDemo) : false,
      maxGuests: Math.max(
        10,
        Math.min(
          PARTY_CONFIG.MAX_GUESTS_HARD_CAP,
          Number(parsed.maxGuests) || PARTY_CONFIG.DEFAULT_MAX_GUESTS,
        ),
      ),
      vipThreshold: Math.max(1, Number(parsed.vipThreshold) || 50),
      baladaMode: Boolean(parsed.baladaMode),
      beatSensitivity: Math.max(
        0.5,
        Math.min(2.5, Number(parsed.beatSensitivity) || DEFAULT_PARTY_SETTINGS.beatSensitivity),
      ),
    };
  } catch {
    return DEFAULT_PARTY_SETTINGS;
  }
}

export const CockroachWeddingGameView: React.FC<CockroachWeddingGameViewProps> = ({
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
  const [settings, setSettings] = useState<PartySettings>(() => loadSavedSettings(isAdmin));
  const [partyState, setPartyState] = useState<PartyState>(() => createInitialPartyState());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeShot, setActiveShot] = useState<ActiveCameraShot>('orbit');
  const [telemetry, setTelemetry] = useState<PerformanceTelemetry | null>(null);
  const [customTrackName, setCustomTrackName] = useState<string | null>(null);
  const [externalMode, setExternalMode] = useState<ExternalBeatSourceMode>('none');
  const [externalAudioError, setExternalAudioError] = useState<string | null>(null);
  const [copiedLiveLink, setCopiedLiveLink] = useState(false);
  const [webglContextLost, setWebglContextLost] = useState(false);

  const stageContainerRef = useRef<HTMLDivElement | null>(null);
  const hudRef = useRef<PartyOverlayHudHandle | null>(null);
  const bassBarRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<CockroachWeddingSceneController | null>(null);
  const audioRef = useRef<PartyAudioEngine | null>(null);
  const settingsRef = useRef<PartySettings>(settings);
  const partyStateRef = useRef<PartyState>(partyState);
  const activeShotRef = useRef<ActiveCameraShot>(activeShot);
  const drawerOpenRef = useRef<boolean>(drawerOpen);
  const lastTelemetryCommitRef = useRef<number>(0);
  const seenFxIdsRef = useRef<Set<string>>(new Set());
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const clearedDemoForLiveRef = useRef<boolean>(false);
  const copyTimeoutRef = useRef<number | null>(null);
  const inFrameGuestIdsRef = useRef<string[]>([]);
  const demoCursorRef = useRef(0);
  const hasMirrorSync = Boolean(captureMode && mirrorState);
  const hasMirrorSyncRef = useRef<boolean>(hasMirrorSync);
  hasMirrorSyncRef.current = hasMirrorSync;

  settingsRef.current = settings;
  partyStateRef.current = partyState;
  activeShotRef.current = activeShot;
  drawerOpenRef.current = drawerOpen;

  // Studio -> TikTok LIVE real-time mirror publisher (strictly disabled in captureMode)
  useLiveMirrorPublisher({
    gameId: 'cockroach-wedding',
    enabled: !captureMode,
    authToken,
    accountId,
    username: activeUsername,
    getState: () => ({
      settings: settingsRef.current,
      partyState: partyStateRef.current,
      activeShot: activeShotRef.current,
    }),
    deps: [settings, partyState, activeShot],
    intervalMs: 400,
    httpThrottleMs: 200,
  });

  // Capture mode consumer: apply exact Studio state 100% live
  useEffect(() => {
    if (!captureMode || !mirrorState) return;
    const mirroredSettings = mirrorState.settings as Partial<PartySettings> | undefined;
    if (mirroredSettings && typeof mirroredSettings === 'object') {
      setSettings((prev) => ({
        ...prev,
        ...mirroredSettings,
      }));
    }
    const mirroredParty = mirrorState.partyState as PartyState | undefined;
    if (mirroredParty && typeof mirroredParty === 'object' && Array.isArray(mirroredParty.guests)) {
      setPartyState(mirroredParty);
    }
    if (typeof mirrorState.activeShot === 'string') {
      setActiveShot(mirrorState.activeShot as ActiveCameraShot);
    }
  }, [captureMode, mirrorState]);

  // Persist user settings cleanly (Studio only)
  useEffect(() => {
    if (captureMode) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
  }, [captureMode, settings]);

  const updateSettings = useCallback((patch: Partial<PartySettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  // Unlock Web Audio cleanly on first user interaction anywhere on the stage
  const unlockAudio = useCallback(() => {
    audioRef.current?.unlock();
  }, []);

  // Trigger celebratory SFX automatically when milestones or Hora do Casório cues appear
  useEffect(() => {
    for (const cue of partyState.fxQueue) {
      if (seenFxIdsRef.current.has(cue.id)) continue;
      seenFxIdsRef.current.add(cue.id);
      if (cue.kind === 'milestone') {
        audioRef.current?.playSfx('applause');
      } else if (cue.kind === 'hora_casorio') {
        audioRef.current?.playSfx('hora_casorio');
      }
    }
    if (seenFxIdsRef.current.size > 140) {
      const keep = new Set(partyState.fxQueue.map((c) => c.id));
      seenFxIdsRef.current = keep;
    }
  }, [partyState.fxQueue]);

  // Core Bridge Actions
  const handleGift = useCallback((payload: GiftPayload) => {
    const now = Date.now();
    const curSettings = settingsRef.current;
    const coins = Math.max(1, Number(payload.coins) || 1);
    const alreadyPresent = partyStateRef.current.guests.some(
      (g) => g.userId === (payload.userId || payload.username),
    );

    setPartyState((prev) => applyGiftToParty(prev, payload, curSettings, now));

    if (coins >= PARTY_CONFIG.GIFT_TIER_LARGE_COINS) {
      audioRef.current?.playSfx('fireworks');
    } else if (coins >= PARTY_CONFIG.GIFT_TIER_MEDIUM_COINS || coins >= curSettings.vipThreshold) {
      audioRef.current?.playSfx('vip');
    } else {
      audioRef.current?.playSfx(alreadyPresent ? 'plim' : 'pop');
    }
  }, []);

  const handleComment = useCallback((payload: CommentPayload) => {
    const now = Date.now();
    const curSettings = settingsRef.current;
    const alreadyPresent = partyStateRef.current.guests.some(
      (g) => g.userId === (payload.userId || payload.username),
    );
    setPartyState((prev) => applyCommentToParty(prev, payload, curSettings, now));
    if (!alreadyPresent && curSettings.allowCommentJoin) {
      audioRef.current?.playSfx('pop');
    }
  }, []);

  const handleJoin = useCallback((payload: JoinPayload) => {
    const now = Date.now();
    const curSettings = settingsRef.current;
    setPartyState((prev) => applyJoinToParty(prev, payload, curSettings, now));
    audioRef.current?.playSfx('pop');
  }, []);

  const handleLike = useCallback((payload: LikePayload) => {
    const now = Date.now();
    setPartyState((prev) => applyLikeToParty(prev, payload, now));
  }, []);

  const handleSocial = useCallback((payload: SocialPayload) => {
    const now = Date.now();
    const curSettings = settingsRef.current;
    const targetId = (payload.userId || payload.username || '').trim();
    const alreadyPresent = partyStateRef.current.guests.some((g) => g.userId === targetId);
    setPartyState((prev) => applySocialToParty(prev, payload, curSettings, now));
    if (!alreadyPresent) {
      audioRef.current?.playSfx('pop');
    }
  }, []);

  const handleTriggerPartyEvent = useCallback((event: PartyEventType, data?: PartyEventData) => {
    const now = Date.now();
    setPartyState((prev) => applyPartyEventTrigger(prev, event, now, data));
    if (event === 'hora_casorio') {
      audioRef.current?.playSfx('hora_casorio');
    } else if (event === 'vip_celebration' || event === 'large_gift_celebration') {
      audioRef.current?.playSfx('fireworks');
    } else if (event === 'vip_spotlight') {
      audioRef.current?.playSfx('vip');
    } else {
      audioRef.current?.playSfx(event);
    }
  }, []);

  const handleOutfitChange = useCallback((nameOrId: string) => {
    const clean = String(nameOrId || '').trim();
    if (!clean) return;
    const now = Date.now();
    const curSettings = settingsRef.current;
    setPartyState((prev) => applyOutfitChangeToParty(prev, clean, curSettings, now));
    audioRef.current?.playSfx('plim');
  }, []);

  // Expose window.PartyGameBridge + window.festaBaratas + window.postMessage listener
  useEffect(() => {
    const bridge: PartyGameBridgeApi = {
      onGift: handleGift,
      onComment: handleComment,
      onJoin: handleJoin,
      onLike: handleLike,
      triggerPartyEvent: handleTriggerPartyEvent,
      getStateSummary: () => ({
        guestCount: partyStateRef.current.guests.length,
        cameraMode: settingsRef.current.cameraMode,
        signTitle: settingsRef.current.signTitle,
        activeShot: activeShotRef.current,
        topGifterUserId: partyStateRef.current.topGifterUserId,
        baladaMode: settingsRef.current.baladaMode,
        partyEnergy: partyStateRef.current.partyEnergy,
        horaCasorioActive: partyStateRef.current.horaCasorioUntil > Date.now(),
      }),
    };
    window.PartyGameBridge = bridge;

    const findExistingGuest = (nome: string) => {
      const needle = nome.trim().toLowerCase();
      return partyStateRef.current.guests.find(
        (g) => g.userId.toLowerCase() === needle || g.username.toLowerCase() === needle,
      );
    };

    const festaApi: FestaBaratasGlobalApi = {
      entrar: (nome: string, avatarUrl?: string) => {
        const clean = String(nome || '').trim();
        if (!clean) return;
        const existing = findExistingGuest(clean);
        handleJoin({
          userId: existing?.userId || clean.toLowerCase(),
          username: existing?.username || clean,
          avatarUrl,
        });
      },
      comentar: (nome: string, texto: string) => {
        const clean = String(nome || '').trim();
        const msg = String(texto || '').trim();
        if (!clean || !msg) return;
        const existing = findExistingGuest(clean);
        const now = Date.now();
        setPartyState((prev) =>
          applyCommentToParty(
            prev,
            {
              userId: existing?.userId || clean.toLowerCase(),
              username: existing?.username || clean,
              text: msg,
            },
            { ...settingsRef.current, allowCommentJoin: true },
            now,
          ),
        );
      },
      presente: (nome: string, moedas: number, nomePresente?: string, quantidade?: number) => {
        const clean = String(nome || '').trim();
        if (!clean) return;
        const existing = findExistingGuest(clean);
        handleGift({
          userId: existing?.userId || clean.toLowerCase(),
          username: existing?.username || clean,
          coins: Math.max(1, Number(moedas) || 1),
          giftName: nomePresente || 'Presente',
          repeatCount: Math.max(1, Number(quantidade) || 1),
        });
      },
      trocarRoupa: (nome: string) => {
        handleOutfitChange(nome);
      },
      curtidas: (quantidade: number) => {
        handleLike({ likeCount: Math.max(1, Number(quantidade) || 1) });
      },
      dispararEvento: (tipo: FestaBaratasEventName) => {
        if (tipo === 'buque') {
          handleTriggerPartyEvent('bouquet');
        } else if (tipo === 'confete') {
          handleTriggerPartyEvent('confetti');
        } else if (tipo === 'balada') {
          updateSettings({ baladaMode: !settingsRef.current.baladaMode });
        } else if (tipo === 'casorio') {
          handleTriggerPartyEvent('hora_casorio');
        }
      },
    };
    window.festaBaratas = festaApi;

    const onMessage = (evt: MessageEvent) => {
      const data = evt.data;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'PartyGameBridge' && typeof data.action === 'string') {
        if (data.action === 'onGift' && data.payload) bridge.onGift(data.payload);
        else if (data.action === 'onComment' && data.payload) bridge.onComment(data.payload);
        else if (data.action === 'onJoin' && data.payload) bridge.onJoin(data.payload);
        else if (data.action === 'onLike' && data.payload) bridge.onLike?.(data.payload);
        else if (data.action === 'triggerPartyEvent' && data.payload) {
          bridge.triggerPartyEvent(data.payload, data.data);
        }
        return;
      }

      if (data.type === 'gift' && data.username) {
        bridge.onGift({
          userId: String(data.userId || data.username),
          username: String(data.username),
          avatarUrl: data.avatarUrl,
          giftName: String(data.giftName || 'Presente'),
          coins: Number(data.coins) || 1,
          repeatCount: Number(data.repeatCount) || 1,
        });
      } else if (data.type === 'comment' && data.username && data.text) {
        bridge.onComment({
          userId: String(data.userId || data.username),
          username: String(data.username),
          avatarUrl: data.avatarUrl,
          text: String(data.text),
        });
      } else if (data.type === 'join' && data.username) {
        bridge.onJoin({
          userId: String(data.userId || data.username),
          username: String(data.username),
          avatarUrl: data.avatarUrl,
        });
      } else if (data.type === 'like') {
        bridge.onLike?.({
          userId: data.userId ? String(data.userId) : undefined,
          username: data.username ? String(data.username) : undefined,
          likeCount: Math.max(1, Number(data.likeCount ?? data.count) || 1),
        });
      } else if (data.type === 'event' && data.event) {
        bridge.triggerPartyEvent(data.event as PartyEventType, data.data);
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      if (window.PartyGameBridge === bridge) {
        delete window.PartyGameBridge;
      }
      if (window.festaBaratas === festaApi) {
        delete window.festaBaratas;
      }
    };
  }, [
    handleComment,
    handleGift,
    handleJoin,
    handleLike,
    handleOutfitChange,
    handleTriggerPartyEvent,
    updateSettings,
  ]);

  // Clear demo placeholder crowd once when a real TikTok Live connects
  useEffect(() => {
    if (status === 'connected') {
      if (!captureMode && !hasMirrorSync && !clearedDemoForLiveRef.current) {
        clearedDemoForLiveRef.current = true;
        setPartyState((prev) => clearDemoGuestsFromParty(prev));
      }
    } else {
      clearedDemoForLiveRef.current = false;
    }
  }, [status, captureMode, hasMirrorSync]);

  // Connect live TikTok events when subscribed inside Level Up Live
  useEffect(() => {
    if (!subscribeLiveEvents) return;
    return subscribeLiveEvents((evt) => {
      if (hasMirrorSyncRef.current) return;

      if (evt.id) {
        if (seenEventIdsRef.current.has(evt.id)) return;
        seenEventIdsRef.current.add(evt.id);
        if (seenEventIdsRef.current.size > 350) {
          const oldest = seenEventIdsRef.current.values().next().value;
          if (oldest) seenEventIdsRef.current.delete(oldest);
        }
      }

      if (!clearedDemoForLiveRef.current && evt.type !== 'system') {
        clearedDemoForLiveRef.current = true;
        setPartyState((prev) => clearDemoGuestsFromParty(prev));
      }

      const userId = evt.user?.userId || evt.user?.uniqueId || evt.user?.nickname;
      const username = evt.user?.nickname || evt.user?.uniqueId || 'Espectador';

      if (evt.type === 'like') {
        handleLike({
          userId: userId || undefined,
          username,
          likeCount: Math.max(1, Number(evt.meta?.likeCount) || 1),
        });
        return;
      }

      if (!userId) return;

      if (evt.type === 'gift') {
        if (evt.meta?.deltaCount !== undefined && Number(evt.meta.deltaCount) <= 0) {
          return;
        }
        if (evt.meta?.deltaDiamonds !== undefined && Number(evt.meta.deltaDiamonds) <= 0) {
          return;
        }
        const deltaCount = Math.max(
          1,
          Number(evt.meta?.deltaCount ?? evt.meta?.repeatCount ?? 1) || 1,
        );
        const baseDiamonds = Math.max(1, Number(evt.meta?.diamondCount || 1));
        const deltaDiamonds =
          evt.meta?.deltaDiamonds !== undefined
            ? Number(evt.meta.deltaDiamonds)
            : baseDiamonds * deltaCount;
        handleGift({
          userId,
          username,
          avatarUrl: evt.user?.avatarUrl ?? undefined,
          giftName: evt.meta?.giftName || 'Presente',
          coins: Math.max(1, Math.round(deltaDiamonds)),
          repeatCount: Math.max(1, Number(evt.meta?.repeatCount) || deltaCount),
        });
      } else if (evt.type === 'chat' && evt.message) {
        handleComment({
          userId,
          username,
          avatarUrl: evt.user?.avatarUrl ?? undefined,
          text: evt.message,
        });
      } else if (evt.type === 'social') {
        const action = evt.meta?.socialAction === 'share' ? 'share' : 'follow';
        handleSocial({
          userId,
          username,
          avatarUrl: evt.user?.avatarUrl ?? undefined,
          action,
        });
      }
    });
  }, [handleComment, handleGift, handleLike, handleSocial, subscribeLiveEvents]);

  // Mount Three.js Scene + Web Audio Engine once
  useEffect(() => {
    const container = stageContainerRef.current;
    if (!container) return;

    const audio = new PartyAudioEngine();
    audio.setMusicMood(settingsRef.current.musicMood);
    audio.setMusicConfig(settingsRef.current.musicEnabled, settingsRef.current.musicVolume);
    audio.setSfxVolume(settingsRef.current.sfxVolume);
    audio.setBeatSensitivity(settingsRef.current.beatSensitivity);
    audio.setExternalModeListener((mode) => {
      setExternalMode(mode);
    });
    audioRef.current = audio;

    const controller = new CockroachWeddingSceneController(
      container,
      audio,
      settingsRef.current.signTitle,
      {
        onProjectOverlays: (
          overlays,
          dots,
          tableBubbles,
          shot,
          inFrameGuestIds,
          bassEnergy,
          vuLevel,
          perfTelemetry,
        ) => {
          inFrameGuestIdsRef.current = inFrameGuestIds;
          hudRef.current?.updateProjectedPositions(overlays, dots, tableBubbles);
          if (bassBarRef.current) {
            const level = Math.max(bassEnergy, vuLevel);
            const pct = Math.max(5, Math.min(100, Math.round(level * 100)));
            bassBarRef.current.style.width = `${pct}%`;
          }
          if (shot !== activeShotRef.current) {
            activeShotRef.current = shot;
            setActiveShot(shot);
          }
          if (perfTelemetry && drawerOpenRef.current) {
            const now = performance.now();
            if (now - lastTelemetryCommitRef.current > 450) {
              lastTelemetryCommitRef.current = now;
              setTelemetry(perfTelemetry);
            }
          }
        },
        onContextLostChange: (lost) => {
          setWebglContextLost(lost);
        },
      },
    );
    sceneRef.current = controller;

    // Immediately sync initial crowd snapshot
    controller.syncSnapshot({
      guests: partyStateRef.current.guests,
      vipSpotlight: partyStateRef.current.vipSpotlight,
      cameraMode: settingsRef.current.cameraMode,
      signTitle: settingsRef.current.signTitle,
      baladaMode: settingsRef.current.baladaMode,
      horaCasorioUntil: partyStateRef.current.horaCasorioUntil,
      coupleKissUntil: partyStateRef.current.coupleKissUntil,
      fxQueue: partyStateRef.current.fxQueue,
    });

    return () => {
      controller.dispose();
      sceneRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Sync Three.js camera & renderer dimensions smoothly whenever fullscreen toggles
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      sceneRef.current?.handleResize();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [isFullscreen]);

  // Push React state & settings changes into Three.js
  useEffect(() => {
    sceneRef.current?.syncSnapshot({
      guests: partyState.guests,
      vipSpotlight: partyState.vipSpotlight,
      cameraMode: settings.cameraMode,
      forcedActiveShot: hasMirrorSync ? activeShot : undefined,
      signTitle: settings.signTitle,
      baladaMode: settings.baladaMode,
      horaCasorioUntil: partyState.horaCasorioUntil,
      coupleKissUntil: partyState.coupleKissUntil,
      fxQueue: partyState.fxQueue,
    });
  }, [
    partyState.guests,
    partyState.vipSpotlight,
    partyState.horaCasorioUntil,
    partyState.coupleKissUntil,
    partyState.fxQueue,
    settings.cameraMode,
    settings.signTitle,
    settings.baladaMode,
    hasMirrorSync,
    activeShot,
  ]);

  // Sync audio configuration, music mood & beat sensitivity
  useEffect(() => {
    audioRef.current?.setMusicMood(settings.musicMood);
    audioRef.current?.setMusicConfig(settings.musicEnabled, settings.musicVolume);
    audioRef.current?.setSfxVolume(settings.sfxVolume);
    audioRef.current?.setBeatSensitivity(settings.beatSensitivity);
  }, [
    settings.musicMood,
    settings.musicEnabled,
    settings.musicVolume,
    settings.sfxVolume,
    settings.beatSensitivity,
  ]);

  // Periodic pruning & queue draining for notifications, speech bubbles, banners & Hora do Casório
  // (runs whenever state is NOT driven externally via Studio mirrorSync)
  useEffect(() => {
    if (hasMirrorSync) return;
    const timer = window.setInterval(() => {
      setPartyState((prev) => pruneExpiredPartyItems(prev, Date.now()));
    }, 300);
    return () => window.clearInterval(timer);
  }, [hasMirrorSync]);

  // Benchmark crowd presets (50 / 150 / 300 / 500 cockroaches)
  const handleLoadCrowdPreset = useCallback(
    (count: 50 | 150 | 300 | 500) => {
      unlockAudio();
      const nextSettings: PartySettings = {
        ...settingsRef.current,
        maxGuests: Math.max(settingsRef.current.maxGuests, count),
      };
      if (nextSettings.maxGuests !== settingsRef.current.maxGuests) {
        setSettings(nextSettings);
      }
      demoCursorRef.current = count;
      setPartyState(seedInitialDemoCrowd(nextSettings, Date.now(), count));
      audioRef.current?.playSfx('applause');
    },
    [unlockAudio],
  );

  // Simulator helpers
  const simulateSmallGift = useCallback(() => {
    unlockAudio();
    const curGuests = partyStateRef.current.guests;
    demoCursorRef.current += 1;
    const pickExisting = curGuests.length >= 12 && demoCursorRef.current % 3 === 0;
    const gift = DEMO_STANDARD_GIFTS[demoCursorRef.current % DEMO_STANDARD_GIFTS.length];

    if (pickExisting) {
      const target = curGuests[demoCursorRef.current % curGuests.length];
      handleGift({
        userId: target.userId,
        username: target.username,
        giftName: gift.giftName,
        coins: gift.coins,
        repeatCount: 1 + (demoCursorRef.current % 3),
      });
      return;
    }

    const identity = getDemoGuestIdentity(demoCursorRef.current);
    handleGift({
      userId: identity.userId,
      username: identity.username,
      giftName: gift.giftName,
      coins: gift.coins,
      repeatCount: 1,
    });
  }, [handleGift, unlockAudio]);

  const simulateMediumGift = useCallback(() => {
    unlockAudio();
    demoCursorRef.current += 1;
    const identity = getDemoGuestIdentity(demoCursorRef.current * 3);
    const gift = DEMO_MEDIUM_GIFTS[demoCursorRef.current % DEMO_MEDIUM_GIFTS.length];
    handleGift({
      userId: identity.userId,
      username: identity.username,
      giftName: gift.giftName,
      coins: Math.max(gift.coins, PARTY_CONFIG.GIFT_TIER_MEDIUM_COINS),
      repeatCount: 1,
    });
  }, [handleGift, unlockAudio]);

  const simulateLargeGift = useCallback(() => {
    unlockAudio();
    demoCursorRef.current += 1;
    const identity = getDemoGuestIdentity(demoCursorRef.current * 5);
    const gift = DEMO_LARGE_GIFTS[demoCursorRef.current % DEMO_LARGE_GIFTS.length];
    handleGift({
      userId: identity.userId,
      username: identity.username,
      giftName: gift.giftName,
      coins: Math.max(gift.coins, PARTY_CONFIG.GIFT_TIER_LARGE_COINS),
      repeatCount: 1,
    });
  }, [handleGift, unlockAudio]);

  const simulateOutfitSwap = useCallback(() => {
    unlockAudio();
    const curGuests = partyStateRef.current.guests;
    if (curGuests.length === 0) {
      simulateSmallGift();
      return;
    }
    demoCursorRef.current += 1;
    const visibleIds = new Set(inFrameGuestIdsRef.current);
    const visibleCandidates = curGuests.filter((g) => visibleIds.has(g.userId));
    const pool = visibleCandidates.length > 0 ? visibleCandidates : curGuests;
    const target = pool[demoCursorRef.current % pool.length];
    handleOutfitChange(target.userId);
  }, [handleOutfitChange, simulateSmallGift, unlockAudio]);

  const simulateLikes = useCallback(() => {
    unlockAudio();
    handleLike({ likeCount: 25 });
  }, [handleLike, unlockAudio]);

  const simulateFunnyComment = useCallback(() => {
    unlockAudio();
    demoCursorRef.current += 1;
    const curGuests = partyStateRef.current.guests;
    const comment =
      FUNNY_WEDDING_COMMENTS[demoCursorRef.current % FUNNY_WEDDING_COMMENTS.length];

    if (curGuests.length > 0) {
      const visibleIds = new Set(inFrameGuestIdsRef.current);
      const visibleCandidates = curGuests.filter((g) => visibleIds.has(g.userId));
      const freshVisible = visibleCandidates.filter((g) => !g.speechBubble);
      const pool =
        freshVisible.length > 0
          ? freshVisible
          : visibleCandidates.length > 0
            ? visibleCandidates
            : curGuests;
      const target = pool[demoCursorRef.current % pool.length];
      handleComment({
        userId: target.userId,
        username: target.username,
        text: comment,
      });
      return;
    }

    const fallback = getDemoGuestIdentity(0);
    handleJoin({ userId: fallback.userId, username: fallback.username });
    handleComment({
      userId: fallback.userId,
      username: fallback.username,
      text: comment,
    });
  }, [handleComment, handleJoin, unlockAudio]);

  // Optional Auto-Demo Loop (admin-only testing; completely off in production)
  useEffect(() => {
    if (!isAdmin || !settings.autoDemo || status === 'connected' || captureMode || hasMirrorSync) {
      return;
    }
    const timer = window.setInterval(() => {
      demoCursorRef.current += 1;
      const step = demoCursorRef.current % 12;
      if (step === 0) {
        simulateLargeGift();
      } else if (step === 4 || step === 8) {
        simulateMediumGift();
      } else if (step === 2 || step === 6) {
        simulateSmallGift();
      } else if (step === 3 || step === 9) {
        simulateOutfitSwap();
      } else if (step === 5 || step === 10) {
        handleLike({ likeCount: 15 });
        simulateFunnyComment();
      } else {
        simulateFunnyComment();
      }
    }, 2100);
    return () => window.clearInterval(timer);
  }, [
    isAdmin,
    settings.autoDemo,
    status,
    captureMode,
    hasMirrorSync,
    handleLike,
    simulateFunnyComment,
    simulateLargeGift,
    simulateMediumGift,
    simulateOutfitSwap,
    simulateSmallGift,
  ]);

  // Keyboard shortcuts: 'H' toggles drawer (and exits cleanLiveMode), 'Escape' exits cleanLiveMode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        if (settingsRef.current.cleanLiveMode) {
          updateSettings({ cleanLiveMode: false });
          setDrawerOpen(true);
        } else {
          setDrawerOpen((prev) => !prev);
        }
      } else if (e.key === 'Escape' && settingsRef.current.cleanLiveMode) {
        updateSettings({ cleanLiveMode: false });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [updateSettings]);

  const handleToggleCleanLiveMode = useCallback(() => {
    setDrawerOpen(false);
    updateSettings({ cleanLiveMode: !settingsRef.current.cleanLiveMode });
  }, [updateSettings]);

  const handleExitCleanLiveAndOpen = useCallback(() => {
    unlockAudio();
    updateSettings({ cleanLiveMode: false });
    setDrawerOpen(true);
  }, [unlockAudio, updateSettings]);

  const handleClearFloor = useCallback(() => {
    setPartyState(createInitialPartyState());
  }, []);

  const handleUploadAudio = useCallback(
    (file: File) => {
      const name = audioRef.current?.loadLocalAudioFile(file) ?? file.name;
      setCustomTrackName(name);
      updateSettings({ musicEnabled: true, musicMood: 'custom' });
    },
    [updateSettings],
  );

  const handleClearCustomAudio = useCallback(() => {
    audioRef.current?.clearCustomAudio();
    setCustomTrackName(null);
    updateSettings({ musicMood: 'forro' });
  }, [updateSettings]);

  const handleStartTabBeat = useCallback(async () => {
    unlockAudio();
    setExternalAudioError(null);
    const result = await audioRef.current?.startTabAudioBeatFollow();
    if (result && !result.ok && result.error) {
      setExternalAudioError(result.error);
    }
  }, [unlockAudio]);

  const handleStartMicBeat = useCallback(async () => {
    unlockAudio();
    setExternalAudioError(null);
    const result = await audioRef.current?.startMicBeatFollow();
    if (result && !result.ok && result.error) {
      setExternalAudioError(result.error);
    }
  }, [unlockAudio]);

  const handleStopExternalBeat = useCallback(() => {
    audioRef.current?.stopExternalBeatFollow();
    setExternalAudioError(null);
  }, []);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const handleCopyTikTokLiveLink = useCallback(() => {
    const url = buildGameLiveBroadcastUrl({
      origin:
        typeof window !== 'undefined' ? window.location.origin : 'https://leveluplive.com.br',
      gameId: 'cockroach-wedding',
      tiktokUsername: activeUsername,
      accountId,
    });
    void copyLiveUrlToClipboard(url);
    setCopiedLiveLink(true);
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current);
    }
    copyTimeoutRef.current = window.setTimeout(() => setCopiedLiveLink(false), 2400);
  }, [activeUsername, accountId]);

  const horaCasorioActive = partyState.horaCasorioUntil > Date.now();
  const cameraLayout = resolveGameCameraLayout('cockroach-wedding', Boolean(camera?.enabled));

  const stageViewport = (
    <div
      onPointerDown={unlockAudio}
      className={
        captureMode
          ? 'relative w-full h-full bg-[#241935] overflow-hidden flex flex-col'
          : isFullscreen
            ? 'relative w-full h-full max-h-[100dvh] max-w-[min(100vw,56.25dvh)] aspect-[9/16] mx-auto bg-[#241935] overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.9)] flex flex-col'
            : 'relative w-full max-w-[430px] aspect-[9/16] mx-auto rounded-2xl bg-[#241935] overflow-hidden border border-amber-500/35 shadow-[0_20px_60px_rgba(0,0,0,0.72)] flex flex-col'
      }
      data-testid="cockroach-wedding-stage"
      data-camera-active={cameraLayout.active ? 'true' : 'false'}
    >
      {/* Predefined Festa das Baratas Camera Slot (Split-Top 24%) */}
      {cameraLayout.isSplitTop && camera && (
        <div
          data-testid="cw-camera-split-top"
          style={{ height: `${cameraLayout.splitHeightPct}%` }}
          className="relative w-full shrink-0 overflow-hidden bg-black border-b border-amber-400/35 z-30"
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

      {/* 3D Three.js Canvas Mount + Overlay HUD */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <div ref={stageContainerRef} className="absolute inset-0 w-full h-full" />

        {webglContextLost && (
          <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/75 p-4 text-center">
            <div className="rounded-xl border border-amber-400/50 bg-[#1a131f] px-4 py-3 text-xs text-amber-100 shadow-xl">
              Restaurando contexto gráfico 3D da pista...
            </div>
          </div>
        )}

      {/* 9:16 Broadcast Overlay HUD (Canvas Distant Dots, Pooled Nametags & Constant-Size Speech Bubbles, Stacked Notifications, Energia da Festa & CTA) */}
      <PartyOverlayHud
        ref={hudRef}
        guestCount={partyState.guests.length}
        notifications={partyState.notifications}
        vipSpotlight={partyState.vipSpotlight}
        bouquetBanner={partyState.bouquetBanner}
        partyEnergy={partyState.partyEnergy}
        horaCasorioActive={horaCasorioActive}
        signTitle={settings.signTitle}
        ctaText={settings.ctaText}
        allowCommentJoin={settings.allowCommentJoin}
        showGuestCounter={settings.showGuestCounter}
        cleanLiveMode={settings.cleanLiveMode}
        activeShot={activeShot}
        isFullscreen={isFullscreen || captureMode}
        studioFullscreen={isFullscreen && !captureMode}
      />

      {/* Collapsible Controls & Simulator Panel (Hidden completely during /live captureMode) */}
      {!captureMode && (
        <PartyControlDrawer
          open={drawerOpen}
          onToggleOpen={() => {
            unlockAudio();
            setDrawerOpen((prev) => !prev);
          }}
          settings={settings}
          onChangeSettings={updateSettings}
          onToggleCleanLiveMode={handleToggleCleanLiveMode}
          onExitCleanLiveAndOpen={handleExitCleanLiveAndOpen}
          activeShot={activeShot}
          guestCount={partyState.guests.length}
          telemetry={telemetry}
          customTrackName={customTrackName}
          externalMode={externalMode}
          externalAudioError={externalAudioError}
          onDismissExternalError={() => setExternalAudioError(null)}
          onStartTabBeat={() => {
            void handleStartTabBeat();
          }}
          onStartMicBeat={() => {
            void handleStartMicBeat();
          }}
          onStopExternalBeat={handleStopExternalBeat}
          bassBarRef={bassBarRef}
          onLoadCrowdPreset={handleLoadCrowdPreset}
          onSimulateSmallGift={simulateSmallGift}
          onSimulateMediumGift={simulateMediumGift}
          onSimulateLargeGift={simulateLargeGift}
          onSimulateOutfitSwap={simulateOutfitSwap}
          onSimulateLikes={simulateLikes}
          onSimulateFunnyComment={simulateFunnyComment}
          onTriggerConfetti={() => {
            unlockAudio();
            handleTriggerPartyEvent('confetti');
          }}
          onTriggerBouquet={() => {
            unlockAudio();
            handleTriggerPartyEvent('bouquet');
          }}
          onTriggerVipCelebration={() => {
            unlockAudio();
            handleTriggerPartyEvent('vip_celebration');
          }}
          onTriggerHoraCasorio={() => {
            unlockAudio();
            handleTriggerPartyEvent('hora_casorio');
          }}
          onClearFloor={handleClearFloor}
          onUploadAudioFile={handleUploadAudio}
          onClearCustomAudio={handleClearCustomAudio}
          isFullscreen={isFullscreen}
          isAdmin={isAdmin}
        />
      )}

      {/* Subtle Fullscreen Controls when launched from Studio */}
      {isFullscreen && !captureMode && (
        <div className="absolute right-3 top-3 z-50 flex items-center gap-1.5">
          {camera && (
            <GameCameraToggleButton
              camera={camera}
              presetSpec={cameraLayout.preset.shortSpec}
              testId="cw-fullscreen-camera-toggle-btn"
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
      <div className="relative w-full h-full bg-[#08060e] flex items-center justify-center overflow-hidden">
        {stageViewport}
      </div>
    );
  }

  return (
    <section
      aria-label={isFullscreen ? 'Festa das Baratas em Tela Cheia' : 'Festa das Baratas'}
      data-testid={isFullscreen ? 'cw-fullscreen-container' : 'cw-game-section'}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 w-full h-[100dvh] bg-[#08060e] flex items-center justify-center overflow-hidden'
          : 'space-y-5'
      }
    >
      {!isFullscreen && (
        <GameTabHeader
          title="Festa das Baratas"
          subtitle="Casamento 3D em 9:16 para TikTok LIVE com até 500 baratas em GPU Instancing, 12+ roupas × 12+ acessórios, câmera de cinema e Hora do Casório."
          status={status}
          activeUsername={activeUsername}
          onBackToGames={onBackToGames}
          onCopyTikTokLiveLink={handleCopyTikTokLiveLink}
          copiedLiveLink={copiedLiveLink}
          onEnterFullscreen={onEnterFullscreen}
          fullscreenTestId="cw-fullscreen-btn"
          camera={camera}
          cameraPresetSpec={cameraLayout.preset.shortSpec}
          cameraToggleTestId="cw-camera-toggle-btn"
          isAdmin={isAdmin}
          adminTestBar={
            <>
              <button
                type="button"
                onClick={simulateSmallGift}
                className="rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 px-2.5 py-1 text-[11px] font-bold text-amber-100 cursor-pointer"
              >
                + Presente
              </button>
              <button
                type="button"
                onClick={simulateLargeGift}
                className="rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-300/60 px-2.5 py-1 text-[11px] font-extrabold text-rose-100 cursor-pointer"
              >
                + Super Presente 💍
              </button>
              <button
                type="button"
                onClick={simulateFunnyComment}
                className="rounded-lg bg-white/10 hover:bg-white/15 border border-white/20 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
              >
                + Comentário
              </button>
              <button
                type="button"
                onClick={() => handleLoadCrowdPreset(300)}
                className="rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 px-2.5 py-1 text-[11px] font-bold text-emerald-100 cursor-pointer"
              >
                300 Baratas
              </button>
            </>
          }
        />
      )}

      <div
        className={
          isFullscreen
            ? 'w-full h-full flex items-center justify-center overflow-hidden'
            : 'grid grid-cols-1 xl:grid-cols-[minmax(0,450px)_minmax(0,1fr)] gap-6 items-start'
        }
      >
        <div
          className={
            isFullscreen
              ? 'w-full h-full flex items-center justify-center'
              : 'flex flex-col items-center'
          }
        >
          {stageViewport}
        </div>

        {!isFullscreen && (
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-500/25 bg-[#12101a] p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-300">
                <Sparkles className="w-4 h-4" />
                <h2 className="text-sm font-black uppercase tracking-wide">
                  Como funciona na Live
                </h2>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Cada espectador que manda presente, comenta, segue ou compartilha entra automaticamente na roda concêntrica ao redor dos noivos com combinações aleatórias de 12+ roupas e 12+ acessórios, dançando no ritmo 128 BPM (ou seguindo sua música externa). Presentes grandes ativam beijo dos noivos, chuva de pétalas e corações; curtidas e presentes enchem a barra de Energia da Festa até disparar a Hora do Casório!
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
                  Abrir Controles & Áudio (Tecla H)
                </button>
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleLoadCrowdPreset(300)}
                      className="rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 px-3.5 py-2 text-xs font-bold text-emerald-100 cursor-pointer"
                    >
                      Testar 300 Baratas
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadCrowdPreset(500)}
                      className="rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 px-3.5 py-2 text-xs font-bold text-fuchsia-100 cursor-pointer"
                    >
                      Testar 500 Baratas
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {!isFullscreen && (
        <GameTikTokLiveCaptureSection
          gameId="cockroach-wedding"
          activeUsername={activeUsername}
          accountId={accountId}
          status={status}
        />
      )}
    </section>
  );
};
