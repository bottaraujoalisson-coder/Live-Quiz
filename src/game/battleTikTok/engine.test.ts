import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeDisputeForce,
  createEmptyBattleTikTokState,
  createShowcaseBattleTikTokState,
  formatBattleTikTokClock,
  processBattleTikTokCoinEvent,
  processBattleTikTokLikeEvent,
  processBattleTikTokSocialOrMemberEvent,
  resolveBattleTikTokRound,
  resolveParticipantChampionFrame,
  startNextBattleTikTokRound,
  syncBattleTikTokLiveMetrics,
  syncBattleTikTokServerRankings,
  stepBattleTikTokTimer,
} from './engine';

test('Batle Tik Tok showcase state matches layout reference values and proportions', () => {
  const state = createShowcaseBattleTikTokState();

  assert.equal(state.gameTitle, 'BATLE TIK TOK');
  assert.equal(state.isShowcaseDemo, true);
  assert.equal(formatBattleTikTokClock(state.remainingMs), '05:00');
  assert.equal(state.topCoinsWinner.wins, 25);
  assert.equal(state.topLikesWinner.wins, 18);

  // Arena 3A — Moedas: Jogador A (1.250) vs Jogador B (980) => 56% x 44%
  assert.equal(state.arenaCoins.fighterLeft.score, 1250);
  assert.equal(state.arenaCoins.fighterRight.score, 980);
  assert.equal(state.arenaCoins.leftPct, 56);
  assert.equal(state.arenaCoins.rightPct, 44);

  // Arena 3B — Curtidas: Jogador C (8.400) vs Jogador D (6.200) => 58% x 42%
  assert.equal(state.arenaLikes.fighterLeft.score, 8400);
  assert.equal(state.arenaLikes.fighterRight.score, 6200);
  assert.equal(state.arenaLikes.leftPct, 58);
  assert.equal(state.arenaLikes.rightPct, 42);

  // Rankings Gerais: 10 posições em cada tabela e X1 unificado para o mesmo participante
  assert.equal(state.coinsRankings.length, 10);
  assert.equal(state.likesRankings.length, 10);
  for (let i = 0; i < 10; i++) {
    const coinRow = state.coinsRankings[i];
    const likeRow = state.likesRankings.find((r) => r.userKey === coinRow.userKey);
    assert.ok(likeRow, `Participante ${coinRow.userKey} presente nos dois rankings`);
    assert.equal(
      coinRow.x1Wins,
      likeRow.x1Wins,
      'X1 deve ser a mesma estatística do participante nos dois rankings',
    );
  }
});

test('Real TikTok Live server rankings (coinRankings & likeRankings) populate Arena 3A, Arena 3B, and Top 10 tables and automatically clear demo data', () => {
  let state = createShowcaseBattleTikTokState();
  assert.equal(state.isShowcaseDemo, true);

  // Espectadores reais da Live com 5 moedas, 2 moedas, 30 curtidas e 20 curtidas chegam do servidor TikTok Live
  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [
      {
        rank: 1,
        userKey: 'lucas_tiktok',
        uniqueId: 'lucas_tiktok',
        nickname: 'Lucas Live',
        avatarUrl: 'https://example.com/lucas.jpg',
        coins: 5,
        officialCoins: 5,
        sessionCoins: 5,
        giftCount: 5,
        lastUpdatedAt: 1000,
      },
      {
        rank: 2,
        userKey: 'ana_tiktok',
        uniqueId: 'ana_tiktok',
        nickname: 'Ana Rosa',
        avatarUrl: 'https://example.com/ana.jpg',
        coins: 2,
        officialCoins: 2,
        sessionCoins: 2,
        giftCount: 2,
        lastUpdatedAt: 900,
      },
    ],
    likeRankings: [
      {
        rank: 1,
        userKey: 'pedro_likes',
        uniqueId: 'pedro_likes',
        nickname: 'Pedro Fã',
        avatarUrl: 'https://example.com/pedro.jpg',
        likeCount: 30,
        eventsCount: 3,
        lastUpdatedAt: 1000,
      },
      {
        rank: 2,
        userKey: 'bia_likes',
        uniqueId: 'bia_likes',
        nickname: 'Bia Top',
        avatarUrl: 'https://example.com/bia.jpg',
        likeCount: 20,
        eventsCount: 2,
        lastUpdatedAt: 900,
      },
    ],
  });

  // Dados de demonstração foram substituídos pelos espectadores reais da Live
  assert.equal(state.isShowcaseDemo, false);
  assert.equal(state.coinsRankings.length, 2);
  assert.equal(state.coinsRankings[0].nickname, 'Lucas Live');
  assert.equal(state.coinsRankings[0].score, 5);
  assert.equal(state.coinsRankings[1].nickname, 'Ana Rosa');
  assert.equal(state.coinsRankings[1].score, 2);

  // Arena 3A — Moedas coloca Lucas Live (5) vs Ana Rosa (2) => 71% x 29%
  assert.equal(state.arenaCoins.fighterLeft.nickname, 'Lucas Live');
  assert.equal(state.arenaCoins.fighterLeft.score, 5);
  assert.equal(state.arenaCoins.fighterRight.nickname, 'Ana Rosa');
  assert.equal(state.arenaCoins.fighterRight.score, 2);
  assert.equal(state.arenaCoins.leftPct, 71);
  assert.equal(state.arenaCoins.rightPct, 29);

  // Arena 3B — Curtidas coloca Pedro Fã (30) vs Bia Top (20) => 60% x 40%
  assert.equal(state.arenaLikes.fighterLeft.nickname, 'Pedro Fã');
  assert.equal(state.arenaLikes.fighterLeft.score, 30);
  assert.equal(state.arenaLikes.fighterRight.nickname, 'Bia Top');
  assert.equal(state.arenaLikes.fighterRight.score, 20);
  assert.equal(state.arenaLikes.leftPct, 60);
  assert.equal(state.arenaLikes.rightPct, 40);
});

