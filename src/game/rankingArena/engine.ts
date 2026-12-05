import type {
  CoinRankingEntry,
  LikeRankingEntry,
  LiveEventItem,
  RankMovementDirection,
  ShareRankingEntry,
} from '../../types/tiktok';
import type { NormalizedTikTokGift } from '../../utils/giftCatalogHelpers';
import { normalizeUserKey } from '../../utils/tiktokHelpers';
import {
  TOP_RANKING_LIMIT,
  VICTORY_CELEBRATION_MS,
  type ArenaCompetitorEntry,
  type ArenaEffectTrigger,
  type ArenaGiftRule,
  type ArenaMatchState,
  type ArenaMultiCrownLeader,
  type ArenaOvertakeAlert,
  type ArenaRoundDurationSec,
  type ArenaSettings,
  type RankingCategory,
} from './types';

export function createDefaultArenaSettings(): ArenaSettings {
  return {
    aspectMode: '16:9',
    soundEnabled: true,
    roundDurationSec: 300,
    resetRankingsPerRound: true,
    turboMultiplier: 2,
    turboDurationSec: 20,
    shareBonusLikes: 15,
    followBonusLikes: 10,
    enableChatTop10Spotlight: true,
    enableChatRankCommand: true,
  };
}

export function createDefaultArenaGiftRules(): ArenaGiftRule[] {
  return [
    {
      id: 'ra-likes-turbo',
      effectType: 'likes_turbo',
      label: 'Turbo 2× Curtidas',
      giftNameMatcher: 'rose,rosa',
      selectedGiftId: null,
      selectedGiftName: 'Rosa',
      selectedGiftImageUrl: null,
      minDiamonds: 1,
      bonusPoints: 30,
      turboDurationSec: 20,
      description: 'Ativa Turbo 2× nas curtidas + bônus direto no Ranking de Curtidas',
    },
    {
      id: 'ra-share-boost',
      effectType: 'share_boost',
      label: 'Impulso Compartilhamento',
      giftNameMatcher: 'finger heart,coração,heart,tiktok',
      selectedGiftId: null,
      selectedGiftName: 'Coração',
      selectedGiftImageUrl: null,
      minDiamonds: 5,
      bonusPoints: 3,
      turboDurationSec: 15,
      description: 'Soma pontos extras no Ranking de Compartilhamentos para subir rápido',
    },
    {
      id: 'ra-crown-shock',
      effectType: 'crown_shock',
      label: 'Desafio de Coroa',
      giftNameMatcher: 'doughnut,donut,rosquinha,perfume',
      selectedGiftId: null,
      selectedGiftName: 'Rosquinha',
      selectedGiftImageUrl: null,
      minDiamonds: 30,
      bonusPoints: 80,
      turboDurationSec: 25,
      description: 'Onda de choque na arena + bônus em Curtidas e alerta de desafio ao #1',
    },
    {
      id: 'ra-mega-frenzy',
      effectType: 'mega_frenzy',
      label: 'Chuva Suprema 3×',
      giftNameMatcher: 'galaxy,galáxia,lion,leão,universe,universo',
      selectedGiftId: null,
      selectedGiftName: 'Galáxia',
      selectedGiftImageUrl: null,
      minDiamonds: 100,
      bonusPoints: 250,
      turboDurationSec: 35,
      description: 'Explosão dourada, Turbo 3× e mega bônus para dominar o pódio',
    },
  ];
}

export function hydrateArenaGiftRulesFromCatalog(
  rules: ArenaGiftRule[],
  catalog: NormalizedTikTokGift[],
): ArenaGiftRule[] {
  if (!catalog || catalog.length === 0) return rules;
  return rules.map((rule) => {
    if (rule.selectedGiftId != null) {
      const byId = catalog.find((g) => g.id === rule.selectedGiftId);
      if (byId) {
        return {
          ...rule,
          selectedGiftName: byId.name,
          selectedGiftImageUrl: byId.imageUrl || rule.selectedGiftImageUrl,
          minDiamonds: byId.diamond_count || rule.minDiamonds,
        };
      }
    }
    const keywords = rule.giftNameMatcher
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const matched = catalog.find((g) => {
      const lower = g.name.toLowerCase();
      return keywords.some((kw) => lower === kw || lower.includes(kw));
    });
    if (matched) {
      return {
        ...rule,
        selectedGiftId: matched.id,
        selectedGiftName: matched.name,
        selectedGiftImageUrl: matched.imageUrl || rule.selectedGiftImageUrl,
        minDiamonds: matched.diamond_count || rule.minDiamonds,
      };
    }
    return rule;
  });
}

