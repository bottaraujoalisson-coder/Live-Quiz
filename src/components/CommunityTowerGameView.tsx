import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Coins,
  Gift,
  Heart,
  Lock,
  Maximize2,
  Monitor,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings2,
  Share2,
  Smartphone,
  Trophy,
  UserPlus,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { communityTowerAudio } from '../game/communityTower/audioSystem';
import {
  computeWallForcePercentages,
  createDefaultCommunityTowerSettings,
  createDefaultGiftRules,
  createDefaultSocialRules,
  getHazardLabelPtBr,
  hydrateCommunityGiftRulesFromCatalog,
  matchGiftRuleForLiveEvent,
} from '../game/communityTower/eventManager';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  createPhysicsWorld,
  enqueueBuilderBlocks,
  spawnHazardInWorld,
  stepPhysicsWorld,
  type ExplosionImpactReport,
  type PhysicsWorldState,
} from '../game/communityTower/physicsEngine';
import { renderCommunityTowerCanvas } from '../game/communityTower/renderer2d';
import {
  BLOCK_SPECS,
  TOP_VICTORY_COUNTDOWN_MS,
  VICTORY_AUTO_RESTART_MS,
  WALL_ROWS,
  getWallBlockTypeForRow,
  type ActiveInteractionCallout,
  type CommunityTowerGiftRule,
  type CommunityTowerHudSnapshot,
  type CommunityTowerSettings,
  type CommunityTowerSocialRules,
} from '../game/communityTower/types';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LiveControlButtonsSettings } from '../types/account';
import type { LivePixUserSettings } from '../types/livepix';
import type {
  AvailableGiftItem,
  CoinRankingEntry,
  HighestLoveComboRecord,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveEventItem,
} from '../types/tiktok';
import { getCameraPipCornerClass, isCameraPipPosition } from '../utils/cameraHelpers';
import {
  buildGiftImageProxyUrl,
  mergeGiftCatalogWithOfficialFallback,
  normalizeAvailableGiftsResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import { formatLivePixDisplayAddress } from '../utils/livepixHelpers';
import { LiveCameraStage } from './LiveCameraStage';
import { LivePixWidgetOverlay } from './LivePixWidgetOverlay';
import { TowerGiftPickerModal } from './TowerGiftPickerModal';
import { CommunityTowerBroadcastHud } from './communityTower/CommunityTowerBroadcastHud';
import { Button } from './ui/primitives';

export interface CommunityTowerGameViewProps {
  authToken?: string | null;
  status?: LiveConnectionStatus;
  activeUsername?: string;
  likeRankings?: LikeRankingEntry[];
  coinRankings?: CoinRankingEntry[];
  maxLoveCombo?: HighestLoveComboRecord | null;
  availableGifts?: AvailableGiftItem[];
  subscribeLiveEvents?: (listener: (event: LiveEventItem) => void) => () => void;
  isFullscreen?: boolean;
  onEnterFullscreen?: () => void;
  onExitFullscreen?: () => void;
  onBackToGames?: () => void;
  onOpenLiveConfig?: () => void;
  camera?: LiveCameraController;
  preferredAspect?: '16:9' | '9:16';
  onAspectChange?: (aspect: '16:9' | '9:16') => void;
  livepixSettings?: LivePixUserSettings;
  livepixReloadNonce?: number;
  liveControlButtons?: LiveControlButtonsSettings;
  isAdmin?: boolean;
}

function SettingsGiftThumb({
  imageUrl,
  alt,
  tone,
}: {
  imageUrl?: string | null;
  alt: string;
  tone: 'emerald' | 'rose';
}) {
  const [stage, setStage] = useState<'proxy' | 'direct' | 'fallback'>('proxy');
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmed), [trimmed]);
  const directUrl = useMemo(() => (trimmed.startsWith('https://') ? trimmed : null), [trimmed]);
  const src =
    stage === 'proxy' && proxyUrl
      ? proxyUrl
      : stage === 'direct' && directUrl
        ? directUrl
        : null;

  if (!src || stage === 'fallback') {
    return (
      <div
        className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
          tone === 'emerald'
            ? 'bg-emerald-950/70 border-emerald-500/35 text-emerald-300'
            : 'bg-rose-950/70 border-rose-500/35 text-rose-300'
        }`}
      >
        <Gift className="w-4 h-4" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'proxy' && directUrl) {
          setStage('direct');
        } else {
          setStage('fallback');
        }
      }}
      className="w-9 h-9 object-contain shrink-0"
    />
  );
}

function buildHudSnapshot(
  world: PhysicsWorldState,
  isPaused: boolean,
  buildersPower: number,
  destroyersPower: number,
  activeCallout: ActiveInteractionCallout | null,
): CommunityTowerHudSnapshot {
  const { buildersPct, destroyersPct } = computeWallForcePercentages(
    buildersPower,
    destroyersPower,
  );
  const currentRowIdx = Math.max(0, Math.min(WALL_ROWS - 1, world.highestRowBuilt - 1));
  const tierType = getWallBlockTypeForRow(currentRowIdx);
  const tierSpec = BLOCK_SPECS[tierType];

  return {
    isPaused,
    matchPhase: world.matchPhase,
    activeBlocksCount: world.activeWallBlocksCount,
    completedRows: world.completedRows,
    highestRowBuilt: world.highestRowBuilt,
    currentTierType: tierType,
    currentTierLabel: `${tierSpec.label} (${tierSpec.rowRangeLabel})`,
    topCountdownRemainingMs: world.topCountdownRemainingMs,
    topCountdownDisplaySec: Math.max(1, Math.ceil(world.topCountdownRemainingMs / 1000)),
    victoryCelebrationRemainingMs: world.victoryCelebrationRemainingMs,
    victoryCelebrationDisplaySec: Math.max(
      1,
      Math.ceil(world.victoryCelebrationRemainingMs / 1000),
    ),
    victoryCount: world.victoryCount,
    buildBoostRemainingSec: Math.ceil(world.buildBoostRemainingSec),
    shieldRemainingSec: Math.ceil(world.shieldRemainingSec),
    buildersPower,
    destroyersPower,
    buildersPct,
    destroyersPct,
    activeCallout,
  };
}

export function CommunityTowerGameView({
  authToken,
  status = 'idle',
  activeUsername = 'leveluplive',
  likeRankings = [],
  coinRankings = [],
  maxLoveCombo = null,
  availableGifts = [],
  subscribeLiveEvents,
  isFullscreen = false,
  onEnterFullscreen,
  onExitFullscreen,
  onBackToGames,
  camera,
  preferredAspect,
  onAspectChange,
  livepixSettings,
  livepixReloadNonce = 0,
  liveControlButtons,
  isAdmin = false,
}: CommunityTowerGameViewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const worldRef = useRef<PhysicsWorldState>(createPhysicsWorld(0));
  const buildersPowerRef = useRef(0);
  const destroyersPowerRef = useRef(0);
  const accumulatedLikesRef = useRef(0);
  const calloutRef = useRef<ActiveInteractionCallout | null>(null);
  const calloutTimerRef = useRef<number>(0);

  // Unified Live Gate matching SpiralTowerGameView: game is locked until TikTok LIVE is active + started (bypassed exclusively for Admin)
  const [hasStartedLiveMatch, setHasStartedLiveMatch] = useState(() => Boolean(isAdmin));
  const liveGateBlocked = (!isAdmin && status !== 'connected') || !hasStartedLiveMatch;

  useEffect(() => {
    if (isAdmin) {
      setHasStartedLiveMatch(true);
      return;
    }
    if (status !== 'connected') {
      setHasStartedLiveMatch(false);
    }
  }, [status, isAdmin]);

  const [isPaused, setIsPaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<CommunityTowerSettings>(() => ({
    ...createDefaultCommunityTowerSettings(),
    aspectMode: preferredAspect ?? '16:9',
  }));
  const [socialRules, setSocialRules] = useState<CommunityTowerSocialRules>(createDefaultSocialRules);
  const [giftRules, setGiftRules] = useState<CommunityTowerGiftRule[]>(createDefaultGiftRules);
  const [catalogGifts, setCatalogGifts] = useState<NormalizedTikTokGift[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [pickerTargetRuleId, setPickerTargetRuleId] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const socialRulesRef = useRef(socialRules);
  socialRulesRef.current = socialRules;
  const giftRulesRef = useRef(giftRules);
  giftRulesRef.current = giftRules;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const liveGateBlockedRef = useRef(liveGateBlocked);
  liveGateBlockedRef.current = liveGateBlocked;

  const [hud, setHud] = useState<CommunityTowerHudSnapshot>(() =>
    buildHudSnapshot(worldRef.current, false, 0, 0, null),
  );

  // Sync preferred aspect from studio
  useEffect(() => {
    if (preferredAspect && preferredAspect !== settings.aspectMode) {
      setSettings((prev) => ({ ...prev, aspectMode: preferredAspect }));
    }
  }, [preferredAspect, settings.aspectMode]);

  useEffect(() => {
    communityTowerAudio.setEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  // Load TikTok gift catalog (same endpoint & hydration pattern as SpiralTowerGameView)
  const loadGiftCatalog = useCallback(
    async (force = false) => {
      if (catalogLoading && !force) return;
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const headers: Record<string, string> = {};
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch('/api/tiktok/gifts', { headers });
        if (!res.ok) throw new Error('Falha ao carregar catálogo de presentes');
        const payload = (await res.json()) as { gifts?: unknown[] };
        const normalizedCombined = normalizeAvailableGiftsResponse([
          ...availableGifts,
          ...(payload.gifts ?? []),
        ]);
        const merged = mergeGiftCatalogWithOfficialFallback(normalizedCombined);
        setCatalogGifts(merged);
        setGiftRules((prev) => hydrateCommunityGiftRulesFromCatalog(prev, merged));
      } catch (err) {
        const fallbackMerged = mergeGiftCatalogWithOfficialFallback(
          normalizeAvailableGiftsResponse(availableGifts),
        );
        if (fallbackMerged.length > 0) {
          setCatalogGifts(fallbackMerged);
          setGiftRules((prev) => hydrateCommunityGiftRulesFromCatalog(prev, fallbackMerged));
        } else {
          setCatalogError(err instanceof Error ? err.message : 'Erro ao carregar presentes');
        }
      } finally {
        setCatalogLoading(false);
      }
    },
    [authToken, availableGifts, catalogLoading],
  );

  useEffect(() => {
    void loadGiftCatalog(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  useEffect(() => {
    if (availableGifts.length > 0) {
      const merged = mergeGiftCatalogWithOfficialFallback(
        normalizeAvailableGiftsResponse([...catalogGifts, ...availableGifts]),
      );
      setCatalogGifts(merged);
      setGiftRules((prev) => hydrateCommunityGiftRulesFromCatalog(prev, merged));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableGifts]);

  const builderGiftRules = useMemo(
    () => giftRules.filter((r) => r.side === 'builders'),
    [giftRules],
  );
  const destroyerGiftRules = useMemo(
    () => giftRules.filter((r) => r.side === 'destroyers'),
    [giftRules],
  );

  const pickerTargetRule = useMemo(
    () => giftRules.find((r) => r.id === pickerTargetRuleId) ?? null,
    [giftRules, pickerTargetRuleId],
  );

  const pushCallout = useCallback((callout: ActiveInteractionCallout) => {
    calloutRef.current = callout;
    calloutTimerRef.current = 3.2;
  }, []);

  const handleRestartMatch = useCallback((preserveVictories = true) => {
    const prevVictories = preserveVictories ? worldRef.current.victoryCount : 0;
    worldRef.current = createPhysicsWorld(prevVictories);
    buildersPowerRef.current = 0;
    destroyersPowerRef.current = 0;
    accumulatedLikesRef.current = 0;
    calloutRef.current = null;
    calloutTimerRef.current = 0;
    setIsPaused(false);
    setHud(buildHudSnapshot(worldRef.current, false, 0, 0, null));
  }, []);

  const handleStartLiveMatch = useCallback(() => {
    if (status !== 'connected' && !isAdmin) return;
    setHasStartedLiveMatch(true);
    setIsPaused(false);
    communityTowerAudio.playPowerup('boost');
  }, [status, isAdmin]);

  // Subscribe to REAL TikTok LIVE events (Presentes, Curtidas, Compartilhamentos, Novos Seguidores)
  useEffect(() => {
    if (!subscribeLiveEvents) return;

    const unsubscribe = subscribeLiveEvents((ev: LiveEventItem) => {
      if (liveGateBlockedRef.current || isPausedRef.current) return;
      const world = worldRef.current;
      if (world.matchPhase === 'victory') return;

      const viewerId = ev.user?.uniqueId || ev.id;
      const viewerName = ev.user?.nickname || ev.user?.uniqueId || 'Viewer';
      const viewerAvatar = ev.user?.avatarUrl || '';
      const now = ev.timestamp || Date.now();
      const social = socialRulesRef.current;

      if (ev.type === 'like') {
        const added = Math.max(1, Number(ev.meta?.likeCount) || 1);
        accumulatedLikesRef.current += added;
        const threshold = Math.max(1, social.likesThreshold);
        const triggers = Math.floor(accumulatedLikesRef.current / threshold);
        if (triggers > 0) {
          accumulatedLikesRef.current -= triggers * threshold;
          const totalBlocks = Math.min(30, triggers * social.likesBlocks);
          enqueueBuilderBlocks(world, totalBlocks, {
            ownerId: viewerId,
            ownerName: viewerName,
            ownerAvatar: viewerAvatar,
          });
          buildersPowerRef.current += totalBlocks * 10;
          pushCallout({
            id: `co_${now}`,
            side: 'builders',
            viewerName,
            viewerAvatar,
            actionLabel: `+${totalBlocks} blocos`,
            message: `${viewerName} impulsionou a parede com curtidas!`,
            timestamp: now,
          });
        }
        return;
      }

      if (ev.type === 'social') {
        const socialAction = (ev.meta?.socialAction || ev.eventName || '').toLowerCase();
        if (socialAction.includes('share')) {
          const count = Math.max(1, social.shareBlocks);
          enqueueBuilderBlocks(world, count, {
            ownerId: viewerId,
            ownerName: viewerName,
            ownerAvatar: viewerAvatar,
            boostSpeed: true,
          });
          buildersPowerRef.current += count * 14;
          communityTowerAudio.playPowerup('boost');
          pushCallout({
            id: `co_${now}`,
            side: 'builders',
            viewerName,
            viewerAvatar,
            actionLabel: `Compartilhou (+${count})`,
            message: `${viewerName} acelerou a construção!`,
            timestamp: now,
          });
          return;
        }

        if (socialAction.includes('follow')) {
          const count = Math.max(1, social.followBlocks);
          world.shieldRemainingSec = Math.max(world.shieldRemainingSec, 8);
          enqueueBuilderBlocks(world, count, {
            ownerId: viewerId,
            ownerName: viewerName,
            ownerAvatar: viewerAvatar,
            boostSpeed: true,
          });
          buildersPowerRef.current += count * 15;
          communityTowerAudio.playPowerup('shield');
          pushCallout({
            id: `co_${now}`,
            side: 'builders',
            viewerName,
            viewerAvatar,
            actionLabel: `Novo Seguidor (+${count})`,
            message: `${viewerName} seguiu e reforçou a parede!`,
            timestamp: now,
          });
          return;
        }
        return;
      }

      if (ev.type === 'gift') {
        const matched = matchGiftRuleForLiveEvent(giftRulesRef.current, {
          giftId: ev.meta?.giftId,
          giftName: ev.meta?.giftName,
          diamondCount: ev.meta?.diamondCount,
        });
        if (!matched) return;

        const repeat = Math.max(1, Number(ev.meta?.deltaCount ?? ev.meta?.repeatCount) || 1);
        const triggers = Math.max(1, Math.floor(repeat / Math.max(1, matched.requiredQuantity)));
        const giftLabel = matched.selectedGiftName || ev.meta?.giftName || matched.label;

        if (matched.side === 'builders') {
          const blocksToAdd = Math.min(60, matched.blockAmount * triggers);
          enqueueBuilderBlocks(world, blocksToAdd, {
            ownerId: viewerId,
            ownerName: viewerName,
            ownerAvatar: viewerAvatar,
            boostSpeed: true,
          });
          buildersPowerRef.current += blocksToAdd * 18;
          communityTowerAudio.playBlockPlace('special');
          pushCallout({
            id: `co_${now}`,
            side: 'builders',
            viewerName,
            viewerAvatar,
            actionLabel: `${giftLabel} (+${blocksToAdd})`,
            message: `${viewerName} enviou ${giftLabel} para os Construtores!`,
            iconUrl: matched.selectedGiftImageUrl,
            timestamp: now,
          });
        } else {
          const hazardType = matched.hazardType || 'bomb';
          const strikes = Math.min(4, triggers);
          for (let s = 0; s < strikes; s += 1) {
            spawnHazardInWorld(world, hazardType, {
              ownerId: viewerId,
              ownerName: viewerName,
              ownerAvatar: viewerAvatar,
            });
          }
          destroyersPowerRef.current += matched.blockAmount * 35 * strikes;
          communityTowerAudio.playHazardSpawn(hazardType);
          pushCallout({
            id: `co_${now}`,
            side: 'destroyers',
            viewerName,
            viewerAvatar,
            actionLabel: `${giftLabel} · ${getHazardLabelPtBr(hazardType)}`,
            message: `${viewerName} atacou a parede com ${getHazardLabelPtBr(hazardType)}!`,
            iconUrl: matched.selectedGiftImageUrl,
            timestamp: now,
          });
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [pushCallout, subscribeLiveEvents]);

  // Main 60fps requestAnimationFrame Simulation & Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    let hudSyncAccumulator = 0;

    const handleExplosionImpact = (report: ExplosionImpactReport) => {
      if (report.hazardType === 'mega_tnt' || report.hazardType === 'meteor') {
        communityTowerAudio.playExplosion('mega');
      } else if (report.hazardType === 'lightning') {
        communityTowerAudio.playExplosion('lightning');
      } else if (report.hazardType === 'tornado') {
        communityTowerAudio.playExplosion('tornado');
      } else {
        communityTowerAudio.playExplosion('normal');
      }
      if (report.destroyedBlocks.length > 0) {
        worldRef.current.floatingNotices.push({
          id: `fn_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          x: report.epicenterX,
          y: report.epicenterY - 18,
          vy: -42,
          text: `-${report.destroyedBlocks.length} BLOCOS`,
          color: '#FCA5A5',
          life: 1.25,
          maxLife: 1.25,
        });
      }
    };

    const renderFrame = (now: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const isPortrait = settingsRef.current.aspectMode === '9:16';
      const targetW = isPortrait ? 720 : ARENA_WIDTH;
      const targetH = isPortrait ? 1280 : ARENA_HEIGHT;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        renderCommunityTowerCanvas(ctx, worldRef.current, now);
      }
    };

    // When locked behind the live gate or paused, paint one crisp static frame and idle (zero CPU burn)
    if (liveGateBlocked || isPaused) {
      renderFrame(performance.now());
      return;
    }

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const world = worldRef.current;

      if (calloutTimerRef.current > 0) {
        calloutTimerRef.current = Math.max(0, calloutTimerRef.current - dt);
        if (calloutTimerRef.current <= 0) {
          calloutRef.current = null;
        }
      }

      stepPhysicsWorld(world, dt, {
        buildSpeedMultiplier: settingsRef.current.buildSpeedMultiplier,
        explosionForceMultiplier: 1.0,
        onBlockPlaced: (blk) => {
          communityTowerAudio.playBlockPlace(blk.type);
        },
        onExplosionImpact: handleExplosionImpact,
        onTopCountdownStarted: () => {
          communityTowerAudio.playPowerup('record');
        },
        onVictory: () => {
          communityTowerAudio.playPowerup('record');
        },
      });

      // Auto-restart after 10s victory celebration just like Spiral Tower
      if (world.matchPhase === 'victory' && world.victoryCelebrationRemainingMs <= 0) {
        const victories = world.victoryCount;
        worldRef.current = createPhysicsWorld(victories);
        buildersPowerRef.current = 0;
        destroyersPowerRef.current = 0;
      }

      renderFrame(now);

      hudSyncAccumulator += dt;
      if (hudSyncAccumulator >= 0.12) {
        hudSyncAccumulator = 0;
        setHud(
          buildHudSnapshot(
            worldRef.current,
            isPausedRef.current,
            buildersPowerRef.current,
            destroyersPowerRef.current,
            calloutRef.current,
          ),
        );
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPaused, liveGateBlocked, settings.aspectMode]);

  const isPortrait = settings.aspectMode === '9:16';
  const cameraEnabled = Boolean(camera?.enabled);
  const cameraPosition = camera?.position ?? 'top';
  const isCameraSplitActive =
    cameraEnabled && (cameraPosition === 'top' || cameraPosition === 'bottom');
  const isCameraPipActive = cameraEnabled && isCameraPipPosition(cameraPosition);
  const cameraSplitPct = camera?.splitHeightPct ?? 30;
  const livepixPublicAddress = formatLivePixDisplayAddress(livepixSettings?.publicUrl ?? '', {
    hideCurrencySymbol: Boolean(livepixSettings?.hideCurrencySymbol),
  });

  const topCoinPodium = useMemo(
    () => [...coinRankings].sort((a, b) => b.coins - a.coins).slice(0, 3),
    [coinRankings],
  );
  const topLikePodium = useMemo(
    () => [...likeRankings].sort((a, b) => b.likeCount - a.likeCount).slice(0, 3),
    [likeRankings],
  );

  const renderCameraSplitPane = (isBottom: boolean) => {
    if (!camera || !cameraEnabled) return null;
    return (
      <div
        className={`relative w-full shrink-0 overflow-hidden bg-black ${
          isBottom ? 'border-t border-white/15' : 'border-b border-white/15'
        }`}
        style={{ height: `${cameraSplitPct}%` }}
      >
        <LiveCameraStage
          camera={camera}
          username={activeUsername}
          liveStatus={status}
          compact
        />
      </div>
    );
  };

  const handleAspectSelect = (next: '16:9' | '9:16') => {
    setSettings((prev) => ({ ...prev, aspectMode: next }));
    onAspectChange?.(next);
  };

  const handleUpdateGiftRule = (id: string, patch: Partial<CommunityTowerGiftRule>) => {
    setGiftRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handlePickGiftForRule = (gift: NormalizedTikTokGift) => {
    if (!pickerTargetRuleId) return;
    handleUpdateGiftRule(pickerTargetRuleId, {
      selectedGiftId: gift.id,
      selectedGiftName: gift.name,
      selectedGiftImageUrl: gift.imageUrl || null,
      minDiamonds: gift.diamond_count || 1,
    });
    setPickerTargetRuleId(null);
  };

  return (
    <section
      aria-label="Torre da Comunidade — Parede Interativa 30x10"
      data-testid={isFullscreen ? 'ct-fullscreen-container' : 'ct-game-section'}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 w-full h-[100dvh] flex items-center justify-center bg-slate-950 overflow-hidden'
          : 'space-y-4'
      }
    >
      {/* Top Toolbar matching SpiralTowerGameView (Dimensão 16:9 / 9:16 + Tela Cheia) */}
      {!isFullscreen && (
        <div className="bg-[#0F172A]/90 border border-white/10 rounded-2xl p-3.5 sm:p-4 shadow-lg flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {onBackToGames && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onBackToGames}
                className="cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Todos os Jogos
              </Button>
            )}
            <div className="grid grid-cols-2 sm:inline-flex items-center rounded-xl bg-[#070B14]/90 p-1 border border-white/10 flex-1 sm:flex-none">
              <button
                type="button"
                data-testid="ct-aspect-16-9"
                onClick={() => handleAspectSelect('16:9')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  !isPortrait ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                Horizontal (16:9)
              </button>
              <button
                type="button"
                data-testid="ct-aspect-9-16"
                onClick={() => handleAspectSelect('9:16')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] sm:min-h-0 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                  isPortrait ? 'bg-rose-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
                Vertical (9:16)
              </button>
            </div>
          </div>

          <Button
            type="button"
            variant="primary"
            size="sm"
            data-testid="ct-fullscreen-btn"
            onClick={onEnterFullscreen}
            className="w-full sm:w-auto cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            Tela Cheia
          </Button>
        </div>
      )}

      {/* Primary Broadcast Viewport Shell (with LivePix freely movable over camera + stage) */}
      <div
        data-testid="ct-broadcast-wrapper"
        className={
          isFullscreen
            ? isPortrait
              ? 'relative h-[100dvh] w-auto aspect-[9/16] max-w-full bg-[#040814] overflow-hidden flex flex-col select-none'
              : 'relative w-full h-[100dvh] bg-[#040814] overflow-hidden flex flex-col select-none'
            : isPortrait
              ? 'relative mx-auto w-full max-w-[420px] aspect-[9/16] rounded-2xl border border-white/15 bg-[#040814] overflow-hidden shadow-2xl flex flex-col select-none'
              : 'relative w-full aspect-video rounded-2xl border border-white/15 bg-[#040814] overflow-hidden shadow-2xl flex flex-col select-none'
        }
      >
        {cameraPosition === 'top' && renderCameraSplitPane(false)}

        <div className="relative flex-1 min-h-0 w-full overflow-hidden">
          <canvas
            ref={canvasRef}
            width={isPortrait ? 720 : ARENA_WIDTH}
            height={isPortrait ? 1280 : ARENA_HEIGHT}
            data-testid="ct-arena-canvas"
            className="w-full h-full block object-cover"
          />

          {/* Floating PiP Camera (when PiP position is chosen) */}
          {camera && isCameraPipActive && (
            <div
              className={`absolute z-10 overflow-hidden shadow-2xl border border-white/20 bg-black rounded-2xl ${
                camera.posXPct !== null && camera.posYPct !== null
                  ? ''
                  : getCameraPipCornerClass(cameraPosition)
              }`}
              style={{
                width: `${camera.pipSizePct}%`,
                ...(camera.pipHeightPct !== null
                  ? { height: `${camera.pipHeightPct}%` }
                  : { aspectRatio: isPortrait ? '3 / 4' : '16 / 9' }),
                ...(camera.posXPct !== null && camera.posYPct !== null
                  ? { left: `${camera.posXPct}%`, top: `${camera.posYPct}%` }
                  : {}),
              }}
            >
              <LiveCameraStage
                camera={camera}
                username={activeUsername}
                liveStatus={status}
                compact
              />
            </div>
          )}

          {/* Broadcast HUD (Ranking Moedas + Ranking Curtidas + Top Countdown + Construtores/Destruidores) */}
          <CommunityTowerBroadcastHud
            hud={hud}
            isPortrait={isPortrait}
            isFullscreen={isFullscreen}
            isCameraSplitActive={isCameraSplitActive}
            livepixPublicAddress={livepixPublicAddress}
            liveControlButtons={liveControlButtons}
            isPaused={isPaused}
            onTogglePause={() => setIsPaused((p) => !p)}
            onSkipAlert={() => {
              calloutRef.current = null;
              calloutTimerRef.current = 0;
            }}
            onExitFullscreen={onExitFullscreen}
            liveLikeRankings={likeRankings}
            liveCoinRankings={coinRankings}
            liveMaxLoveCombo={maxLoveCombo}
            builderGiftRules={builderGiftRules}
            destroyerGiftRules={destroyerGiftRules}
            socialRules={socialRules}
          />

          {/* VICTORY CELEBRATION MODAL (matching SpiralTowerGameView) */}
          {hud.matchPhase === 'victory' && !liveGateBlocked && (
            <div
              data-testid="ct-victory-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Vitória da Parede"
              className="pointer-events-auto absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#070B14]/82 backdrop-blur-md"
            >
              <div className="w-full max-w-md rounded-2xl border border-amber-400/50 bg-[#0F172A]/95 p-5 shadow-2xl text-white space-y-4">
                <div className="text-center space-y-1">
                  <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/50 text-amber-300 mx-auto">
                    <Trophy className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                    PAREDE COMPLETA · 30 LINHAS DEFENIDAS
                  </p>
                  <h3 className="font-display text-2xl font-black text-white">
                    VITÓRIA NO TOPO!
                  </h3>
                  <p className="text-xs font-mono text-emerald-300">
                    Total de Vitórias: {hud.victoryCount}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-[#070B14]/85 border border-amber-400/35 p-2.5 space-y-1.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                      <Coins className="w-3 h-3" aria-hidden="true" />
                      Ranking Moedas
                    </p>
                    {topCoinPodium.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Sem envios</p>
                    ) : (
                      topCoinPodium.map((c, idx) => (
                        <div key={c.uniqueId} className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="truncate text-slate-100 font-semibold">
                            {idx + 1}. {c.nickname || c.uniqueId}
                          </span>
                          <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                            {c.coins.toLocaleString('pt-BR')}
                          </span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="rounded-xl bg-[#070B14]/85 border border-rose-400/35 p-2.5 space-y-1.5">
                    <p className="text-[10px] font-black uppercase tracking-wider text-rose-300 flex items-center gap-1">
                      <Heart className="w-3 h-3" aria-hidden="true" />
                      Ranking Curtidas
                    </p>
                    {topLikePodium.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Sem curtidas</p>
                    ) : (
                      topLikePodium.map((l, idx) => (
                        <div key={l.uniqueId} className="flex items-center justify-between gap-1 text-[11px]">
                          <span className="truncate text-slate-100 font-semibold">
                            {idx + 1}. {l.nickname || l.uniqueId}
                          </span>
                          <span className="font-mono font-bold text-rose-300 tabular-nums shrink-0">
                            {l.likeCount.toLocaleString('pt-BR')}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Próxima partida automática em</span>
                    <span className="font-mono font-bold text-emerald-300 tabular-nums">
                      {hud.victoryCelebrationDisplaySec}s
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-100"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(
                            0,
                            (hud.victoryCelebrationRemainingMs / VICTORY_AUTO_RESTART_MS) * 100,
                          ),
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => handleRestartMatch(true)}
                  className="w-full cursor-pointer"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  Iniciar Nova Partida Agora
                </Button>
              </div>
            </div>
          )}

          {/* UNIFIED LIVE LOCK GATE OVERLAY (identical architecture to SpiralTowerGameView) */}
          {liveGateBlocked && (
            <div
              data-testid="ct-live-gate-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Verificação obrigatória de transmissão ao vivo"
              className="pointer-events-auto absolute inset-0 z-50 flex items-center justify-center p-4 bg-[#070B14]/88"
            >
              {isFullscreen && onExitFullscreen && (
                <button
                  type="button"
                  data-testid="ct-gate-exit-fullscreen-btn"
                  onClick={onExitFullscreen}
                  className="absolute top-3 left-3 inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 bg-slate-950/90 border border-white/20 rounded-xl px-3.5 py-2 sm:py-1.5 text-xs font-bold text-white hover:bg-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  Voltar
                </button>
              )}

              <div className="w-full max-w-md rounded-2xl border border-white/15 bg-[#0F172A]/95 p-5 sm:p-6 shadow-2xl text-white space-y-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                      status === 'connected'
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                        : 'bg-rose-500/20 border-rose-400/40 text-rose-300'
                    }`}
                  >
                    {status === 'connected' ? (
                      <Radio className="w-5 h-5" aria-hidden="true" />
                    ) : (
                      <Lock className="w-5 h-5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                      Controle Obrigatório de Transmissão
                    </p>
                    <h3 className="font-display text-base sm:text-lg font-black text-white leading-snug mt-0.5">
                      {status === 'connected'
                        ? `Live ativa em @${activeUsername}`
                        : 'Aguardando transmissão ao vivo no TikTok'}
                    </h3>
                  </div>
                </div>

                <ol className="space-y-2 text-xs text-slate-300 rounded-xl border border-white/10 bg-[#070B14]/75 p-3">
                  <li className="flex items-center justify-between gap-2">
                    <span>1. Jogo Torre da Comunidade aberto</span>
                    <span className="font-mono font-bold text-emerald-400">OK</span>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>2. Conexão ativa com TikTok LIVE</span>
                    <span
                      className={`font-mono font-bold ${
                        status === 'connected' ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {status === 'connected' ? 'AO VIVO' : 'OFFLINE'}
                    </span>
                  </li>
                  <li className="flex items-center justify-between gap-2">
                    <span>3. Iniciar partida ao vivo</span>
                    <span className="font-mono font-bold text-slate-400">
                      {status === 'connected' ? 'LIBERADO' : 'BLOQUEADO'}
                    </span>
                  </li>
                </ol>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {status === 'connected'
                    ? 'Transmissão confirmada. Clique no botão abaixo para liberar a arena e iniciar a construção da parede sincronizada com sua live.'
                    : 'O jogo só pode começar quando a transmissão no TikTok LIVE estiver conectada e ativa.'}
                </p>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  {status === 'connected' ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      data-testid="ct-start-live-match-btn"
                      onClick={handleStartLiveMatch}
                      className="w-full cursor-pointer"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      Iniciar Partida ao Vivo
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      data-testid="ct-gate-focus-toolbar-btn"
                      onClick={() => {
                        if (isFullscreen && onExitFullscreen) {
                          onExitFullscreen();
                        }
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                        const inputEl = document.getElementById('tiktok-username');
                        inputEl?.focus();
                      }}
                      className="w-full cursor-pointer"
                    >
                      <Radio className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      Sincronizar e Conectar Live Nesta Aba
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {cameraPosition === 'bottom' && renderCameraSplitPane(true)}

        <LivePixWidgetOverlay
          settings={livepixSettings}
          reloadNonce={livepixReloadNonce}
          screenAspect={settings.aspectMode}
          compact={isPortrait || isCameraSplitActive}
        />
      </div>

      {/* SIMPLIFIED External Controls & Gift Settings (matching SpiralTowerGameView, ZERO test/history clutter) */}
      {!isFullscreen && (
        <>
          <div
            data-testid="ct-external-config-bar"
            className="bg-[#0F172A]/90 border border-white/10 rounded-2xl p-3.5 sm:p-4 shadow-lg flex flex-wrap items-center justify-between gap-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={isPaused ? 'emerald' : 'secondary'}
                size="sm"
                disabled={liveGateBlocked}
                onClick={() => setIsPaused((p) => !p)}
                data-testid="ct-pause-btn"
              >
                {isPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Continuar
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    Pausar
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={liveGateBlocked}
                onClick={() => handleRestartMatch(true)}
                data-testid="ct-restart-btn"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reiniciar Parede
              </Button>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                }
                data-testid="ct-audio-toggle-btn"
              >
                {settings.soundEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    Som Ativo
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                    Som Mudo
                  </>
                )}
              </Button>
            </div>

            <Button
              type="button"
              variant={settingsOpen ? 'primary' : 'outline'}
              size="sm"
              data-testid="ct-toggle-settings-btn"
              onClick={() => setSettingsOpen((prev) => !prev)}
            >
              <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
              Configurações e Presentes
            </Button>
          </div>

          {isAdmin && (
            <div
              data-testid="ct-admin-test-toolbar"
              className="bg-emerald-950/35 border border-emerald-500/35 rounded-2xl p-3.5 shadow-lg flex flex-wrap items-center justify-between gap-2.5"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                Modo Teste Livre (Exclusivo Administrador · Sem Conta/Live)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="emerald"
                  size="sm"
                  data-testid="ct-admin-sim-build-btn"
                  onClick={() => {
                    enqueueBuilderBlocks(worldRef.current, 10, {
                      ownerId: 'admin_builder',
                      ownerName: 'Admin Construtor',
                      ownerAvatar: '',
                      boostSpeed: true,
                    });
                    buildersPowerRef.current += 140;
                    communityTowerAudio.playPowerup('boost');
                    pushCallout({
                      id: `adm_b_${Date.now()}`,
                      side: 'builders',
                      viewerName: 'Admin Construtor',
                      viewerAvatar: '',
                      actionLabel: '+10 blocos',
                      message: 'Teste Admin: +10 blocos adicionados na parede!',
                      timestamp: Date.now(),
                    });
                  }}
                >
                  +10 Blocos
                </Button>
                <Button
                  type="button"
                  variant="emerald"
                  size="sm"
                  data-testid="ct-admin-sim-build25-btn"
                  onClick={() => {
                    enqueueBuilderBlocks(worldRef.current, 25, {
                      ownerId: 'admin_builder',
                      ownerName: 'Admin Turbo',
                      ownerAvatar: '',
                      boostSpeed: true,
                    });
                    buildersPowerRef.current += 350;
                    communityTowerAudio.playPowerup('boost');
                    pushCallout({
                      id: `adm_b25_${Date.now()}`,
                      side: 'builders',
                      viewerName: 'Admin Turbo',
                      viewerAvatar: '',
                      actionLabel: '+25 blocos',
                      message: 'Teste Admin: +25 blocos Turbo na parede!',
                      timestamp: Date.now(),
                    });
                  }}
                >
                  +25 Blocos (Turbo)
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  data-testid="ct-admin-sim-bomb-btn"
                  onClick={() => {
                    spawnHazardInWorld(worldRef.current, 'bomb', {
                      ownerId: 'admin_destroyer',
                      ownerName: 'Admin Destruidor',
                      ownerAvatar: '',
                    });
                    destroyersPowerRef.current += 160;
                    pushCallout({
                      id: `adm_h_${Date.now()}`,
                      side: 'destroyers',
                      viewerName: 'Admin Destruidor',
                      viewerAvatar: '',
                      actionLabel: 'Bomba!',
                      message: 'Teste Admin: Bomba lançada contra a parede!',
                      timestamp: Date.now(),
                    });
                  }}
                >
                  Atacar (Bomba)
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  data-testid="ct-admin-sim-meteor-btn"
                  onClick={() => {
                    spawnHazardInWorld(worldRef.current, 'meteor', {
                      ownerId: 'admin_destroyer',
                      ownerName: 'Admin Meteoro',
                      ownerAvatar: '',
                    });
                    destroyersPowerRef.current += 280;
                    pushCallout({
                      id: `adm_m_${Date.now()}`,
                      side: 'destroyers',
                      viewerName: 'Admin Meteoro',
                      viewerAvatar: '',
                      actionLabel: 'Meteoro!',
                      message: 'Teste Admin: Meteoro gigante lançado!',
                      timestamp: Date.now(),
                    });
                  }}
                >
                  Atacar (Meteoro)
                </Button>
              </div>
            </div>
          )}

          {settingsOpen && (
            <div
              data-testid="ct-simplified-settings-panel"
              className="bg-[#0F172A]/95 border border-white/10 rounded-2xl p-5 shadow-xl space-y-5"
            >
              {/* Construction Speed & Social Triggers */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <h3 className="text-base font-bold text-white">
                    Configurações da Parede (30 × 10 = 300 blocos)
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    A cada 5 linhas o material do bloco evolui. Ao completar o topo, inicia contagem de{' '}
                    {TOP_VICTORY_COUNTDOWN_MS / 1000} segundos para vitória.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadGiftCatalog(true)}
                    disabled={catalogLoading}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    Catálogo ({catalogGifts.length})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const defaults = createDefaultGiftRules();
                      setGiftRules(
                        catalogGifts.length > 0
                          ? hydrateCommunityGiftRulesFromCatalog(defaults, catalogGifts)
                          : defaults,
                      );
                      setSocialRules(createDefaultSocialRules());
                    }}
                  >
                    Restaurar Padrão
                  </Button>
                </div>
              </div>

              {catalogError && catalogGifts.length === 0 && (
                <div className="rounded-xl bg-rose-950/35 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-200">
                  {catalogError}
                </div>
              )}

              {/* Ritmo da Construção + Regras Sociais */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-white/10 bg-[#070B14]/75 p-4 space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Velocidade do Construtor
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: 'Normal', value: 1.0 },
                      { label: 'Rápido', value: 1.25 },
                      { label: 'Turbo', value: 1.75 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          setSettings((prev) => ({ ...prev, buildSpeedMultiplier: opt.value }))
                        }
                        className={`min-h-[38px] rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                          Math.abs(settings.buildSpeedMultiplier - opt.value) < 0.1
                            ? 'bg-emerald-600 border-emerald-400 text-white'
                            : 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#070B14]/75 p-4 grid grid-cols-3 gap-2.5">
                  <label className="space-y-1 text-xs">
                    <span className="flex items-center gap-1 font-semibold text-rose-300">
                      <Heart className="w-3 h-3" aria-hidden="true" /> Likes/bloco
                    </span>
                    <input
                      type="number"
                      min={5}
                      max={500}
                      value={socialRules.likesThreshold}
                      onChange={(e) =>
                        setSocialRules((prev) => ({
                          ...prev,
                          likesThreshold: Math.max(5, Number(e.target.value) || 50),
                        }))
                      }
                      className="w-full h-9 rounded-lg bg-slate-900 border border-white/15 px-2.5 font-mono text-xs font-bold text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="flex items-center gap-1 font-semibold text-sky-300">
                      <Share2 className="w-3 h-3" aria-hidden="true" /> Compart.
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={socialRules.shareBlocks}
                      onChange={(e) =>
                        setSocialRules((prev) => ({
                          ...prev,
                          shareBlocks: Math.max(1, Number(e.target.value) || 5),
                        }))
                      }
                      className="w-full h-9 rounded-lg bg-slate-900 border border-white/15 px-2.5 font-mono text-xs font-bold text-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="flex items-center gap-1 font-semibold text-amber-300">
                      <UserPlus className="w-3 h-3" aria-hidden="true" /> Seguidor
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={socialRules.followBlocks}
                      onChange={(e) =>
                        setSocialRules((prev) => ({
                          ...prev,
                          followBlocks: Math.max(1, Number(e.target.value) || 6),
                        }))
                      }
                      className="w-full h-9 rounded-lg bg-slate-900 border border-white/15 px-2.5 font-mono text-xs font-bold text-white"
                    />
                  </label>
                </div>
              </div>

              {/* Presentes: Destruidores & Construtores */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Destruidores */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between pb-1.5 border-b border-rose-500/25">
                    <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <ArrowDown className="w-4 h-4 text-rose-400" aria-hidden="true" />
                      Destruidores — Atacar Parede
                    </h4>
                    <span className="font-mono text-xs text-rose-300">4 presentes</span>
                  </div>
                  {destroyerGiftRules.map((rule) => {
                    const giftName = rule.selectedGiftName || rule.label;
                    return (
                      <div
                        key={rule.id}
                        className="rounded-xl border border-rose-500/20 bg-[#070B14]/75 p-3 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SettingsGiftThumb
                            imageUrl={rule.selectedGiftImageUrl}
                            alt={giftName}
                            tone="rose"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">{giftName}</p>
                            <p className="text-[11px] text-rose-300">
                              {getHazardLabelPtBr(rule.hazardType)} · {rule.minDiamonds} moedas
                            </p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setPickerTargetRuleId(rule.id)}
                          className="shrink-0 cursor-pointer"
                        >
                          Trocar
                        </Button>
                      </div>
                    );
                  })}
                </div>

                {/* Construtores */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between pb-1.5 border-b border-emerald-500/25">
                    <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <ArrowUp className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      Construtores — Erguer Parede
                    </h4>
                    <span className="font-mono text-xs text-emerald-300">4 presentes</span>
                  </div>
                  {builderGiftRules.map((rule) => {
                    const giftName = rule.selectedGiftName || rule.label;
                    return (
                      <div
                        key={rule.id}
                        className="rounded-xl border border-emerald-500/20 bg-[#070B14]/75 p-3 flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SettingsGiftThumb
                            imageUrl={rule.selectedGiftImageUrl}
                            alt={giftName}
                            tone="emerald"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">{giftName}</p>
                            <p className="text-[11px] text-emerald-300">
                              +{rule.blockAmount} blocos · {rule.minDiamonds} moedas
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            min={1}
                            max={60}
                            aria-label={`Blocos para ${giftName}`}
                            value={rule.blockAmount}
                            onChange={(e) =>
                              handleUpdateGiftRule(rule.id, {
                                blockAmount: Math.max(1, Math.min(60, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-14 h-8 rounded-lg bg-slate-900 border border-white/15 px-2 text-center font-mono text-xs font-bold text-white"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPickerTargetRuleId(rule.id)}
                            className="cursor-pointer"
                          >
                            Trocar
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* TikTok Gift Picker Modal */}
      {pickerTargetRule && (
        <TowerGiftPickerModal
          open={Boolean(pickerTargetRule)}
          onOpenChange={(open) => {
            if (!open) setPickerTargetRuleId(null);
          }}
          sideLabel={
            pickerTargetRule.side === 'builders'
              ? 'CONSTRUTORES (Construir)'
              : 'DESTRUIDORES (Destruir)'
          }
          sidePolarity={pickerTargetRule.side === 'builders' ? 'positive' : 'negative'}
          slotLabel={pickerTargetRule.label}
          currentSelectedId={pickerTargetRule.selectedGiftId}
          catalog={catalogGifts}
          loading={catalogLoading}
          error={catalogError}
          onRefreshCatalog={() => void loadGiftCatalog(true)}
          onPickGift={handlePickGiftForRule}
        />
      )}
    </section>
  );
}
