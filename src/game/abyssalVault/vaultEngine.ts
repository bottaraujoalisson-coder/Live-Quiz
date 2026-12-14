import {
  DEFAULT_VAULT_SETTINGS,
  VAULT_BIOME_PALETTES,
  VAULT_COMMENT_COOLDOWN_MS,
  VAULT_COPY,
  VAULT_DEMO_HANDLES,
  VAULT_DEPTH_SPECS,
  VAULT_GIFT_COOLDOWNS_MS,
  VAULT_MAX_LOGICAL_CREW,
  VAULT_TAUNT_LINES,
  resolveDiverRank,
} from './vaultConfig.ts';
import type {
  VaultBannerAlert,
  VaultCrewMember,
  VaultEscapePod,
  VaultGiftActionId,
  VaultGiftTier,
  VaultHazardOutcome,
  VaultIncomingUser,
  VaultLanguage,
  VaultPlayerProfile,
  VaultPodiumSummary,
  VaultRouteChoice,
  VaultSettings,
  VaultState,
} from './types.ts';

export type ParsedVaultCommand = 'join' | 'eject' | 'vote_left' | 'vote_right' | 'taunt' | null;

function stripAccents(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function parseVaultChatCommand(rawText: string): ParsedVaultCommand {
  if (typeof rawText !== 'string') return null;
  const clean = stripAccents(rawText).trim().toLowerCase().replace(/^[!/#]+/, '').trim();
  if (!clean) return null;

  const firstToken = (clean.split(/\s+/)[0] ?? '').replace(/[!?.,;:]+$/, '');

  if (
    firstToken === 'entrar' ||
    firstToken === 'entra' ||
    firstToken === 'join' ||
    firstToken === '1' ||
    clean === 'eu quero' ||
    firstToken === 'bora'
  ) {
    return 'join';
  }

  if (
    firstToken === 'sair' ||
    firstToken === 'sai' ||
    firstToken === 'ejetar' ||
    firstToken === 'eject' ||
    firstToken === 'exit' ||
    firstToken === 'pular' ||
    firstToken === '2'
  ) {
    return 'eject';
  }

  if (firstToken === 'esq' || firstToken === 'esquerda' || firstToken === 'left') {
    return 'vote_left';
  }

  if (firstToken === 'dir' || firstToken === 'direita' || firstToken === 'right') {
    return 'vote_right';
  }

  if (
    firstToken === 'descer' ||
    firstToken === 'ficar' ||
    firstToken === 'deep' ||
    firstToken === 'stay' ||
    firstToken === '3'
  ) {
    return 'taunt';
  }

  return null;
}

function hashUserId(userId: string): number {
  let h = 2166136261;
  for (let i = 0; i < userId.length; i += 1) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 360;
}

function makeId(prefix: string, now: number, salt: number): string {
  return `${prefix}_${now}_${Math.floor(salt * 100000)}`;
}

function pushBanner(
  banners: VaultBannerAlert[],
  banner: Omit<VaultBannerAlert, 'id' | 'createdAt' | 'expiresAt'>,
  now: number,
  durationMs = 2400,
): VaultBannerAlert[] {
  const active = banners.filter((b) => b.expiresAt > now).slice(-3);
  return [
    ...active,
    {
      ...banner,
      id: makeId('bnr', now, Math.random()),
      createdAt: now,
      expiresAt: now + durationMs,
    },
  ];
}

function ensureProfile(
  profiles: Record<string, VaultPlayerProfile>,
  user: VaultIncomingUser,
): VaultPlayerProfile {
  const existing = profiles[user.userId];
  if (existing) {
    return {
      ...existing,
      username: user.username || existing.username,
      nickname: user.nickname || existing.nickname,
      avatarUrl: user.avatarUrl !== undefined ? user.avatarUrl : existing.avatarUrl,
    };
  }
  return {
    userId: user.userId,
    username: user.username,
    nickname: user.nickname || user.username,
    avatarUrl: user.avatarUrl ?? null,
    totalSavedGold: 0,
    engineerPoints: 0,
    roundsPlayed: 0,
    goldenHelmetRoundsLeft: 0,
    rankId: 'grumete',
    colorSeed: hashUserId(user.userId || user.username),
  };
}

function chooseHazardOutcome(rng: () => number): VaultHazardOutcome {
  const roll = rng();
  if (roll < 0.14) return 'treasure_chest';
  if (roll < 0.42) return 'extreme';
  return 'low';
}

export function createInitialVaultState(
  settings: VaultSettings = DEFAULT_VAULT_SETTINGS,
  now = Date.now(),
  autostart = false,
): VaultState {
  const boardingMs = Math.max(5, settings.boardingDurationSec) * 1000;
  return {
    screenState: autostart ? 'playing' : 'title',
    roundNumber: 1,
    phase: 'boarding',
    phaseStartedAt: now,
    phaseEndsAt: now + boardingMs,
    pausedRemainingMs: null,
    depthLevel: 0,
    depthMeters: 0,
    biome: 'turquesa',
    hull: 100,
    lastHullDamage: 0,
    previousHull: 100,
    baseGold: 100,
    multiplier: 1.0,
    nextLevelRiskDeltaPct: 0,
    nextLevelRewardMult: 1.0,
    shieldActiveForNextDescent: false,
    leviathanActive: false,
    leviathanSender: null,
    oxygenBubbleActive: false,
    abyssalTensionActive: false,
    likesProgress: 0,
    likesGoal: Math.max(20, settings.likesGoal),
    likeContributors: [],
    bifurcation: {
      active: false,
      depthLevel: 0,
      leftVotes: 0,
      rightVotes: 0,
      votedUserIds: [],
      chosenRoute: null,
      leftLabel: VAULT_COPY[settings.language].routeLeftLabel,
      rightLabel: VAULT_COPY[settings.language].routeRightLabel,
    },
    sonar: {
      active: false,
      revealedOutcome: null,
      revealedByUsername: null,
      expiresAt: 0,
    },
    crew: [],
    nextBoardingQueue: [],
    escapePods: [],
    banners: [],
    podium: null,
    profiles: {},
    lastGiftAtByTier: { entry: 0, low: 0, medium: 0, high: 0 },
    lastCommentAtByUser: {},
    pendingNextOutcome: 'low',
    implodedAt: null,
    bestSessionExtraction: 0,
    totalExpeditionsCompleted: 0,
  };
}

export function seedDemoCrewIntoVault(
  state: VaultState,
  count = 14,
  now = Date.now(),
): VaultState {
  let next = state;
  const max = Math.min(count, VAULT_DEMO_HANDLES.length);
  for (let i = 0; i < max; i += 1) {
    const bot = VAULT_DEMO_HANDLES[i];
    next = boardCrewMember(
      next,
      {
        userId: `demo_${bot.username}`,
        username: bot.username,
        nickname: bot.nickname,
        avatarUrl: null,
      },
      now - (max - i) * 120,
    ).state;
  }
  return next;
}

export function startExpedition(
  state: VaultState,
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  const boardingMs = Math.max(5, settings.boardingDurationSec) * 1000;
  const freshProfiles = { ...state.profiles };

  let next: VaultState = {
    ...state,
    screenState: 'playing',
    phase: 'boarding',
    phaseStartedAt: now,
    phaseEndsAt: now + boardingMs,
    pausedRemainingMs: null,
    depthLevel: 0,
    depthMeters: 0,
    biome: 'turquesa',
    hull: 100,
    previousHull: 100,
    lastHullDamage: 0,
    baseGold: 100,
    multiplier: 1.0,
    nextLevelRiskDeltaPct: 0,
    nextLevelRewardMult: 1.0,
    shieldActiveForNextDescent: false,
    leviathanActive: false,
    leviathanSender: null,
    oxygenBubbleActive: false,
    abyssalTensionActive: false,
    likeContributors: [],
    bifurcation: {
      active: false,
      depthLevel: 0,
      leftVotes: 0,
      rightVotes: 0,
      votedUserIds: [],
      chosenRoute: null,
      leftLabel: VAULT_COPY[settings.language].routeLeftLabel,
      rightLabel: VAULT_COPY[settings.language].routeRightLabel,
    },
    sonar: {
      active: false,
      revealedOutcome: null,
      revealedByUsername: null,
      expiresAt: 0,
    },
    crew: [],
    escapePods: [],
    podium: null,
    profiles: freshProfiles,
    implodedAt: null,
  };

  const queued = state.nextBoardingQueue;
  next.nextBoardingQueue = [];
  for (const q of queued) {
    next = boardCrewMember(next, q, now).state;
  }
  return next;
}

export function pauseExpedition(state: VaultState, now = Date.now()): VaultState {
  if (state.screenState !== 'playing') return state;
  const remaining = Math.max(0, state.phaseEndsAt - now);
  return {
    ...state,
    screenState: 'paused',
    pausedRemainingMs: remaining,
  };
}

export function resumeExpedition(state: VaultState, now = Date.now()): VaultState {
  if (state.screenState !== 'paused') return state;
  const remaining = state.pausedRemainingMs ?? 4000;
  return {
    ...state,
    screenState: 'playing',
    phaseEndsAt: now + remaining,
    pausedRemainingMs: null,
  };
}

export function boardCrewMember(
  state: VaultState,
  user: VaultIncomingUser,
  now = Date.now(),
): { state: VaultState; boarded: boolean; queued: boolean } {
  const cleanUser = user.username.trim().replace(/^@+/, '');
  if (!cleanUser) return { state, boarded: false, queued: false };

  const existing = state.crew.find((c) => c.userId === user.userId);
  if (existing) {
    return { state, boarded: false, queued: false };
  }

  const canLateBoard =
    state.phase !== 'podium' &&
    state.depthLevel <= 2 &&
    state.crew.length < VAULT_MAX_LOGICAL_CREW;

  if (!canLateBoard) {
    if (state.nextBoardingQueue.some((q) => q.userId === user.userId)) {
      return { state, boarded: false, queued: true };
    }
    const nextQueue = [
      ...state.nextBoardingQueue.slice(-199),
      {
        userId: user.userId,
        username: cleanUser,
        nickname: user.nickname || cleanUser,
        avatarUrl: user.avatarUrl ?? null,
      },
    ];
    return {
      state: { ...state, nextBoardingQueue: nextQueue },
      boarded: false,
      queued: true,
    };
  }

  const profile = ensureProfile(state.profiles, { ...user, username: cleanUser });
  const hasGoldenHelmet = profile.goldenHelmetRoundsLeft > 0;
  const latePenalty = state.depthLevel >= 1 ? 0.75 : 1.0;
  const startingGold =
    state.depthLevel === 0 ? 100 : Math.round(state.baseGold * latePenalty * (hasGoldenHelmet ? 1.1 : 1));

  const newMember: VaultCrewMember = {
    userId: user.userId,
    username: cleanUser,
    nickname: user.nickname || cleanUser,
    avatarUrl: user.avatarUrl ?? null,
    rankId: profile.rankId,
    colorSeed: profile.colorSeed,
    status: 'aboard',
    boardedAtDepth: state.depthLevel,
    lateEntryPenalty: latePenalty,
    hasGoldenHelmet,
    hasArmoredCapsule: false,
    currentGold: startingGold,
    ejectedAtDepth: null,
    courageBonusAwarded: 0,
    tauntText: null,
    tauntUntil: 0,
    joinedAt: now,
    lastActivityAt: now,
  };

  const nextProfiles = {
    ...state.profiles,
    [user.userId]: {
      ...profile,
      roundsPlayed: profile.roundsPlayed + 1,
      goldenHelmetRoundsLeft: Math.max(0, profile.goldenHelmetRoundsLeft - 1),
    },
  };

  return {
    state: {
      ...state,
      profiles: nextProfiles,
      crew: [...state.crew, newMember],
    },
    boarded: true,
    queued: false,
  };
}

export function ejectCrewMember(
  state: VaultState,
  userId: string,
  settings: VaultSettings,
  now = Date.now(),
): { state: VaultState; ejected: boolean; goldSaved: number } {
  if (state.phase === 'podium' || state.phase === 'boarding') {
    return { state, ejected: false, goldSaved: 0 };
  }

  const memberIdx = state.crew.findIndex((c) => c.userId === userId && c.status === 'aboard');
  if (memberIdx < 0) return { state, ejected: false, goldSaved: 0 };

  const member = state.crew[memberIdx];
  const goldSaved = Math.max(0, Math.round(member.currentGold));

  const updatedMember: VaultCrewMember = {
    ...member,
    status: 'ejected',
    ejectedAtDepth: state.depthLevel,
    currentGold: goldSaved,
    lastActivityAt: now,
  };

  const nextCrew = [...state.crew];
  nextCrew[memberIdx] = updatedMember;

  const existingProfile = ensureProfile(state.profiles, member);
  const nextTotalGold = existingProfile.totalSavedGold + goldSaved;
  const nextRank = resolveDiverRank(nextTotalGold);

  const nextProfiles: Record<string, VaultPlayerProfile> = {
    ...state.profiles,
    [member.userId]: {
      ...existingProfile,
      totalSavedGold: nextTotalGold,
      rankId: nextRank.id,
    },
  };

  const pod: VaultEscapePod = {
    id: makeId('pod', now, Math.random()),
    userId: member.userId,
    username: member.username,
    avatarUrl: member.avatarUrl,
    goldSaved,
    courageBonus: 0,
    fromDepth: state.depthLevel,
    createdAt: now,
    durationMs: 2600,
    side: nextCrew.filter((c) => c.status === 'ejected').length % 2 === 0 ? -1 : 1,
  };

  let nextState: VaultState = {
    ...state,
    crew: nextCrew,
    profiles: nextProfiles,
    escapePods: [...state.escapePods.slice(-24), pod],
    bestSessionExtraction: Math.max(state.bestSessionExtraction, goldSaved),
  };

  const remainingAboard = nextCrew.filter((c) => c.status === 'aboard');
  if (remainingAboard.length === 0 && nextCrew.length > 0) {
    nextState = finalizeExpeditionPodium(nextState, 'all_ejected', settings, now);
  }

  return { state: nextState, ejected: true, goldSaved };
}

export function applyChatMessage(
  state: VaultState,
  user: VaultIncomingUser,
  message: string,
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  const lastAt = state.lastCommentAtByUser[user.userId] ?? 0;
  if (now - lastAt < VAULT_COMMENT_COOLDOWN_MS) {
    return state;
  }

  const cmd = parseVaultChatCommand(message);
  if (!cmd) return state;

  const nextCooldowns = {
    ...state.lastCommentAtByUser,
    [user.userId]: now,
  };
  let next: VaultState = { ...state, lastCommentAtByUser: nextCooldowns };

  if (cmd === 'join') {
    return boardCrewMember(next, user, now).state;
  }

  if (cmd === 'eject') {
    return ejectCrewMember(next, user.userId, settings, now).state;
  }

  if ((cmd === 'vote_left' || cmd === 'vote_right') && next.bifurcation.active) {
    if (!next.bifurcation.votedUserIds.includes(user.userId)) {
      next = {
        ...next,
        bifurcation: {
          ...next.bifurcation,
          leftVotes: next.bifurcation.leftVotes + (cmd === 'vote_left' ? 1 : 0),
          rightVotes: next.bifurcation.rightVotes + (cmd === 'vote_right' ? 1 : 0),
          votedUserIds: [...next.bifurcation.votedUserIds, user.userId],
        },
      };
    }
    return next;
  }

  if (cmd === 'taunt') {
    const idx = next.crew.findIndex((c) => c.userId === user.userId && c.status === 'aboard');
    if (idx >= 0) {
      const lines = VAULT_TAUNT_LINES[settings.language];
      const cleanLabel = message.trim().slice(0, 22).toUpperCase();
      const tauntText = cleanLabel || lines[idx % lines.length];
      const nextCrew = [...next.crew];
      nextCrew[idx] = {
        ...nextCrew[idx],
        tauntText,
        tauntUntil: now + 2600,
        lastActivityAt: now,
      };
      next = { ...next, crew: nextCrew };
    }
    return next;
  }

  return next;
}

export function applyLikesBatch(
  state: VaultState,
  user: VaultIncomingUser | null,
  likeCount: number,
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  if (state.phase === 'podium' || likeCount <= 0) return state;

  const goal = Math.max(20, settings.likesGoal);
  let totalProgress = state.likesProgress + Math.max(1, Math.round(likeCount));
  const contributors = new Set(state.likeContributors);
  if (user?.userId) {
    contributors.add(user.userId);
  }

  let nextProfiles = { ...state.profiles };
  if (user?.userId) {
    const prof = ensureProfile(nextProfiles, user);
    nextProfiles[user.userId] = prof;
  }

  let nextHull = state.hull;
  let repairsTriggered = 0;

  while (totalProgress >= goal) {
    totalProgress -= goal;
    repairsTriggered += 1;
    nextHull = Math.min(100, nextHull + 8);
  }

  let nextBanners = state.banners;
  if (repairsTriggered > 0) {
    for (const contribId of contributors) {
      const existing = nextProfiles[contribId];
      if (existing) {
        nextProfiles[contribId] = {
          ...existing,
          engineerPoints: existing.engineerPoints + 25 * repairsTriggered,
        };
      }
    }
    const copy = VAULT_COPY[settings.language];
    nextBanners = pushBanner(
      nextBanners,
      {
        kind: 'weld',
        title: settings.language === 'pt' ? 'SOLDA COLETIVA!' : 'COLLECTIVE WELD!',
        subtitle:
          settings.language === 'pt'
            ? `+${repairsTriggered * 8}% ${copy.hullLabel} · Pontos de Engenheiro!`
            : `+${repairsTriggered * 8}% ${copy.hullLabel} · Engineer Points!`,
        accent: 'emerald',
      },
      now,
      2200,
    );
  }

  return {
    ...state,
    hull: nextHull,
    abyssalTensionActive: state.depthLevel >= 7 && nextHull < 20,
    likesProgress: totalProgress,
    likesGoal: goal,
    likeContributors: Array.from(contributors).slice(-200),
    profiles: nextProfiles,
    banners: nextBanners,
  };
}

export function applyShareEvent(
  state: VaultState,
  user: VaultIncomingUser,
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  if (state.phase === 'podium') return state;
  const cleanUser = user.username.trim().replace(/^@+/, '');
  return {
    ...state,
    nextLevelRiskDeltaPct: Math.max(-45, state.nextLevelRiskDeltaPct - 10),
    banners: pushBanner(
      state.banners,
      {
        kind: 'share',
        title: settings.language === 'pt' ? 'PULSO DE CORRENTEZA!' : 'CURRENT PULSE!',
        subtitle:
          settings.language === 'pt'
            ? `@${cleanUser} reduziu -10% de dano no próximo nível`
            : `@${cleanUser} reduced next level damage by -10%`,
        username: cleanUser,
        avatarUrl: user.avatarUrl ?? null,
        accent: 'cyan',
      },
      now,
      2200,
    ),
  };
}

export function applyFollowOrSubEvent(
  state: VaultState,
  user: VaultIncomingUser,
  kind: 'follow' | 'subscribe',
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  const cleanUser = user.username.trim().replace(/^@+/, '');
  const existing = ensureProfile(state.profiles, { ...user, username: cleanUser });
  const nextProfiles: Record<string, VaultPlayerProfile> = {
    ...state.profiles,
    [user.userId]: {
      ...existing,
      goldenHelmetRoundsLeft:
        kind === 'follow'
          ? Math.max(existing.goldenHelmetRoundsLeft, 3)
          : Math.max(existing.goldenHelmetRoundsLeft, 5),
    },
  };

  let nextState: VaultState = {
    ...state,
    profiles: nextProfiles,
    banners: pushBanner(
      state.banners,
      {
        kind: 'info',
        title:
          kind === 'subscribe'
            ? settings.language === 'pt'
              ? 'SUB EMBARCOU!'
              : 'SUBSCRIBER BOARDED!'
            : settings.language === 'pt'
              ? 'CAPACETE DOURADO!'
              : 'GOLDEN HELMET!',
        subtitle:
          kind === 'subscribe'
            ? `@${cleanUser} (+10% Ouro)`
            : settings.language === 'pt'
              ? `@${cleanUser} +10% Ouro por 3 rodadas`
              : `@${cleanUser} +10% Gold for 3 rounds`,
        username: cleanUser,
        avatarUrl: user.avatarUrl ?? null,
        accent: 'gold',
      },
      now,
      2200,
    ),
  };

  const idx = nextState.crew.findIndex((c) => c.userId === user.userId);
  if (idx >= 0) {
    const crewCopy = [...nextState.crew];
    crewCopy[idx] = { ...crewCopy[idx], hasGoldenHelmet: true };
    nextState = { ...nextState, crew: crewCopy };
  } else if (kind === 'subscribe') {
    nextState = boardCrewMember(nextState, user, now).state;
  }

  return nextState;
}

export function resolveGiftTierFromDiamonds(diamondCount: number): VaultGiftTier {
  if (diamondCount >= 500) return 'high';
  if (diamondCount >= 100) return 'medium';
  if (diamondCount >= 10) return 'low';
  return 'entry';
}

export function applyVaultGift(
  state: VaultState,
  user: VaultIncomingUser,
  tier: VaultGiftTier,
  settings: VaultSettings,
  actionOverride?: VaultGiftActionId,
  now = Date.now(),
): { state: VaultState; applied: boolean; action: VaultGiftActionId } {
  const cleanUser = user.username.trim().replace(/^@+/, '');
  const defaultAction: VaultGiftActionId =
    tier === 'entry'
      ? settings.giftPreset.entryAction
      : tier === 'low'
        ? 'sonar_scan'
        : tier === 'medium'
          ? settings.giftPreset.mediumAction
          : settings.giftPreset.highAction;
  const action = actionOverride ?? defaultAction;

  const lastAt = state.lastGiftAtByTier[tier] ?? 0;
  if (lastAt > 0 && now - lastAt < VAULT_GIFT_COOLDOWNS_MS[tier]) {
    return { state, applied: false, action };
  }

  let next: VaultState = {
    ...state,
    lastGiftAtByTier: {
      ...state.lastGiftAtByTier,
      [tier]: now,
    },
  };

  if (action === 'quick_weld') {
    const nextHull = Math.min(100, next.hull + 3);
    next = {
      ...next,
      hull: nextHull,
      abyssalTensionActive: next.depthLevel >= 7 && nextHull < 20,
      banners: pushBanner(
        next.banners,
        {
          kind: 'gift',
          title: settings.language === 'pt' ? 'SOLDA RÁPIDA (+3% CASCO)' : 'QUICK WELD (+3% HULL)',
          subtitle: `@${cleanUser}`,
          username: cleanUser,
          avatarUrl: user.avatarUrl ?? null,
          accent: 'emerald',
        },
        now,
      ),
    };
  } else if (action === 'lantern_fish') {
    next = {
      ...next,
      nextLevelRewardMult: Number((next.nextLevelRewardMult + 0.05).toFixed(2)),
      banners: pushBanner(
        next.banners,
        {
          kind: 'gift',
          title: settings.language === 'pt' ? 'PEIXE-LANTERNA (+5% OURO)' : 'LANTERN FISH (+5% GOLD)',
          subtitle: `@${cleanUser}`,
          username: cleanUser,
          avatarUrl: user.avatarUrl ?? null,
          accent: 'gold',
        },
        now,
      ),
    };
  } else if (action === 'sonar_scan') {
    const outcome = next.pendingNextOutcome;
    const outcomeLabel =
      outcome === 'treasure_chest'
        ? settings.language === 'pt'
          ? 'BAÚ BÔNUS!'
          : 'BONUS CHEST!'
        : outcome === 'extreme'
          ? settings.language === 'pt'
            ? 'PERIGO EXTREMO!'
            : 'EXTREME DANGER!'
          : settings.language === 'pt'
            ? 'PERIGO BAIXO'
            : 'LOW DANGER';
    next = {
      ...next,
      sonar: {
        active: true,
        revealedOutcome: outcome,
        revealedByUsername: cleanUser,
        expiresAt: now + 6000,
      },
      banners: pushBanner(
        next.banners,
        {
          kind: 'sonar',
          title: settings.language === 'pt' ? `SONAR: ${outcomeLabel}` : `SONAR: ${outcomeLabel}`,
          subtitle: `@${cleanUser}`,
          username: cleanUser,
          avatarUrl: user.avatarUrl ?? null,
          accent: outcome === 'extreme' ? 'rose' : outcome === 'treasure_chest' ? 'gold' : 'cyan',
        },
        now,
        2800,
      ),
    };
  } else if (action === 'armored_capsule') {
    let crewCopy = [...next.crew];
    let idx = crewCopy.findIndex((c) => c.userId === user.userId && c.status === 'aboard');
    if (idx < 0) {
      const boarded = boardCrewMember(next, user, now);
      next = boarded.state;
      crewCopy = [...next.crew];
      idx = crewCopy.findIndex((c) => c.userId === user.userId);
    }
    if (idx >= 0) {
      crewCopy[idx] = { ...crewCopy[idx], hasArmoredCapsule: true };
      next = { ...next, crew: crewCopy };
    }
    next = {
      ...next,
      banners: pushBanner(
        next.banners,
        {
          kind: 'shield',
          title:
            settings.language === 'pt'
              ? 'CÁPSULA BLINDADA (60% SEGURO)'
              : 'ARMORED POD (60% INSURED)',
          subtitle: `@${cleanUser}`,
          username: cleanUser,
          avatarUrl: user.avatarUrl ?? null,
          accent: 'cyan',
        },
        now,
      ),
    };
  } else if (action === 'tidal_wave') {
    next = {
      ...next,
      nextLevelRiskDeltaPct: Math.min(60, next.nextLevelRiskDeltaPct + 20),
      nextLevelRewardMult: Number((next.nextLevelRewardMult * 2).toFixed(2)),
      banners: pushBanner(
        next.banners,
        {
          kind: 'gift',
          title:
            settings.language === 'pt'
              ? 'ONDA TURBO (2x OURO / +20% RISCO)'
              : 'TURBO WAVE (2x GOLD / +20% RISK)',
          subtitle: `@${cleanUser}`,
          username: cleanUser,
          avatarUrl: user.avatarUrl ?? null,
          accent: 'gold',
        },
        now,
      ),
    };
  } else if (action === 'titanium_shield') {
    next = {
      ...next,
      shieldActiveForNextDescent: true,
      banners: pushBanner(
        next.banners,
        {
          kind: 'shield',
          title:
            settings.language === 'pt'
              ? 'ESCUDO DE TITÂNIO ATIVADO!'
              : 'TITANIUM SHIELD ACTIVE!',
          subtitle:
            settings.language === 'pt'
              ? `@${cleanUser} protegeu o casco no próximo nível`
              : `@${cleanUser} shielded the hull for the next level`,
          username: cleanUser,
          avatarUrl: user.avatarUrl ?? null,
          accent: 'cyan',
        },
        now,
        2800,
      ),
    };
  } else if (action === 'invoke_leviathan') {
    next = {
      ...next,
      leviathanActive: true,
      leviathanSender: { username: cleanUser, avatarUrl: user.avatarUrl ?? null },
      nextLevelRiskDeltaPct: Math.min(75, next.nextLevelRiskDeltaPct + 40),
      nextLevelRewardMult: Number((Math.max(next.nextLevelRewardMult, 1) * 3).toFixed(2)),
      banners: pushBanner(
        next.banners,
        {
          kind: 'leviathan',
          title:
            settings.language === 'pt'
              ? 'LEVIATÃ INVOCADO! (3x OURO · +40% RISCO)'
              : 'LEVIATHAN SUMMONED! (3x GOLD · +40% RISK)',
          subtitle: `@${cleanUser}`,
          username: cleanUser,
          avatarUrl: user.avatarUrl ?? null,
          accent: 'purple',
        },
        now,
        3200,
      ),
    };
  }

  return { state: next, applied: true, action };
}

export function triggerGoldenOxygenBubble(
  state: VaultState,
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  if (state.phase === 'podium') return state;
  const nextHull = Math.min(100, state.hull + 15);
  return {
    ...state,
    hull: nextHull,
    oxygenBubbleActive: true,
    nextLevelRewardMult: Number(Math.min(6, state.nextLevelRewardMult * 2).toFixed(2)),
    abyssalTensionActive: state.depthLevel >= 7 && nextHull < 20,
    banners: pushBanner(
      state.banners,
      {
        kind: 'oxygen',
        title:
          settings.language === 'pt'
            ? 'BOLHA DE OXIGÊNIO DOURADA!'
            : 'GOLDEN OXYGEN BUBBLE!',
        subtitle:
          settings.language === 'pt'
            ? '+15% Casco e 2x Ouro no próximo nível!'
            : '+15% Hull & 2x Gold on next depth!',
        accent: 'gold',
      },
      now,
      2600,
    ),
  };
}

export function selectBifurcationRoute(
  state: VaultState,
  choice: VaultRouteChoice,
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  if (!state.bifurcation.active) return state;
  return {
    ...state,
    bifurcation: {
      ...state.bifurcation,
      chosenRoute: choice,
    },
    banners: pushBanner(
      state.banners,
      {
        kind: 'route',
        title:
          choice === 'safe'
            ? settings.language === 'pt'
              ? 'ROTA: TÚNEL SEGURO'
              : 'ROUTE: SAFE TUNNEL'
            : settings.language === 'pt'
              ? 'ROTA: FENDA DO TESOURO'
              : 'ROUTE: TREASURE RIFT',
        subtitle:
          choice === 'safe'
            ? settings.language === 'pt'
              ? 'Dano reduzido · +30% Ouro'
              : 'Reduced damage · +30% Gold'
            : settings.language === 'pt'
              ? 'Risco alto · +100% Ouro!'
              : 'High risk · +100% Gold!',
        accent: choice === 'safe' ? 'cyan' : 'gold',
      },
      now,
      2200,
    ),
  };
}

function resolveRouteChoice(state: VaultState): VaultRouteChoice | null {
  if (!state.bifurcation.active) return null;
  if (state.bifurcation.chosenRoute) return state.bifurcation.chosenRoute;
  if (state.bifurcation.rightVotes > state.bifurcation.leftVotes) return 'treasure';
  return 'safe';
}

export function performDescentStep(
  state: VaultState,
  settings: VaultSettings,
  now = Date.now(),
  rng: () => number = Math.random,
): VaultState {
  const nextLevel = Math.min(10, state.depthLevel + 1);
  const spec = VAULT_DEPTH_SPECS[nextLevel - 1];
  const chosenRoute = resolveRouteChoice(state);

  let rawDamage = spec.minDamage + rng() * (spec.maxDamage - spec.minDamage);

  if (state.pendingNextOutcome === 'extreme') {
    rawDamage *= 1.25;
  } else if (state.pendingNextOutcome === 'treasure_chest') {
    rawDamage *= 0.72;
  }

  if (chosenRoute === 'safe') {
    rawDamage *= 0.65;
  } else if (chosenRoute === 'treasure') {
    rawDamage *= 1.38;
  }

  const riskFactor = Math.max(0.4, 1 + state.nextLevelRiskDeltaPct / 100);
  rawDamage *= riskFactor;

  if (state.hull > 42 && nextLevel < 10) {
    rawDamage = Math.min(rawDamage, state.hull - 8);
  }

  const finalDamage = state.shieldActiveForNextDescent ? 0 : Math.max(2, Math.round(rawDamage));
  const previousHull = state.hull;
  const nextHull = Math.max(0, state.hull - finalDamage);

  let rewardBonus = state.nextLevelRewardMult;
  if (state.pendingNextOutcome === 'treasure_chest') {
    rewardBonus *= 1.5;
  }
  if (chosenRoute === 'safe') {
    rewardBonus *= 1.3;
  } else if (chosenRoute === 'treasure') {
    rewardBonus *= 2.0;
  }

  const baseGoldForDepth = Math.round(spec.baseGold * rewardBonus);
  const effectiveMultiplier = Number((baseGoldForDepth / 100).toFixed(1));

  const nextCrew = state.crew.map((member) => {
    if (member.status !== 'aboard') return member;
    const helmetBonus = member.hasGoldenHelmet ? 1.1 : 1.0;
    const updatedGold = Math.round(baseGoldForDepth * member.lateEntryPenalty * helmetBonus);
    return {
      ...member,
      currentGold: updatedGold,
    };
  });

  let nextBanners = state.banners;
  if (state.shieldActiveForNextDescent) {
    nextBanners = pushBanner(
      nextBanners,
      {
        kind: 'shield',
        title: settings.language === 'pt' ? 'ESCUDO ABSORVEU O IMPACTO!' : 'SHIELD ABSORBED IMPACT!',
        subtitle: settings.language === 'pt' ? '0% de dano neste nível' : '0% hull damage this level',
        accent: 'cyan',
      },
      now,
      2000,
    );
  }

  const triggerBubble =
    nextHull > 0 && nextLevel >= 2 && nextLevel <= 8 && !state.oxygenBubbleActive && rng() < 0.14;

  let nextState: VaultState = {
    ...state,
    phase: 'decision',
    phaseStartedAt: now,
    phaseEndsAt: now + Math.max(4, settings.decisionDurationSec) * 1000,
    depthLevel: nextLevel,
    depthMeters: spec.meters,
    biome: spec.biome,
    previousHull,
    hull: nextHull,
    lastHullDamage: finalDamage,
    baseGold: baseGoldForDepth,
    multiplier: effectiveMultiplier,
    nextLevelRiskDeltaPct: 0,
    nextLevelRewardMult: 1.0,
    shieldActiveForNextDescent: false,
    leviathanActive: false,
    leviathanSender: null,
    oxygenBubbleActive: false,
    abyssalTensionActive: nextLevel >= 7 && nextHull > 0 && nextHull < 20,
    crew: nextCrew,
    banners: nextBanners,
    pendingNextOutcome: chooseHazardOutcome(rng),
    bifurcation: {
      active: false,
      depthLevel: 0,
      leftVotes: 0,
      rightVotes: 0,
      votedUserIds: [],
      chosenRoute: null,
      leftLabel: VAULT_COPY[settings.language].routeLeftLabel,
      rightLabel: VAULT_COPY[settings.language].routeRightLabel,
    },
  };

  if (nextHull <= 0) {
    return finalizeExpeditionPodium(nextState, 'implosion', settings, now);
  }

  if (nextLevel >= 10) {
    return finalizeExpeditionPodium(nextState, 'victory_1000m', settings, now);
  }

  if (triggerBubble) {
    nextState = triggerGoldenOxygenBubble(nextState, settings, now);
  }

  if (spec.hasBifurcation) {
    nextState = {
      ...nextState,
      bifurcation: {
        active: true,
        depthLevel: nextLevel,
        leftVotes: 0,
        rightVotes: 0,
        votedUserIds: [],
        chosenRoute: null,
        leftLabel: VAULT_COPY[settings.language].routeLeftLabel,
        rightLabel: VAULT_COPY[settings.language].routeRightLabel,
      },
    };
  }

  return nextState;
}

export function finalizeExpeditionPodium(
  state: VaultState,
  outcome: 'implosion' | 'victory_1000m' | 'all_ejected',
  settings: VaultSettings,
  now = Date.now(),
): VaultState {
  const nextProfiles = { ...state.profiles };
  const crewCopy = state.crew.map((m) => ({ ...m }));

  let bravest: VaultPodiumSummary['bravest'] = null;
  let biggestSink: VaultPodiumSummary['biggestSink'] = null;

  if (outcome === 'implosion') {
    const ejected = crewCopy.filter((m) => m.status === 'ejected' && m.ejectedAtDepth !== null);
    const maxEjectDepth = ejected.reduce((acc, m) => Math.max(acc, m.ejectedAtDepth ?? 0), -1);

    for (const m of crewCopy) {
      if (m.status === 'ejected' && m.ejectedAtDepth === maxEjectDepth && maxEjectDepth >= 1) {
        const bonus = Math.round(m.currentGold * 0.2);
        m.courageBonusAwarded = bonus;
        m.currentGold += bonus;
        const prof = nextProfiles[m.userId];
        if (prof) {
          const nextTotal = prof.totalSavedGold + bonus;
          nextProfiles[m.userId] = {
            ...prof,
            totalSavedGold: nextTotal,
            rankId: resolveDiverRank(nextTotal).id,
          };
        }
        if (!bravest || m.currentGold > bravest.gold) {
          bravest = {
            userId: m.userId,
            username: m.username,
            avatarUrl: m.avatarUrl,
            gold: m.currentGold,
            courageBonus: bonus,
            depthMeters: maxEjectDepth * 100,
          };
        }
      } else if (m.status === 'aboard') {
        const lost = m.currentGold;
        if (!biggestSink || lost > biggestSink.lostGold) {
          biggestSink = {
            userId: m.userId,
            username: m.username,
            avatarUrl: m.avatarUrl,
            lostGold: lost,
            depthMeters: state.depthMeters,
          };
        }
        if (m.hasArmoredCapsule) {
          const insuredGold = Math.round(lost * 0.6);
          m.status = 'ejected';
          m.currentGold = insuredGold;
          const prof = nextProfiles[m.userId];
          if (prof) {
            const nextTotal = prof.totalSavedGold + insuredGold;
            nextProfiles[m.userId] = {
              ...prof,
              totalSavedGold: nextTotal,
              rankId: resolveDiverRank(nextTotal).id,
            };
          }
        } else {
          m.status = 'imploded';
          m.currentGold = 0;
        }
      }
    }
  } else if (outcome === 'victory_1000m') {
    for (const m of crewCopy) {
      if (m.status === 'aboard') {
        const doubled = Math.round(m.currentGold * 2);
        m.status = 'ejected';
        m.ejectedAtDepth = 10;
        m.courageBonusAwarded = Math.round(m.currentGold);
        m.currentGold = doubled;
        const prof = nextProfiles[m.userId];
        if (prof) {
          const nextTotal = prof.totalSavedGold + doubled;
          nextProfiles[m.userId] = {
            ...prof,
            totalSavedGold: nextTotal,
            rankId: resolveDiverRank(nextTotal).id,
          };
        }
      }
    }
  }

  const rescued = crewCopy
    .filter((m) => m.status === 'ejected' && m.currentGold > 0)
    .sort((a, b) => b.currentGold - a.currentGold);

  const topExtractions = rescued.slice(0, 3).map((m) => ({
    userId: m.userId,
    username: m.username,
    avatarUrl: m.avatarUrl,
    gold: m.currentGold,
    courageBonus: m.courageBonusAwarded,
    rankId: nextProfiles[m.userId]?.rankId ?? m.rankId,
  }));

  const sessionTop = Object.values(nextProfiles)
    .sort((a, b) => b.totalSavedGold - a.totalSavedGold || b.engineerPoints - a.engineerPoints)
    .slice(0, 5)
    .map((p) => ({
      userId: p.userId,
      username: p.username,
      avatarUrl: p.avatarUrl,
      totalSavedGold: p.totalSavedGold,
      engineerPoints: p.engineerPoints,
      rankId: p.rankId,
    }));

  const bestRound = topExtractions[0]?.gold ?? 0;

  return {
    ...state,
    screenState: 'gameover',
    phase: 'podium',
    phaseStartedAt: now,
    phaseEndsAt: now + Math.max(5, settings.podiumDurationSec) * 1000,
    crew: crewCopy,
    profiles: nextProfiles,
    implodedAt: outcome === 'implosion' ? now : null,
    bestSessionExtraction: Math.max(state.bestSessionExtraction, bestRound),
    totalExpeditionsCompleted: state.totalExpeditionsCompleted + 1,
    podium: {
      outcome,
      finalDepthMeters: state.depthMeters,
      topExtractions,
      bravest,
      biggestSink,
      sessionTop,
    },
  };
}

export function advancePhase(
  state: VaultState,
  settings: VaultSettings,
  now = Date.now(),
  rng: () => number = Math.random,
): VaultState {
  if (state.phase === 'boarding') {
    let next: VaultState = {
      ...state,
      phase: 'descent',
      phaseStartedAt: now,
      phaseEndsAt: now + Math.max(2, settings.descentDurationSec) * 1000,
    };
    if (settings.autoFillDemoBots && next.crew.length < 8) {
      next = seedDemoCrewIntoVault(next, 12, now);
    }
    return performDescentStep(next, settings, now, rng);
  }

  if (state.phase === 'descent') {
    return performDescentStep(state, settings, now, rng);
  }

  if (state.phase === 'decision') {
    return {
      ...state,
      phase: 'descent',
      phaseStartedAt: now,
      phaseEndsAt: now + Math.max(2, settings.descentDurationSec) * 1000,
    };
  }

  if (state.phase === 'podium') {
    const restarted = startExpedition(
      {
        ...state,
        roundNumber: state.roundNumber + 1,
      },
      settings,
      now,
    );
    return settings.autoFillDemoBots ? seedDemoCrewIntoVault(restarted, 10, now) : restarted;
  }

  return state;
}

export function tickVaultState(
  state: VaultState,
  settings: VaultSettings,
  now = Date.now(),
  rng: () => number = Math.random,
): VaultState {
  if (state.screenState === 'title' || state.screenState === 'paused') {
    return state;
  }

  let next = state;
  const activePods = next.escapePods.filter((p) => p.createdAt + p.durationMs > now);
  const activeBanners = next.banners.filter((b) => b.expiresAt > now);
  const sonarExpired = next.sonar.active && next.sonar.expiresAt <= now;

  if (
    activePods.length !== next.escapePods.length ||
    activeBanners.length !== next.banners.length ||
    sonarExpired
  ) {
    next = {
      ...next,
      escapePods: activePods,
      banners: activeBanners,
      sonar: sonarExpired
        ? { active: false, revealedOutcome: null, revealedByUsername: null, expiresAt: 0 }
        : next.sonar,
    };
  }

  if (now < next.phaseEndsAt) {
    return next;
  }

  if (settings.controlMode === 'captain' && next.phase === 'decision') {
    return next;
  }

  return advancePhase(next, settings, now, rng);
}

export function getBiomeLabel(state: VaultState, language: VaultLanguage): string {
  const palette = VAULT_BIOME_PALETTES[state.biome];
  return language === 'pt' ? palette.namePt : palette.nameEn;
}