test('Real-time WebSocket event followed by server snapshot sync does not double-count coins or likes', () => {
  let state = createEmptyBattleTikTokState();

  // 1. Evento instantâneo via WebSocket: Lucas envia 10 moedas
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'lucas_tiktok',
    nickname: 'Lucas Live',
    coins: 10,
    isRealLiveEvent: true,
  });
  assert.equal(state.coinsRankings[0].score, 10);

  // 2. Snapshot do servidor chega logo depois confirmando coins = 10 para Lucas
  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [
      {
        rank: 1,
        userKey: 'lucas_tiktok',
        uniqueId: 'lucas_tiktok',
        nickname: 'Lucas Live',
        avatarUrl: null,
        coins: 10,
        officialCoins: 10,
        sessionCoins: 10,
        giftCount: 1,
        lastUpdatedAt: 2000,
      },
    ],
    likeRankings: [],
  });

  // Pontuação permanece 10 (sem duplicação para 20)
  assert.equal(state.coinsRankings[0].score, 10);
  assert.equal(state.arenaCoins.fighterLeft.score, 10);
});

test('Arena 3A (Moedas) and Arena 3B (Curtidas) update independently in real time', () => {
  let state = createShowcaseBattleTikTokState();

  const likesBefore = { ...state.arenaLikes };
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'jogador_2',
    nickname: 'JOGADOR B',
    coins: 1020,
    targetSide: 'right',
  });

  assert.equal(state.arenaCoins.fighterRight.score, 2000);
  const expectedCoinsForce = computeDisputeForce(1250, 2000);
  assert.equal(state.arenaCoins.leftPct, expectedCoinsForce.leftPct);
  assert.equal(state.arenaCoins.rightPct, expectedCoinsForce.rightPct);

  assert.equal(state.arenaLikes.fighterLeft.score, likesBefore.fighterLeft.score);
  assert.equal(state.arenaLikes.fighterRight.score, likesBefore.fighterRight.score);
  assert.equal(state.arenaLikes.leftPct, likesBefore.leftPct);

  const coinsAfterFirst = { ...state.arenaCoins };
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'jogador_4',
    nickname: 'JOGADOR D',
    likes: 3800,
    targetSide: 'right',
  });

  assert.equal(state.arenaLikes.fighterRight.score, 10000);
  assert.equal(state.arenaCoins.fighterLeft.score, coinsAfterFirst.fighterLeft.score);
  assert.equal(state.arenaCoins.fighterRight.score, coinsAfterFirst.fighterRight.score);
});

test('Round expiration resolves winners, clears Top 10 tables, populates roundSummary with Top 3, and starts Round 2 on startNextBattleTikTokRound', () => {
  let state = createShowcaseBattleTikTokState();
  const initialX1Player1 = state.participants['jogador_1'].x1Wins;
  const initialX1Player3 = state.participants['jogador_3'].x1Wins;

  state = stepBattleTikTokTimer(state, 300_000, Date.now());

  assert.equal(state.phase, 'celebration');
  assert.equal(state.celebrationRemainingMs, 15_000);
  assert.equal(state.arenaCoins.lastWinnerUserKey, 'jogador_1');
  assert.equal(state.arenaLikes.lastWinnerUserKey, 'jogador_3');

  // Tabelas de ranking zeram após o término da rodada
  assert.equal(state.coinsRankings.length, 0);
  assert.equal(state.likesRankings.length, 0);
  assert.equal(state.arenaCoins.fighterLeft.score, 0);
  assert.equal(state.arenaCoins.fighterRight.score, 0);

  // Resumo da rodada preserva vencedores (com X1 incrementado) e Top 3 de cada ranking
  assert.ok(state.roundSummary);
  assert.equal(state.roundSummary.roundNumber, 1);
  assert.equal(state.roundSummary.coinsWinner?.userKey, 'jogador_1');
  assert.equal(state.roundSummary.coinsWinner?.x1Wins, initialX1Player1 + 1);
  assert.equal(state.roundSummary.likesWinner?.userKey, 'jogador_3');
  assert.equal(state.roundSummary.likesWinner?.x1Wins, initialX1Player3 + 1);
  assert.equal(state.roundSummary.top3Coins.length, 3);
  assert.equal(state.roundSummary.top3Coins[0].userKey, 'jogador_1');
  assert.equal(state.roundSummary.top3Likes.length, 3);
  assert.equal(state.roundSummary.top3Likes[0].userKey, 'jogador_3');

  // X1 acumulado do participante permanece preservado para as próximas rodadas
  assert.equal(state.participants['jogador_1'].x1Wins, initialX1Player1 + 1);
  assert.equal(state.participants['jogador_3'].x1Wins, initialX1Player3 + 1);

  // Timer automático de 15s permanece no resumo após 5s (restando 10s)
  const stillCelebration = stepBattleTikTokTimer(state, 5000, Date.now());
  assert.equal(stillCelebration.phase, 'celebration');
  assert.equal(stillCelebration.celebrationRemainingMs, 10_000);
  assert.ok(stillCelebration.roundSummary);

  // Ao completar os 15s (mais 10s), inicia automaticamente a Rodada #2 e reinicia o timer
  const autoNextRound = stepBattleTikTokTimer(stillCelebration, 10_000, Date.now());
  assert.equal(autoNextRound.phase, 'active');
  assert.equal(autoNextRound.roundNumber, 2);
  assert.equal(autoNextRound.roundSummary, null);
  assert.equal(autoNextRound.celebrationRemainingMs, 0);
  assert.equal(autoNextRound.remainingMs, state.roundDurationMs);

  // Também continua possível antecipar manualmente via startNextBattleTikTokRound
  state = startNextBattleTikTokRound(state);
  assert.equal(state.phase, 'active');
  assert.equal(state.roundNumber, 2);
  assert.equal(state.roundSummary, null);
  assert.equal(state.remainingMs, state.roundDurationMs);
});

test('Overtaking in TOP 10 rankings records exact positive and negative rankDelta movements', () => {
  let state = createShowcaseBattleTikTokState();

  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'jogador_3',
    nickname: 'Jogador 3',
    coins: 1200,
  });

  const newFirst = state.coinsRankings[0];
  const newSecond = state.coinsRankings[1];
  assert.equal(newFirst.userKey, 'jogador_3');
  assert.equal(newFirst.rank, 1);
  assert.equal(newFirst.rankDelta, 2);

  assert.equal(newSecond.userKey, 'jogador_1');
  assert.equal(newSecond.rank, 2);
  assert.equal(newSecond.rankDelta, -1);
});

