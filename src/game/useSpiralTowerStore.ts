import { create } from 'zustand';
import {
  DEFAULT_GIFT_EFFECT_RULES,
  DEFAULT_MANUAL_CONTROL_INPUT,
  DEFAULT_SPIRAL_TOWER_CONFIG,
  NEW_FOLLOWER_STEP_DELTA,
  SHARE_SPEED_THRESHOLD,
  SHARE_STEP_DELTA,
  LIKE_SPEED_THRESHOLD,
  LIKE_STEP_DELTA,
  accumulateGiftRuleTrigger,
  accumulateProfileRuleTrigger,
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
  type SpeedModifierState,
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
import { evaluateHighestLoveComboRecord } from '../utils/tiktokHelpers';
import { getDefaultGiftConfigsForGame } from '../utils/globalGiftConfig';
import type { HighestLoveComboRecord } from '../types/tiktok';

export function buildSpiralTowerDefaultGiftRules(): GiftEffectRule[] {
  const adminConfigs = getDefaultGiftConfigsForGame('spiral-tower');
  let posIdx = 0;
  let negIdx = 0;
  return DEFAULT_GIFT_EFFECT_RULES.map((baseRule) => {
    const isPositive = baseRule.polarity === 'positive';
    const categoryIndex = (isPositive ? posIdx++ : negIdx++) + 1;
    const team = isPositive ? 'builders' : 'destroyers';
    const match = adminConfigs.find(
      (c) => c.team === team && (c.categoryIndex ?? 0) === categoryIndex,
    );
    if (!match) return { ...baseRule };
    const secondaryName = baseRule.secondaryGiftName;
    return {
      ...baseRule,
      selectedGiftId: match.giftId,
      selectedGiftName: match.name,
      selectedGiftImageUrl: match.imageUrl,
      minDiamonds: Math.max(1, Math.round(match.minDiamonds || baseRule.minDiamonds)),
      requiredQuantity: Math.max(1, Math.round(match.requiredQuantity || 1)),
      giftNameMatcher: secondaryName ? `${match.name}, ${secondaryName}` : match.name,
    };
  });
}

function persistTowerPatchToSupabase(patch: Record<string, unknown>): void {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return;
  void fetch('/api/account/settings', {
    method: 'PUT',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify(patch),
  }).catch(() => {});
}

function loadPersistedAutoPlay(): boolean {
  return false;
}

function savePersistedAutoPlay(enabled: boolean): void {
  persistTowerPatchToSupabase({ towerAutoPlay: Boolean(enabled) });
}

function loadPersistedGiftRules(): GiftEffectRule[] {
  return buildSpiralTowerDefaultGiftRules();
}

function savePersistedGiftRules(rules: GiftEffectRule[]): void {
  persistTowerPatchToSupabase({
    towerGiftRules: rules.map((r) => ({
      id: r.id,
      stepDelta: r.stepDelta,
      giftNameMatcher: r.giftNameMatcher,
      selectedGiftId: r.selectedGiftId ?? null,
      selectedGiftName: r.selectedGiftName ?? null,
      selectedGiftImageUrl: r.selectedGiftImageUrl ?? null,
      secondaryGiftId: r.secondaryGiftId ?? null,
      secondaryGiftName: r.secondaryGiftName ?? null,
      secondaryGiftImageUrl: r.secondaryGiftImageUrl ?? null,
      minDiamonds: r.minDiamonds,
      requiredQuantity: r.requiredQuantity,
    })),
  });
}

const INITIAL_STEPS = generateSpiralTowerSteps(DEFAULT_SPIRAL_TOWER_CONFIG);
const INITIAL_VALIDATION = validateSpiralTowerSteps(INITIAL_STEPS, DEFAULT_SPIRAL_TOWER_CONFIG);
const INITIAL_AUTOPLAY = loadPersistedAutoPlay();
const INITIAL_SIM: SpiralTowerSimulationState = {
  ...createInitialSimulationState(INITIAL_STEPS, DEFAULT_SPIRAL_TOWER_CONFIG, 0),
  autoPlayEnabled: INITIAL_AUTOPLAY,
};

const processedGiftEventIds = new Set<string>();
const processedFollowerEventIds = new Set<string>();
const processedShareEventIds = new Set<string>();
const processedLikeEventIds = new Set<string>();
const processedMemberEventIds = new Set<string>();
let giftComboTracker: GiftComboTrackerState = {};
let ruleGiftProgress: Record<string, number> = {};
let shareProgressByProfile: Record<string, number> = {};
let likeProgressByProfile: Record<string, number> = {};
const catalogGiftById = new Map<number, CatalogGiftReference>();
const catalogGiftByName = new Map<string, CatalogGiftReference>();

export interface IncomingTikTokMemberPayload {
  eventId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl?: string | null;
  timestamp: number;
}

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
  count?: number;
  timestamp: number;
}

export interface IncomingTikTokLikePayload {
  eventId: string;
  uniqueId: string;
  nickname: string;
  avatarUrl?: string | null;
  likeCount: number;
  timestamp: number;
}

