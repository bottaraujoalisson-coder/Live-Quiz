import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Coins,
  Crown,
  Gift,
  Heart,
  Lock,
  Maximize2,
  MessageSquare,
  Monitor,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings2,
  Share2,
  Smartphone,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { rankingArenaAudio } from '../game/rankingArena/audioSystem';
import {
  createDefaultArenaGiftRules,
  createDefaultArenaSettings,
  createInitialArenaState,
  formatArenaClock,
  hydrateArenaGiftRulesFromCatalog,
  processArenaLiveEvent,
  rebuildArenaLeaderboards,
  startNewArenaRound,
  stepArenaTimers,
} from '../game/rankingArena/engine';
import {
  VICTORY_CELEBRATION_MS,
  type ArenaEffectTrigger,
  type ArenaGiftRule,
  type ArenaRoundDurationSec,
  type ArenaSettings,
} from '../game/rankingArena/types';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import type { LiveControlButtonsSettings } from '../types/account';
import type { LivePixUserSettings } from '../types/livepix';
import type {
  AvailableGiftItem,
  CoinRankingEntry,
  LikeRankingEntry,
  LiveConnectionStatus,
  LiveEventItem,
  SessionStats,
  ShareRankingEntry,
} from '../types/tiktok';
import { resolveGameCameraLayout } from '../utils/gameCameraPresets';
import {
  buildGiftImageProxyUrl,
  mergeGiftCatalogWithOfficialFallback,
  normalizeAvailableGiftsResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import { formatLivePixDisplayAddress } from '../utils/livepixHelpers';
import { formatCompactScore } from '../utils/tiktokHelpers';
import { GameStudioInfoCard } from './GameStudioInfoCard';
import { GameTabHeader } from './GameTabHeader';
import { LiveCameraStage } from './LiveCameraStage';
import { LiveGameHeaderControls } from './LiveGameHeaderControls';
import { LivePixWidgetOverlay } from './LivePixWidgetOverlay';
import { TowerGiftPickerModal } from './TowerGiftPickerModal';
import {
  ArenaParticlesCanvas,
  type ArenaParticlesHandle,
} from './rankingArena/ArenaParticlesCanvas';
import { RankingPillarCard } from './rankingArena/RankingPillarCard';
import { GameTikTokLiveCaptureSection } from './GameTikTokLiveCaptureSection';
import { useLiveMirrorPublisher } from '../hooks/useLiveMirrorSync';
import { BRAND_LOGO_SRC } from './BrandMark';
import {
  FIXED_FOOTER_HEIGHT_PCT,
  FIXED_HEADER_HEIGHT_PCT,
  type StudioGameLayoutSettings,
} from '../utils/gameLayoutHelpers';
import {
  StudioFloatingCameraOverlay,
  StudioFreeElementSlot,
} from './game/StudioFreeElementSlot';
import { Button } from './ui/primitives';

export interface RankingArenaGameViewProps {
  authToken?: string | null;
  accountId?: string | null;
  status?: LiveConnectionStatus;
  activeUsername?: string;
  stats?: SessionStats;
  likeRankings?: LikeRankingEntry[];
  shareRankings?: ShareRankingEntry[];
  coinRankings?: CoinRankingEntry[];
  availableGifts?: AvailableGiftItem[];
  subscribeLiveEvents?: (listener: (event: LiveEventItem) => void) => () => void;
  onResetServerRankings?: () => void;
  isFullscreen?: boolean;
  captureMode?: boolean;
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
  studioGameLayout?: StudioGameLayoutSettings;
  isAdmin?: boolean;
  mirrorState?: Record<string, unknown> | null;
}

function ArenaGiftThumb({ imageUrl, alt }: { imageUrl?: string | null; alt: string }) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>('direct');
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmed), [trimmed]);
  const directUrl = useMemo(() => (trimmed.startsWith('https://') ? trimmed : null), [trimmed]);
  const src =
    stage === 'direct' && directUrl
      ? directUrl
      : stage === 'proxy' && proxyUrl
        ? proxyUrl
        : null;

  if (!src || stage === 'fallback') {
    return (
      <div className="w-9 h-9 rounded-lg border border-amber-500/35 bg-amber-950/60 text-amber-300 flex items-center justify-center shrink-0">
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
        if (stage === 'direct' && proxyUrl) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className="w-9 h-9 object-contain shrink-0"
    />
  );
}

const ROUND_DURATION_OPTIONS: Array<{ value: ArenaRoundDurationSec; label: string }> = [
  { value: 180, label: '3 min' },
  { value: 300, label: '5 min' },
  { value: 600, label: '10 min' },
  { value: 0, label: 'Contínuo' },
];