test('Preserves rich display nickname across Arena and Top 10 even if a later snapshot only carries raw uniqueId', () => {
  let state = createEmptyBattleTikTokState();

  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'd8ban8',
    nickname: 'SEBASTIAO🔥',
    likes: 50,
    isRealLiveEvent: true,
  });

  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [
      {
        rank: 1,
        userKey: 'd8ban8',
        uniqueId: 'd8ban8',
        nickname: 'd8ban8',
        avatarUrl: null,
        coins: 25,
        officialCoins: 25,
        sessionCoins: 25,
        giftCount: 1,
        lastUpdatedAt: 2000,
      },
    ],
    likeRankings: [
      {
        rank: 1,
        userKey: 'd8ban8',
        uniqueId: 'd8ban8',
        nickname: 'd8ban8',
        avatarUrl: null,
        likeCount: 50,
        eventsCount: 1,
        lastUpdatedAt: 2000,
      },
    ],
  });

  assert.equal(state.arenaCoins.fighterLeft.nickname, 'SEBASTIAO🔥');
  assert.equal(state.arenaLikes.fighterLeft.nickname, 'SEBASTIAO🔥');
  assert.equal(state.coinsRankings[0].nickname, 'SEBASTIAO🔥');
  assert.equal(state.likesRankings[0].nickname, 'SEBASTIAO🔥');
});

test('Each round resets arena placar to 0x0, counts +1 win for the round winner, and keeps Round 2 starting from 0 on server sync', () => {
  let state = createEmptyBattleTikTokState();

  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [
      {
        rank: 1,
        userKey: 'alice',
        uniqueId: 'alice',
        nickname: 'Alice',
        avatarUrl: null,
        coins: 300,
        officialCoins: 300,
        sessionCoins: 300,
        giftCount: 3,
        lastUpdatedAt: 1000,
      },
      {
        rank: 2,
        userKey: 'bob',
        uniqueId: 'bob',
        nickname: 'Bob',
        avatarUrl: null,
        coins: 150,
        officialCoins: 150,
        sessionCoins: 150,
        giftCount: 2,
        lastUpdatedAt: 900,
      },
    ],
    likeRankings: [],
  });

  assert.equal(state.roundNumber, 1);
  assert.equal(state.arenaCoins.fighterLeft.score, 300);
  assert.equal(state.arenaCoins.fighterRight.score, 150);

  // Encerra Rodada 1 -> Alice ganha +1 vitória, placar e tabelas zeram, e resumo fica visível até iniciar próxima partida
  state = resolveBattleTikTokRound(state, 2000);
  assert.equal(state.phase, 'celebration');
  assert.equal(state.participants['alice'].coinsArenaWins, 1);
  assert.equal(state.participants['alice'].x1Wins, 1);
  assert.equal(state.coinsRankings.length, 0);
  assert.equal(state.arenaCoins.fighterLeft.score, 0);
  assert.equal(state.arenaCoins.fighterRight.score, 0);
  assert.equal(state.arenaCoins.leftPct, 50);
  assert.equal(state.arenaCoins.rightPct, 50);

  // Snapshot do servidor ainda com totais acumulados da sessão (300 e 150) não devolve placar antigo
  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [
      {
        rank: 1,
        userKey: 'alice',
        uniqueId: 'alice',
        nickname: 'Alice',
        avatarUrl: null,
        coins: 300,
        officialCoins: 300,
        sessionCoins: 300,
        giftCount: 3,
        lastUpdatedAt: 2500,
      },
      {
        rank: 2,
        userKey: 'bob',
        uniqueId: 'bob',
        nickname: 'Bob',
        avatarUrl: null,
        coins: 150,
        officialCoins: 150,
        sessionCoins: 150,
        giftCount: 2,
        lastUpdatedAt: 2500,
      },
    ],
    likeRankings: [],
  });

  assert.equal(state.arenaCoins.fighterLeft.score, 0);
  assert.equal(state.arenaCoins.fighterRight.score, 0);
  assert.equal(state.coinsRankings.length, 0);

  // Inicia Rodada 2 pelo botão
  state = startNextBattleTikTokRound(state);
  assert.equal(state.roundNumber, 2);
  assert.equal(state.phase, 'active');

  // Na Rodada 2, Bob envia +20 moedas (total 170, rodada 20) -> Arena mostra só os 20 da Rodada 2
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'bob',
    nickname: 'Bob',
    coins: 20,
    isRealLiveEvent: true,
    nowMs: 3000,
  });
  assert.equal(state.arenaCoins.fighterLeft.userKey, 'bob');
  assert.equal(state.arenaCoins.fighterLeft.score, 20);
  assert.equal(state.arenaCoins.fighterRight.score, 0);
  assert.equal(state.coinsRankings[0].score, 20);
});

test('Arena battle always pairs 1st vs 2nd of the current round even when a 3rd player overtakes', () => {
  let state = createEmptyBattleTikTokState();

  state = processBattleTikTokCoinEvent(state, { uniqueId: 'p1', nickname: 'P1', coins: 200, targetSide: 'left' });
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'p2', nickname: 'P2', coins: 100, targetSide: 'right' });
  assert.equal(state.arenaCoins.fighterLeft.userKey, 'p1');
  assert.equal(state.arenaCoins.fighterRight.userKey, 'p2');

  // 3º jogador (P3) pontua 250 e assume o 1º lugar -> Arena deve mostrar P3 (250) vs P1 (200)
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'p3', nickname: 'P3', coins: 250, targetSide: 'right' });
  const activeKeys = [state.arenaCoins.fighterLeft.userKey, state.arenaCoins.fighterRight.userKey].sort();
  assert.deepEqual(activeKeys, ['p1', 'p3']);
  const scores = [state.arenaCoins.fighterLeft.score, state.arenaCoins.fighterRight.score].sort((a, b) => b - a);
  assert.deepEqual(scores, [250, 200]);
});

