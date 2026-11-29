import { create } from 'zustand';
import {
  DEFAULT_GIFT_EFFECT_RULES,
  DEFAULT_MANUAL_CONTROL_INPUT,
  DEFAULT_SPIRAL_TOWER_CONFIG,
  NEW_FOLLOWER_STEP_DELTA,
  SHARE_LIVE_STEP_DELTA,
  accumulateGiftRuleTrigger,
  createInitialSimulationState,
  enqueueOrCoalesceGiftAction,
  findMatchingGiftRule,
  formatStepDeltaLabel,
  generateSpiralTowerSteps,
  getSpiralForwardYaw,
  hydrateDefaultRuleIconsFromCatalog,
  resetSpiralTowerScoreboard,
  resolveGiftComboDelta,
  resolveSpiralTowerRound,
  restartSpiralTowerMatch,
  stepSpiralTowerSimulation,
  validateSpiralTowerSteps,
  type ActiveGiftEffect,
  type BlockedVillainNotice,
  type CatalogGiftReference,
  type CharacterPhysicsState,
  type FollowerShieldState,
  type GiftComboTrackerState,
  type GiftEffectRule,
  type IncomingTikTokGiftPayload,
  type ManualControlInput,
  type QueuedGiftAction,
  type SpiralStepData,
  type SpiralTowerConfig,
  type SpiralTowerMatchState,
  type SpiralTowerSimulationState,
  type SpiralTowerValidationResult,
  type TowerControlDevice,
  type TowerRoundWinner,
  type TowerScreenAspect,
} from './spiralTowerEngine';
import { towerAudio } from './spiralTowerAudio';

const LOCAL_VICTORIES_KEY = 'tiktok_spiral_tower_victories_v1';
const LOCAL_GIFT_RULES_KEY = 'tiktok_spiral_tower_gift_rules_v6';
const LOCAL_SCOREBOARD_KEY = 'tiktok_spiral_tower_scoreboard_v1';

interface PersistedScoreboard {
  heroRoundWins: number;
  villainRoundWins: number;
}

function loadPersistedScoreboard(): PersistedScoreboard {
  if (typeof window === 'undefined') return { heroRoundWins: 0, villainRoundWins: 0 };
  try {
    const raw = window.localStorage.getItem(LOCAL_SCOREBOARD_KEY);
    if (!raw) return { heroRoundWins: 0, villainRoundWins: 0 };
    const parsed = JSON.parse(raw) as Partial<PersistedScoreboard>;
    return {
      heroRoundWins:
        typeof parsed.heroRoundWins === 'number' && Number.isFinite(parsed.heroRoundWins)
          ? Math.max(0, Math.floor(parsed.heroRoundWins))
          : 0,
      villainRoundWins:
        typeof parsed.villainRoundWins === 'number' && Number.isFinite(parsed.villainRoundWins)
          ? Math.max(0, Math.floor(parsed.villainRoundWins))
          : 0,
    };
  } catch {
    return { heroRoundWins: 0, villainRoundWins: 0 };
  }
}

function savePersistedScoreboard(heroRoundWins: number, villainRoundWins: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      LOCAL_SCOREBOARD_KEY,
      JSON.stringify({
        heroRoundWins: Math.max(0, Math.floor(heroRoundWins)),
        villainRoundWins: Math.max(0, Math.floor(villainRoundWins)),
      }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadPersistedVictories(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = window.localStorage.getItem(LOCAL_VICTORIES_KEY);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function savePersistedVictories(victories: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_VICTORIES_KEY, String(Math.max(0, Math.floor(victories))));
  } catch {
    // Ignore storage quota errors
  }
}

function loadPersistedGiftRules(): GiftEffectRule[] {
  if (typeof window === 'undefined') return DEFAULT_GIFT_EFFECT_RULES;
  try {
    const raw = window.localStorage.getItem(LOCAL_GIFT_RULES_KEY);
    if (!raw) return DEFAULT_GIFT_EFFECT_RULES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_GIFT_EFFECT_RULES;
    return DEFAULT_GIFT_EFFECT_RULES.map((defRule) => {
      const found = parsed.find((item: Partial<GiftEffectRule>) => item && item.id === defRule.id);
      if (!found) return defRule;
      const stepDelta =
        typeof found.stepDelta === 'number' && Number.isFinite(found.stepDelta)
          ? Math.max(1, Math.min(DEFAULT_SPIRAL_TOWER_CONFIG.totalSteps, Math.round(found.stepDelta)))
          : defRule.stepDelta;
      return {
        ...defRule,
        stepDelta,
        stepDeltaLabel: formatStepDeltaLabel(defRule.polarity, stepDelta),
        giftNameMatcher:
          typeof found.giftNameMatcher === 'string' && found.giftNameMatcher.trim()
            ? found.giftNameMatcher.trim()
            : defRule.giftNameMatcher,
        selectedGiftId:
          typeof found.selectedGiftId === 'number' && Number.isFinite(found.selectedGiftId)
            ? Math.trunc(found.selectedGiftId)
            : null,
        selectedGiftName:
          typeof found.selectedGiftName === 'string' && found.selectedGiftName.trim()
            ? found.selectedGiftName.trim()
            : null,
        selectedGiftImageUrl:
          typeof found.selectedGiftImageUrl === 'string' &&
          found.selectedGiftImageUrl.startsWith('https://')
            ? found.selectedGiftImageUrl
            : null,
        minDiamonds:
          typeof found.minDiamonds === 'number' && Number.isFinite(found.minDiamonds)
            ? Math.max(1, Math.round(found.minDiamonds))
            : defRule.minDiamonds,
        requiredQuantity:
          typeof found.requiredQuantity === 'number' && Number.isFinite(found.requiredQuantity)
            ? Math.max(1, Math.min(999, Math.round(found.requiredQuantity)))
            : defRule.requiredQuantity,
        intensity: 1.0,
        durationSec: 0,
        polarity: defRule.polarity,
        enabled: true, // Fixed 6 Vilão & 6 Herói always active
      };
    });
  } catch {
    return DEFAULT_GIFT_EFFECT_RULES;
  }
}

function savePersistedGiftRules(rules: GiftEffectRule[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_GIFT_RULES_KEY, JSON.stringify(rules));
  } catch {
    // Ignore storage quota errors
  }
}