export function matchArenaGiftRule(
  rules: ArenaGiftRule[],
  gift: { giftId?: number | null; giftName?: string | null; diamondCount?: number | null },
): ArenaGiftRule | null {
  const incomingId = typeof gift.giftId === 'number' && gift.giftId > 0 ? gift.giftId : null;
  const incomingName = (gift.giftName || '').trim().toLowerCase();

  if (incomingId !== null) {
    const byId = rules.find((r) => r.selectedGiftId === incomingId);
    if (byId) return byId;
  }

  if (incomingName) {
    const byName = rules.find((r) => {
      const sel = (r.selectedGiftName || '').trim().toLowerCase();
      if (sel && (incomingName === sel || incomingName.includes(sel))) return true;
      const keywords = r.giftNameMatcher
        .split(',')
        .map((k) => k.trim().toLowerCase())
        .filter(Boolean);
      return keywords.some((kw) => incomingName === kw || incomingName.includes(kw));
    });
    if (byName) return byName;
  }

  // Fallback to highest threshold gift rule that fits diamond value when unmapped gift arrives
  const diamonds = Math.max(0, Number(gift.diamondCount) || 0);
  if (diamonds >= 100) {
    return rules.find((r) => r.effectType === 'mega_frenzy') ?? null;
  }
  if (diamonds >= 20) {
    return rules.find((r) => r.effectType === 'crown_shock') ?? null;
  }
  return null;
}

export function createInitialArenaState(
  roundDurationSec: ArenaRoundDurationSec = 300,
  roundNumber = 1,
): ArenaMatchState {
  const durationMs = Math.max(0, roundDurationSec * 1000);
  return {
    roundNumber,
    matchPhase: 'active',
    roundDurationMs: durationMs,
    roundRemainingMs: durationMs,
    victoryRemainingMs: 0,
    likesEntries: [],
    sharesEntries: [],
    coinsEntries: [],
    baselines: {
      likes: {},
      shares: {},
      coins: {},
    },
    bonuses: {
      likes: {},
      shares: {},
      coins: {},
    },
    profiles: {},
    previousRanks: {
      likes: {},
      shares: {},
      coins: {},
    },
    lastLeaders: {
      likes: null,
      shares: null,
      coins: null,
    },
    crownWinsByUserKey: {},
    turboUntilByUserKey: {},
    multiCrownLeader: null,
    activeOvertake: null,
    activeChatVoice: null,
    recentFeed: [],
    lastRoundWinners: null,
  };
}

export function captureRoundBaselines(
  likeRankings: readonly LikeRankingEntry[],
  shareRankings: readonly ShareRankingEntry[],
  coinRankings: readonly CoinRankingEntry[],
): ArenaMatchState['baselines'] {
  const likes: Record<string, number> = {};
  for (const item of likeRankings) {
    likes[item.userKey] = Math.max(0, item.likeCount);
  }
  const shares: Record<string, number> = {};
  for (const item of shareRankings) {
    shares[item.userKey] = Math.max(0, item.shareCount);
  }
  const coins: Record<string, number> = {};
  for (const item of coinRankings) {
    coins[item.userKey] = Math.max(0, item.coins);
  }
  return { likes, shares, coins };
}

export function startNewArenaRound(
  prev: ArenaMatchState,
  opts: {
    roundDurationSec: ArenaRoundDurationSec;
    resetRankings: boolean;
    serverLikes: readonly LikeRankingEntry[];
    serverShares: readonly ShareRankingEntry[];
    serverCoins: readonly CoinRankingEntry[];
    preserveCrownWins?: boolean;
  },
): ArenaMatchState {
  const durationMs = Math.max(0, opts.roundDurationSec * 1000);
  const nextBaselines = opts.resetRankings
    ? captureRoundBaselines(opts.serverLikes, opts.serverShares, opts.serverCoins)
    : { likes: {}, shares: {}, coins: {} };

  const base: ArenaMatchState = {
    roundNumber: prev.roundNumber + 1,
    matchPhase: 'active',
    roundDurationMs: durationMs,
    roundRemainingMs: durationMs,
    victoryRemainingMs: 0,
    likesEntries: opts.resetRankings ? [] : prev.likesEntries,
    sharesEntries: opts.resetRankings ? [] : prev.sharesEntries,
    coinsEntries: opts.resetRankings ? [] : prev.coinsEntries,
    baselines: nextBaselines,
    bonuses: opts.resetRankings
      ? { likes: {}, shares: {}, coins: {} }
      : {
          likes: { ...prev.bonuses.likes },
          shares: { ...prev.bonuses.shares },
          coins: { ...prev.bonuses.coins },
        },
    profiles: { ...prev.profiles },
    previousRanks: opts.resetRankings
      ? { likes: {}, shares: {}, coins: {} }
      : prev.previousRanks,
    lastLeaders: opts.resetRankings
      ? { likes: null, shares: null, coins: null }
      : { ...prev.lastLeaders },
    crownWinsByUserKey: opts.preserveCrownWins === false ? {} : { ...prev.crownWinsByUserKey },
    turboUntilByUserKey: {},
    multiCrownLeader: opts.resetRankings ? null : prev.multiCrownLeader,
    activeOvertake: null,
    activeChatVoice: null,
    recentFeed: [],
    lastRoundWinners: null,
  };

  if (!opts.resetRankings) {
    return rebuildArenaLeaderboards(base, {
      likeRankings: opts.serverLikes,
      shareRankings: opts.serverShares,
      coinRankings: opts.serverCoins,
      nowMs: Date.now(),
      emitOvertakes: false,
    }).state;
  }

  return base;
}