test('TOP WINS only changes when a challenger strictly exceeds the current wins (tying does not replace the holder)', () => {
  let state = createEmptyBattleTikTokState();

  // Rodada 1: Alice vence (1 win) e assume TOP WINS MOEDAS
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 100 });
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 50 });
  state = resolveBattleTikTokRound(state, 1000);
  assert.equal(state.topCoinsWinner.userKey, 'alice');
  assert.equal(state.topCoinsWinner.wins, 1);

  // Rodada 2: Bob vence com mais moedas acumuladas (total 550 > 100) e EMPATA em 1 win -> Alice CONTINUA no TOP WINS!
  state = startNextBattleTikTokRound(state);
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 500 });
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 10 });
  state = resolveBattleTikTokRound(state, 2000);
  assert.equal(state.participants['bob'].coinsArenaWins, 1);
  assert.equal(state.topCoinsWinner.userKey, 'alice');
  assert.equal(state.topCoinsWinner.wins, 1);

  // Rodada 3: Bob vence novamente (2 wins > 1 win) -> Agora Bob PASSOU e assume TOP WINS!
  state = startNextBattleTikTokRound(state);
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 200 });
  state = resolveBattleTikTokRound(state, 3000);
  assert.equal(state.participants['bob'].coinsArenaWins, 2);
  assert.equal(state.topCoinsWinner.userKey, 'bob');
  assert.equal(state.topCoinsWinner.wins, 2);
});

test('Champion frame hierarchy gives Maior Campeão priority over Campeão da Rodada and persists across rounds', () => {
  let state = createEmptyBattleTikTokState();

  // Rodada 1: Alice vence Moedas (1 win) -> vira Maior Campeão Moedas e Campeã da Rodada Moedas
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 200 });
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 100 });
  // Carol vence Curtidas (1 win) -> vira Maior Campeão Curtidas
  state = processBattleTikTokLikeEvent(state, { uniqueId: 'carol', nickname: 'Carol', likes: 300 });
  state = resolveBattleTikTokRound(state, 1000);

  assert.equal(resolveParticipantChampionFrame(state, 'alice', 'coins'), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'alice', 'likes'), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'carol', 'likes'), 'grand_likes');
  assert.equal(resolveParticipantChampionFrame(state, 'bob', 'coins'), null);

  // Inicia Rodada 2: Alice e Carol mantêm molduras durante toda a partida
  state = startNextBattleTikTokRound(state);
  assert.equal(resolveParticipantChampionFrame(state, 'alice', 'coins'), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'carol', 'likes'), 'grand_likes');

  // Rodada 2: Bob vence Moedas (1 win, empata com Alice em 1) -> Alice continua Maior Campeão Moedas,
  // e Bob (não é Maior Campeão) recebe a moldura de Campeão da Rodada Moedas
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 400 });
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 50 });
  state = resolveBattleTikTokRound(state, 2000);

  assert.equal(state.topCoinsWinner.userKey, 'alice');
  assert.equal(resolveParticipantChampionFrame(state, 'alice', 'coins'), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'bob', 'coins'), 'round_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'bob', 'likes'), 'round_coins');

  // Inicia Rodada 3: Bob mantém a moldura de Campeão da Rodada e Alice mantém a de Maior Campeão
  state = startNextBattleTikTokRound(state);
  assert.equal(resolveParticipantChampionFrame(state, 'alice', 'coins'), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'bob', 'coins'), 'round_coins');

  // Se Carol (Maior Campeão Curtidas) também ganhar Moedas na Rodada 3 (1 win), ela mantém o emblema mais alto (grand_likes),
  // e Bob continua em 2º lugar nas vitórias diárias de Moedas mantendo o emblema Destaque (round_coins)
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'carol', nickname: 'Carol', coins: 900 });
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 100 });
  state = resolveBattleTikTokRound(state, 3000);
  assert.equal(resolveParticipantChampionFrame(state, 'carol', 'coins'), 'grand_likes');
  assert.equal(resolveParticipantChampionFrame(state, 'bob', 'coins'), 'round_coins');
});

