import { Play } from 'lucide-react';
import { BATTLE_TIKTOK_CELEBRATION_MS } from '../../game/battleTikTok/engine';
import type {
  BattleTikTokChampionFrameKind,
  BattleTikTokRoundSummary,
} from '../../game/battleTikTok/types';
import {
  HudTrophyIcon,
  ParticipantAvatar,
  RankMedalBadge,
  WinnerFramedAvatar,
  formatScorePtBr,
  isGrandChampionFrame,
} from './BattleTikTokHudIcons';

export function BattleTikTokRoundSummaryModal({
  roundSummary,
  celebrationRemainingMs = BATTLE_TIKTOK_CELEBRATION_MS,
  resolveFrame,
  onStartNextRound,
}: {
  roundSummary: BattleTikTokRoundSummary;
  celebrationRemainingMs?: number;
  resolveFrame: (
    userKey: string,
    preferredContext: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
  onStartNextRound: () => void;
}) {
  const safeRemainingMs = Math.max(0, celebrationRemainingMs);
  const autoStartSec = Math.max(0, Math.ceil(safeRemainingMs / 1000));
  const progressPct = Math.max(
    0,
    Math.min(100, (safeRemainingMs / BATTLE_TIKTOK_CELEBRATION_MS) * 100),
  );
  const coinsWinnerFrame: BattleTikTokChampionFrameKind = roundSummary.coinsWinner
    ? (resolveFrame(roundSummary.coinsWinner.userKey, 'coins') ?? 'round_coins')
    : 'round_coins';
  const likesWinnerFrame: BattleTikTokChampionFrameKind = roundSummary.likesWinner
    ? (resolveFrame(roundSummary.likesWinner.userKey, 'likes') ?? 'round_likes')
    : 'round_likes';
  const coinsRunnerUp =
    roundSummary.coinsWinner && roundSummary.top3Coins.length > 1
      ? roundSummary.top3Coins[1]
      : null;
  const likesRunnerUp =
    roundSummary.likesWinner && roundSummary.top3Likes.length > 1
      ? roundSummary.top3Likes[1]
      : null;

  return (
    <div
      data-testid="btt-round-summary-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Resumo da Rodada ${roundSummary.roundNumber}`}
      className="absolute inset-0 z-40 bg-[#040814]/88 backdrop-blur-md flex items-center justify-center p-3"
    >
      <div className="relative w-full max-h-full rounded-2xl border border-[#FFC83D]/50 btt-metallic-obsidian shadow-[0_20px_60px_rgba(0,0,0,0.85),0_0_32px_rgba(255,200,61,0.16)] flex flex-col overflow-hidden">
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3">
        {/* Cabeçalho do Resumo */}
        <div className="text-center border-b border-white/10 pb-2 shrink-0">
          <p className="font-display text-[11px] font-black uppercase tracking-[0.2em] text-[#FFC83D]">
            Fim da Rodada #{roundSummary.roundNumber}
          </p>
          <h2 className="font-display text-lg sm:text-xl font-black uppercase tracking-wide text-white mt-0.5 [text-shadow:0_0_16px_rgba(255,200,61,0.4)]">
            Resumo da Batalha
          </h2>
        </div>

        {/* Vencedores e Derrotados das Arenas */}
        <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
          {/* Arena Moedas */}
          <div
            data-testid="btt-summary-coins-winner"
            className="relative overflow-hidden rounded-xl border border-[#FFC83D]/55 bg-gradient-to-b from-[#FFC83D]/20 via-[#B45309]/10 to-[#080E1E]/95 p-2.5 flex flex-col items-center text-center gap-1 shadow-[inset_0_1px_0_rgba(255,243,176,0.28)]"
          >
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[#FFF3B0]/20 to-transparent btt-victory-sheen" />
            <div className="relative z-10 flex items-center gap-1 text-[#FFC83D]">
              <HudTrophyIcon variant="gold" />
              <span className="font-display text-[10.5px] font-black uppercase tracking-wider">
                Vitória · Moedas
              </span>
            </div>
            {roundSummary.coinsWinner ? (
              <>
                <div className="relative z-10 h-[82px] flex items-center justify-center">
                  <WinnerFramedAvatar
                    variant={coinsWinnerFrame}
                    avatarUrl={roundSummary.coinsWinner.avatarUrl}
                    alt={roundSummary.coinsWinner.nickname}
                    frameSizeClass={
                      isGrandChampionFrame(coinsWinnerFrame)
                        ? 'w-[80px] h-[80px]'
                        : 'w-[64px] h-[64px]'
                    }
                    iconSizeClass="w-5 h-5"
                    testId="btt-summary-coins-winner-frame"
                  />
                </div>
                <span className="relative z-10 text-xs font-black text-white truncate max-w-full">
                  {roundSummary.coinsWinner.nickname}
                </span>
                <span className="relative z-10 font-display text-xs font-black text-[#FFD700] tabular-nums">
                  {formatScorePtBr(roundSummary.coinsWinner.score)} moedas
                </span>
                <span className="relative z-10 text-[10.5px] font-black text-[#22FF88] uppercase tracking-wide">
                  {roundSummary.coinsWinner.x1Wins}x Campeão (+1 Vitória X1)
                </span>
                {coinsRunnerUp && (
                  <span className="relative z-10 text-[10px] font-semibold text-rose-300/90 truncate max-w-full border-t border-white/10 pt-1 mt-0.5 w-full">
                    Derrota: {coinsRunnerUp.nickname} ({formatScorePtBr(coinsRunnerUp.score)})
                  </span>
                )}
              </>
            ) : (
              <span className="text-xs font-bold text-slate-400 py-4">
                Aguardando participantes
              </span>
            )}
          </div>

          {/* Arena Curtidas */}
          <div
            data-testid="btt-summary-likes-winner"
            className="relative overflow-hidden rounded-xl border border-[#FF2A54]/55 bg-gradient-to-b from-[#FF2A54]/20 via-[#9333EA]/12 to-[#080E1E]/95 p-2.5 flex flex-col items-center text-center gap-1 shadow-[inset_0_1px_0_rgba(253,164,175,0.28)]"
          >
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[#FDA4AF]/20 to-transparent btt-victory-sheen" />
            <div className="relative z-10 flex items-center gap-1 text-[#FF4D6D]">
              <HudTrophyIcon variant="crimson" />
              <span className="font-display text-[10.5px] font-black uppercase tracking-wider">
                Vitória · Curtidas
              </span>
            </div>
            {roundSummary.likesWinner ? (
              <>
                <div className="relative z-10 h-[82px] flex items-center justify-center">
                  <WinnerFramedAvatar
                    variant={likesWinnerFrame}
                    avatarUrl={roundSummary.likesWinner.avatarUrl}
                    alt={roundSummary.likesWinner.nickname}
                    frameSizeClass={
                      isGrandChampionFrame(likesWinnerFrame)
                        ? 'w-[80px] h-[80px]'
                        : 'w-[64px] h-[64px]'
                    }
                    iconSizeClass="w-5 h-5"
                    testId="btt-summary-likes-winner-frame"
                  />
                </div>
                <span className="relative z-10 text-xs font-black text-white truncate max-w-full">
                  {roundSummary.likesWinner.nickname}
                </span>
                <span className="relative z-10 font-display text-xs font-black text-[#FF4D6D] tabular-nums">
                  {formatScorePtBr(roundSummary.likesWinner.score)} curtidas
                </span>
                <span className="relative z-10 text-[10.5px] font-black text-[#22FF88] uppercase tracking-wide">
                  {roundSummary.likesWinner.x1Wins}x Campeão (+1 Vitória X1)
                </span>
                {likesRunnerUp && (
                  <span className="relative z-10 text-[10px] font-semibold text-rose-300/90 truncate max-w-full border-t border-white/10 pt-1 mt-0.5 w-full">
                    Derrota: {likesRunnerUp.nickname} ({formatScorePtBr(likesRunnerUp.score)})
                  </span>
                )}
              </>
            ) : (
              <span className="text-xs font-bold text-slate-400 py-4">
                Aguardando participantes
              </span>
            )}
          </div>
        </div>

        {/* Pódio Top 3 de Moedas e Likes */}
        <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
          <div
            data-testid="btt-summary-top3-coins"
            className="rounded-xl border border-[#FFC83D]/35 bg-[#070C1B]/95 p-1.5 flex flex-col gap-1.5"
          >
            <h3 className="font-display text-[11px] font-black uppercase tracking-wider text-center text-[#FFC83D]">
              Top 3 Moedas
            </h3>
            {roundSummary.top3Coins.length > 0 ? (
              roundSummary.top3Coins.map((entry, idx) => {
                const entryFrame = resolveFrame(entry.userKey, 'coins');
                return (
                <div
                  key={entry.userKey}
                  className="flex items-center justify-between gap-1 rounded-lg bg-white/[0.04] border border-white/10 px-1.5 py-1 overflow-visible"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-visible">
                    <RankMedalBadge rank={idx + 1} accent="gold" sizeClass="w-4 h-4" />
                    {entryFrame ? (
                      <WinnerFramedAvatar
                        variant={entryFrame}
                        avatarUrl={entry.avatarUrl}
                        alt={entry.nickname}
                        frameSizeClass={
                          isGrandChampionFrame(entryFrame)
                            ? 'w-[28px] h-[28px]'
                            : 'w-[24px] h-[24px]'
                        }
                        iconSizeClass="w-2.5 h-2.5"
                      />
                    ) : (
                      <ParticipantAvatar
                        avatarUrl={entry.avatarUrl}
                        alt={entry.nickname}
                        sizeClass="w-5 h-5"
                        iconSizeClass="w-2.5 h-2.5"
                        ringClass={idx === 0 ? 'border-[#FFC83D]' : 'border-white/30'}
                      />
                    )}
                    <span
                      className={`truncate ${
                        idx === 0
                          ? 'text-[10.5px] font-black text-white'
                          : 'text-[10px] font-bold text-slate-200'
                      }`}
                    >
                      {entry.nickname}
                    </span>
                  </div>
                  <span className="text-[10px] font-black text-[#FFD700] tabular-nums shrink-0">
                    {formatScorePtBr(entry.score)}
                  </span>
                </div>
                );
              })
            ) : (
              <span className="text-[11px] text-slate-400 text-center py-2">
                Sem pontuação
              </span>
            )}
          </div>

          <div
            data-testid="btt-summary-top3-likes"
            className="rounded-xl border border-[#FF2A54]/35 bg-[#070C1B]/95 p-1.5 flex flex-col gap-1.5"
          >
            <h3 className="font-display text-[11px] font-black uppercase tracking-wider text-center text-[#FF4D6D]">
              Top 3 Curtidas
            </h3>
            {roundSummary.top3Likes.length > 0 ? (
              roundSummary.top3Likes.map((entry, idx) => {
                const entryFrame = resolveFrame(entry.userKey, 'likes');
                return (
                <div
                  key={entry.userKey}
                  className="flex items-center justify-between gap-1 rounded-lg bg-white/[0.04] border border-white/10 px-1.5 py-1 overflow-visible"
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-visible">
                    <RankMedalBadge rank={idx + 1} accent="crimson" sizeClass="w-4 h-4" />
                    {entryFrame ? (
                      <WinnerFramedAvatar
                        variant={entryFrame}
                        avatarUrl={entry.avatarUrl}
                        alt={entry.nickname}
                        frameSizeClass={
                          isGrandChampionFrame(entryFrame)
                            ? 'w-[28px] h-[28px]'
                            : 'w-[24px] h-[24px]'
                        }
                        iconSizeClass="w-2.5 h-2.5"
                      />
                    ) : (
                      <ParticipantAvatar
                        avatarUrl={entry.avatarUrl}
                        alt={entry.nickname}
                        sizeClass="w-5 h-5"
                        iconSizeClass="w-2.5 h-2.5"
                        ringClass={idx === 0 ? 'border-[#FF2A54]' : 'border-purple-400/50'}
                      />
                    )}
                    <span
                      className={`truncate ${
                        idx === 0
                          ? 'text-[10.5px] font-black text-white'
                          : 'text-[10px] font-bold text-slate-200'
                      }`}
                    >
                      {entry.nickname}
                    </span>
                  </div>
                  <span className="text-[10px] font-black text-[#FDA4AF] tabular-nums shrink-0">
                    {formatScorePtBr(entry.score)}
                  </span>
                </div>
                );
              })
            ) : (
              <span className="text-[11px] text-slate-400 text-center py-2">
                Sem pontuação
              </span>
            )}
          </div>
        </div>
        </div>

        {/* Timer Automático de 15s + Botão Fixo Iniciar Próxima Partida */}
        <div className="shrink-0 px-3.5 py-2.5 border-t border-white/10 bg-[#070B18]/95 backdrop-blur-md flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-300">
              Próxima rodada automática em
            </span>
            <span
              data-testid="btt-next-round-countdown"
              className="font-display text-xs font-black tabular-nums text-[#22FF88] shrink-0"
            >
              {autoStartSec}s
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#22FF88] to-[#FFC83D] transition-[width] duration-200 ease-linear"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <button
            type="button"
            data-testid="btt-start-next-round-btn"
            onClick={onStartNextRound}
            className="w-full shrink-0 min-h-[44px] py-2 px-3 rounded-xl bg-gradient-to-r from-[#22FF88] via-[#10B981] to-[#FFC83D] text-slate-950 font-display text-xs sm:text-sm font-black uppercase tracking-wider shadow-[0_0_24px_rgba(34,255,136,0.45)] hover:brightness-110 active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-normal text-center leading-tight"
          >
            <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
            <span>Iniciar Próxima Partida ({autoStartSec}s)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