function buildRankedList(
  rawItems: Array<{
    userKey: string;
    uniqueId: string;
    nickname: string;
    avatarUrl: string | null;
    baseScore: number;
    bonusScore: number;
    lastUpdatedAt: number;
  }>,
  prevRanks: Record<string, number>,
  crownWinsByUserKey: Record<string, number>,
  turboUntilByUserKey: Record<string, { untilMs: number; multiplier: number }>,
  nowMs: number,
  limit = TOP_RANKING_LIMIT,
): ArenaCompetitorEntry[] {
  const filtered = rawItems
    .map((item) => {
      const score = Math.max(0, Math.round(item.baseScore + item.bonusScore));
      return {
        ...item,
        score,
      };
    })
    .filter((item) => item.score > 0);

  filtered.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });

  const top = filtered.slice(0, limit);
  const leaderScore = top[0]?.score ?? 0;

  return top.map((item, idx) => {
    const rank = idx + 1;
    const prevRank = prevRanks[item.userKey] ?? null;
    let rankDirection: RankMovementDirection = 'same';
    if (prevRank === null) {
      rankDirection = 'new';
    } else if (rank < prevRank) {
      rankDirection = 'up';
    } else if (rank > prevRank) {
      rankDirection = 'down';
    }

    const aboveScore = idx > 0 ? top[idx - 1].score : item.score;
    const turboEntry = turboUntilByUserKey[item.userKey];
    const turboUntilMs = turboEntry && turboEntry.untilMs > nowMs ? turboEntry.untilMs : 0;

    return {
      rank,
      previousRank: prevRank,
      rankDirection,
      userKey: item.userKey,
      uniqueId: item.uniqueId,
      nickname: item.nickname,
      avatarUrl: item.avatarUrl,
      score: item.score,
      baseScore: item.baseScore,
      bonusScore: item.bonusScore,
      gapToAbove: idx === 0 ? 0 : Math.max(1, aboveScore - item.score + 1),
      gapToLeader: idx === 0 ? 0 : Math.max(1, leaderScore - item.score + 1),
      turboUntilMs,
      crownWins: crownWinsByUserKey[item.userKey] ?? 0,
      lastUpdatedAt: item.lastUpdatedAt,
    };
  });
}

export function computeMultiCrownLeader(
  likesEntries: readonly ArenaCompetitorEntry[],
  sharesEntries: readonly ArenaCompetitorEntry[],
  coinsEntries: readonly ArenaCompetitorEntry[],
): ArenaMultiCrownLeader | null {
  const leaders: Array<{ category: RankingCategory; entry: ArenaCompetitorEntry | undefined }> = [
    { category: 'likes', entry: likesEntries[0] },
    { category: 'shares', entry: sharesEntries[0] },
    { category: 'coins', entry: coinsEntries[0] },
  ];

  const byUser = new Map<
    string,
    {
      entry: ArenaCompetitorEntry;
      categories: RankingCategory[];
    }
  >();

  for (const item of leaders) {
    if (!item.entry) continue;
    const existing = byUser.get(item.entry.userKey);
    if (existing) {
      existing.categories.push(item.category);
    } else {
      byUser.set(item.entry.userKey, {
        entry: item.entry,
        categories: [item.category],
      });
    }
  }

  let best: { entry: ArenaCompetitorEntry; categories: RankingCategory[] } | null = null;
  for (const group of byUser.values()) {
    if (group.categories.length >= 2) {
      if (!best || group.categories.length > best.categories.length) {
        best = group;
      }
    }
  }

  if (!best) return null;
  return {
    userKey: best.entry.userKey,
    nickname: best.entry.nickname,
    uniqueId: best.entry.uniqueId,
    avatarUrl: best.entry.avatarUrl,
    categories: best.categories,
  };
}

export function getCategoryLabelPtBr(category: RankingCategory): string {
  switch (category) {
    case 'likes':
      return 'Curtidas';
    case 'shares':
      return 'Compartilhamentos';
    case 'coins':
      return 'Moedas';
  }
}