test('Live engagement metrics, biggest single gift (not combos), and biggest combo update from live events and server snapshots', () => {
  let state = createEmptyBattleTikTokState();

  // Combo de 50 rosas de 1 moeda cada = 50 moedas totais, mas presente unitário = 1 moeda
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'rosa_user',
    nickname: 'RosaUser',
    avatarUrl: 'https://cdn.example/rosa-user.png',
    coins: 50,
    unitCoins: 1,
    giftName: 'Rosa',
    giftImageUrl: 'https://cdn.example/rosa.png',
    comboCount: 50,
    giftCountDelta: 50,
  });
  assert.equal(state.liveMetrics.biggestGift?.coins, 1);
  assert.equal(state.liveMetrics.biggestCombo?.comboCount, 50);
  assert.equal(state.liveMetrics.biggestCombo?.avatarUrl, 'https://cdn.example/rosa-user.png');

  // 1 único presente de 500 moedas supera o combo de 50 rosas como Maior Presente,
  // mas NÃO supera o combo de 50 como Maior Combo
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'ana',
    nickname: 'Ana',
    coins: 500,
    unitCoins: 500,
    giftName: 'Coração',
    giftImageUrl: 'https://cdn.example/coracao.png',
    comboCount: 1,
    giftCountDelta: 1,
  });
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'bruno',
    nickname: 'Bruno',
    likes: 120,
  });
  state = processBattleTikTokSocialOrMemberEvent(state, { kind: 'follow', delta: 2 });
  state = processBattleTikTokSocialOrMemberEvent(state, { kind: 'share', delta: 4 });
  state = processBattleTikTokSocialOrMemberEvent(state, { kind: 'member', delta: 7 });

  assert.equal(state.liveMetrics.giftsCount, 51);
  assert.equal(state.liveMetrics.likesCount, 120);
  assert.equal(state.liveMetrics.followersCount, 2);
  assert.equal(state.liveMetrics.sharesCount, 4);
  assert.equal(state.liveMetrics.entriesCount, 7);
  assert.equal(state.liveMetrics.biggestGift?.coins, 500);
  assert.equal(state.liveMetrics.biggestGift?.nickname, 'Ana');
  assert.equal(state.liveMetrics.biggestGift?.giftImageUrl, 'https://cdn.example/coracao.png');
  assert.equal(state.liveMetrics.biggestCombo?.comboCount, 50);
  assert.equal(state.liveMetrics.biggestCombo?.nickname, 'RosaUser');

  // Snapshot com combo de 22× de 100 moedas (2200 total, 100 unitário) NÃO deve superar Ana (500 unitário),
  // enquanto 1 presente único de 2500 moedas (repeatCount: 1) DEVE superar Ana!
  state = syncBattleTikTokLiveMetrics(state, {
    isLiveConnected: true,
    stats: {
      viewerCount: 45,
      chatCount: 10,
      likeCount: 800,
      totalLikeCount: 1200,
      giftCount: 60,
      diamondCount: 5000,
      memberCount: 25,
      followCount: 9,
      shareCount: 11,
      totalEvents: 100,
    },
    recentGifts: [
      {
        id: 'g_combo',
        nickname: 'ComboGuy',
        uniqueId: 'comboguy',
        avatarUrl: null,
        giftName: 'Rosa',
        giftImageUrl: null,
        repeatCount: 22,
        diamondCount: 2200, // 100 unitário
        timestamp: 900,
      },
      {
        id: 'g_single',
        nickname: 'Carlos',
        uniqueId: 'carlos',
        avatarUrl: null,
        giftName: 'Leão',
        giftImageUrl: 'https://cdn.example/leao.png',
        repeatCount: 1,
        diamondCount: 2500, // 2500 unitário
        timestamp: 1000,
      },
    ],
    maxLoveCombo: {
      userKey: 'duda',
      uniqueId: 'duda',
      nickname: 'Duda',
      avatarUrl: 'https://cdn.example/duda.png',
      giftName: 'Rosa',
      giftImageUrl: 'https://cdn.example/rosa2.png',
      comboCount: 80,
      diamondCount: 80,
      updatedAt: 2000,
    },
  });

  assert.equal(state.liveMetrics.likesCount, 1200);
  assert.equal(state.liveMetrics.giftsCount, 60);
  assert.equal(state.liveMetrics.followersCount, 9);
  assert.equal(state.liveMetrics.sharesCount, 11);
  assert.equal(state.liveMetrics.entriesCount, 25);
  assert.equal(state.liveMetrics.biggestGift?.nickname, 'Carlos');
  assert.equal(state.liveMetrics.biggestGift?.coins, 2500);
  assert.equal(state.liveMetrics.biggestGift?.giftImageUrl, 'https://cdn.example/leao.png');
  assert.equal(state.liveMetrics.biggestCombo?.nickname, 'Duda');
  assert.equal(state.liveMetrics.biggestCombo?.comboCount, 80);
  assert.equal(state.liveMetrics.biggestCombo?.avatarUrl, 'https://cdn.example/duda.png');
});

test('Definitive battle rule: no ties allowed — equal scores are always won by the older participant (seniority only)', () => {
  let state = createEmptyBattleTikTokState();

  // Participante mais antigo (veterano) chega em t=1000 com 1 moeda (1 presente simples, combo 1)
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'veterano',
    nickname: 'Veterano Antigo',
    avatarUrl: 'https://cdn.example/veterano.png',
    coins: 1,
    unitCoins: 1,
    comboCount: 1,
    giftCountDelta: 1,
    nowMs: 1000,
  });

  // Participante mais novo (novato) chega depois em t=5000 com exatamente a mesma pontuação (1 moeda),
  // mesmo tendo combo maior (99) na simulação — combos/presentes NÃO interferem no desempate
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'novato',
    nickname: 'Novato Recente',
    avatarUrl: 'https://cdn.example/novato.png',
    coins: 1,
    unitCoins: 1,
    comboCount: 99,
    giftCountDelta: 1,
    nowMs: 5000,
  });

  // Terceiro participante chega ainda mais tarde em t=8000 também com 1 moeda
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'terceiro',
    nickname: 'Terceiro',
    coins: 1,
    unitCoins: 1,
    nowMs: 8000,
  });

  // No ranking Top 10, a ordem de empate (1, 1, 1) respeita estritamente a antiguidade (1º Veterano, 2º Novato, 3º Terceiro)
  assert.equal(state.coinsRankings[0].userKey, 'veterano');
  assert.equal(state.coinsRankings[1].userKey, 'novato');
  assert.equal(state.coinsRankings[2].userKey, 'terceiro');

  // Mesma validação na Arena de Curtidas com empate em 135 x 135, onde o mais antigo está no lado direito
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'antiga_likes',
    nickname: 'Antiga Likes',
    likes: 135,
    targetSide: 'right',
    nowMs: 1200,
  });
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'nova_likes',
    nickname: 'Nova Likes',
    likes: 135,
    targetSide: 'left',
    nowMs: 6000,
  });

  assert.equal(state.arenaLikes.fighterLeft.userKey, 'nova_likes');
  assert.equal(state.arenaLikes.fighterRight.userKey, 'antiga_likes');
  assert.equal(state.arenaLikes.fighterLeft.score, 135);
  assert.equal(state.arenaLikes.fighterRight.score, 135);

  // Encerra a rodada com placar empatado (1 x 1 em Moedas, 135 x 135 em Curtidas):
  // NUNCA há empate — o participante mais antigo vence automaticamente em ambas as arenas!
  state = resolveBattleTikTokRound(state, 10_000);

  assert.ok(state.roundSummary?.coinsWinner);
  assert.equal(state.roundSummary?.coinsWinner?.userKey, 'veterano');
  assert.equal(state.roundSummary?.coinsWinner?.score, 1);
  assert.equal(state.participants['veterano'].coinsArenaWins, 1);
  assert.equal(state.participants['veterano'].x1Wins, 1);
  assert.equal(state.participants['novato'].coinsArenaWins, 0);

  assert.ok(state.roundSummary?.likesWinner);
  assert.equal(state.roundSummary?.likesWinner?.userKey, 'antiga_likes');
  assert.equal(state.roundSummary?.likesWinner?.score, 135);
  assert.equal(state.participants['antiga_likes'].likesArenaWins, 1);
  assert.equal(state.participants['antiga_likes'].x1Wins, 1);
  assert.equal(state.participants['nova_likes'].likesArenaWins, 0);

  // Próxima rodada: mesmo que 'novato' tenha tido mais moedas acumuladas em rodada intermediária,
  // quando empatarem novamente na pontuação da rodada (50 x 50), 'veterano' (mais antigo na partida) vence!
  state = startNextBattleTikTokRound(state);
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'novato',
    nickname: 'Novato Recente',
    coins: 50,
    nowMs: 12_000,
  });
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'veterano',
    nickname: 'Veterano Antigo',
    coins: 50,
    nowMs: 15_000,
  });

  state = resolveBattleTikTokRound(state, 20_000);
  assert.equal(state.roundSummary?.coinsWinner?.userKey, 'veterano');
  assert.equal(state.participants['veterano'].coinsArenaWins, 2);
  assert.equal(state.topCoinsWinner.userKey, 'veterano');
  assert.equal(state.topCoinsWinner.wins, 2);
});