export type LiveInteractionCategory = 'follower' | 'like' | 'gift' | 'share' | 'member';

export interface LiveInteractionSlotEntry {
  item: QueuedGiftAction;
  receivedAtMs: number;
}

export type LiveInteractionSlotsMap = Record<
  LiveInteractionCategory,
  LiveInteractionSlotEntry | null
>;

const INITIAL_LIVE_INTERACTION_SLOTS: LiveInteractionSlotsMap = {
  follower: null,
  like: null,
  gift: null,
  share: null,
  member: null,
};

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
  autoPlayEnabled: boolean;
  victoryCelebrationDisplaySec: number;
  victoryCelebrationRemainingMs: number;
  followerShield: FollowerShieldState;
  speedModifier: SpeedModifierState;
  maxLoveCombo: HighestLoveComboRecord | null;
  lastBlockedVillain: BlockedVillainNotice | null;
  activeEffects: ActiveGiftEffect[];
  giftQueue: QueuedGiftAction[];
  lastBannerGift: QueuedGiftAction | null;
  recentProcessedGifts: QueuedGiftAction[];
  liveInteractionSlots: LiveInteractionSlotsMap;
  giftRules: GiftEffectRule[];
  isPaused: boolean;
  liveGateBlocked: boolean;
  captureMirrored: boolean;
  cameraMode: 'follow' | 'overview' | 'summit';
  screenAspect: TowerScreenAspect;
  controlDevice: TowerControlDevice;

  tickSimulation: (dtSec: number) => void;
  tickSimulationFrame: (totalDtSec: number) => void;
  ingestTikTokGiftEvent: (payload: IncomingTikTokGiftPayload) => QueuedGiftAction | null;
  ingestTikTokMemberEvent: (payload: IncomingTikTokMemberPayload) => QueuedGiftAction | null;
  ingestTikTokFollowerEvent: (payload: IncomingTikTokFollowerPayload) => QueuedGiftAction | null;
  ingestTikTokShareEvent: (payload: IncomingTikTokSharePayload) => QueuedGiftAction | null;
  ingestTikTokLikeEvent: (payload: IncomingTikTokLikePayload) => QueuedGiftAction | null;
  restartMatch: () => void;
  finishCurrentRound: (forcedWinner?: 'hero' | 'villain') => void;
  resetRoundScoreboard: () => void;
  setPaused: (paused: boolean) => void;
  setLiveGateBlocked: (blocked: boolean) => void;
  setAutoPlayEnabled: (enabled: boolean) => void;
  setCameraMode: (mode: 'follow' | 'overview' | 'summit') => void;
  setScreenAspect: (aspect: TowerScreenAspect) => void;
  setControlDevice: (device: TowerControlDevice) => void;
  setManualMoveVector: (moveX: number, moveZ: number) => void;
  triggerManualJump: () => void;
  addCameraLookDelta: (yawDeltaRad: number, pitchDeltaRad: number) => void;
  resetCameraLook: () => void;
  updateGiftRule: (ruleId: string, patch: Partial<GiftEffectRule>) => void;
  assignCatalogGiftToRule: (
    ruleId: string,
    gift: CatalogGiftReference,
    slotIndex?: 1 | 2,
  ) => void;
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
  autoPlayEnabled: INITIAL_SIM.autoPlayEnabled,
  victoryCelebrationDisplaySec: INITIAL_SIM.victoryCelebrationDisplaySec,
  victoryCelebrationRemainingMs: INITIAL_SIM.victoryCelebrationRemainingMs,
  followerShield: INITIAL_SIM.followerShield,
  speedModifier: INITIAL_SIM.speedModifier,
  maxLoveCombo: null,
  lastBlockedVillain: INITIAL_SIM.lastBlockedVillain,
  activeEffects: INITIAL_SIM.activeEffects,
  giftQueue: INITIAL_SIM.giftQueue,
  lastBannerGift: INITIAL_SIM.lastBannerGift,
  recentProcessedGifts: [],
  liveInteractionSlots: { ...INITIAL_LIVE_INTERACTION_SLOTS },
  giftRules: loadPersistedGiftRules(),
  isPaused: false,
  liveGateBlocked: false,
  captureMirrored: false,
  cameraMode: 'follow',
  screenAspect: '16:9',
  controlDevice: 'desktop',

  tickSimulation: (dtSec: number) => {
    get().tickSimulationFrame(dtSec);
  },

  tickSimulationFrame: (totalDtSec: number) => {
    const state = get();
    if (state.isPaused || state.liveGateBlocked || state.captureMirrored) return;

    let prevBannerId = state.sim.lastBannerGift?.queueId ?? null;
    let prevBlockedId = state.sim.lastBlockedVillain?.id ?? null;

    let nextSim = state.sim;
    let nextRecentGifts = state.recentProcessedGifts;
    let anyBannerChanged = false;
    let anyBlockedChanged = false;

    const clampedTotal = Math.max(0.001, Math.min(totalDtSec, 0.25));
    let remainingDt = clampedTotal;
    while (remainingDt > 0.0005) {
      const stepDt = Math.min(remainingDt, 0.025);
      nextSim = stepSpiralTowerSimulation(nextSim, state.steps, stepDt);
      remainingDt -= stepDt;

      if (nextSim.lastBannerGift && nextSim.lastBannerGift.queueId !== prevBannerId) {
        prevBannerId = nextSim.lastBannerGift.queueId;
        anyBannerChanged = true;
        if (!nextRecentGifts.some((g) => g.queueId === nextSim.lastBannerGift?.queueId)) {
          nextRecentGifts = [nextSim.lastBannerGift, ...nextRecentGifts].slice(0, 15);
        }
      }
      if (nextSim.lastBlockedVillain && nextSim.lastBlockedVillain.id !== prevBlockedId) {
        prevBlockedId = nextSim.lastBlockedVillain.id;
        anyBlockedChanged = true;
        towerAudio.playShieldBlock();
      }
    }

    // Always update the imperative physics pointers in-place for the 60fps Three.js loop
    state.sim = nextSim;
    state.character = nextSim.character;
    state.manualInput = nextSim.manualInput;
    state.visitedSteps = nextSim.visitedSteps;
    state.giftQueue = nextSim.giftQueue;
    state.countdownRemainingMs = nextSim.countdownRemainingMs;
    state.victoryCelebrationRemainingMs = nextSim.victoryCelebrationRemainingMs;

    const shieldChanged =
      nextSim.followerShield.active !== state.followerShield.active ||
      nextSim.followerShield.remainingSec !== state.followerShield.remainingSec ||
      nextSim.followerShield.protectorNickname !== state.followerShield.protectorNickname ||
      nextSim.followerShield.protectorAvatarUrl !== state.followerShield.protectorAvatarUrl;

    const speedModifierChanged =
      nextSim.speedModifier.active !== state.speedModifier.active ||
      nextSim.speedModifier.mode !== state.speedModifier.mode ||
      nextSim.speedModifier.remainingSec !== state.speedModifier.remainingSec ||
      nextSim.speedModifier.triggeredByNickname !== state.speedModifier.triggeredByNickname;

    const hudChanged =
      nextSim.matchState !== state.matchState ||
      nextSim.character.currentStep !== state.currentStep ||
      nextSim.victories !== state.victories ||
      nextSim.roundNumber !== state.roundNumber ||
      nextSim.roundHeroPower !== state.roundHeroPower ||
      nextSim.roundVillainPower !== state.roundVillainPower ||
      nextSim.heroRoundWins !== state.heroRoundWins ||
      nextSim.villainRoundWins !== state.villainRoundWins ||
      nextSim.countdownDisplaySec !== state.countdownDisplaySec ||
      nextSim.victoryCelebrationDisplaySec !== state.victoryCelebrationDisplaySec ||
      shieldChanged ||
      speedModifierChanged ||
      anyBlockedChanged ||
      anyBannerChanged;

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
        autoPlayEnabled: nextSim.autoPlayEnabled,
        victoryCelebrationDisplaySec: nextSim.victoryCelebrationDisplaySec,
        victoryCelebrationRemainingMs: nextSim.victoryCelebrationRemainingMs,
        followerShield: nextSim.followerShield,
        speedModifier: nextSim.speedModifier,
        lastBlockedVillain: nextSim.lastBlockedVillain,
        activeEffects: nextSim.activeEffects,
        giftQueue: nextSim.giftQueue,
        lastBannerGift: nextSim.lastBannerGift,
        recentProcessedGifts: nextRecentGifts,
      });
    }
  },

  ingestTikTokMemberEvent: (payload: IncomingTikTokMemberPayload) => {
    if (!payload || !payload.eventId) return null;
    if (processedMemberEventIds.has(payload.eventId)) {
      return null;
    }
    processedMemberEventIds.add(payload.eventId);
    if (processedMemberEventIds.size > 3000) {
      const first = processedMemberEventIds.values().next().value;
      if (first) processedMemberEventIds.delete(first);
    }

    const state = get();
    const profileKey = payload.uniqueId || payload.nickname || 'espectador';
    const nickname = payload.nickname || payload.uniqueId || 'Espectador';
    const bannerAction: QueuedGiftAction = {
      queueId: `q-member-${payload.eventId}-${Date.now()}`,
      eventId: payload.eventId,
      ruleId: 'social-member-join',
      senderUniqueId: profileKey,
      senderNickname: nickname,
      senderAvatarUrl: payload.avatarUrl ?? null,
      giftName: 'Entrou na Live',
      giftImageUrl: null,
      repeatCount: 1,
      diamondCount: 0,
      effectType: 'entrar_live',
      effectLabel: 'Entrou na live',
      polarity: 'neutral',
      stepDelta: 0,
      intensity: 1.0,
      durationSec: 0,
      stacks: 1,
      isActionGift: false,
      powerCredited: true,
      createdAt: payload.timestamp || Date.now(),
    };

    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      lastBannerGift: bannerAction,
    };

    const receivedAtMs = Date.now();
    set({
      sim: nextSim,
      lastBannerGift: bannerAction,
      recentProcessedGifts: [bannerAction, ...state.recentProcessedGifts].slice(0, 15),
      liveInteractionSlots: {
        ...state.liveInteractionSlots,
        member: { item: bannerAction, receivedAtMs },
      },
    });

    return bannerAction;
  },

  // Following the live does NOT push the character back platforms,
  // but immediately displays the new follower in the dedicated follower slot & live feed!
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
    const profileKey = payload.uniqueId || payload.nickname || 'seguidor';
    const nickname = payload.nickname || payload.uniqueId || 'Novo seguidor';
    const receivedAtMs = Date.now();
    const bannerAction: QueuedGiftAction = {
      queueId: `q-follow-${payload.eventId}-${receivedAtMs}`,
      eventId: payload.eventId,
      ruleId: 'social-new-follower',
      senderUniqueId: profileKey,
      senderNickname: nickname,
      senderAvatarUrl: payload.avatarUrl ?? null,
      giftName: 'Novo Seguidor',
      giftImageUrl: null,
      repeatCount: 1,
      diamondCount: 0,
      effectType: 'novo_seguidor',
      effectLabel: 'Novo seguidor',
      polarity: 'neutral',
      stepDelta: 0,
      intensity: 1.0,
      durationSec: 0,
      stacks: 1,
      isActionGift: false,
      powerCredited: true,
      createdAt: payload.timestamp || receivedAtMs,
    };

    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      lastBannerGift: bannerAction,
    };

    set({
      sim: nextSim,
      lastBannerGift: bannerAction,
      recentProcessedGifts: [bannerAction, ...state.recentProcessedGifts].slice(0, 15),
      liveInteractionSlots: {
        ...state.liveInteractionSlots,
        follower: { item: bannerAction, receivedAtMs },
      },
    });

    return null;
  },

  // Every 5 shares per profile advances the Hero +10 platforms and adds exact +totalStepsAdvance (+10 casas) to Hero power bar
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

    const profileKey = payload.uniqueId || payload.nickname || 'espectador';
    const deltaShares = Math.max(1, Math.floor(payload.count ?? 1));
    const acc = accumulateProfileRuleTrigger(
      shareProgressByProfile,
      profileKey,
      deltaShares,
      SHARE_SPEED_THRESHOLD,
    );
    shareProgressByProfile = acc.nextProgressByProfile;

    const state = get();
    const nickname = payload.nickname || payload.uniqueId || 'Espectador';
    const receivedAtMs = Date.now();

    if (acc.triggers <= 0) {
      const singleShareBanner: QueuedGiftAction = {
        queueId: `q-share-${payload.eventId}-${receivedAtMs}`,
        eventId: payload.eventId,
        ruleId: 'social-share-live',
        senderUniqueId: profileKey,
        senderNickname: nickname,
        senderAvatarUrl: payload.avatarUrl ?? null,
        giftName: 'Compartilhou a Live',
        giftImageUrl: null,
        repeatCount: deltaShares,
        diamondCount: deltaShares,
        effectType: 'compartilhar_live',
        effectLabel: `Compartilhou (${acc.remainder}/${SHARE_SPEED_THRESHOLD})`,
        polarity: 'positive',
        stepDelta: 0,
        intensity: 1.0,
        durationSec: 0,
        stacks: 1,
        isActionGift: false,
        powerCredited: true,
        createdAt: payload.timestamp || receivedAtMs,
      };

      const nextSim: SpiralTowerSimulationState = {
        ...state.sim,
        lastBannerGift: singleShareBanner,
      };

      set({
        sim: nextSim,
        lastBannerGift: singleShareBanner,
        recentProcessedGifts: [singleShareBanner, ...state.recentProcessedGifts].slice(0, 15),
        liveInteractionSlots: {
          ...state.liveInteractionSlots,
          share: { item: singleShareBanner, receivedAtMs },
        },
      });

      return null;
    }

    const totalStepsAdvance = SHARE_STEP_DELTA * acc.triggers;
    const triggeredSharesCount = SHARE_SPEED_THRESHOLD * acc.triggers;
    const nextRoundHeroPower = state.sim.roundHeroPower + totalStepsAdvance;
    const bannerAction: QueuedGiftAction = {
      queueId: `q-share-${payload.eventId}-${receivedAtMs}`,
      eventId: payload.eventId,
      ruleId: 'social-share-advance-steps',
      senderUniqueId: profileKey,
      senderNickname: nickname,
      senderAvatarUrl: payload.avatarUrl ?? null,
      giftName: `${triggeredSharesCount}× Compartilhar`,
      giftImageUrl: null,
      repeatCount: triggeredSharesCount,
      diamondCount: deltaShares,
      effectType: 'compartilhar_live',
      effectLabel: `Compartilhou ${triggeredSharesCount}× · ${formatStepDeltaLabel('positive', totalStepsAdvance)}`,
      polarity: 'positive',
      stepDelta: SHARE_STEP_DELTA,
      intensity: 1.0,
      durationSec: 0,
      stacks: acc.triggers,
      isActionGift: true,
      powerCredited: true,
      createdAt: payload.timestamp || receivedAtMs,
    };

    const nextQueue = enqueueOrCoalesceGiftAction(state.sim.giftQueue, bannerAction);
    const latestShareAction = nextQueue[nextQueue.length - 1] ?? bannerAction;
    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      roundHeroPower: nextRoundHeroPower,
      giftQueue: nextQueue,
      lastBannerGift: latestShareAction,
    };

    set({
      sim: nextSim,
      roundHeroPower: nextRoundHeroPower,
      giftQueue: nextQueue,
      lastBannerGift: latestShareAction,
      recentProcessedGifts: [
        latestShareAction,
        ...state.recentProcessedGifts.filter((g) => g.queueId !== latestShareAction.queueId),
      ].slice(0, 15),
      liveInteractionSlots: {
        ...state.liveInteractionSlots,
        share: { item: latestShareAction, receivedAtMs },
      },
    });

    return latestShareAction;
  },

  // Every 100 likes per profile pushes the character back -10 platforms and adds exact +totalStepsBack (+10 casas) to Villain power bar
  ingestTikTokLikeEvent: (payload: IncomingTikTokLikePayload) => {
    if (!payload || !payload.eventId) return null;
    const deltaLikes = Math.max(0, Math.floor(payload.likeCount || 0));
    if (deltaLikes <= 0) return null;
    if (processedLikeEventIds.has(payload.eventId)) {
      return null;
    }
    processedLikeEventIds.add(payload.eventId);
    if (processedLikeEventIds.size > 4000) {
      const first = processedLikeEventIds.values().next().value;
      if (first) processedLikeEventIds.delete(first);
    }

    const profileKey = payload.uniqueId || payload.nickname || 'espectador';
    const acc = accumulateProfileRuleTrigger(
      likeProgressByProfile,
      profileKey,
      deltaLikes,
      LIKE_SPEED_THRESHOLD,
    );
    likeProgressByProfile = acc.nextProgressByProfile;

    const state = get();
    const nickname = payload.nickname || payload.uniqueId || 'Espectador';
    const receivedAtMs = Date.now();

    if (acc.triggers <= 0) {
      const singleLikeBanner: QueuedGiftAction = {
        queueId: `q-like-${payload.eventId}-${receivedAtMs}`,
        eventId: payload.eventId,
        ruleId: 'social-like-live',
        senderUniqueId: profileKey,
        senderNickname: nickname,
        senderAvatarUrl: payload.avatarUrl ?? null,
        giftName: 'Curtiu a Live',
        giftImageUrl: null,
        repeatCount: deltaLikes,
        diamondCount: deltaLikes,
        effectType: 'curtir_live',
        effectLabel: `Curtiu (+${deltaLikes} · ${acc.remainder}/${LIKE_SPEED_THRESHOLD})`,
        polarity: 'negative',
        stepDelta: 0,
        intensity: 1.0,
        durationSec: 0,
        stacks: 1,
        isActionGift: false,
        powerCredited: true,
        createdAt: payload.timestamp || receivedAtMs,
      };

      const nextSim: SpiralTowerSimulationState = {
        ...state.sim,
        lastBannerGift: singleLikeBanner,
      };

      set({
        sim: nextSim,
        lastBannerGift: singleLikeBanner,
        recentProcessedGifts: [singleLikeBanner, ...state.recentProcessedGifts].slice(0, 15),
        liveInteractionSlots: {
          ...state.liveInteractionSlots,
          like: { item: singleLikeBanner, receivedAtMs },
        },
      });

      return null;
    }

    const totalStepsBack = LIKE_STEP_DELTA * acc.triggers;
    const triggeredLikesCount = LIKE_SPEED_THRESHOLD * acc.triggers;
    const nextRoundVillainPower = state.sim.roundVillainPower + totalStepsBack;
    const bannerAction: QueuedGiftAction = {
      queueId: `q-like-${payload.eventId}-${receivedAtMs}`,
      eventId: payload.eventId,
      ruleId: 'social-like-back-steps',
      senderUniqueId: profileKey,
      senderNickname: nickname,
      senderAvatarUrl: payload.avatarUrl ?? null,
      giftName: `${triggeredLikesCount}× Curtidas`,
      giftImageUrl: null,
      repeatCount: triggeredLikesCount,
      diamondCount: deltaLikes,
      effectType: 'curtir_live',
      effectLabel: `${triggeredLikesCount} curtidas · ${formatStepDeltaLabel('negative', totalStepsBack)}`,
      polarity: 'negative',
      stepDelta: LIKE_STEP_DELTA,
      intensity: 1.0,
      durationSec: 0,
      stacks: acc.triggers,
      isActionGift: true,
      powerCredited: true,
      createdAt: payload.timestamp || receivedAtMs,
    };

    const nextQueue = enqueueOrCoalesceGiftAction(state.sim.giftQueue, bannerAction);
    const latestLikeAction = nextQueue[nextQueue.length - 1] ?? bannerAction;
    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      roundVillainPower: nextRoundVillainPower,
      giftQueue: nextQueue,
      lastBannerGift: latestLikeAction,
    };

    set({
      sim: nextSim,
      roundVillainPower: nextRoundVillainPower,
      giftQueue: nextQueue,
      lastBannerGift: latestLikeAction,
      recentProcessedGifts: [
        latestLikeAction,
        ...state.recentProcessedGifts.filter((g) => g.queueId !== latestLikeAction.queueId),
      ].slice(0, 15),
      liveInteractionSlots: {
        ...state.liveInteractionSlots,
        like: { item: latestLikeAction, receivedAtMs },
      },
    });

    return latestLikeAction;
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
    let cumulativeComboCount: number;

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
      const safeRepeat = Math.max(1, Math.floor(Number(payload.repeatCount) || 1));
      const safeGroupCount = Math.max(1, Math.floor(Number(payload.groupCount) || 1));
      cumulativeComboCount = Math.max(deltaCount, safeRepeat * safeGroupCount);
    } else {
      const comboDelta = resolveGiftComboDelta(giftComboTracker, payload, fallbackUnit);
      giftComboTracker = comboDelta.nextTracker;
      deltaCount = comboDelta.deltaCount;
      deltaDiamonds = comboDelta.deltaDiamonds;
      cumulativeComboCount = comboDelta.cumulativeCount;
    }

    if (deltaCount <= 0) {
      return null;
    }

    const effectiveDeltaValue = Math.max(1, deltaDiamonds);
    const matchedSecondary =
      Boolean(rule) &&
      ((typeof payload.giftId === 'number' &&
        payload.giftId > 0 &&
        rule?.secondaryGiftId === payload.giftId) ||
        (Boolean(payload.giftName) &&
          Boolean(rule?.secondaryGiftName) &&
          payload.giftName.trim().toLowerCase() === rule!.secondaryGiftName!.trim().toLowerCase()));
    const resolvedGiftName =
      payload.giftName ||
      (matchedSecondary ? rule?.secondaryGiftName : rule?.selectedGiftName) ||
      catalogMatch?.name ||
      'Presente';
    const resolvedGiftImage =
      payload.giftImageUrl ??
      (matchedSecondary ? rule?.secondaryGiftImageUrl : rule?.selectedGiftImageUrl) ??
      catalogMatch?.imageUrl ??
      null;

    const giftReceivedAtMs = Date.now();
    const senderNickname = payload.senderNickname || payload.senderUniqueId || 'Espectador';

    // Track "Maior Combo" record strictly in real-time memory for the current match/live
    const { record: nextMaxLoveCombo } = evaluateHighestLoveComboRecord(state.maxLoveCombo, {
      user: {
        uniqueId: payload.senderUniqueId || senderNickname,
        nickname: senderNickname,
        avatarUrl: payload.senderAvatarUrl ?? undefined,
      },
      giftName: resolvedGiftName,
      giftImageUrl: resolvedGiftImage,
      comboCount: cumulativeComboCount,
      diamondCount: effectiveDeltaValue,
      timestamp: payload.timestamp || giftReceivedAtMs,
    });

    // 2. If this gift is NOT one of the configured Hero/Villain action gifts:
    //    Show it immediately in the dedicated gift slot without moving the character
    if (!rule) {
      const displayNotification: QueuedGiftAction = {
        queueId: `q-live-${payload.eventId}-${giftReceivedAtMs}`,
        eventId: payload.eventId,
        senderUniqueId: payload.senderUniqueId || 'espectador',
        senderNickname,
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
        powerCredited: true,
        createdAt: payload.timestamp || giftReceivedAtMs,
      };
      const nextSim: SpiralTowerSimulationState = {
        ...state.sim,
        lastBannerGift: displayNotification,
      };
      const nextRecent = [displayNotification, ...state.recentProcessedGifts].slice(0, 15);
      set({
        sim: nextSim,
        maxLoveCombo: nextMaxLoveCombo,
        lastBannerGift: displayNotification,
        recentProcessedGifts: nextRecent,
        liveInteractionSlots: {
          ...state.liveInteractionSlots,
          gift: { item: displayNotification, receivedAtMs: giftReceivedAtMs },
        },
      });
      return displayNotification;
    }

    // 3. Accumulate toward rule.requiredQuantity so partial combo packets carry over cleanly
    const acc = accumulateGiftRuleTrigger(ruleGiftProgress, rule, deltaCount);
    ruleGiftProgress = acc.nextProgressByRule;

    // Partial combo progress (waiting for remaining units to meet requiredQuantity):
    // Show notification immediately without adding step points or moving the character yet
    if (acc.triggers <= 0) {
      const partialBanner: QueuedGiftAction = {
        queueId: `q-part-${payload.eventId}-${giftReceivedAtMs}`,
        eventId: payload.eventId,
        ruleId: rule.id,
        senderUniqueId: payload.senderUniqueId || 'espectador',
        senderNickname,
        senderAvatarUrl: payload.senderAvatarUrl ?? null,
        giftName: resolvedGiftName,
        giftImageUrl: resolvedGiftImage,
        repeatCount: deltaCount,
        diamondCount: effectiveDeltaValue,
        effectType: 'presente_live',
        effectLabel: `${resolvedGiftName} (${acc.remainder}/${rule.requiredQuantity})`,
        polarity: 'neutral',
        stepDelta: 0,
        intensity: 1.0,
        durationSec: 0,
        stacks: 1,
        isActionGift: false,
        powerCredited: true,
        createdAt: payload.timestamp || giftReceivedAtMs,
      };
      const nextSim: SpiralTowerSimulationState = {
        ...state.sim,
        lastBannerGift: partialBanner,
      };
      const nextRecent = [partialBanner, ...state.recentProcessedGifts].slice(0, 15);
      set({
        sim: nextSim,
        maxLoveCombo: nextMaxLoveCombo,
        lastBannerGift: partialBanner,
        recentProcessedGifts: nextRecent,
        liveInteractionSlots: {
          ...state.liveInteractionSlots,
          gift: { item: partialBanner, receivedAtMs: giftReceivedAtMs },
        },
      });
      return partialBanner;
    }

    // Credit exact total steps (casas) to Hero or Villain power bar immediately in real time
    const totalStepDelta = Math.max(1, Math.round((rule.stepDelta || 1) * acc.triggers));
    const teamSide: 'hero' | 'villain' = rule.polarity === 'positive' ? 'hero' : 'villain';
    const nextRoundHero =
      teamSide === 'hero'
        ? state.sim.roundHeroPower + totalStepDelta
        : state.sim.roundHeroPower;
    const nextRoundVillain =
      teamSide === 'villain'
        ? state.sim.roundVillainPower + totalStepDelta
        : state.sim.roundVillainPower;

    const displayUnits =
      rule.requiredQuantity > 1
        ? acc.triggers * rule.requiredQuantity
        : deltaCount;
    const queuedAction: QueuedGiftAction = {
      queueId: `q-${payload.eventId}-${giftReceivedAtMs}`,
      eventId: payload.eventId,
      ruleId: rule.id,
      senderUniqueId: payload.senderUniqueId || 'espectador',
      senderNickname,
      senderAvatarUrl: payload.senderAvatarUrl ?? null,
      giftName: resolvedGiftName,
      giftImageUrl: resolvedGiftImage,
      repeatCount: displayUnits,
      diamondCount: effectiveDeltaValue,
      effectType: rule.effectType,
      effectLabel: `${resolvedGiftName} · ${formatStepDeltaLabel(rule.polarity, totalStepDelta)}`,
      polarity: rule.polarity,
      stepDelta: rule.stepDelta,
      intensity: 1.0,
      durationSec: 0,
      stacks: acc.triggers,
      isActionGift: true,
      powerCredited: true,
      createdAt: payload.timestamp || giftReceivedAtMs,
    };

    const nextQueue = enqueueOrCoalesceGiftAction(state.sim.giftQueue, queuedAction);
    const latestBannerAction = nextQueue[nextQueue.length - 1] ?? queuedAction;
    const nextRecent = [
      latestBannerAction,
      ...state.recentProcessedGifts.filter((g) => g.queueId !== latestBannerAction.queueId),
    ].slice(0, 15);

    const nextSim: SpiralTowerSimulationState = {
      ...state.sim,
      roundHeroPower: nextRoundHero,
      roundVillainPower: nextRoundVillain,
      giftQueue: nextQueue,
      lastBannerGift: latestBannerAction,
    };

    set({
      sim: nextSim,
      roundHeroPower: nextRoundHero,
      roundVillainPower: nextRoundVillain,
      maxLoveCombo: nextMaxLoveCombo,
      giftQueue: nextQueue,
      lastBannerGift: latestBannerAction,
      recentProcessedGifts: nextRecent,
      liveInteractionSlots: {
        ...state.liveInteractionSlots,
        gift: { item: latestBannerAction, receivedAtMs: giftReceivedAtMs },
      },
    });

    return latestBannerAction;
  },

  restartMatch: () => {
    const state = get();
    if (state.liveGateBlocked) return;
    state.sim.manualInput.moveX = 0;
    state.sim.manualInput.moveZ = 0;
    state.sim.manualInput.jumpPressed = false;
    state.manualInput.moveX = 0;
    state.manualInput.moveZ = 0;
    state.manualInput.jumpPressed = false;
    ruleGiftProgress = {};
    shareProgressByProfile = {};
    likeProgressByProfile = {};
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
      autoPlayEnabled: restartedSim.autoPlayEnabled,
      victoryCelebrationDisplaySec: restartedSim.victoryCelebrationDisplaySec,
      victoryCelebrationRemainingMs: restartedSim.victoryCelebrationRemainingMs,
      followerShield: restartedSim.followerShield,
      speedModifier: restartedSim.speedModifier,
      lastBlockedVillain: restartedSim.lastBlockedVillain,
      activeEffects: restartedSim.activeEffects,
      giftQueue: restartedSim.giftQueue,
      isPaused: false,
      cameraMode: 'follow',
    });
  },

  finishCurrentRound: (forcedWinner?: 'hero' | 'villain') => {
    const state = get();
    if (state.liveGateBlocked) return;
    ruleGiftProgress = {};
    shareProgressByProfile = {};
    likeProgressByProfile = {};
    const resolvedSim = resolveSpiralTowerRound(state.sim, state.steps, forcedWinner);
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
      autoPlayEnabled: resolvedSim.autoPlayEnabled,
      victoryCelebrationDisplaySec: resolvedSim.victoryCelebrationDisplaySec,
      victoryCelebrationRemainingMs: resolvedSim.victoryCelebrationRemainingMs,
      followerShield: resolvedSim.followerShield,
      speedModifier: resolvedSim.speedModifier,
      lastBlockedVillain: resolvedSim.lastBlockedVillain,
      activeEffects: resolvedSim.activeEffects,
      giftQueue: resolvedSim.giftQueue,
      isPaused: false,
    });
  },

  resetRoundScoreboard: () => {
    const state = get();
    if (state.liveGateBlocked) return;
    ruleGiftProgress = {};
    shareProgressByProfile = {};
    likeProgressByProfile = {};
    const clearedSim = resetSpiralTowerScoreboard(state.sim);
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
    const state = get();
    if (state.liveGateBlocked && !paused) {
      set({ isPaused: true });
      return;
    }
    set({ isPaused: paused });
  },

  setLiveGateBlocked: (blocked: boolean) => {
    const safeBlocked = Boolean(blocked);
    const state = get();
    if (safeBlocked) {
      state.sim.manualInput.moveX = 0;
      state.sim.manualInput.moveZ = 0;
      state.sim.manualInput.jumpPressed = false;
      state.manualInput.moveX = 0;
      state.manualInput.moveZ = 0;
      state.manualInput.jumpPressed = false;
    }
    if (state.liveGateBlocked === safeBlocked && state.isPaused === safeBlocked) return;
    set({
      liveGateBlocked: safeBlocked,
      isPaused: safeBlocked,
    });
  },

  setAutoPlayEnabled: (enabled: boolean) => {
    const state = get();
    const safeEnabled = Boolean(enabled);
    savePersistedAutoPlay(safeEnabled);
    state.sim.autoPlayEnabled = safeEnabled;
    if (!safeEnabled) {
      state.sim.manualInput.moveX = 0;
      state.sim.manualInput.moveZ = 0;
      state.manualInput.moveX = 0;
      state.manualInput.moveZ = 0;
    }
    set({
      autoPlayEnabled: safeEnabled,
      sim: {
        ...state.sim,
        autoPlayEnabled: safeEnabled,
      },
    });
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
    if (state.liveGateBlocked) return;
    const clampedX = Math.max(-1, Math.min(1, Number(moveX) || 0));
    const clampedZ = Math.max(-1, Math.min(1, Number(moveZ) || 0));
    state.sim.manualInput.moveX = clampedX;
    state.sim.manualInput.moveZ = clampedZ;
    state.manualInput.moveX = clampedX;
    state.manualInput.moveZ = clampedZ;
  },

  triggerManualJump: () => {
    const state = get();
    if (state.liveGateBlocked) return;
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

  assignCatalogGiftToRule: (
    ruleId: string,
    gift: CatalogGiftReference,
    slotIndex: 1 | 2 = 1,
  ) => {
    const state = get();
    const targetRule = state.giftRules.find((r) => r.id === ruleId);
    if (!targetRule) return;

    const nextRules = state.giftRules.map((rule) => {
      if (rule.id === ruleId) {
        if (slotIndex === 2) {
          const primaryName = rule.selectedGiftName || 'Presente';
          return {
            ...rule,
            secondaryGiftId: gift.id,
            secondaryGiftName: gift.name,
            secondaryGiftImageUrl: gift.imageUrl,
            giftNameMatcher: `${primaryName}, ${gift.name}`,
            enabled: true,
          };
        }
        const secondaryName = rule.secondaryGiftName;
        return {
          ...rule,
          selectedGiftId: gift.id,
          selectedGiftName: gift.name,
          selectedGiftImageUrl: gift.imageUrl,
          giftNameMatcher: secondaryName ? `${gift.name}, ${secondaryName}` : gift.name,
          minDiamonds: Math.max(1, Math.round(gift.diamond_count || 1)),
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
        r.selectedGiftId !== state.giftRules[idx]?.selectedGiftId ||
        r.secondaryGiftImageUrl !== state.giftRules[idx]?.secondaryGiftImageUrl ||
        r.secondaryGiftId !== state.giftRules[idx]?.secondaryGiftId,
    );
    if (changed) {
      savePersistedGiftRules(hydrated);
      set({ giftRules: hydrated });
    }
  },

  resetGiftRulesToDefault: () => {
    const defaults = buildSpiralTowerDefaultGiftRules();
    savePersistedGiftRules(defaults);
    set({ giftRules: defaults });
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
    set({
      victories: safe,
      sim: {
        ...state.sim,
        victories: safe,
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