export function rebuildArenaLeaderboards(
  state: ArenaMatchState,
  params: {
    likeRankings: readonly LikeRankingEntry[];
    shareRankings: readonly ShareRankingEntry[];
    coinRankings: readonly CoinRankingEntry[];
    nowMs?: number;
    emitOvertakes?: boolean;
  },
): { state: ArenaMatchState; effects: ArenaEffectTrigger[] } {
  const nowMs = params.nowMs ?? Date.now();
  const emitOvertakes = params.emitOvertakes ?? true;
  const effects: ArenaEffectTrigger[] = [];

  const nextProfiles = { ...state.profiles };

  const upsertProfile = (u: {
    userKey: string;
    uniqueId: string;
    nickname: string;
    avatarUrl: string | null;
    lastUpdatedAt: number;
  }) => {
    const prev = nextProfiles[u.userKey];
    nextProfiles[u.userKey] = {
      userKey: u.userKey,
      uniqueId: u.uniqueId || prev?.uniqueId || u.userKey,
      nickname: u.nickname || prev?.nickname || u.uniqueId || 'Espectador',
      avatarUrl: u.avatarUrl || prev?.avatarUrl || null,
      lastUpdatedAt: Math.max(u.lastUpdatedAt, prev?.lastUpdatedAt ?? 0),
    };
  };

  // Build Likes map (server base - round baseline + bonuses)
  const likesMap = new Map<
    string,
    {
      userKey: string;
      uniqueId: string;
      nickname: string;
      avatarUrl: string | null;
      baseScore: number;
      bonusScore: number;
      lastUpdatedAt: number;
    }
  >();

  for (const item of params.likeRankings) {
    upsertProfile(item);
    const baseline = state.baselines.likes[item.userKey] ?? 0;
    const baseScore = Math.max(0, item.likeCount - baseline);
    const bonusScore = state.bonuses.likes[item.userKey] ?? 0;
    likesMap.set(item.userKey, {
      userKey: item.userKey,
      uniqueId: item.uniqueId,
      nickname: item.nickname,
      avatarUrl: item.avatarUrl,
      baseScore,
      bonusScore,
      lastUpdatedAt: item.lastUpdatedAt,
    });
  }
  for (const [userKey, bonusScore] of Object.entries(state.bonuses.likes)) {
    if (bonusScore <= 0 || likesMap.has(userKey)) continue;
    const p = nextProfiles[userKey];
    if (!p) continue;
    likesMap.set(userKey, {
      userKey,
      uniqueId: p.uniqueId,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      baseScore: 0,
      bonusScore,
      lastUpdatedAt: p.lastUpdatedAt,
    });
  }

  // Build Shares map
  const sharesMap = new Map<
    string,
    {
      userKey: string;
      uniqueId: string;
      nickname: string;
      avatarUrl: string | null;
      baseScore: number;
      bonusScore: number;
      lastUpdatedAt: number;
    }
  >();

  for (const item of params.shareRankings) {
    upsertProfile(item);
    const baseline = state.baselines.shares[item.userKey] ?? 0;
    const baseScore = Math.max(0, item.shareCount - baseline);
    const bonusScore = state.bonuses.shares[item.userKey] ?? 0;
    sharesMap.set(item.userKey, {
      userKey: item.userKey,
      uniqueId: item.uniqueId,
      nickname: item.nickname,
      avatarUrl: item.avatarUrl,
      baseScore,
      bonusScore,
      lastUpdatedAt: item.lastUpdatedAt,
    });
  }
  for (const [userKey, bonusScore] of Object.entries(state.bonuses.shares)) {
    if (bonusScore <= 0 || sharesMap.has(userKey)) continue;
    const p = nextProfiles[userKey];
    if (!p) continue;
    sharesMap.set(userKey, {
      userKey,
      uniqueId: p.uniqueId,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      baseScore: 0,
      bonusScore,
      lastUpdatedAt: p.lastUpdatedAt,
    });
  }

  // Build Coins map
  const coinsMap = new Map<
    string,
    {
      userKey: string;
      uniqueId: string;
      nickname: string;
      avatarUrl: string | null;
      baseScore: number;
      bonusScore: number;
      lastUpdatedAt: number;
    }
  >();

  for (const item of params.coinRankings) {
    upsertProfile(item);
    const baseline = state.baselines.coins[item.userKey] ?? 0;
    const baseScore = Math.max(0, item.coins - baseline);
    const bonusScore = state.bonuses.coins[item.userKey] ?? 0;
    coinsMap.set(item.userKey, {
      userKey: item.userKey,
      uniqueId: item.uniqueId,
      nickname: item.nickname,
      avatarUrl: item.avatarUrl,
      baseScore,
      bonusScore,
      lastUpdatedAt: item.lastUpdatedAt,
    });
  }
  for (const [userKey, bonusScore] of Object.entries(state.bonuses.coins)) {
    if (bonusScore <= 0 || coinsMap.has(userKey)) continue;
    const p = nextProfiles[userKey];
    if (!p) continue;
    coinsMap.set(userKey, {
      userKey,
      uniqueId: p.uniqueId,
      nickname: p.nickname,
      avatarUrl: p.avatarUrl,
      baseScore: 0,
      bonusScore,
      lastUpdatedAt: p.lastUpdatedAt,
    });
  }

  const likesEntries = buildRankedList(
    Array.from(likesMap.values()),
    state.previousRanks.likes,
    state.crownWinsByUserKey,
    state.turboUntilByUserKey,
    nowMs,
  );
  const sharesEntries = buildRankedList(
    Array.from(sharesMap.values()),
    state.previousRanks.shares,
    state.crownWinsByUserKey,
    state.turboUntilByUserKey,
    nowMs,
  );
  const coinsEntries = buildRankedList(
    Array.from(coinsMap.values()),
    state.previousRanks.coins,
    state.crownWinsByUserKey,
    state.turboUntilByUserKey,
    nowMs,
  );

  // Detect leader overtake
  let nextOvertake: ArenaOvertakeAlert | null = state.activeOvertake;
  const checkLeaderSwap = (category: RankingCategory, list: ArenaCompetitorEntry[]) => {
    const currentLeader = list[0];
    if (!currentLeader) return;
    const prevLeaderKey = state.lastLeaders[category];
    if (emitOvertakes && prevLeaderKey && prevLeaderKey !== currentLeader.userKey) {
      const prevLeaderProfile = nextProfiles[prevLeaderKey];
      const catLabel = getCategoryLabelPtBr(category);
      nextOvertake = {
        id: `ov_${category}_${currentLeader.userKey}_${nowMs}`,
        category,
        kind: 'new_leader',
        userKey: currentLeader.userKey,
        nickname: currentLeader.nickname,
        uniqueId: currentLeader.uniqueId,
        avatarUrl: currentLeader.avatarUrl,
        previousLeaderName: prevLeaderProfile?.nickname ?? null,
        newRank: 1,
        score: currentLeader.score,
        message: prevLeaderProfile
          ? `${currentLeader.nickname} assumiu o #1 de ${catLabel} passando ${prevLeaderProfile.nickname}!`
          : `${currentLeader.nickname} assumiu o #1 de ${catLabel}!`,
        createdAt: nowMs,
      };
      effects.push({ kind: 'overtake_leader', category });
    }
  };

  checkLeaderSwap('likes', likesEntries);
  checkLeaderSwap('shares', sharesEntries);
  checkLeaderSwap('coins', coinsEntries);

  const nextPrevRanks = {
    likes: Object.fromEntries(likesEntries.map((e) => [e.userKey, e.rank])),
    shares: Object.fromEntries(sharesEntries.map((e) => [e.userKey, e.rank])),
    coins: Object.fromEntries(coinsEntries.map((e) => [e.userKey, e.rank])),
  };

  const nextLastLeaders = {
    likes: likesEntries[0]?.userKey ?? state.lastLeaders.likes,
    shares: sharesEntries[0]?.userKey ?? state.lastLeaders.shares,
    coins: coinsEntries[0]?.userKey ?? state.lastLeaders.coins,
  };

  return {
    state: {
      ...state,
      likesEntries,
      sharesEntries,
      coinsEntries,
      profiles: nextProfiles,
      previousRanks: nextPrevRanks,
      lastLeaders: nextLastLeaders,
      multiCrownLeader: computeMultiCrownLeader(likesEntries, sharesEntries, coinsEntries),
      activeOvertake: nextOvertake,
    },
    effects,
  };
}