test('Universal champion frame resolves across userKey and nickname fallback for biggestGift, biggestCombo, and interactions', () => {
  const state = createShowcaseBattleTikTokState();
  assert.equal(state.liveMetrics.biggestGift?.userKey, 'jogador_1');
  assert.equal(state.liveMetrics.biggestCombo?.userKey, 'jogador_2');

  // By exact userKey
  assert.equal(resolveParticipantChampionFrame(state, 'jogador_1', 'coins'), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'jogador_2', 'likes'), 'grand_likes');
  assert.equal(resolveParticipantChampionFrame(state, 'jogador_3', 'likes'), 'round_likes');
  assert.equal(resolveParticipantChampionFrame(state, 'jogador_4', 'coins'), 'round_coins');

  // By nickname fallback (e.g. from live metrics or interaction cards)
  assert.equal(resolveParticipantChampionFrame(state, 'JOGADOR A', 'coins'), 'grand_coins');
  assert.equal(resolveParticipantChampionFrame(state, 'JOGADOR B', 'likes'), 'grand_likes');
  assert.equal(resolveParticipantChampionFrame(state, 'JOGADOR C', 'likes'), 'round_likes');
  assert.equal(resolveParticipantChampionFrame(state, 'JOGADOR D', 'coins'), 'round_coins');
});

test('Gifts and likes received during celebration phase (Round Summary Modal) advance round baselines so delayed server snapshots never leak into the next round', () => {
  let state = createEmptyBattleTikTokState();

  // Round 1: Alice scores 100 coins and 200 likes
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'alice',
    nickname: 'Alice',
    coins: 100,
    isRealLiveEvent: true,
    nowMs: 1000,
  });
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'alice',
    nickname: 'Alice',
    likes: 200,
    isRealLiveEvent: true,
    nowMs: 1100,
  });

  // End Round 1 -> enters celebration phase (Round Summary Modal open)
  state = resolveBattleTikTokRound(state, 2000);
  assert.equal(state.phase, 'celebration');
  assert.equal(state.participants['alice'].roundCoins, 0);
  assert.equal(state.participants['alice'].roundBaselineCoins, 100);

  // While Round Summary Modal is open, Alice sends a 50-coin gift and 80 likes via real-time WebSocket
  state = processBattleTikTokCoinEvent(state, {
    uniqueId: 'alice',
    nickname: 'Alice',
    coins: 50,
    isRealLiveEvent: true,
    nowMs: 2200,
  });
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'alice',
    nickname: 'Alice',
    likes: 80,
    isRealLiveEvent: true,
    nowMs: 2250,
  });

  // Celebration modal, arenas, and rankings remain untouched at 0, while baseline advances to 150 / 280
  assert.equal(state.phase, 'celebration');
  assert.equal(state.coinsRankings.length, 0);
  assert.equal(state.participants['alice'].totalCoins, 150);
  assert.equal(state.participants['alice'].roundBaselineCoins, 150);
  assert.equal(state.participants['alice'].roundCoins, 0);
  assert.equal(state.participants['alice'].totalLikes, 280);
  assert.equal(state.participants['alice'].roundBaselineLikes, 280);
  assert.equal(state.participants['alice'].roundLikes, 0);

  // Streamer clicks "Iniciar Próxima Partida" BEFORE the periodic server snapshot arrives
  state = startNextBattleTikTokRound(state);
  assert.equal(state.phase, 'active');
  assert.equal(state.roundNumber, 2);

  // Now the delayed server snapshot arrives with cumulative 150 coins and 280 likes
  state = syncBattleTikTokServerRankings(state, {
    coinRankings: [
      {
        rank: 1,
        userKey: 'alice',
        uniqueId: 'alice',
        nickname: 'Alice',
        avatarUrl: null,
        coins: 150,
        sessionCoins: 150,
        officialCoins: 0,
        giftCount: 2,
        lastUpdatedAt: 2300,
      },
    ],
    likeRankings: [
      {
        rank: 1,
        userKey: 'alice',
        uniqueId: 'alice',
        nickname: 'Alice',
        avatarUrl: null,
        likeCount: 280,
        eventsCount: 4,
        lastUpdatedAt: 2300,
      },
    ],
    isLiveConnected: true,
    nowMs: 2500,
  });

  // Round 2 remains strictly at 0x0 with no leaked intermission points!
  assert.equal(state.participants['alice'].roundCoins, 0);
  assert.equal(state.participants['alice'].roundLikes, 0);
  assert.equal(state.coinsRankings.length, 0);
  assert.equal(state.likesRankings.length, 0);
  assert.equal(state.arenaCoins.fighterLeft.score, 0);
  assert.equal(state.arenaLikes.fighterLeft.score, 0);
});