const INITIAL_STEPS = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
const INITIAL_VALIDATION = validateSpiralTowerSteps(INITIAL_STEPS, DEFAULT_SPIRAL_TOWER_CONFIG);
const INITIAL_VICTORIES = loadPersistedVictories();
const INITIAL_SCOREBOARD = loadPersistedScoreboard();
const INITIAL_SIM = createInitialSimulationState(
  INITIAL_STEPS,
  DEFAULT_SPIRAL_TOWER_CONFIG,
  INITIAL_VICTORIES,
  INITIAL_SCOREBOARD,
);

const processedGiftEventIds = new Set<string>();
const processedFollowerEventIds = new Set<string>();
const processedShareEventIds = new Set<string>();
let giftComboTracker: GiftComboTrackerState = {};
let ruleGiftProgress: Record<string, number> = {};
const catalogGiftById = new Map<number, CatalogGiftReference>();
const catalogGiftByName = new Map<string, CatalogGiftReference>();

export interface IncomingTikTokFollowerPayload {
  eventId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl?: string | null;
  timestamp: number;
}

export interface IncomingTikTokSharePayload {
  eventId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl?: string | null;
  timestamp: number;
}

export interface SpiralTowerStoreState {
  steps: SpiralStepData[];
  validation: SpiralTowerValidationResult;
  sim: SpiralTowerSimulationState;
  matchState: SpiralTowerMatchState;
  character: CharacterPhysicsState;
  manualInput: ManualControlInput;
  visitedSteps: number[];
  currentStep: number;
  totalSteps: number;
  progressPct: number;
  climbSpeedStepsPerSec: number;
  victories: number;
  roundNumber: number;
  roundHeroPower: number;
  roundVillainPower: number;
  heroRoundWins: number;
  villainRoundWins: number;
  lastRoundWinner: TowerRoundWinner;
  countdownDisplaySec: number;
  countdownRemainingMs: number;
  followerShield: FollowerShieldState;
  lastBlockedVillain: BlockedVillainNotice | null;
  activeEffects: ActiveGiftEffect[];
  giftQueue: QueuedGiftAction[];
  lastBannerGift: QueuedGiftAction | null;
  recentProcessedGifts: QueuedGiftAction[];
  giftRules: GiftEffectRule[];
  isPaused: boolean;
  cameraMode: 'follow' | 'overview' | 'summit';
  screenAspect: TowerScreenAspect;
  controlDevice: TowerControlDevice;

  tickSimulation: (dtSec: number) => void;
  ingestTikTokGiftEvent: (payload: IncomingTikTokGiftPayload) => QueuedGiftAction | null;
  ingestTikTokFollowerEvent: (payload: IncomingTikTokFollowerPayload) => QueuedGiftAction | null;
  ingestTikTokShareEvent: (payload: IncomingTikTokSharePayload) => QueuedGiftAction | null;
  restartMatch: () => void;
  finishCurrentRound: (forcedWinner?: 'hero' | 'villain') => void;
  resetRoundScoreboard: () => void;
  setPaused: (paused: boolean) => void;
  setCameraMode: (mode: 'follow' | 'overview' | 'summit') => void;
  setScreenAspect: (aspect: TowerScreenAspect) => void;
  setControlDevice: (device: TowerControlDevice) => void;
  setManualMoveVector: (moveX: number, moveZ: number) => void;
  triggerManualJump: () => void;
  addCameraLookDelta: (yawDeltaRad: number, pitchDeltaRad: number) => void;
  resetCameraLook: () => void;
  updateGiftRule: (ruleId: string, patch: Partial<GiftEffectRule>) => void;
  assignCatalogGiftToRule: (ruleId: string, gift: CatalogGiftReference) => void;
  hydrateGiftRuleIconsFromCatalog: (catalog: CatalogGiftReference[]) => void;
  resetGiftRulesToDefault: () => void;
  updateTowerConfig: (patch: Partial<SpiralTowerConfig>) => void;
  hydrateVictories: (count: number) => void;
  setCharacterStepDirect: (stepNumber: number) => void;
}

