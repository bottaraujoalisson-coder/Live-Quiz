import { ArrowDown, ArrowUp, Coins, Crown, Heart, Share2, Sparkles, Zap } from 'lucide-react';
import {
  TOP_RANKING_LIMIT,
  type ArenaCompetitorEntry,
  type RankingCategory,
} from '../../game/rankingArena/types';
import { useRankingDeltas } from '../../hooks/useRankingDeltas';
import { formatCompactScore } from '../../utils/tiktokHelpers';

interface CategoryThemeConfig {
  title: string;
  unitLabel: string;
  emptyPrompt: string;
  accentText: string;
  accentScore: string;
  accentBorder: string;
  headerBg: string;
  championBg: string;
  championBorder: string;
  barFill: string;
  ringColor: string;
  avatarFallbackBg: string;
}

const CATEGORY_THEMES: Record<RankingCategory, CategoryThemeConfig> = {
  likes: {
    title: 'Top 10 Curtidas',
    unitLabel: 'curtidas',
    emptyPrompt: 'Dê dois toques na tela para liderar!',
    accentText: 'text-rose-300',
    accentScore: 'text-rose-300',
    accentBorder: 'border-rose-500/35',
    headerBg: 'bg-rose-950/50 border-rose-500/30',
    championBg: 'bg-gradient-to-r from-rose-950/90 via-[#181224] to-[#111827]',
    championBorder: 'border-rose-400/55',
    barFill: 'bg-rose-500',
    ringColor: 'ring-rose-400/70',
    avatarFallbackBg: 'bg-rose-600/80 text-white',
  },
  shares: {
    title: 'Top 10 Compartilhar',
    unitLabel: 'compart.',
    emptyPrompt: 'Compartilhe a live para subir no pódio!',
    accentText: 'text-sky-300',
    accentScore: 'text-sky-300',
    accentBorder: 'border-sky-500/35',
    headerBg: 'bg-sky-950/50 border-sky-500/30',
    championBg: 'bg-gradient-to-r from-sky-950/90 via-[#101C30] to-[#111827]',
    championBorder: 'border-sky-400/55',
    barFill: 'bg-sky-400',
    ringColor: 'ring-sky-400/70',
    avatarFallbackBg: 'bg-sky-600/80 text-white',
  },
  coins: {
    title: 'Top 10 Moedas',
    unitLabel: 'moedas',
    emptyPrompt: 'Envie um presente para assumir o #1!',
    accentText: 'text-amber-300',
    accentScore: 'text-amber-300',
    accentBorder: 'border-amber-500/35',
    headerBg: 'bg-amber-950/45 border-amber-500/30',
    championBg: 'bg-gradient-to-r from-amber-950/85 via-[#1C1712] to-[#111827]',
    championBorder: 'border-amber-400/60',
    barFill: 'bg-amber-400',
    ringColor: 'ring-amber-400/75',
    avatarFallbackBg: 'bg-amber-500/85 text-slate-950',
  },
};

function CategoryIcon({ category, className }: { category: RankingCategory; className: string }) {
  if (category === 'likes') return <Heart className={className} aria-hidden="true" />;
  if (category === 'shares') return <Share2 className={className} aria-hidden="true" />;
  return <Coins className={className} aria-hidden="true" />;
}

function CompetitorAvatar({
  nickname,
  avatarUrl,
  sizeClass,
  fallbackClass,
}: {
  nickname: string;
  avatarUrl: string | null;
  sizeClass: string;
  fallbackClass: string;
}) {
  const initials = (nickname || 'E').trim().slice(0, 1).toUpperCase();
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={nickname}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-white/25`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${fallbackClass} rounded-full shrink-0 inline-flex items-center justify-center font-black border border-white/20`}
    >
      {initials}
    </span>
  );
}

interface RankingPillarCardProps {
  category: RankingCategory;
  entries: ArenaCompetitorEntry[];
  totalCategoryCount: number;
  isPortrait: boolean;
  isCompactSplit: boolean;
  captureMode?: boolean;
  nowMs: number;
}