test('Returning participant likes keep rising after server reset/clear instead of freezing at zero', () => {
  let state = createEmptyBattleTikTokState();

  // Round 1: Maria reaches 500 likes via server ranking
  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [],
    likeRankings: [
      {
        rank: 1,
        userKey: 'maria',
        uniqueId: 'maria',
        nickname: 'Maria',
        avatarUrl: null,
        likeCount: 500,
        eventsCount: 20,
        lastUpdatedAt: 1000,
      },
    ],
    nowMs: 1000,
  });
  assert.equal(state.likesRankings[0].score, 500);

  // End Round 1 & start Round 2 -> Maria's roundLikes resets to 0 while totalLikes=500, lastServerLikes=500
  state = resolveBattleTikTokRound(state, 2000);
  state = startNextBattleTikTokRound(state);
  assert.equal(state.participants['maria'].roundLikes, 0);
  assert.equal(state.participants['maria'].lastServerLikes, 500);

  // Server ranking gets cleared/restarted -> Maria sends +15 likes and Brand New Joao sends +10 likes
  // Before fix: serverLikes (15) < lastServerLikes (500) kept Maria frozen at 0!
  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [],
    likeRankings: [
      {
        rank: 1,
        userKey: 'maria',
        uniqueId: 'maria',
        nickname: 'Maria',
        avatarUrl: null,
        likeCount: 15,
        eventsCount: 1,
        lastUpdatedAt: 3000,
      },
      {
        rank: 2,
        userKey: 'joao',
        uniqueId: 'joao',
        nickname: 'Joao',
        avatarUrl: null,
        likeCount: 10,
        eventsCount: 1,
        lastUpdatedAt: 3000,
      },
    ],
    nowMs: 3000,
  });

  assert.equal(state.participants['maria'].roundLikes, 15);
  assert.equal(state.participants['maria'].totalLikes, 515);
  assert.equal(state.participants['maria'].lastServerLikes, 15);
  assert.equal(state.participants['joao'].roundLikes, 10);
  assert.equal(state.arenaLikes.fighterLeft.score, 15);
  assert.equal(state.arenaLikes.fighterRight.score, 10);

  // Next burst arrives via WS event (+20) followed by server snapshot (35) -> total 535, round 35 (no double-count!)
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: 'maria',
    nickname: 'Maria',
    likes: 20,
    isRealLiveEvent: true,
    nowMs: 3500,
  });
  assert.equal(state.participants['maria'].roundLikes, 35);

  state = syncBattleTikTokServerRankings(state, {
    isLiveConnected: true,
    coinRankings: [],
    likeRankings: [
      {
        rank: 1,
        userKey: 'maria',
        uniqueId: 'maria',
        nickname: 'Maria',
        avatarUrl: null,
        likeCount: 35,
        eventsCount: 2,
        lastUpdatedAt: 3600,
      },
    ],
    nowMs: 3600,
  });
  assert.equal(state.participants['maria'].roundLikes, 35);
  assert.equal(state.participants['maria'].totalLikes, 535);
  assert.equal(state.participants['maria'].lastServerLikes, 35);
});

test('Participants without uniqueId are separated by userId rather than colliding under anon', () => {
  let state = createEmptyBattleTikTokState();

  state = processBattleTikTokLikeEvent(state, {
    uniqueId: '',
    nickname: '',
    userId: '1001',
    likes: 15,
    isRealLiveEvent: true,
    nowMs: 1000,
  });
  state = processBattleTikTokLikeEvent(state, {
    uniqueId: '',
    nickname: '',
    userId: '1002',
    likes: 30,
    isRealLiveEvent: true,
    nowMs: 1001,
  });

  assert.equal(state.participants['id:1001']?.roundLikes, 15);
  assert.equal(state.participants['id:1002']?.roundLikes, 30);
  assert.equal(state.likesRankings.length, 2);
});

test('Last round champion (Destaque) retains emblem if a subsequent round finishes with no winner', () => {
  let state = createEmptyBattleTikTokState();

  // Round 1: Alice wins with 2 wins, Bob has 0
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 200 });
  state = resolveBattleTikTokRound(state, 1000);
  state = startNextBattleTikTokRound(state);
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 200 });
  state = resolveBattleTikTokRound(state, 2000);
  assert.equal(state.topCoinsWinner.userKey, 'alice');
  assert.equal(state.topCoinsWinner.wins, 2);

  // Round 3: Bob wins coins (1 win < Alice's 2 wins) -> Bob becomes round champion (Destaque)
  state = startNextBattleTikTokRound(state);
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 300 });
  state = resolveBattleTikTokRound(state, 3000);
  assert.equal(state.roundCoinsChampionUserKey, 'bob');
  assert.equal(state.roundCoinsChampion?.userKey, 'bob');
  assert.equal(resolveParticipantChampionFrame(state, 'bob', 'coins'), 'round_coins');

  // Round 4: Nobody scores any coins -> Round 4 finishes with no coinsWinner; Bob MUST retain Destaque!
  state = startNextBattleTikTokRound(state);
  state = resolveBattleTikTokRound(state, 4000);
  assert.equal(state.roundSummary?.coinsWinner, null);
  assert.equal(state.roundCoinsChampionUserKey, 'bob');
  assert.equal(state.roundCoinsChampion?.userKey, 'bob');
  assert.equal(resolveParticipantChampionFrame(state, 'bob', 'coins'), 'round_coins');
});