function findViewerRankSummary(
  state: ArenaMatchState,
  userKey: string,
): {
  bestCategory: RankingCategory;
  bestRank: number;
  summaryText: string;
} {
  const findInfo = (entries: readonly ArenaCompetitorEntry[], label: string, cat: RankingCategory) => {
    const found = entries.find((e) => e.userKey === userKey);
    if (found) {
      return {
        cat,
        rank: found.rank,
        text: `${label} #${found.rank}`,
      };
    }
    const tenth = entries[TOP_RANKING_LIMIT - 1];
    const cutoffHint = tenth ? `${label} fora (Top 10: ${tenth.score})` : `${label} —`;
    return {
      cat,
      rank: 99,
      text: cutoffHint,
    };
  };

  const l = findInfo(state.likesEntries, 'Curtidas', 'likes');
  const s = findInfo(state.sharesEntries, 'Compart.', 'shares');
  const c = findInfo(state.coinsEntries, 'Moedas', 'coins');

  const best = [l, s, c].sort((a, b) => a.rank - b.rank)[0];
  return {
    bestCategory: best.cat,
    bestRank: best.rank,
    summaryText: `${l.text} · ${s.text} · ${c.text}`,
  };
}

export function processArenaLiveEvent(
  state: ArenaMatchState,
  event: LiveEventItem,
  opts: {
    settings: ArenaSettings;
    giftRules: ArenaGiftRule[];
    serverLikes: readonly LikeRankingEntry[];
    serverShares: readonly ShareRankingEntry[];
    serverCoins: readonly CoinRankingEntry[];
    nowMs?: number;
  },
): { state: ArenaMatchState; effects: ArenaEffectTrigger[] } {
  if (state.matchPhase !== 'active' || !event.user) {
    return { state, effects: [] };
  }

  const nowMs = opts.nowMs ?? event.timestamp ?? Date.now();
  const userKey = normalizeUserKey(event.user.uniqueId, event.user.userId);
  const nickname = event.user.nickname || event.user.uniqueId || 'Espectador';
  const uniqueId = event.user.uniqueId || nickname;
  const avatarUrl = event.user.avatarUrl ?? null;

  let nextState: ArenaMatchState = {
    ...state,
    profiles: {
      ...state.profiles,
      [userKey]: {
        userKey,
        uniqueId,
        nickname,
        avatarUrl: avatarUrl || state.profiles[userKey]?.avatarUrl || null,
        lastUpdatedAt: nowMs,
      },
    },
    bonuses: {
      likes: { ...state.bonuses.likes },
      shares: { ...state.bonuses.shares },
      coins: { ...state.bonuses.coins },
    },
    turboUntilByUserKey: { ...state.turboUntilByUserKey },
    recentFeed: [...state.recentFeed],
  };

  const pushPulse = (
    category: RankingCategory | 'follow' | 'chat',
    actionLabel: string,
  ) => {
    nextState.recentFeed = [
      {
        id: `pulse_${event.id}_${nowMs}`,
        category,
        nickname,
        uniqueId,
        avatarUrl: nextState.profiles[userKey]?.avatarUrl ?? null,
        actionLabel,
        timestamp: nowMs,
      },
      ...nextState.recentFeed,
    ].slice(0, 6);
  };

  const extraEffects: ArenaEffectTrigger[] = [];

  if (event.type === 'like') {
    const addedLikes = Math.max(1, Number(event.meta?.likeCount) || 1);
    const activeTurbo = nextState.turboUntilByUserKey[userKey];
    if (activeTurbo && activeTurbo.untilMs > nowMs && activeTurbo.multiplier > 1) {
      const bonusDelta = addedLikes * (activeTurbo.multiplier - 1);
      nextState.bonuses.likes[userKey] = (nextState.bonuses.likes[userKey] ?? 0) + bonusDelta;
    }
    // If server snapshot hasn't caught up with this exact like yet, ensure immediate responsiveness
    const serverHasUser = opts.serverLikes.some((e) => e.userKey === userKey);
    if (!serverHasUser) {
      nextState.bonuses.likes[userKey] = (nextState.bonuses.likes[userKey] ?? 0) + addedLikes;
    }
  } else if (event.type === 'social') {
    const action = (event.meta?.socialAction || event.eventName || '').toLowerCase();
    if (action.includes('share')) {
      const serverHasShare = opts.serverShares.some((e) => e.userKey === userKey);
      if (!serverHasShare) {
        nextState.bonuses.shares[userKey] = (nextState.bonuses.shares[userKey] ?? 0) + 1;
      }
      if (opts.settings.shareBonusLikes > 0) {
        nextState.bonuses.likes[userKey] =
          (nextState.bonuses.likes[userKey] ?? 0) + opts.settings.shareBonusLikes;
      }
      pushPulse(
        'shares',
        opts.settings.shareBonusLikes > 0
          ? `Compartilhou (+1 Compart. · +${opts.settings.shareBonusLikes} Curtidas)`
          : 'Compartilhou (+1 no Ranking)',
      );
      extraEffects.push({ kind: 'share_surge', category: 'shares' });
    } else if (action.includes('follow')) {
      if (opts.settings.followBonusLikes > 0) {
        nextState.bonuses.likes[userKey] =
          (nextState.bonuses.likes[userKey] ?? 0) + opts.settings.followBonusLikes;
      }
      pushPulse(
        'follow',
        opts.settings.followBonusLikes > 0
          ? `Novo Seguidor (+${opts.settings.followBonusLikes} Curtidas)`
          : 'Começou a seguir a live',
      );
    }
  } else if (event.type === 'gift') {
    const deltaDiamonds = Math.max(
      0,
      Number(event.meta?.deltaDiamonds ?? event.meta?.diamondCount) || 0,
    );
    const serverHasCoins = opts.serverCoins.some((e) => e.userKey === userKey);
    if (!serverHasCoins && deltaDiamonds > 0) {
      nextState.bonuses.coins[userKey] = (nextState.bonuses.coins[userKey] ?? 0) + deltaDiamonds;
    }

    const matchedRule = matchArenaGiftRule(opts.giftRules, {
      giftId: event.meta?.giftId,
      giftName: event.meta?.giftName,
      diamondCount: deltaDiamonds || event.meta?.unitDiamonds || 1,
    });
    const repeat = Math.max(1, Number(event.meta?.deltaCount ?? event.meta?.repeatCount) || 1);
    const giftName = matchedRule?.selectedGiftName || event.meta?.giftName || 'Presente';

    if (matchedRule) {
      const scaledBonus = Math.min(2000, matchedRule.bonusPoints * repeat);
      if (matchedRule.effectType === 'likes_turbo') {
        nextState.bonuses.likes[userKey] = (nextState.bonuses.likes[userKey] ?? 0) + scaledBonus;
        nextState.turboUntilByUserKey[userKey] = {
          untilMs: nowMs + matchedRule.turboDurationSec * 1000,
          multiplier: Math.max(2, opts.settings.turboMultiplier),
        };
        pushPulse('likes', `${giftName} · Turbo ${opts.settings.turboMultiplier}× (+${scaledBonus})`);
      } else if (matchedRule.effectType === 'share_boost') {
        const shareBonus = Math.min(100, Math.max(1, matchedRule.bonusPoints) * repeat);
        nextState.bonuses.shares[userKey] =
          (nextState.bonuses.shares[userKey] ?? 0) + shareBonus;
        pushPulse('shares', `${giftName} · +${shareBonus} Compart.`);
        extraEffects.push({ kind: 'share_surge', category: 'shares' });
      } else if (matchedRule.effectType === 'crown_shock') {
        nextState.bonuses.likes[userKey] = (nextState.bonuses.likes[userKey] ?? 0) + scaledBonus;
        nextState.bonuses.shares[userKey] = (nextState.bonuses.shares[userKey] ?? 0) + repeat * 2;
        nextState.turboUntilByUserKey[userKey] = {
          untilMs: nowMs + matchedRule.turboDurationSec * 1000,
          multiplier: 2,
        };
        nextState.activeOvertake = {
          id: `shock_${event.id}_${nowMs}`,
          category: 'coins',
          kind: 'crown_shock',
          userKey,
          nickname,
          uniqueId,
          avatarUrl: nextState.profiles[userKey]?.avatarUrl ?? null,
          previousLeaderName: null,
          newRank: 1,
          score: deltaDiamonds,
          message: `${nickname} enviou ${giftName} e lançou um DESAFIO DE COROA na Arena!`,
          createdAt: nowMs,
        };
        pushPulse('coins', `${giftName} · Desafio de Coroa`);
        extraEffects.push({ kind: 'gift_shock', category: 'coins' });
      } else if (matchedRule.effectType === 'mega_frenzy') {
        nextState.bonuses.likes[userKey] = (nextState.bonuses.likes[userKey] ?? 0) + scaledBonus;
        nextState.bonuses.shares[userKey] =
          (nextState.bonuses.shares[userKey] ?? 0) + repeat * 5;
        nextState.turboUntilByUserKey[userKey] = {
          untilMs: nowMs + matchedRule.turboDurationSec * 1000,
          multiplier: 3,
        };
        nextState.activeOvertake = {
          id: `mega_${event.id}_${nowMs}`,
          category: 'coins',
          kind: 'mega_frenzy',
          userKey,
          nickname,
          uniqueId,
          avatarUrl: nextState.profiles[userKey]?.avatarUrl ?? null,
          previousLeaderName: null,
          newRank: 1,
          score: deltaDiamonds,
          message: `CHUVA SUPREMA! ${nickname} enviou ${giftName} com Turbo 3× ativado!`,
          createdAt: nowMs,
        };
        pushPulse('coins', `${giftName} · Chuva Suprema 3×`);
        extraEffects.push({ kind: 'gift_mega', category: 'coins' });
      }
    } else if (deltaDiamonds > 0) {
      pushPulse('coins', `${giftName} (+${deltaDiamonds} moedas)`);
    }
  } else if (event.type === 'chat') {
    const rawMsg = (event.message || '').trim();
    const lowerMsg = rawMsg.toLowerCase();
    const isRankCmd =
      opts.settings.enableChatRankCommand &&
      /^!(rank|pos|ranking|top|eu)\b/.test(lowerMsg);

    if (isRankCmd) {
      const summary = findViewerRankSummary(nextState, userKey);
      nextState.activeChatVoice = {
        id: `cmd_${event.id}_${nowMs}`,
        userKey,
        nickname,
        uniqueId,
        avatarUrl: nextState.profiles[userKey]?.avatarUrl ?? null,
        category: summary.bestCategory,
        rank: summary.bestRank <= 10 ? summary.bestRank : 0,
        badgeLabel: summary.bestRank <= 10 ? `Top ${summary.bestRank}` : 'Consulta !rank',
        message: summary.summaryText,
        isCommandReply: true,
        timestamp: nowMs,
      };
      pushPulse('chat', `Consultou !rank`);
    } else if (opts.settings.enableChatTop10Spotlight && rawMsg.length > 0) {
      const summary = findViewerRankSummary(nextState, userKey);
      if (summary.bestRank <= TOP_RANKING_LIMIT) {
        const catLabel = getCategoryLabelPtBr(summary.bestCategory);
        nextState.activeChatVoice = {
          id: `voice_${event.id}_${nowMs}`,
          userKey,
          nickname,
          uniqueId,
          avatarUrl: nextState.profiles[userKey]?.avatarUrl ?? null,
          category: summary.bestCategory,
          rank: summary.bestRank,
          badgeLabel: `#${summary.bestRank} ${catLabel}`,
          message: rawMsg.slice(0, 110),
          isCommandReply: false,
          timestamp: nowMs,
        };
      }
    }
  }

  const rebuilt = rebuildArenaLeaderboards(nextState, {
    likeRankings: opts.serverLikes,
    shareRankings: opts.serverShares,
    coinRankings: opts.serverCoins,
    nowMs,
    emitOvertakes: true,
  });

  return {
    state: rebuilt.state,
    effects: [...extraEffects, ...rebuilt.effects],
  };
}