export function RankingArenaGameView({
  authToken,
  accountId = null,
  status = 'idle',
  activeUsername = 'leveluplive',
  stats,
  likeRankings = [],
  shareRankings = [],
  coinRankings = [],
  availableGifts = [],
  subscribeLiveEvents,
  onResetServerRankings,
  isFullscreen = false,
  captureMode = false,
  onEnterFullscreen,
  onExitFullscreen,
  onBackToGames,
  camera,
  preferredAspect,
  onAspectChange,
  livepixSettings,
  livepixReloadNonce = 0,
  liveControlButtons,
  studioGameLayout,
  isAdmin = false,
  mirrorState = null,
}: RankingArenaGameViewProps) {
  const particlesRef = useRef<ArenaParticlesHandle | null>(null);
  const hasMirrorSync = Boolean(captureMode && mirrorState);
  const hasMirrorSyncRef = useRef<boolean>(hasMirrorSync);
  hasMirrorSyncRef.current = hasMirrorSync;
  const [hasStartedLiveMatch, setHasStartedLiveMatch] = useState(() =>
    Boolean(isAdmin || captureMode),
  );
  const liveGateBlocked =
    !captureMode && ((!isAdmin && status !== 'connected') || !hasStartedLiveMatch);

  useEffect(() => {
    if (isAdmin || captureMode) {
      setHasStartedLiveMatch(true);
      return;
    }
    if (status !== 'connected') {
      setHasStartedLiveMatch(false);
    }
  }, [status, isAdmin, captureMode]);

  const [isPaused, setIsPaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (settingsOpen && !captureMode && !isFullscreen) {
      settingsPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [settingsOpen, captureMode, isFullscreen]);
  const [settings, setSettings] = useState<ArenaSettings>(() => ({
    ...createDefaultArenaSettings(),
    aspectMode: preferredAspect ?? '16:9',
  }));
  const [giftRules, setGiftRules] = useState<ArenaGiftRule[]>(createDefaultArenaGiftRules);
  const [catalogGifts, setCatalogGifts] = useState<NormalizedTikTokGift[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [pickerTargetRuleId, setPickerTargetRuleId] = useState<string | null>(null);

  const [arena, setArena] = useState(() =>
    createInitialArenaState(settings.roundDurationSec, 1),
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const giftRulesRef = useRef(giftRules);
  giftRulesRef.current = giftRules;
  const serverLikesRef = useRef(likeRankings);
  serverLikesRef.current = likeRankings;
  const serverSharesRef = useRef(shareRankings);
  serverSharesRef.current = shareRankings;
  const serverCoinsRef = useRef(coinRankings);
  serverCoinsRef.current = coinRankings;
  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;
  const liveGateBlockedRef = useRef(liveGateBlocked);
  liveGateBlockedRef.current = liveGateBlocked;
  const arenaRef = useRef(arena);
  arenaRef.current = arena;

  // Studio -> TikTok LIVE real-time mirror publisher
  useLiveMirrorPublisher({
    gameId: 'ranking-arena',
    enabled: !captureMode,
    authToken,
    accountId,
    username: activeUsername,
    getState: () => ({
      arena: arenaRef.current,
      settings: settingsRef.current,
      isPaused: isPausedRef.current,
      giftRules: giftRulesRef.current,
    }),
    deps: [arena, settings, isPaused, giftRules],
    intervalMs: 350,
    httpThrottleMs: 180,
  });

  // Capture mode consumer: hydrate exact Studio state 100% live
  useEffect(() => {
    if (!captureMode || !mirrorState) return;
    setNowMs(Date.now());
    if (mirrorState.arena && typeof mirrorState.arena === 'object') {
      setArena(mirrorState.arena as typeof arena);
    }
    if (mirrorState.settings && typeof mirrorState.settings === 'object') {
      setSettings((prev) => ({
        ...prev,
        ...(mirrorState.settings as Partial<ArenaSettings>),
        aspectMode: '9:16',
      }));
    }
    if (typeof mirrorState.isPaused === 'boolean') {
      setIsPaused(mirrorState.isPaused);
    }
    if (Array.isArray(mirrorState.giftRules)) {
      setGiftRules(mirrorState.giftRules as ArenaGiftRule[]);
    }
  }, [captureMode, mirrorState]);

  const dispatchEffects = useCallback((effects: ArenaEffectTrigger[]) => {
    for (const fx of effects) {
      rankingArenaAudio.playTrigger(fx);
      if (fx.kind === 'overtake_leader') {
        const color =
          fx.category === 'likes' ? '#FB7185' : fx.category === 'shares' ? '#38BDF8' : '#FBBF24';
        particlesRef.current?.burst(color, 34);
      } else if (fx.kind === 'gift_mega' || fx.kind === 'victory') {
        particlesRef.current?.burst('#FBBF24', 56);
      } else if (fx.kind === 'gift_shock') {
        particlesRef.current?.burst('#F43F5E', 32);
      } else if (fx.kind === 'share_surge') {
        particlesRef.current?.burst('#38BDF8', 16);
      }
    }
  }, []);

  useEffect(() => {
    if (preferredAspect && preferredAspect !== settings.aspectMode) {
      setSettings((prev) => ({ ...prev, aspectMode: preferredAspect }));
    }
  }, [preferredAspect, settings.aspectMode]);

  useEffect(() => {
    rankingArenaAudio.setEnabled(settings.soundEnabled);
  }, [settings.soundEnabled]);

  const loadGiftCatalog = useCallback(
    async (force = false) => {
      if (catalogLoading && !force) return;
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch('/api/tiktok/gifts', {
          credentials: 'include',
          headers,
        });
        if (!res.ok) throw new Error('Falha ao carregar catálogo de presentes');
        const payload = (await res.json()) as { gifts?: unknown[] };
        const normalizedCombined = normalizeAvailableGiftsResponse([
          ...availableGifts,
          ...(payload.gifts ?? []),
        ]);
        const merged = mergeGiftCatalogWithOfficialFallback(normalizedCombined);
        setCatalogGifts(merged);
        setGiftRules((prev) => hydrateArenaGiftRulesFromCatalog(prev, merged));
      } catch (err) {
        const fallbackMerged = mergeGiftCatalogWithOfficialFallback(
          normalizeAvailableGiftsResponse(availableGifts),
        );
        if (fallbackMerged.length > 0) {
          setCatalogGifts(fallbackMerged);
          setGiftRules((prev) => hydrateArenaGiftRulesFromCatalog(prev, fallbackMerged));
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
      setGiftRules((prev) => hydrateArenaGiftRulesFromCatalog(prev, merged));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableGifts]);

  // Synchronize server rankings continuously into the 3 Top-10 arena pillars
  useEffect(() => {
    if (liveGateBlocked || hasMirrorSync) return;
    setArena((prev) => {
      if (prev.matchPhase !== 'active') return prev;
      const result = rebuildArenaLeaderboards(prev, {
        likeRankings,
        shareRankings,
        coinRankings,
        nowMs: Date.now(),
        emitOvertakes: true,
      });
      if (result.effects.length > 0) {
        queueMicrotask(() => dispatchEffects(result.effects));
      }
      return result.state;
    });
  }, [likeRankings, shareRankings, coinRankings, liveGateBlocked, hasMirrorSync, dispatchEffects]);

  // Subscribe to real-time TikTok Live events (Presentes, Comentários, Compartilhamentos, Curtidas, Seguidores)
  useEffect(() => {
    if (!subscribeLiveEvents) return;
    const unsubscribe = subscribeLiveEvents((ev: LiveEventItem) => {
      if (liveGateBlockedRef.current || isPausedRef.current || hasMirrorSyncRef.current) return;
      setArena((prev) => {
        const result = processArenaLiveEvent(prev, ev, {
          settings: settingsRef.current,
          giftRules: giftRulesRef.current,
          serverLikes: serverLikesRef.current,
          serverShares: serverSharesRef.current,
          serverCoins: serverCoinsRef.current,
          nowMs: Date.now(),
        });
        if (result.effects.length > 0) {
          queueMicrotask(() => dispatchEffects(result.effects));
        }
        return result.state;
      });
    });
    return () => unsubscribe();
  }, [subscribeLiveEvents, dispatchEffects]);

  // 250ms lightweight round/celebration timer loop (only runs when active & unpaused)
  useEffect(() => {
    if (liveGateBlocked || isPaused || hasMirrorSync) return;
    let lastTs = Date.now();
    const timerId = window.setInterval(() => {
      const currentTs = Date.now();
      const dtMs = currentTs - lastTs;
      lastTs = currentTs;
      setNowMs(currentTs);
      setArena((prev) => {
        const stepped = stepArenaTimers(prev, dtMs, {
          settings: settingsRef.current,
          serverLikes: serverLikesRef.current,
          serverShares: serverSharesRef.current,
          serverCoins: serverCoinsRef.current,
          nowMs: currentTs,
        });
        if (stepped.effects.length > 0) {
          queueMicrotask(() => dispatchEffects(stepped.effects));
        }
        return stepped.state;
      });
    }, 250);
    return () => window.clearInterval(timerId);
  }, [liveGateBlocked, isPaused, hasMirrorSync, dispatchEffects]);

  const handleStartLiveMatch = useCallback(() => {
    if (status !== 'connected' && !isAdmin) return;
    setHasStartedLiveMatch(true);
    setIsPaused(false);
    setArena((prev) => {
      const fresh = createInitialArenaState(settingsRef.current.roundDurationSec, 1);
      return rebuildArenaLeaderboards(
        { ...fresh, crownWinsByUserKey: prev.crownWinsByUserKey },
        {
          likeRankings: serverLikesRef.current,
          shareRankings: serverSharesRef.current,
          coinRankings: serverCoinsRef.current,
          nowMs: Date.now(),
          emitOvertakes: false,
        },
      ).state;
    });
    rankingArenaAudio.playTrigger({ kind: 'overtake_leader', category: 'coins' });
  }, [status, isAdmin]);

  const handleStartNextRound = useCallback(
    (forceReset: boolean) => {
      setIsPaused(false);
      setArena((prev) =>
        startNewArenaRound(prev, {
          roundDurationSec: settingsRef.current.roundDurationSec,
          resetRankings: forceReset,
          serverLikes: serverLikesRef.current,
          serverShares: serverSharesRef.current,
          serverCoins: serverCoinsRef.current,
          preserveCrownWins: true,
        }),
      );
    },
    [],
  );

  const handleChangeRoundDuration = (nextDurationSec: ArenaRoundDurationSec) => {
    setSettings((prev) => ({ ...prev, roundDurationSec: nextDurationSec }));
    setArena((prev) => ({
      ...prev,
      roundDurationMs: nextDurationSec * 1000,
      roundRemainingMs: nextDurationSec * 1000,
      matchPhase: 'active',
      victoryRemainingMs: 0,
    }));
  };

  const handleAspectSelect = (next: '16:9' | '9:16') => {
    setSettings((prev) => ({ ...prev, aspectMode: next }));
    onAspectChange?.(next);
  };

  const handlePickGiftForRule = (gift: NormalizedTikTokGift) => {
    if (!pickerTargetRuleId) return;
    setGiftRules((prev) =>
      prev.map((r) =>
        r.id === pickerTargetRuleId
          ? {
              ...r,
              selectedGiftId: gift.id,
              selectedGiftName: gift.name,
              selectedGiftImageUrl: gift.imageUrl || null,
              minDiamonds: gift.diamond_count || 1,
            }
          : r,
      ),
    );
    setPickerTargetRuleId(null);
  };

  const pickerTargetRule = useMemo(
    () => giftRules.find((r) => r.id === pickerTargetRuleId) ?? null,
    [giftRules, pickerTargetRuleId],
  );

  const isPortrait = settings.aspectMode === '9:16';
  const cameraLayout = resolveGameCameraLayout('ranking-arena', Boolean(camera?.enabled));
  const cameraEnabled = cameraLayout.active;
  const isCameraSplitActive = cameraLayout.isSplitTop && !studioGameLayout?.enabled;
  const cameraSplitPct = cameraLayout.splitHeightPct;
  const livepixPublicAddress = formatLivePixDisplayAddress(livepixSettings?.publicUrl ?? '', {
    hideCurrencySymbol: Boolean(livepixSettings?.hideCurrencySymbol),
  });

  const totalLikesCount = useMemo(
    () =>
      Math.max(
        stats?.likeCount ?? 0,
        arena.likesEntries.reduce((acc, e) => acc + e.score, 0),
      ),
    [stats?.likeCount, arena.likesEntries],
  );
  const totalSharesCount = useMemo(
    () =>
      Math.max(
        stats?.shareCount ?? 0,
        arena.sharesEntries.reduce((acc, e) => acc + e.score, 0),
      ),
    [stats?.shareCount, arena.sharesEntries],
  );
  const totalCoinsCount = useMemo(
    () =>
      Math.max(
        stats?.diamondCount ?? 0,
        arena.coinsEntries.reduce((acc, e) => acc + e.score, 0),
      ),
    [stats?.diamondCount, arena.coinsEntries],
  );

  const isFinalTenSeconds =
    arena.matchPhase === 'active' &&
    arena.roundDurationMs > 0 &&
    arena.roundRemainingMs > 0 &&
    arena.roundRemainingMs <= 10_000;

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

  return (
    <section
      aria-label="Arena dos Rankings — Top 10 Curtidas, Compartilhamentos e Moedas"
      data-testid={isFullscreen ? 'ra-fullscreen-container' : 'ra-game-section'}
      className={
        captureMode
          ? 'relative w-full h-full flex items-center justify-center bg-slate-950 overflow-hidden'
          : isFullscreen
            ? 'fixed inset-0 z-50 w-full h-[100dvh] flex items-center justify-center bg-slate-950 overflow-hidden pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]'
            : 'space-y-4'
      }
    >
      {/* Unified Studio Header (matches all other Level Up Live games) */}
      {!isFullscreen && (
        <GameTabHeader
          title="Arena dos Rankings"
          subtitle="Top 10 simultâneo de Curtidas, Compartilhamentos e Moedas em rodadas ao vivo"
          status={status}
          activeUsername={activeUsername}
          onBackToGames={onBackToGames}
          backButtonTestId="ra-back-btn"
          statusTestId="ra-live-status"
          onEnterFullscreen={onEnterFullscreen}
          fullscreenTestId="ra-fullscreen-btn"
          camera={camera}
          cameraPresetSpec={cameraLayout.preset.shortSpec}
          cameraToggleTestId="ra-camera-toggle-btn"
          headerTestId="ra-header"
          controls={
            <>
              <div className="inline-flex items-center rounded-xl bg-[#090C15] p-0.5 border border-white/10">
                <button
                  type="button"
                  data-testid="ra-aspect-16-9"
                  onClick={() => handleAspectSelect('16:9')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    !isPortrait ? 'bg-[#1A2136] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>16:9</span>
                </button>
                <button
                  type="button"
                  data-testid="ra-aspect-9-16"
                  onClick={() => handleAspectSelect('9:16')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    isPortrait ? 'bg-[#FF1E56] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>9:16</span>
                </button>
              </div>

              <Button
                type="button"
                variant={isPaused ? 'emerald' : 'outline'}
                size="sm"
                disabled={liveGateBlocked}
                onClick={() => setIsPaused((p) => !p)}
                data-testid="ra-pause-btn"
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
                variant="outline"
                size="sm"
                disabled={liveGateBlocked}
                onClick={() => handleStartNextRound(true)}
                data-testid="ra-new-round-btn"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Nova Rodada
              </Button>

              {onResetServerRankings && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onResetServerRankings();
                    handleStartNextRound(true);
                  }}
                  data-testid="ra-reset-all-btn"
                >
                  Zerar Sessão
                </Button>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setSettings((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))
                }
                data-testid="ra-audio-toggle-btn"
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
            </>
          }
          controlsRight={
            <Button
              type="button"
              variant={settingsOpen ? 'primary' : 'outline'}
              size="sm"
              data-testid="ra-toggle-settings-btn"
              onClick={() => setSettingsOpen((prev) => !prev)}
            >
              <Settings2 className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
              Configurações e Presentes
            </Button>
          }
          isAdmin={isAdmin}
          adminTestBarTestId="ra-admin-test-toolbar"
          adminTestBar={
            <>
              <Button
                type="button"
                variant="emerald"
                size="sm"
                data-testid="ra-admin-sim-likes-btn"
                onClick={() => {
                  const idx = Math.floor(Math.random() * 5) + 1;
                  const ts = Date.now();
                  const ev: LiveEventItem = {
                    id: `adm_like_${ts}_${Math.random()}`,
                    type: 'like',
                    eventName: 'like',
                    timestamp: ts,
                    message: 'Curtidas de teste Admin',
                    user: {
                      userId: `adm_u_${idx}`,
                      uniqueId: `jogador_teste_${idx}`,
                      nickname: `Jogador Teste #${idx}`,
                    },
                    meta: { likeCount: 250 },
                  };
                  setArena((prev) => {
                    const res = processArenaLiveEvent(prev, ev, {
                      settings: settingsRef.current,
                      giftRules: giftRulesRef.current,
                      serverLikes: serverLikesRef.current,
                      serverShares: serverSharesRef.current,
                      serverCoins: serverCoinsRef.current,
                      nowMs: ts,
                    });
                    if (res.effects.length > 0) {
                      queueMicrotask(() => dispatchEffects(res.effects));
                    }
                    return res.state;
                  });
                }}
              >
                +250 Curtidas
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="ra-admin-sim-shares-btn"
                onClick={() => {
                  const idx = Math.floor(Math.random() * 5) + 1;
                  const ts = Date.now();
                  const ev: LiveEventItem = {
                    id: `adm_share_${ts}_${Math.random()}`,
                    type: 'social',
                    eventName: 'share',
                    timestamp: ts,
                    message: 'Compartilhamento de teste Admin',
                    user: {
                      userId: `adm_u_${idx}`,
                      uniqueId: `jogador_teste_${idx}`,
                      nickname: `Jogador Teste #${idx}`,
                    },
                    meta: { socialAction: 'share' },
                  };
                  setArena((prev) => {
                    const res = processArenaLiveEvent(prev, ev, {
                      settings: settingsRef.current,
                      giftRules: giftRulesRef.current,
                      serverLikes: serverLikesRef.current,
                      serverShares: serverSharesRef.current,
                      serverCoins: serverCoinsRef.current,
                      nowMs: ts,
                    });
                    if (res.effects.length > 0) {
                      queueMicrotask(() => dispatchEffects(res.effects));
                    }
                    return res.state;
                  });
                }}
              >
                +Compartilhar
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                data-testid="ra-admin-sim-coins-btn"
                onClick={() => {
                  const idx = Math.floor(Math.random() * 5) + 1;
                  const ts = Date.now();
                  const ev: LiveEventItem = {
                    id: `adm_gift_${ts}_${Math.random()}`,
                    type: 'gift',
                    eventName: 'gift',
                    timestamp: ts,
                    message: 'Presente de teste Admin',
                    user: {
                      userId: `adm_u_${idx}`,
                      uniqueId: `jogador_teste_${idx}`,
                      nickname: `Jogador Teste #${idx}`,
                    },
                    meta: {
                      giftId: 5655,
                      giftName: 'Rosa',
                      repeatCount: 1,
                      repeatEnd: true,
                      diamondCount: 100,
                      deltaDiamonds: 100,
                    },
                  };
                  setArena((prev) => {
                    const res = processArenaLiveEvent(prev, ev, {
                      settings: settingsRef.current,
                      giftRules: giftRulesRef.current,
                      serverLikes: serverLikesRef.current,
                      serverShares: serverSharesRef.current,
                      serverCoins: serverCoinsRef.current,
                      nowMs: ts,
                    });
                    if (res.effects.length > 0) {
                      queueMicrotask(() => dispatchEffects(res.effects));
                    }
                    return res.state;
                  });
                }}
              >
                +100 Moedas
              </Button>
            </>
          }
        />
      )}

      {/* Settings Drawer rendered above stage so mobile users see it immediately when toggled */}
      {!isFullscreen && !captureMode && settingsOpen && (
        <div
          ref={settingsPanelRef}
          data-testid="ra-settings-panel"
          className="bg-[#121726]/95 border border-white/10 rounded-2xl p-4 sm:p-5 shadow-xl space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h3 className="text-base font-bold text-white">
                Regras de Competição · Top 10 ao Vivo
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Configure a duração das rodadas, bônus sociais e presentes que ativam Turbo e alertas na arena.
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
                  const defaults = createDefaultArenaGiftRules();
                  setGiftRules(
                    catalogGifts.length > 0
                      ? hydrateArenaGiftRulesFromCatalog(defaults, catalogGifts)
                      : defaults,
                  );
                  setSettings((prev) => ({
                    ...createDefaultArenaSettings(),
                    aspectMode: prev.aspectMode,
                    soundEnabled: prev.soundEnabled,
                  }));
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

          {/* Round Timer & Reset Policy */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-white/10 bg-[#090C15]/75 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
                  Duração da Rodada
                </span>
                <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.resetRankingsPerRound}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        resetRankingsPerRound: e.target.checked,
                      }))
                    }
                    className="accent-rose-500 w-4 h-4 shrink-0"
                  />
                  Zerar placares a cada rodada
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {ROUND_DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => handleChangeRoundDuration(opt.value)}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      settings.roundDurationSec === opt.value
                        ? 'bg-rose-600 border-rose-400 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Social & Chat Triggers */}
            <div className="rounded-xl border border-white/10 bg-[#090C15]/75 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="space-y-1 text-xs">
                  <span className="flex items-center gap-1 font-semibold text-amber-300">
                    <Zap className="w-3 h-3" aria-hidden="true" /> Turbo Curtidas
                  </span>
                  <select
                    value={settings.turboMultiplier}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        turboMultiplier: Number(e.target.value) || 2,
                      }))
                    }
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg bg-slate-900 border border-white/15 px-2 font-mono text-base sm:text-xs font-bold text-white"
                  >
                    <option value={2}>2× Curtidas</option>
                    <option value={3}>3× Curtidas</option>
                  </select>
                </label>

                <label className="space-y-1 text-xs">
                  <span className="flex items-center gap-1 font-semibold text-sky-300">
                    <Share2 className="w-3 h-3" aria-hidden="true" /> Bônus Compart.
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={settings.shareBonusLikes}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        shareBonusLikes: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg bg-slate-900 border border-white/15 px-2.5 font-mono text-base sm:text-xs font-bold text-white"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="flex items-center gap-1 font-semibold text-rose-300">
                    <Heart className="w-3 h-3" aria-hidden="true" /> Bônus Seguidor
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={settings.followBonusLikes}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        followBonusLikes: Math.max(0, Math.min(200, Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg bg-slate-900 border border-white/15 px-2.5 font-mono text-base sm:text-xs font-bold text-white"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.enableChatTop10Spotlight}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        enableChatTop10Spotlight: e.target.checked,
                      }))
                    }
                    className="accent-sky-400 w-4 h-4 shrink-0"
                  />
                  Destacar fala do Top 10 na tela
                </label>

                <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.enableChatRankCommand}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        enableChatRankCommand: e.target.checked,
                      }))
                    }
                    className="accent-sky-400 w-4 h-4 shrink-0"
                  />
                  Ativar comando !rank no chat
                </label>
              </div>
            </div>
          </div>

          {/* 4 Special Gift Rules */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-amber-500/25">
              <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Coins className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
                Presentes Especiais da Arena (todos os presentes somam no Top 10 Moedas)
              </h4>
              <span className="font-mono text-xs text-amber-300">4 poderes</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {giftRules.map((rule) => {
                const giftName = rule.selectedGiftName || rule.label;
                return (
                  <div
                    key={rule.id}
                    className="rounded-xl border border-white/10 bg-[#090C15]/75 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ArenaGiftThumb imageUrl={rule.selectedGiftImageUrl} alt={giftName} />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">
                          {rule.label} · {giftName}
                        </p>
                        <p className="text-[11px] text-slate-400 line-clamp-1">
                          {rule.description}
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
          </div>
        </div>
      )}

      {/* Primary Broadcast Viewport Shell */}
      <div
        data-testid="ra-broadcast-wrapper"
        className={
          captureMode
            ? 'relative w-full h-full bg-[#060913] overflow-hidden flex flex-col select-none'
            : isFullscreen
              ? isPortrait
                ? 'relative h-full w-auto aspect-[9/16] max-w-full bg-[#060913] overflow-hidden flex flex-col select-none'
                : 'relative w-full h-full bg-[#060913] overflow-hidden flex flex-col select-none'
              : isPortrait
                ? 'relative mx-auto w-[min(100%,420px,calc(78dvh*9/16))] sm:w-[min(100%,420px,calc(820px*9/16))] aspect-[9/16] rounded-2xl border border-white/15 bg-[#060913] overflow-hidden shadow-2xl flex flex-col select-none'
                : 'relative w-full aspect-video rounded-2xl border border-white/15 bg-[#060913] overflow-hidden shadow-2xl flex flex-col select-none'
        }
      >
        {isCameraSplitActive && renderCameraSplitPane(false)}

        <div className="relative flex-1 min-h-0 w-full overflow-hidden flex flex-col bg-[#060913]">
          {/* Subtle Broadcast Arena Lighting Backdrop */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_15%_0%,rgba(244,63,94,0.16),transparent_48%),radial-gradient(ellipse_at_50%_0%,rgba(56,189,248,0.14),transparent_48%),radial-gradient(ellipse_at_85%_0%,rgba(251,191,36,0.16),transparent_48%)]"
          />

          <ArenaParticlesCanvas
            ref={particlesRef}
            active={!liveGateBlocked && !isPaused}
          />

          {/* Compact Top Arena HUD Header — 5% Fixed */}
          <header
            data-testid="ra-margin-top"
            data-fixed-zone="header-5pct"
            style={{ height: `${FIXED_HEADER_HEIGHT_PCT}%` }}
            className={`relative z-30 shrink-0 min-h-[28px] flex items-center justify-between gap-2 border-b border-white/10 bg-[#090C15]/88 ${
              isPortrait ? 'px-2.5' : 'px-4'
            }`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {isFullscreen && onExitFullscreen && (
                <button
                  type="button"
                  data-testid="ra-exit-fullscreen-btn"
                  onClick={onExitFullscreen}
                  className="pointer-events-auto relative after:content-[''] after:absolute after:-inset-2 inline-flex items-center gap-1 bg-slate-950/85 border border-white/20 rounded-xl px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-900 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Voltar</span>
                </button>
              )}

              <LiveGameHeaderControls
                controls={liveControlButtons}
                isPaused={isPaused}
                onTogglePause={() => setIsPaused((p) => !p)}
                onSkipAlert={() =>
                  setArena((prev) => ({
                    ...prev,
                    activeOvertake: null,
                    activeChatVoice: null,
                  }))
                }
                compact={isPortrait || isCameraSplitActive}
              />

              {!isFullscreen && !liveControlButtons?.pauseResume.enabled && (
                <div className="flex items-center gap-1.5 min-w-0">
                  <Trophy className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <span
                    className={`font-display font-black text-white truncate ${
                      isPortrait ? 'text-xs' : 'text-sm'
                    }`}
                  >
                    Arena dos Rankings
                  </span>
                </div>
              )}
            </div>

            {/* Round Timer + Multi-Crown Leader */}
            <div className="flex items-center gap-2 shrink-0">
              {arena.multiCrownLeader && !isPortrait && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-[11px] font-bold text-amber-200 max-w-[200px] truncate">
                  <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    Rei da Arena: {arena.multiCrownLeader.nickname} (
                    {arena.multiCrownLeader.categories.length}/3)
                  </span>
                </span>
              )}

              <div
                data-testid="ra-round-clock"
                className={`inline-flex items-center gap-1.5 rounded-lg border font-mono font-black tabular-nums ${
                  isPortrait ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
                } ${
                  isFinalTenSeconds
                    ? 'bg-rose-600/35 border-rose-400 text-rose-100 animate-pulse'
                    : 'bg-[#121726] border-white/15 text-white'
                }`}
              >
                <Timer
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isFinalTenSeconds ? 'text-rose-200' : 'text-amber-300'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {arena.roundDurationMs > 0
                    ? `R${arena.roundNumber} · ${formatArenaClock(arena.roundRemainingMs)}`
                    : `R${arena.roundNumber} · Contínuo`}
                </span>
              </div>
            </div>
          </header>

          {/* Dynamic Overtake / Chat Voice Banner (non-blocking top callout strip when triggered) */}
          {(arena.activeOvertake || arena.activeChatVoice) && !liveGateBlocked && (
            <div
              className={`relative z-30 shrink-0 border-b border-white/10 ${
                isPortrait ? 'px-2.5 py-1' : 'px-4 py-1.5'
              } ${
                arena.activeOvertake
                  ? 'bg-gradient-to-r from-amber-500/20 via-rose-500/18 to-sky-500/20'
                  : 'bg-[#121726]/95'
              }`}
            >
              {arena.activeOvertake ? (
                <div
                  data-testid="ra-overtake-banner"
                  className="flex items-center justify-center gap-2 text-center"
                >
                  <Crown className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
                  <p
                    className={`font-bold text-white truncate ${
                      isPortrait ? 'text-[10px]' : 'text-xs'
                    }`}
                  >
                    {arena.activeOvertake.message}
                  </p>
                </div>
              ) : (
                arena.activeChatVoice && (
                  <div
                    data-testid="ra-chat-voice-banner"
                    className="flex items-center justify-center gap-2 text-center"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                    <p
                      className={`text-slate-100 truncate ${
                        isPortrait ? 'text-[10px]' : 'text-xs'
                      }`}
                    >
                      <strong className="text-amber-300 font-bold">
                        {arena.activeChatVoice.badgeLabel}
                      </strong>{' '}
                      <span className="text-slate-300">· {arena.activeChatVoice.nickname}:</span>{' '}
                      <span className="font-semibold text-white">
                        {arena.activeChatVoice.message}
                      </span>
                    </p>
                  </div>
                )
              )}
            </div>
          )}

          {/* 100% FOCUS STAGE: ONLY THE 3 TOP-10 RANKINGS */}
          {studioGameLayout?.enabled ? (
            <div className="relative flex-1 min-h-0 w-full">
              <StudioFreeElementSlot layout={studioGameLayout} gameId="ranking-arena" elementId="ranking">
                <div
                  data-testid="ra-three-rankings-grid"
                  className={`relative z-10 w-full h-full min-h-0 grid ${
                    isPortrait
                      ? 'grid-cols-1 grid-rows-3 gap-1.5 p-1'
                      : 'grid-cols-3 grid-rows-1 gap-2 p-1.5'
                  }`}
                >
                  <RankingPillarCard
                    category="likes"
                    entries={arena.likesEntries}
                    totalCategoryCount={totalLikesCount}
                    isPortrait={isPortrait}
                    isCompactSplit={isCameraSplitActive}
                    captureMode={captureMode}
                    nowMs={nowMs}
                  />
                  <RankingPillarCard
                    category="shares"
                    entries={arena.sharesEntries}
                    totalCategoryCount={totalSharesCount}
                    isPortrait={isPortrait}
                    isCompactSplit={isCameraSplitActive}
                    captureMode={captureMode}
                    nowMs={nowMs}
                  />
                  <RankingPillarCard
                    category="coins"
                    entries={arena.coinsEntries}
                    totalCategoryCount={totalCoinsCount}
                    isPortrait={isPortrait}
                    isCompactSplit={isCameraSplitActive}
                    captureMode={captureMode}
                    nowMs={nowMs}
                  />
                </div>
              </StudioFreeElementSlot>
              <StudioFloatingCameraOverlay
                layout={studioGameLayout}
                gameId="ranking-arena"
                camera={camera}
                username={activeUsername}
                liveStatus={status}
              />
            </div>
          ) : (
            <div
              data-testid="ra-three-rankings-grid"
              className={`relative z-10 flex-1 min-h-0 grid ${
                isPortrait
                  ? `grid-cols-1 grid-rows-3 ${isCameraSplitActive ? 'gap-1.5 p-1.5' : 'gap-2 p-2'}`
                  : 'grid-cols-3 grid-rows-1 gap-3 p-3'
              }`}
            >
              <RankingPillarCard
                category="likes"
                entries={arena.likesEntries}
                totalCategoryCount={totalLikesCount}
                isPortrait={isPortrait}
                isCompactSplit={isCameraSplitActive}
                captureMode={captureMode}
                nowMs={nowMs}
              />
              <RankingPillarCard
                category="shares"
                entries={arena.sharesEntries}
                totalCategoryCount={totalSharesCount}
                isPortrait={isPortrait}
                isCompactSplit={isCameraSplitActive}
                captureMode={captureMode}
                nowMs={nowMs}
              />
              <RankingPillarCard
                category="coins"
                entries={arena.coinsEntries}
                totalCategoryCount={totalCoinsCount}
                isPortrait={isPortrait}
                isCompactSplit={isCameraSplitActive}
                captureMode={captureMode}
                nowMs={nowMs}
              />
            </div>
          )}

          {/* Bottom Interactive Call-to-Action & Broadcast Brand Logo Bar — 5% Fixed */}
          <footer
            data-testid="ra-margin-bottom"
            data-fixed-zone="footer-5pct"
            style={{ height: `${FIXED_FOOTER_HEIGHT_PCT}%` }}
            className={`relative z-30 shrink-0 min-h-[24px] border-t border-white/10 bg-[#090C15]/92 flex items-center justify-between gap-2 ${
              isPortrait ? 'px-2.5' : 'px-4'
            }`}
          >
            <span
              className={`text-slate-300 truncate ${
                isPortrait ? 'text-[9px]' : 'text-[11px]'
              }`}
            >
              {isPortrait ? (
                <>
                  Comente <strong className="text-sky-300 font-mono">!rank</strong> · Curta e envie presentes
                </>
              ) : (
                <>
                  Curta, compartilhe, envie presentes e comente <strong className="text-sky-300 font-mono">!rank</strong>
                </>
              )}
            </span>

            <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold text-white shrink-0">
              <img
                src={BRAND_LOGO_SRC}
                alt=""
                aria-hidden="true"
                width={16}
                height={16}
                className="w-4 h-4 rounded-[3px] object-contain shrink-0"
              />
              <span className="text-slate-200">leveluplive.com.br</span>
              {livepixPublicAddress && (
                <>
                  <span className="text-white/25">|</span>
                  <span className="text-emerald-300 truncate max-w-[140px]">
                    {livepixPublicAddress}
                  </span>
                </>
              )}
            </div>
          </footer>

          {/* VICTORY PODIUM OVERLAY (when a timed round completes) */}
          {arena.matchPhase === 'victory' && !liveGateBlocked && (
            <div
              data-testid="ra-victory-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Campeões da Rodada"
              className="pointer-events-auto absolute inset-0 z-40 overflow-y-auto overscroll-contain flex justify-center p-3 sm:p-4 bg-[#060913]/88"
            >
              <div className="my-auto w-full max-w-lg rounded-2xl border border-amber-400/50 bg-[#121726]/95 p-4 sm:p-5 shadow-2xl text-white space-y-4">
                <div className="text-center space-y-1">
                  <div className="inline-flex items-center justify-center w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-400/45 text-amber-300 mx-auto">
                    <Trophy className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <p className="text-[11px] font-black uppercase tracking-widest text-amber-300">
                    Fim da Rodada #{arena.roundNumber}
                  </p>
                  <h3 className="font-display text-2xl font-black text-white">
                    Campeões do Top 10!
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        key: 'likes',
                        label: 'Rei Curtidas',
                        winner: arena.lastRoundWinners?.likes ?? null,
                        tone: 'border-rose-400/40 text-rose-300',
                      },
                      {
                        key: 'shares',
                        label: 'Rei Compart.',
                        winner: arena.lastRoundWinners?.shares ?? null,
                        tone: 'border-sky-400/40 text-sky-300',
                      },
                      {
                        key: 'coins',
                        label: 'Rei Moedas',
                        winner: arena.lastRoundWinners?.coins ?? null,
                        tone: 'border-amber-400/45 text-amber-300',
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className={`rounded-xl border bg-[#090C15]/85 p-3 text-center space-y-1 ${item.tone}`}
                    >
                      <p className="text-[10px] font-black uppercase tracking-wider">
                        {item.label}
                      </p>
                      <p className="text-sm font-bold text-white truncate">
                        {item.winner ? item.winner.nickname : 'Sem líder'}
                      </p>
                      <p className="font-mono text-xs font-black tabular-nums">
                        {item.winner ? formatCompactScore(item.winner.score) : '0'}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-300">
                    <span>Próxima rodada automática em</span>
                    <span className="font-mono font-bold text-emerald-300 tabular-nums">
                      {Math.max(1, Math.ceil(arena.victoryRemainingMs / 1000))}s
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-150"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.max(0, (arena.victoryRemainingMs / VICTORY_CELEBRATION_MS) * 100),
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => handleStartNextRound(settings.resetRankingsPerRound)}
                  className="w-full cursor-pointer"
                >
                  <Play className="w-4 h-4" aria-hidden="true" />
                  Iniciar Próxima Rodada Agora
                </Button>
              </div>
            </div>
          )}

          {/* UNIFIED LIVE LOCK GATE OVERLAY */}
          {liveGateBlocked && (
            <div
              data-testid="ra-live-gate-overlay"
              role="dialog"
              aria-modal="true"
              aria-label="Verificação obrigatória de transmissão ao vivo"
              className="pointer-events-auto absolute inset-0 z-50 overflow-y-auto overscroll-contain flex flex-col items-center gap-2 p-3 sm:p-4 bg-[#060913]/88"
            >
              {isFullscreen && onExitFullscreen && (
                <div className="w-full flex justify-start shrink-0">
                  <button
                    type="button"
                    data-testid="ra-gate-exit-fullscreen-btn"
                    onClick={onExitFullscreen}
                    className="inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[34px] bg-slate-950/90 border border-white/20 rounded-xl px-3.5 py-2 lg:py-1.5 text-xs font-bold text-white hover:bg-slate-900 cursor-pointer active:scale-[0.98] touch-manipulation"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    Voltar
                  </button>
                </div>
              )}

              <div className="my-auto w-full max-w-md rounded-2xl border border-white/15 bg-[#121726]/95 p-4 sm:p-6 shadow-2xl text-white space-y-4">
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
                      Arena dos Rankings · Top 10
                    </p>
                    <h3 className="font-display text-base sm:text-lg font-black text-white leading-snug mt-0.5">
                      {status === 'connected'
                        ? `Live ativa em @${activeUsername}`
                        : 'Aguardando transmissão ao vivo no TikTok'}
                    </h3>
                  </div>
                </div>

                <ol className="space-y-2 text-xs text-slate-300 rounded-xl border border-white/10 bg-[#090C15]/75 p-3">
                  <li className="flex items-center justify-between gap-2">
                    <span>1. Arena dos Rankings aberta (3 Top-10)</span>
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
                    <span>3. Liberar disputa dos rankings</span>
                    <span className="font-mono font-bold text-slate-400">
                      {status === 'connected' ? 'LIBERADO' : 'BLOQUEADO'}
                    </span>
                  </li>
                </ol>

                <p className="text-xs text-slate-300 leading-relaxed">
                  {status === 'connected'
                    ? 'Transmissão confirmada. Inicie a arena para liberar os 3 rankings competitivos (Curtidas, Compartilhamentos e Moedas) em tempo real.'
                    : 'Conecte sua transmissão ao vivo no painel acima para abrir a disputa de Top 10 com seu público.'}
                </p>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  {status === 'connected' ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      data-testid="ra-start-live-match-btn"
                      onClick={handleStartLiveMatch}
                      className="w-full cursor-pointer"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      Iniciar Disputa dos Rankings
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="md"
                      data-testid="ra-gate-focus-toolbar-btn"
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

        <LivePixWidgetOverlay
          settings={livepixSettings}
          reloadNonce={livepixReloadNonce}
          studioGameLayout={studioGameLayout}
          gameId="ranking-arena"
          screenAspect={settings.aspectMode}
          compact={isPortrait || isCameraSplitActive}
        />
      </div>

      {/* Unified Game Info Card & TikTok LIVE Capture */}
      {!isFullscreen && (
        <>
          <GameStudioInfoCard
            gameTitle="Arena dos Rankings"
            aspectBadge={isPortrait ? '9:16 Vertical · Arena' : '16:9 Paisagem · Arena'}
            objective="Três pilares simultâneos de disputa (Curtidas, Compartilhamentos e Moedas). Quem dominar mais de um pódio conquista o título de Rei da Arena."
            interactions="Curtidas, compartilhamentos e presentes da live atualizam os rankings instantaneamente com alertas de ultrapassagem, partículas e bônus de presentes configuráveis."
            controlsTip="Escolha 9:16 (celular/vertical) ou 16:9 (PC) no topo, configure bônus especiais em Configurações e Presentes e use Tela Cheia ou o link TikTok LIVE."
            highlights={[
              '3 Pilares: Curtidas, Compartilhamentos e Moedas',
              'Coroa de Rei da Arena',
              'Suporte a 9:16 e 16:9',
            ]}
            onOpenSettings={() => setSettingsOpen((prev) => !prev)}
            settingsOpen={settingsOpen}
            settingsLabel="Configurações e Presentes"
            testId="ra-info-card"
          />

          <GameTikTokLiveCaptureSection
            gameId="ranking-arena"
            activeUsername={activeUsername}
            accountId={accountId}
            status={status}
          />
        </>
      )}

      {/* TikTok Gift Picker Modal */}
      {pickerTargetRule && (
        <TowerGiftPickerModal
          open={Boolean(pickerTargetRule)}
          onOpenChange={(open) => {
            if (!open) setPickerTargetRuleId(null);
          }}
          sideLabel={`ARENA DOS RANKINGS · ${pickerTargetRule.label}`}
          sidePolarity="positive"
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