export function RankingPillarCard({
  category,
  entries,
  totalCategoryCount,
  isPortrait,
  isCompactSplit,
  captureMode = false,
  nowMs,
}: RankingPillarCardProps) {
  const theme = CATEGORY_THEMES[category];
  const pulses = useRankingDeltas(
    entries.map((e) => ({ uniqueId: e.userKey, score: e.score })),
    1100,
  );

  const leader = entries[0] ?? null;
  const runnerUp = entries[1] ?? null;
  const slots = Array.from({ length: TOP_RANKING_LIMIT }, (_, idx) => entries[idx] ?? null);
  const challengerSlots = slots.slice(1); // #2 through #10 (9 items)

  const leadMargin = leader && runnerUp ? Math.max(0, leader.score - runnerUp.score) : leader?.score ?? 0;

  return (
    <section
      aria-label={theme.title}
      data-testid={`ra-pillar-${category}`}
      className={`min-w-0 min-h-0 flex flex-col rounded-xl border bg-[#0A101E]/95 overflow-hidden shadow-lg ${theme.accentBorder}`}
    >
      {/* Pillar Header */}
      <header
        className={`shrink-0 flex items-center justify-between gap-2 border-b ${theme.headerBg} ${
          isPortrait ? (isCompactSplit ? 'px-2 py-1' : 'px-2.5 py-1.5') : 'px-3 py-2'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <CategoryIcon
            category={category}
            className={`${isPortrait ? 'w-3.5 h-3.5' : 'w-4 h-4'} ${theme.accentText} shrink-0`}
          />
          <h2
            className={`font-display font-black tracking-tight text-white truncate ${
              isPortrait ? (isCompactSplit ? 'text-[11px]' : 'text-xs') : 'text-sm'
            }`}
          >
            {theme.title}
          </h2>
        </div>

        <span
          className={`font-mono font-bold tabular-nums shrink-0 ${theme.accentText} ${
            isPortrait ? 'text-[10px]' : 'text-xs'
          }`}
        >
          {formatCompactScore(totalCategoryCount)} {theme.unitLabel}
        </span>
      </header>

      {/* #1 Champion Pedestal Row */}
      <div
        className={`shrink-0 border-b border-white/10 ${
          isPortrait ? (isCompactSplit ? 'px-2 py-1' : 'px-2.5 py-1.5') : 'px-2.5 py-2'
        }`}
      >
        {leader ? (
          <div
            data-testid={`ra-${category}-slot-1`}
            className={`rounded-lg border ${theme.championBorder} ${theme.championBg} ${
              isPortrait ? (isCompactSplit ? 'px-2 py-1' : 'px-2.5 py-1.5') : 'px-3 py-2'
            } transition-transform duration-200 ${
              pulses[leader.userKey] ? 'scale-[1.015]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="relative shrink-0">
                  <CompetitorAvatar
                    nickname={leader.nickname}
                    avatarUrl={leader.avatarUrl}
                    sizeClass={isPortrait ? (isCompactSplit ? 'w-6 h-6 text-[10px]' : 'w-7 h-7 text-xs') : 'w-8 h-8 text-xs'}
                    fallbackClass={theme.avatarFallbackBg}
                  />
                  <span
                    className="absolute -top-1.5 -left-1.5 w-4 h-4 rounded-full bg-amber-400 text-slate-950 flex items-center justify-center shadow"
                    aria-hidden="true"
                  >
                    <Crown className="w-2.5 h-2.5" />
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="font-mono text-[10px] font-black text-amber-300 shrink-0">
                      #1
                    </span>
                    <span
                      className={`font-bold text-white truncate ${
                        isPortrait ? 'text-[11px]' : 'text-xs'
                      }`}
                    >
                      {leader.nickname}
                    </span>
                    {leader.crownWins > 0 && (
                      <span
                        title={`${leader.crownWins} vitória(s) de rodada`}
                        className="font-mono text-[10px] font-black text-amber-300 shrink-0"
                      >
                        ×{leader.crownWins}
                      </span>
                    )}
                    {leader.turboUntilMs > nowMs && (
                      <Zap className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <p className="text-[10px] font-mono text-slate-300 truncate tabular-nums">
                    {runnerUp
                      ? `+${formatCompactScore(leadMargin)} na frente de #2`
                      : 'Líder isolado da categoria'}
                  </p>
                </div>
              </div>

              <div className="text-right shrink-0">
                <span
                  className={`font-mono font-black tabular-nums ${theme.accentScore} ${
                    isPortrait ? (isCompactSplit ? 'text-xs' : 'text-sm') : 'text-base'
                  }`}
                >
                  {formatCompactScore(leader.score)}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div
            data-testid={`ra-${category}-slot-1`}
            className={`rounded-lg border border-dashed border-white/15 bg-[#090C15]/70 text-center ${
              isPortrait ? 'px-2 py-1.5' : 'px-3 py-2.5'
            }`}
          >
            <p className="text-[11px] font-semibold text-slate-300 flex items-center justify-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
              <span>#1 Disponível · {theme.emptyPrompt}</span>
            </p>
          </div>
        )}
      </div>

      {/* Positions #2 through #10 (strictly 10 positions total) */}
      <div
        className={`flex-1 min-h-0 ${captureMode ? 'overflow-hidden' : 'overflow-y-auto overscroll-contain'} ${
          isPortrait
            ? `grid grid-cols-2 gap-x-1.5 ${isCompactSplit ? 'gap-y-0.5 px-1.5 py-1' : 'gap-y-1 px-2 py-1.5'} content-start`
            : 'flex flex-col justify-between px-2.5 py-1.5 gap-1'
        }`}
      >
        {challengerSlots.map((entry, idx) => {
          const rank = idx + 2;
          const isSilver = rank === 2;
          const isBronze = rank === 3;
          const pulse = entry ? pulses[entry.userKey] : undefined;
          const pctVsLeader =
            entry && leader && leader.score > 0
              ? Math.max(8, Math.min(100, Math.round((entry.score / leader.score) * 100)))
              : 0;

          if (!entry) {
            return (
              <div
                key={`empty-${category}-${rank}`}
                data-testid={`ra-${category}-slot-${rank}`}
                className={`flex items-center justify-between gap-1.5 rounded-md border border-white/[0.05] bg-[#090C15]/45 ${
                  isPortrait
                    ? isCompactSplit
                      ? 'px-1.5 py-0.5 min-h-[20px]'
                      : 'px-2 py-0.5 min-h-[24px]'
                    : 'px-2.5 py-1 flex-1 min-h-[24px]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`font-mono font-bold tabular-nums w-5 shrink-0 ${
                      isSilver
                        ? 'text-slate-300'
                        : isBronze
                          ? 'text-amber-500/80'
                          : 'text-slate-500'
                    } ${isPortrait ? 'text-[10px]' : 'text-[11px]'}`}
                  >
                    #{rank}
                  </span>
                  <span
                    className={`text-slate-500 truncate ${
                      isPortrait ? 'text-[10px]' : 'text-[11px]'
                    }`}
                  >
                    Vaga aberta
                  </span>
                </div>
                <span className="font-mono text-[10px] text-slate-600 tabular-nums shrink-0">
                  —
                </span>
              </div>
            );
          }

          return (
            <div
              key={entry.userKey}
              data-testid={`ra-${category}-slot-${rank}`}
              className={`relative overflow-hidden flex items-center justify-between gap-1.5 rounded-md border transition-transform duration-200 ${
                pulse ? 'scale-[1.015]' : ''
              } ${
                isSilver
                  ? 'border-slate-300/35 bg-slate-800/45'
                  : isBronze
                    ? 'border-amber-600/35 bg-amber-950/25'
                    : 'border-white/10 bg-[#0D1426]/80'
              } ${
                isPortrait
                  ? isCompactSplit
                    ? 'px-1.5 py-0.5 min-h-[20px]'
                    : 'px-2 py-0.5 min-h-[24px]'
                  : 'px-2.5 py-1 flex-1 min-h-[26px]'
              }`}
            >
              {/* Subtle progress fill showing proximity to #1 */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-0 left-0 opacity-12 ${theme.barFill}`}
                style={{ width: `${pctVsLeader}%` }}
              />

              <div className="relative z-10 flex items-center gap-1.5 min-w-0">
                <span
                  className={`font-mono font-black tabular-nums shrink-0 ${
                    isPortrait ? 'w-5 text-[10px]' : 'w-5 text-[11px]'
                  } ${
                    isSilver
                      ? 'text-slate-200'
                      : isBronze
                        ? 'text-amber-400'
                        : 'text-slate-400'
                  }`}
                >
                  #{rank}
                </span>

                {!isPortrait && (
                  <CompetitorAvatar
                    nickname={entry.nickname}
                    avatarUrl={entry.avatarUrl}
                    sizeClass="w-5 h-5 text-[10px]"
                    fallbackClass={theme.avatarFallbackBg}
                  />
                )}

                <div className="min-w-0 flex items-center gap-1">
                  <span
                    className={`font-semibold text-slate-100 truncate ${
                      isPortrait ? 'text-[10px]' : 'text-xs'
                    }`}
                  >
                    {entry.nickname}
                  </span>
                  {entry.turboUntilMs > nowMs && (
                    <Zap className="w-2.5 h-2.5 text-amber-300 shrink-0" aria-hidden="true" />
                  )}
                  {!isPortrait && entry.rankDirection === 'up' && (
                    <ArrowUp className="w-3 h-3 text-emerald-400 shrink-0" aria-hidden="true" />
                  )}
                  {!isPortrait && entry.rankDirection === 'down' && (
                    <ArrowDown className="w-3 h-3 text-rose-400 shrink-0" aria-hidden="true" />
                  )}
                  {!isPortrait && entry.rankDirection === 'new' && (
                    <Sparkles className="w-2.5 h-2.5 text-amber-300 shrink-0" aria-hidden="true" />
                  )}
                </div>
              </div>

              <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                {!isPortrait && isSilver && entry.gapToLeader > 0 && (
                  <span className="font-mono text-[10px] text-slate-400 tabular-nums hidden xl:inline">
                    -{formatCompactScore(entry.gapToLeader)} p/ #1
                  </span>
                )}
                <span
                  className={`font-mono font-bold tabular-nums ${
                    isSilver || isBronze ? theme.accentText : 'text-slate-200'
                  } ${isPortrait ? 'text-[10px]' : 'text-xs'}`}
                >
                  {formatCompactScore(entry.score)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