export const useSpiralTowerStore = create<SpiralTowerStoreState>((set, get) => ({
  steps: INITIAL_STEPS,
  validation: INITIAL_VALIDATION,
  sim: INITIAL_SIM,
  matchState: INITIAL_SIM.matchState,
  character: INITIAL_SIM.character,
  manualInput: INITIAL_SIM.manualInput,
  visitedSteps: INITIAL_SIM.visitedSteps,
  currentStep: INITIAL_SIM.character.currentStep,
  totalSteps: INITIAL_STEPS.length,
  progressPct: Number(((INITIAL_SIM.character.currentStep / INITIAL_STEPS.length) * 100).toFixed(1)),
  climbSpeedStepsPerSec: INITIAL_SIM.character.climbSpeedStepsPerSec,
  victories: INITIAL_SIM.victories,
  roundNumber: INITIAL_SIM.roundNumber,
  roundHeroPower: INITIAL_SIM.roundHeroPower,
  roundVillainPower: INITIAL_SIM.roundVillainPower,
  heroRoundWins: INITIAL_SIM.heroRoundWins,
  villainRoundWins: INITIAL_SIM.villainRoundWins,
  lastRoundWinner: INITIAL_SIM.lastRoundWinner,
  countdownDisplaySec: INITIAL_SIM.countdownDisplaySec,
  countdownRemainingMs: INITIAL_SIM.countdownRemainingMs,
  followerShield: INITIAL_SIM.followerShield,
  lastBlockedVillain: INITIAL_SIM.lastBlockedVillain,
  activeEffects: INITIAL_SIM.activeEffects,
  giftQueue: INITIAL_SIM.giftQueue,
  lastBannerGift: INITIAL_SIM.lastBannerGift,
  recentProcessedGifts: [],
  giftRules: loadPersistedGiftRules(),
  isPaused: false,
  cameraMode: 'follow',
  screenAspect: '16:9',
  controlDevice: 'desktop',

  tickSimulation: (dtSec: number) => {
    const state = get();
    if (state.isPaused) return;

    const prevVictories = state.sim.victories;
    const prevHeroWins = state.sim.heroRoundWins;
    const prevVillainWins = state.sim.villainRoundWins;
    const prevBannerId = state.sim.lastBannerGift?.queueId ?? null;
    const prevBlockedId = state.sim.lastBlockedVillain?.id ?? null;
    const nextSim = stepSpiralTowerSimulation(state.sim, state.steps, dtSec);

    if (nextSim.victories > prevVictories) {
      savePersistedVictories(nextSim.victories);
    }
    if (nextSim.heroRoundWins !== prevHeroWins || nextSim.villainRoundWins !== prevVillainWins) {
      savePersistedScoreboard(nextSim.heroRoundWins, nextSim.villainRoundWins);
    }

    const bannerChanged =
      Boolean(nextSim.lastBannerGift) && nextSim.lastBannerGift?.queueId !== prevBannerId;
    const blockedChanged =
      Boolean(nextSim.lastBlockedVillain) && nextSim.lastBlockedVillain?.id !== prevBlockedId;
    if (blockedChanged) {
      towerAudio.playShieldBlock();
    }
    let nextRecentGifts = state.recentProcessedGifts;
    if (bannerChanged && nextSim.lastBannerGift) {
      nextRecentGifts = [nextSim.lastBannerGift, ...state.recentProcessedGifts].slice(0, 12);
    }

    // Always update the imperative physics pointers in-place for the 60fps Three.js loop
    state.sim = nextSim;
    state.character = nextSim.character;
    state.manualInput = nextSim.manualInput;
    state.visitedSteps = nextSim.visitedSteps;
    state.giftQueue = nextSim.giftQueue;
    state.countdownRemainingMs = nextSim.countdownRemainingMs;

    const shieldChanged =
      nextSim.followerShield.active !== state.followerShield.active ||
      nextSim.followerShield.remainingSec !== state.followerShield.remainingSec ||
      nextSim.followerShield.protectorNickname !== state.followerShield.protectorNickname ||
      nextSim.followerShield.protectorAvatarUrl !== state.followerShield.protectorAvatarUrl;

    const hudChanged =
      nextSim.matchState !== state.matchState ||
      nextSim.character.currentStep !== state.currentStep ||
      nextSim.victories !== state.victories ||
      nextSim.roundHeroPower !== state.roundHeroPower ||
      nextSim.roundVillainPower !== state.roundVillainPower ||
      nextSim.heroRoundWins !== state.heroRoundWins ||
      nextSim.villainRoundWins !== state.villainRoundWins ||
      nextSim.countdownDisplaySec !== state.countdownDisplaySec ||
      shieldChanged ||
      blockedChanged ||
      bannerChanged;

    if (hudChanged) {
      set({
        sim: nextSim,
        matchState: nextSim.matchState,
        character: nextSim.character,
        manualInput: nextSim.manualInput,
        visitedSteps: nextSim.visitedSteps,
        currentStep: nextSim.character.currentStep,
        progressPct: Number(
          ((nextSim.character.currentStep / state.steps.length) * 100).toFixed(1),
        ),
        climbSpeedStepsPerSec: nextSim.character.climbSpeedStepsPerSec,
        victories: nextSim.victories,
        roundNumber: nextSim.roundNumber,
        roundHeroPower: nextSim.roundHeroPower,
        roundVillainPower: nextSim.roundVillainPower,
        heroRoundWins: nextSim.heroRoundWins,
        villainRoundWins: nextSim.villainRoundWins,
        lastRoundWinner: nextSim.lastRoundWinner,
        countdownDisplaySec: nextSim.countdownDisplaySec,
        countdownRemainingMs: nextSim.countdownRemainingMs,
        followerShield: nextSim.followerShield,
        lastBlockedVillain: nextSim.lastBlockedVillain,
        activeEffects: nextSim.activeEffects,
        giftQueue: nextSim.giftQueue,
        lastBannerGift: nextSim.lastBannerGift,
        recentProcessedGifts: nextRecentGifts,
      });
    }
  },

  ingestTikTokFollowerEvent: (payload: IncomingTikTokFollowerPayload) => {
    if (!payload || !payload.eventId) return null;
    if (processedFollowerEventIds.has(payload.eventId)) {
      return null;
    }
    processedFollowerEventIds.add(payload.eventId);
    if (processedFollowerEventIds.size > 3000) {
      const first = processedFollowerEventIds.values().next().value;
      if (first) processedFollowerEventIds.delete(first);
    }

    const state = get();
    const queuedAction: QueuedGiftAction = {
      queueId: `q-follow-${payload.eventId}-${Date.now()}`,
      eventId: payload.eventId,
      ruleId: 'social-follow-villain',
      senderUniqueId: payload.uniqueId || payload.nickname || 'seguidor',
      senderNickname: payload.nickname || payload.uniqueId || 'Novo seguidor',
      senderAvatarUrl: payload.avatarUrl ?? null,
      giftName: 'Novo Seguidor',
      giftImageUrl: null,
      repeatCount: 1,
      diamondCount: 0,
      effectType: 'novo_seguidor',
      effectLabel: `Seguiu · ${formatStepDeltaLabel('negative', NEW_FOLLOWER_STEP_DELTA)}`,
      polarity: 'negative',
      stepDelta: NEW_FOLLOWER_STEP_DELTA,
      intensity: 1.0,
      durationSec: 0,
      stacks: 1,
      isActionGift: true,
      createdAt: payload.timestamp || Date.now(),
    };

    const nextQueue = enqueueOrCoalesceGiftAction(state.sim.giftQueue, queuedAction);
    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      giftQueue: nextQueue,
    };

    set({
      sim: nextSim,
      giftQueue: nextQueue,
    });

    return nextQueue[nextQueue.length - 1] ?? queuedAction;
  },

  ingestTikTokShareEvent: (payload: IncomingTikTokSharePayload) => {
    if (!payload || !payload.eventId) return null;
    if (processedShareEventIds.has(payload.eventId)) {
      return null;
    }
    processedShareEventIds.add(payload.eventId);
    if (processedShareEventIds.size > 3000) {
      const first = processedShareEventIds.values().next().value;
      if (first) processedShareEventIds.delete(first);
    }

    const state = get();
    const queuedAction: QueuedGiftAction = {
      queueId: `q-share-${payload.eventId}-${Date.now()}`,
      eventId: payload.eventId,
      ruleId: 'social-share-hero',
      senderUniqueId: payload.uniqueId || payload.nickname || 'espectador',
      senderNickname: payload.nickname || payload.uniqueId || 'Espectador',
      senderAvatarUrl: payload.avatarUrl ?? null,
      giftName: 'Compartilhou a live',
      giftImageUrl: null,
      repeatCount: 1,
      diamondCount: 0,
      effectType: 'compartilhar_live',
      effectLabel: `Compartilhou · ${formatStepDeltaLabel('positive', SHARE_LIVE_STEP_DELTA)}`,
      polarity: 'positive',
      stepDelta: SHARE_LIVE_STEP_DELTA,
      intensity: 1.0,
      durationSec: 0,
      stacks: 1,
      isActionGift: true,
      createdAt: payload.timestamp || Date.now(),
    };

    const nextQueue = enqueueOrCoalesceGiftAction(state.sim.giftQueue, queuedAction);
    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      giftQueue: nextQueue,
    };

    set({
      sim: nextSim,
      giftQueue: nextQueue,
    });

    return nextQueue[nextQueue.length - 1] ?? queuedAction;
  },

  ingestTikTokGiftEvent: (payload: IncomingTikTokGiftPayload) => {
    if (!payload || !payload.eventId) return null;
    if (processedGiftEventIds.has(payload.eventId)) {
      return null;
    }
    processedGiftEventIds.add(payload.eventId);
    if (processedGiftEventIds.size > 3000) {
      const first = processedGiftEventIds.values().next().value;
      if (first) processedGiftEventIds.delete(first);
    }

    const state = get();
    const rule = findMatchingGiftRule(payload, state.giftRules);
    const catalogMatch =
      (typeof payload.giftId === 'number' && payload.giftId > 0
        ? catalogGiftById.get(payload.giftId)
        : undefined) ??
      (payload.giftName
        ? catalogGiftByName.get(payload.giftName.trim().toLowerCase())
        : undefined);

    // 1. Resolve exact incremental combo delta (prefer server-verified delta when available for 100% parity)
    const fallbackUnit = rule
      ? Math.max(1, Math.round(rule.minDiamonds || 1))
      : catalogMatch
        ? Math.max(1, Math.round(catalogMatch.diamond_count || 1))
        : 1;
    let deltaCount: number;
    let deltaDiamonds: number;

    if (
      typeof payload.serverDeltaCount === 'number' &&
      Number.isFinite(payload.serverDeltaCount)
    ) {
      deltaCount = Math.max(0, Math.floor(payload.serverDeltaCount));
      const explicitServerDiamonds =
        typeof payload.serverDeltaDiamonds === 'number' &&
        Number.isFinite(payload.serverDeltaDiamonds)
          ? Math.max(0, Math.round(payload.serverDeltaDiamonds))
          : 0;
      const unitValue =
        typeof payload.unitDiamonds === 'number' && payload.unitDiamonds > 0
          ? Math.round(payload.unitDiamonds)
          : fallbackUnit;
      deltaDiamonds =
        explicitServerDiamonds > 0 ? explicitServerDiamonds : unitValue * deltaCount;
    } else {
      const comboDelta = resolveGiftComboDelta(giftComboTracker, payload, fallbackUnit);
      giftComboTracker = comboDelta.nextTracker;
      deltaCount = comboDelta.deltaCount;
      deltaDiamonds = comboDelta.deltaDiamonds;
    }

    if (deltaCount <= 0) {
      return null;
    }

    const effectiveDeltaValue = Math.max(0, deltaDiamonds);
    const resolvedGiftName =
      payload.giftName || rule?.selectedGiftName || catalogMatch?.name || 'Presente';
    const resolvedGiftImage =
      payload.giftImageUrl ?? rule?.selectedGiftImageUrl ?? catalogMatch?.imageUrl ?? null;

    // 2. If this gift is NOT one of the configured Hero/Villain action gifts:
    //    Show it in the live gift banner & record it for ranking, WITHOUT moving the character!
    if (!rule) {
      const displayNotification: QueuedGiftAction = {
        queueId: `q-live-${payload.eventId}-${Date.now()}`,
        eventId: payload.eventId,
        senderUniqueId: payload.senderUniqueId || 'espectador',
        senderNickname: payload.senderNickname || payload.senderUniqueId || 'Espectador',
        senderAvatarUrl: payload.senderAvatarUrl ?? null,
        giftName: resolvedGiftName,
        giftImageUrl: resolvedGiftImage,
        repeatCount: deltaCount,
        diamondCount: effectiveDeltaValue,
        effectType: 'presente_live',
        effectLabel: `Enviou ${resolvedGiftName}`,
        polarity: 'neutral',
        stepDelta: 0,
        intensity: 1.0,
        durationSec: 0,
        stacks: 1,
        isActionGift: false,
        createdAt: payload.timestamp || Date.now(),
      };
      const nextSim: SpiralTowerSimulationState = {
        ...state.sim,
        lastBannerGift: displayNotification,
      };
      const nextRecent = [displayNotification, ...state.recentProcessedGifts].slice(0, 12);
      set({
        sim: nextSim,
        lastBannerGift: displayNotification,
        recentProcessedGifts: nextRecent,
      });
      return displayNotification;
    }

    // 3. Accumulate toward rule.requiredQuantity so partial combo packets carry over cleanly
    const acc = accumulateGiftRuleTrigger(ruleGiftProgress, rule, deltaCount);
    ruleGiftProgress = acc.nextProgressByRule;

    // Partial combo progress (waiting for remaining units to meet requiredQuantity):
    // Still show the gift notification immediately & credit real gift value to the round Power Bar, without moving the character yet!
    if (acc.triggers <= 0) {
      const partialBanner: QueuedGiftAction = {
        queueId: `q-part-${payload.eventId}-${Date.now()}`,
        eventId: payload.eventId,
        ruleId: rule.id,
        senderUniqueId: payload.senderUniqueId || 'espectador',
        senderNickname: payload.senderNickname || payload.senderUniqueId || 'Espectador',
        senderAvatarUrl: payload.senderAvatarUrl ?? null,
        giftName: resolvedGiftName,
        giftImageUrl: resolvedGiftImage,
        repeatCount: deltaCount,
        diamondCount: effectiveDeltaValue,
        effectType: 'presente_live',
        effectLabel: `Enviou ${resolvedGiftName} (${acc.remainder}/${rule.requiredQuantity})`,
        polarity: 'neutral',
        stepDelta: 0,
        intensity: 1.0,
        durationSec: 0,
        stacks: 1,
        isActionGift: false,
        createdAt: payload.timestamp || Date.now(),
      };
      const nextRoundHero =
        rule.polarity === 'positive'
          ? state.sim.roundHeroPower + effectiveDeltaValue
          : state.sim.roundHeroPower;
      const nextRoundVillain =
        rule.polarity === 'negative'
          ? state.sim.roundVillainPower + effectiveDeltaValue
          : state.sim.roundVillainPower;
      const nextSim: SpiralTowerSimulationState = {
        ...state.sim,
        roundHeroPower: nextRoundHero,
        roundVillainPower: nextRoundVillain,
        lastBannerGift: partialBanner,
      };
      const nextRecent = [partialBanner, ...state.recentProcessedGifts].slice(0, 12);
      set({
        sim: nextSim,
        roundHeroPower: nextRoundHero,
        roundVillainPower: nextRoundVillain,
        lastBannerGift: partialBanner,
        recentProcessedGifts: nextRecent,
      });
      return partialBanner;
    }

    const totalStepDelta = Math.max(1, Math.round((rule.stepDelta || 1) * acc.triggers));
    const displayUnits =
      rule.requiredQuantity > 1
        ? acc.triggers * rule.requiredQuantity
        : deltaCount;
    const queuedAction: QueuedGiftAction = {
      queueId: `q-${payload.eventId}-${Date.now()}`,
      eventId: payload.eventId,
      ruleId: rule.id,
      senderUniqueId: payload.senderUniqueId || 'espectador',
      senderNickname: payload.senderNickname || payload.senderUniqueId || 'Espectador',
      senderAvatarUrl: payload.senderAvatarUrl ?? null,
      giftName: resolvedGiftName,
      giftImageUrl: resolvedGiftImage,
      repeatCount: displayUnits,
      diamondCount: effectiveDeltaValue,
      effectType: rule.effectType,
      effectLabel: formatStepDeltaLabel(rule.polarity, totalStepDelta),
      polarity: rule.polarity,
      stepDelta: rule.stepDelta,
      intensity: 1.0,
      durationSec: 0,
      stacks: acc.triggers,
      isActionGift: true,
      createdAt: payload.timestamp || Date.now(),
    };

    const nextQueue = enqueueOrCoalesceGiftAction(state.sim.giftQueue, queuedAction);
    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      giftQueue: nextQueue,
    };

    set({
      sim: nextSim,
      giftQueue: nextQueue,
    });

    return nextQueue[nextQueue.length - 1] ?? queuedAction;
  },

  restartMatch: () => {
    const state = get();
    ruleGiftProgress = {};
    const restartedSim = restartSpiralTowerMatch(state.sim, state.steps);
    towerAudio.playMatchStart();
    set({
      sim: restartedSim,
      matchState: restartedSim.matchState,
      character: restartedSim.character,
      manualInput: restartedSim.manualInput,
      visitedSteps: restartedSim.visitedSteps,
      currentStep: restartedSim.character.currentStep,
      progressPct: Number(((restartedSim.character.currentStep / state.steps.length) * 100).toFixed(1)),
      climbSpeedStepsPerSec: restartedSim.character.climbSpeedStepsPerSec,
      victories: restartedSim.victories,
      roundNumber: restartedSim.roundNumber,
      roundHeroPower: restartedSim.roundHeroPower,
      roundVillainPower: restartedSim.roundVillainPower,
      heroRoundWins: restartedSim.heroRoundWins,
      villainRoundWins: restartedSim.villainRoundWins,
      lastRoundWinner: restartedSim.lastRoundWinner,
      countdownDisplaySec: restartedSim.countdownDisplaySec,
      countdownRemainingMs: restartedSim.countdownRemainingMs,
      followerShield: restartedSim.followerShield,
      lastBlockedVillain: restartedSim.lastBlockedVillain,
      activeEffects: restartedSim.activeEffects,
      giftQueue: restartedSim.giftQueue,
      isPaused: false,
      cameraMode: 'follow',
    });
  },

  finishCurrentRound: (forcedWinner?: 'hero' | 'villain') => {
    const state = get();
    ruleGiftProgress = {};
    const resolvedSim = resolveSpiralTowerRound(state.sim, state.steps, forcedWinner);
    savePersistedScoreboard(resolvedSim.heroRoundWins, resolvedSim.villainRoundWins);
    towerAudio.playRoundFinish(resolvedSim.lastRoundWinner);
    set({
      sim: resolvedSim,
      matchState: resolvedSim.matchState,
      character: resolvedSim.character,
      manualInput: resolvedSim.manualInput,
      visitedSteps: resolvedSim.visitedSteps,
      currentStep: resolvedSim.character.currentStep,
      progressPct: Number(((resolvedSim.character.currentStep / state.steps.length) * 100).toFixed(1)),
      climbSpeedStepsPerSec: resolvedSim.character.climbSpeedStepsPerSec,
      victories: resolvedSim.victories,
      roundNumber: resolvedSim.roundNumber,
      roundHeroPower: resolvedSim.roundHeroPower,
      roundVillainPower: resolvedSim.roundVillainPower,
      heroRoundWins: resolvedSim.heroRoundWins,
      villainRoundWins: resolvedSim.villainRoundWins,
      lastRoundWinner: resolvedSim.lastRoundWinner,
      countdownDisplaySec: resolvedSim.countdownDisplaySec,
      countdownRemainingMs: resolvedSim.countdownRemainingMs,
      followerShield: resolvedSim.followerShield,
      lastBlockedVillain: resolvedSim.lastBlockedVillain,
      activeEffects: resolvedSim.activeEffects,
      giftQueue: resolvedSim.giftQueue,
      isPaused: false,
    });
  },

  resetRoundScoreboard: () => {
    const state = get();
    ruleGiftProgress = {};
    const clearedSim = resetSpiralTowerScoreboard(state.sim);
    savePersistedScoreboard(0, 0);
    set({
      sim: clearedSim,
      roundNumber: clearedSim.roundNumber,
      roundHeroPower: clearedSim.roundHeroPower,
      roundVillainPower: clearedSim.roundVillainPower,
      heroRoundWins: 0,
      villainRoundWins: 0,
      lastRoundWinner: null,
    });
  },

  setPaused: (paused: boolean) => {
    set({ isPaused: paused });
  },

  setCameraMode: (mode: 'follow' | 'overview' | 'summit') => {
    set({ cameraMode: mode });
  },

  setScreenAspect: (aspect: TowerScreenAspect) => {
    set({ screenAspect: aspect });
  },

  setControlDevice: (device: TowerControlDevice) => {
    set({ controlDevice: device });
  },

  // Zero-re-render imperative input updates: read directly by the 60fps 3D tick loop without triggering React renders
  setManualMoveVector: (moveX: number, moveZ: number) => {
    const state = get();
    const clampedX = Math.max(-1, Math.min(1, Number(moveX) || 0));
    const clampedZ = Math.max(-1, Math.min(1, Number(moveZ) || 0));
    state.sim.manualInput.moveX = clampedX;
    state.sim.manualInput.moveZ = clampedZ;
    state.manualInput.moveX = clampedX;
    state.manualInput.moveZ = clampedZ;
  },

  triggerManualJump: () => {
    const state = get();
    state.sim.manualInput.jumpPressed = true;
    state.manualInput.jumpPressed = true;
  },

  addCameraLookDelta: (yawDeltaRad: number, pitchDeltaRad: number) => {
    const state = get();
    const cur = state.sim.manualInput;
    const nextYaw = cur.cameraYawOffset + yawDeltaRad;
    const nextPitch = Math.max(-0.55, Math.min(0.75, cur.cameraPitchOffset + pitchDeltaRad));
    cur.cameraYawOffset = nextYaw;
    cur.cameraPitchOffset = nextPitch;
    state.manualInput.cameraYawOffset = nextYaw;
    state.manualInput.cameraPitchOffset = nextPitch;
  },

  resetCameraLook: () => {
    const state = get();
    state.sim.manualInput.cameraYawOffset = DEFAULT_MANUAL_CONTROL_INPUT.cameraYawOffset;
    state.sim.manualInput.cameraPitchOffset = DEFAULT_MANUAL_CONTROL_INPUT.cameraPitchOffset;
    state.sim.manualInput.cameraZoom = DEFAULT_MANUAL_CONTROL_INPUT.cameraZoom;
    state.manualInput.cameraYawOffset = DEFAULT_MANUAL_CONTROL_INPUT.cameraYawOffset;
    state.manualInput.cameraPitchOffset = DEFAULT_MANUAL_CONTROL_INPUT.cameraPitchOffset;
    state.manualInput.cameraZoom = DEFAULT_MANUAL_CONTROL_INPUT.cameraZoom;
  },

  updateGiftRule: (ruleId: string, patch: Partial<GiftEffectRule>) => {
    const state = get();
    const targetRule = state.giftRules.find((r) => r.id === ruleId);
    if (!targetRule) return;

    const nextRules = state.giftRules.map((rule) => {
      if (rule.id !== ruleId) return rule;
      const nextStepDelta = Math.max(
        1,
        Math.min(
          DEFAULT_SPIRAL_TOWER_CONFIG.totalSteps,
          Math.round(Number(patch.stepDelta ?? rule.stepDelta) || rule.stepDelta),
        ),
      );
      const nextRequiredQty = Math.max(
        1,
        Math.min(
          999,
          Math.round(Number(patch.requiredQuantity ?? rule.requiredQuantity) || rule.requiredQuantity),
        ),
      );
      return {
        ...rule,
        ...patch,
        polarity: rule.polarity,
        enabled: true, // Fixed 6 per side — cannot be disabled
        stepDelta: nextStepDelta,
        stepDeltaLabel: formatStepDeltaLabel(rule.polarity, nextStepDelta),
        requiredQuantity: nextRequiredQty,
        minDiamonds: Math.max(1, Math.round(Number(patch.minDiamonds ?? rule.minDiamonds) || 1)),
        intensity: 1.0,
        durationSec: 0,
      };
    });
    savePersistedGiftRules(nextRules);
    set({ giftRules: nextRules });
  },

  assignCatalogGiftToRule: (ruleId: string, gift: CatalogGiftReference) => {
    const state = get();
    const targetRule = state.giftRules.find((r) => r.id === ruleId);
    if (!targetRule) return;

    const nextRules = state.giftRules.map((rule) => {
      if (rule.id === ruleId) {
        return {
          ...rule,
          selectedGiftId: gift.id,
          selectedGiftName: gift.name,
          selectedGiftImageUrl: gift.imageUrl,
          giftNameMatcher: gift.name,
          minDiamonds: Math.max(1, Math.round(gift.diamond_count || 1)),
          enabled: true,
        };
      }
      // If another slot previously held this exact catalog gift, swap it with the replaced gift so two slots never collide
      if (rule.selectedGiftId === gift.id) {
        return {
          ...rule,
          selectedGiftId: targetRule.selectedGiftId ?? null,
          selectedGiftName: targetRule.selectedGiftName ?? null,
          selectedGiftImageUrl: targetRule.selectedGiftImageUrl ?? null,
          giftNameMatcher: targetRule.selectedGiftName || rule.giftNameMatcher,
          minDiamonds: targetRule.minDiamonds,
          enabled: true,
        };
      }
      return rule;
    });
    savePersistedGiftRules(nextRules);
    set({ giftRules: nextRules });
  },

  hydrateGiftRuleIconsFromCatalog: (catalog: CatalogGiftReference[]) => {
    const state = get();
    if (!catalog || catalog.length === 0) return;
    for (const g of catalog) {
      if (typeof g.id === 'number' && g.id > 0) {
        catalogGiftById.set(g.id, g);
      }
      if (g.name) {
        catalogGiftByName.set(g.name.trim().toLowerCase(), g);
      }
    }
    const hydrated = hydrateDefaultRuleIconsFromCatalog(state.giftRules, catalog);
    const changed = hydrated.some(
      (r, idx) =>
        r.selectedGiftImageUrl !== state.giftRules[idx]?.selectedGiftImageUrl ||
        r.selectedGiftId !== state.giftRules[idx]?.selectedGiftId,
    );
    if (changed) {
      savePersistedGiftRules(hydrated);
      set({ giftRules: hydrated });
    }
  },

  resetGiftRulesToDefault: () => {
    savePersistedGiftRules(DEFAULT_GIFT_EFFECT_RULES);
    set({ giftRules: DEFAULT_GIFT_EFFECT_RULES });
  },

  updateTowerConfig: (patch: Partial<SpiralTowerConfig>) => {
    const state = get();
    const nextConfig: SpiralTowerConfig = {
      ...state.sim.config,
      ...patch,
      totalSteps: DEFAULT_SPIRAL_TOWER_CONFIG.totalSteps,
    };
    const nextSteps = generateSpiralTowerSteps(nextConfig);
    const nextValidation = validateSpiralTowerSteps(nextSteps, nextConfig);
    const nextSim = createInitialSimulationState(nextSteps, nextConfig, state.victories);
    set({
      steps: nextSteps,
      validation: nextValidation,
      sim: nextSim,
      matchState: nextSim.matchState,
      character: nextSim.character,
      manualInput: nextSim.manualInput,
      currentStep: nextSim.character.currentStep,
      totalSteps: nextSteps.length,
      progressPct: Number(((nextSim.character.currentStep / nextSteps.length) * 100).toFixed(1)),
      climbSpeedStepsPerSec: nextSim.character.climbSpeedStepsPerSec,
      countdownDisplaySec: nextSim.countdownDisplaySec,
      countdownRemainingMs: nextSim.countdownRemainingMs,
    });
  },

  hydrateVictories: (count: number) => {
    const safe = Math.max(0, Math.floor(count));
    const state = get();
    const merged = Math.max(state.victories, safe);
    savePersistedVictories(merged);
    set({
      victories: merged,
      sim: {
        ...state.sim,
        victories: merged,
      },
    });
  },

  setCharacterStepDirect: (stepNumber: number) => {
    const state = get();
    const clamped = Math.max(1, Math.min(state.steps.length, Math.floor(stepNumber)));
    const targetStep = state.steps[clamped - 1];
    if (!targetStep) return;

    const isTop = clamped === state.steps.length;
    const nextChar: CharacterPhysicsState = {
      ...state.sim.character,
      currentStep: clamped,
      targetStep: clamped,
      fallRecoveryStep: clamped,
      x: targetStep.x,
      y: targetStep.y,
      z: targetStep.z,
      vx: 0,
      vy: 0,
      vz: 0,
      rotationY: getSpiralForwardYaw(state.steps, clamped),
      jumpLaunchYaw: getSpiralForwardYaw(state.steps, clamped),
      isSomersaultJump: false,
      somersaultDir: 1,
      phaseOnStep: 0,
      lateralDriftOffset: 0,
      grounded: true,
      animState: isTop ? 'land' : 'idle',
      climbSpeedStepsPerSec: 0,
    };
    const nextMatchState: SpiralTowerMatchState = isTop ? 'NO_TOPO' : 'SUBINDO';
    const prunedVisited =
      clamped < state.sim.character.currentStep
        ? state.sim.visitedSteps.filter((s) => s <= clamped)
        : state.sim.visitedSteps;
    const nextVisited = prunedVisited.includes(clamped)
      ? prunedVisited
      : [...prunedVisited, clamped];
    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      matchState: nextMatchState,
      character: nextChar,
      visitedSteps: nextVisited,
      countdownRemainingMs: state.sim.config.summitCountdownSec * 1000,
      countdownDisplaySec: state.sim.config.summitCountdownSec,
    };

    set({
      sim: nextSim,
      matchState: nextMatchState,
      character: nextChar,
      currentStep: clamped,
      visitedSteps: nextVisited,
      progressPct: Number(((clamped / state.steps.length) * 100).toFixed(1)),
      countdownDisplaySec: nextSim.countdownDisplaySec,
      countdownRemainingMs: nextSim.countdownRemainingMs,
    });
  },
}));

if (typeof window !== 'undefined') {
  (window as unknown as { __SPIRAL_TOWER_STORE__?: typeof useSpiralTowerStore }).__SPIRAL_TOWER_STORE__ =
    useSpiralTowerStore;
}