export function stepArenaTimers(
  state: ArenaMatchState,
  dtMs: number,
  opts: {
    settings: ArenaSettings;
    serverLikes: readonly LikeRankingEntry[];
    serverShares: readonly ShareRankingEntry[];
    serverCoins: readonly CoinRankingEntry[];
    nowMs?: number;
  },
): { state: ArenaMatchState; effects: ArenaEffectTrigger[] } {
  const nowMs = opts.nowMs ?? Date.now();
  const safeDt = Math.max(0, Math.min(1000, dtMs));
  const effects: ArenaEffectTrigger[] = [];

  // Expire overtake banner after 5.5s and chat voice banner after 6s
  let activeOvertake = state.activeOvertake;
  if (activeOvertake && nowMs - activeOvertake.createdAt >= 5500) {
    activeOvertake = null;
  }
  let activeChatVoice = state.activeChatVoice;
  if (activeChatVoice && nowMs - activeChatVoice.timestamp >= 6000) {
    activeChatVoice = null;
  }

  if (state.matchPhase === 'victory') {
    const nextVictoryMs = Math.max(0, state.victoryRemainingMs - safeDt);
    if (nextVictoryMs <= 0) {
      const nextRound = startNewArenaRound(
        {
          ...state,
          activeOvertake: null,
          activeChatVoice: null,
        },
        {
          roundDurationSec: opts.settings.roundDurationSec,
          resetRankings: opts.settings.resetRankingsPerRound,
          serverLikes: opts.serverLikes,
          serverShares: opts.serverShares,
          serverCoins: opts.serverCoins,
          preserveCrownWins: true,
        },
      );
      return { state: nextRound, effects };
    }
    return {
      state: {
        ...state,
        activeOvertake,
        activeChatVoice,
        victoryRemainingMs: nextVictoryMs,
      },
      effects,
    };
  }

  // Continuous mode (roundDurationMs === 0) never expires
  if (state.roundDurationMs <= 0) {
    if (activeOvertake !== state.activeOvertake || activeChatVoice !== state.activeChatVoice) {
      return {
        state: { ...state, activeOvertake, activeChatVoice },
        effects,
      };
    }
    return { state, effects };
  }

  const prevRemainingSec = Math.ceil(state.roundRemainingMs / 1000);
  const nextRemainingMs = Math.max(0, state.roundRemainingMs - safeDt);
  const nextRemainingSec = Math.ceil(nextRemainingMs / 1000);

  if (nextRemainingSec > 0 && nextRemainingSec <= 10 && nextRemainingSec < prevRemainingSec) {
    effects.push({ kind: 'countdown_tick' });
  }

  if (nextRemainingMs <= 0) {
    const likesWinner = state.likesEntries[0] ?? null;
    const sharesWinner = state.sharesEntries[0] ?? null;
    const coinsWinner = state.coinsEntries[0] ?? null;
    const nextCrownWins = { ...state.crownWinsByUserKey };
    const winnersSet = new Set<string>();
    if (likesWinner) winnersSet.add(likesWinner.userKey);
    if (sharesWinner) winnersSet.add(sharesWinner.userKey);
    if (coinsWinner) winnersSet.add(coinsWinner.userKey);
    for (const wk of winnersSet) {
      nextCrownWins[wk] = (nextCrownWins[wk] ?? 0) + 1;
    }

    effects.push({ kind: 'victory' });
    return {
      state: {
        ...state,
        matchPhase: 'victory',
        roundRemainingMs: 0,
        victoryRemainingMs: VICTORY_CELEBRATION_MS,
        crownWinsByUserKey: nextCrownWins,
        activeOvertake: null,
        activeChatVoice: null,
        lastRoundWinners: {
          likes: likesWinner,
          shares: sharesWinner,
          coins: coinsWinner,
        },
      },
      effects,
    };
  }

  if (
    nextRemainingMs !== state.roundRemainingMs ||
    activeOvertake !== state.activeOvertake ||
    activeChatVoice !== state.activeChatVoice
  ) {
    return {
      state: {
        ...state,
        roundRemainingMs: nextRemainingMs,
        activeOvertake,
        activeChatVoice,
      },
      effects,
    };
  }

  return { state, effects };
}

export function formatArenaClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