test('Top Diário assigns Lenda to 1st place daily wins and Destaque to 2nd place daily wins, and enforces single-emblem exclusivity with first-live-after-reset exception', async () => {
  const { resolveDailyChampionsForDisplay } = await import('./engine');
  let state = createEmptyBattleTikTokState();

  // Round 1: Alice wins coins (1 win) -> Alice is 1st (Lenda), no 2nd place yet (Destaque is null)
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 300 });
  state = resolveBattleTikTokRound(state, 1000);
  assert.equal(state.topCoinsWinner.userKey, 'alice');
  assert.equal(state.topCoinsWinner.wins, 1);
  assert.equal(state.roundCoinsChampion, null);

  // Round 2: Alice wins again (2 wins) -> Alice still 1st (2 wins), still no 2nd place
  state = startNextBattleTikTokRound(state);
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 300 });
  state = resolveBattleTikTokRound(state, 2000);
  assert.equal(state.topCoinsWinner.userKey, 'alice');
  assert.equal(state.topCoinsWinner.wins, 2);
  assert.equal(state.roundCoinsChampion, null);

  // Round 3: Bob wins (1 win), Alice has 2 wins -> Alice is 1st (Lenda, 2x), Bob is 2nd (Destaque, 1x)
  state = startNextBattleTikTokRound(state);
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 400 });
  state = resolveBattleTikTokRound(state, 3000);
  assert.equal(state.topCoinsWinner.userKey, 'alice');
  assert.equal(state.topCoinsWinner.wins, 2);
  assert.equal(state.roundCoinsChampion?.userKey, 'bob');
  assert.equal(state.roundCoinsChampion?.wins, 1);

  // Round 4 & 5: Carol wins twice (2 wins) and then a 3rd time (3 wins) -> Carol becomes 1st (Lenda, 3x), Alice becomes 2nd (Destaque, 2x)!
  for (let i = 0; i < 3; i++) {
    state = startNextBattleTikTokRound(state);
    state = processBattleTikTokCoinEvent(state, {
      uniqueId: 'carol',
      nickname: 'Carol',
      coins: 500,
    });
    state = resolveBattleTikTokRound(state, 4000 + i * 1000);
  }
  assert.equal(state.topCoinsWinner.userKey, 'carol');
  assert.equal(state.topCoinsWinner.wins, 3);
  assert.equal(state.roundCoinsChampion?.userKey, 'alice');
  assert.equal(state.roundCoinsChampion?.wins, 2);

  // Case A: First live after weekly reset (all weekly wins happened today) -> Carol CAN hold both MVP da Semana and Lenda (Maior Campeão) simultaneously
  const todayMs = Date.UTC(2026, 11, 10, 15, 0, 0);
  const firstLiveWeekly = {
    topCoinsWinner: {
      userKey: 'carol',
      nickname: 'Carol',
      avatarUrl: null,
      wins: 3,
      firstWinAt: todayMs - 5000,
      lastWinAt: todayMs,
    },
    topLikesWinner: null,
    coinsWinnersByUser: {
      carol: {
        userKey: 'carol',
        nickname: 'Carol',
        avatarUrl: null,
        wins: 3,
        firstWinAt: todayMs - 5000,
        lastWinAt: todayMs,
      },
    },
    likesWinnersByUser: {},
  };
  const firstLiveDisplay = resolveDailyChampionsForDisplay(state, firstLiveWeekly, todayMs);
  assert.equal(firstLiveDisplay.isFirstLiveAfterResetCoins, true);
  assert.equal(firstLiveDisplay.grandCoins.userKey, 'carol');
  assert.equal(firstLiveDisplay.runnerUpCoins?.userKey, 'alice');

  // Case B: Subsequent day of the week (weekly MVP was earned yesterday) -> Carol holds ONLY MVP da Semana, so daily Lenda promotes Alice (2x) and Destaque promotes Bob (1x)
  const yesterdayMs = todayMs - 86_400_000;
  const multiDayWeekly = {
    topCoinsWinner: {
      userKey: 'carol',
      nickname: 'Carol',
      avatarUrl: null,
      wins: 5,
      firstWinAt: yesterdayMs,
      lastWinAt: todayMs,
    },
    topLikesWinner: null,
    coinsWinnersByUser: {
      carol: {
        userKey: 'carol',
        nickname: 'Carol',
        avatarUrl: null,
        wins: 5,
        firstWinAt: yesterdayMs,
        lastWinAt: todayMs,
      },
    },
    likesWinnersByUser: {},
  };
  const subsequentDayDisplay = resolveDailyChampionsForDisplay(state, multiDayWeekly, todayMs);
  assert.equal(subsequentDayDisplay.isFirstLiveAfterResetCoins, false);
  assert.equal(subsequentDayDisplay.grandCoins.userKey, 'alice');
  assert.equal(subsequentDayDisplay.grandCoins.wins, 2);
  assert.equal(subsequentDayDisplay.runnerUpCoins?.userKey, 'bob');
  assert.equal(subsequentDayDisplay.runnerUpCoins?.wins, 1);

  // Emblem frame resolution: Carol gets weekly_coins, Alice gets grand_coins, Bob gets round_coins
  assert.equal(
    resolveParticipantChampionFrame(state, 'carol', 'coins', multiDayWeekly, todayMs),
    'weekly_coins',
  );
  assert.equal(
    resolveParticipantChampionFrame(state, 'alice', 'coins', multiDayWeekly, todayMs),
    'grand_coins',
  );
  assert.equal(
    resolveParticipantChampionFrame(state, 'bob', 'coins', multiDayWeekly, todayMs),
    'round_coins',
  );
});

test('startNextBattleTikTokRound resets both duel arenas to clean empty slots even when invoked directly from active phase', () => {
  let state = createEmptyBattleTikTokState();
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'alice', nickname: 'Alice', coins: 250 });
  state = processBattleTikTokCoinEvent(state, { uniqueId: 'bob', nickname: 'Bob', coins: 100 });
  state = processBattleTikTokLikeEvent(state, { uniqueId: 'carol', nickname: 'Carol', likes: 900 });
  state = processBattleTikTokLikeEvent(state, { uniqueId: 'dave', nickname: 'Dave', likes: 400 });

  assert.equal(state.phase, 'active');
  assert.equal(state.arenaCoins.fighterLeft.userKey, 'alice');
  assert.equal(state.arenaLikes.fighterLeft.userKey, 'carol');

  const next = startNextBattleTikTokRound(state);
  assert.equal(next.phase, 'active');
  assert.equal(next.arenaCoins.fighterLeft.userKey, 'slot_a');
  assert.equal(next.arenaCoins.fighterRight.userKey, 'slot_b');
  assert.equal(next.arenaCoins.fighterLeft.score, 0);
  assert.equal(next.arenaCoins.fighterRight.score, 0);
  assert.equal(next.arenaCoins.leftPct, 50);
  assert.equal(next.arenaCoins.rightPct, 50);
  assert.equal(next.arenaLikes.fighterLeft.userKey, 'slot_c');
  assert.equal(next.arenaLikes.fighterRight.userKey, 'slot_d');
  assert.equal(next.arenaLikes.fighterLeft.score, 0);
  assert.equal(next.arenaLikes.fighterRight.score, 0);
  assert.equal(next.arenaLikes.leftPct, 50);
  assert.equal(next.arenaLikes.rightPct, 50);
  assert.equal(next.coinsRankings.length, 0);
  assert.equal(next.likesRankings.length, 0);
});






