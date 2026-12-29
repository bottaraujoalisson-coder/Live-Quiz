import { useEffect } from 'react';
import { CalendarClock, Coins, Heart, X } from 'lucide-react';
import type { BattleTikTokChampionFrameKind } from '../../game/battleTikTok/types';
import {
  buildWeeklyAccumulatedTop10,
  type BattleTikTokWeeklyAccumulatedEntry,
  type BattleTikTokWeeklyTopState,
} from '../../game/battleTikTok/weeklyRecords';
import {
  HudCoinEmblem,
  HudHeartEmblem,
  ParticipantAvatar,
  RankMedalBadge,
  WinnerFramedAvatar,
  formatScorePtBr,
  isGrandChampionFrame,
} from './BattleTikTokHudIcons';

export type WeeklyRankingOverlayTab = 'coins' | 'likes';

interface BattleTikTokWeeklyRankingOverlayProps {
  openTab: WeeklyRankingOverlayTab | null;
  weeklyTop: BattleTikTokWeeklyTopState;
  isShowcaseDemo?: boolean;
  onSwitchTab: (tab: WeeklyRankingOverlayTab) => void;
  onClose: () => void;
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
}

const TOTAL_SLOTS = 10;

export function BattleTikTokWeeklyRankingOverlay({
  openTab,
  weeklyTop,
  isShowcaseDemo = false,
  onSwitchTab,
  onClose,
  resolveFrame,
}: BattleTikTokWeeklyRankingOverlayProps) {
  useEffect(() => {
    if (!openTab) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [openTab, onClose]);

  if (!openTab) return null;

  const isGold = openTab === 'coins';
  const rawEntries = isGold
    ? weeklyTop.coinsAccumulatedByUser
    : weeklyTop.likesAccumulatedByUser;
  const top10 = buildWeeklyAccumulatedTop10(rawEntries, {
    allowShowcaseDemo: isShowcaseDemo,
  });

  const slots: Array<BattleTikTokWeeklyAccumulatedEntry | null> = Array.from(
    { length: TOTAL_SLOTS },
    (_, i) => top10[i] ?? null,
  );

  const outerRim = isGold
    ? 'bg-gradient-to-b from-[#FFE27A]/60 via-[#C98A1A]/30 to-[#FFE27A]/40 shadow-[0_0_32px_rgba(250,204,21,0.22),0_18px_40px_rgba(0,0,0,0.88)]'
    : 'bg-gradient-to-b from-[#FF2E93]/60 via-[#7B2CBF]/35 to-[#FF2E93]/40 shadow-[0_0_32px_rgba(255,46,147,0.22),0_18px_40px_rgba(0,0,0,0.88)]';

  const headerGlow = isGold
    ? 'bg-gradient-to-r from-[#FFE27A]/16 via-[#C98A1A]/10 to-transparent border-b border-[#FFE27A]/20'
    : 'bg-gradient-to-r from-[#FF2E93]/18 via-[#7B2CBF]/12 to-transparent border-b border-[#FF2E93]/22';

  const titleText = isGold
    ? 'RANKING SEMANAL · MOEDAS'
    : 'RANKING SEMANAL · CURTIDAS';

  const unitLabel = isGold ? 'moedas' : 'curtidas';

  return (
    <div
      data-testid="btt-weekly-ranking-overlay"
      data-overlay-tab={openTab}
      role="dialog"
      aria-modal="true"
      aria-label={titleText}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="absolute inset-0 z-50 flex flex-col p-2.5 bg-[#040710]/88 backdrop-blur-md overflow-hidden"
    >
      <div
        className={`relative flex-1 min-h-0 w-full rounded-2xl p-[1.5px] ${outerRim} flex flex-col overflow-hidden`}
      >
        <div className="relative flex-1 min-h-0 w-full rounded-[14.5px] bg-gradient-to-b from-[#0B1326] via-[#070D1C] to-[#050812] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)] flex flex-col overflow-hidden">
          {/* Header */}
          <div className={`shrink-0 px-3 pt-2.5 pb-2 ${headerGlow}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isGold ? <HudCoinEmblem /> : <HudHeartEmblem />}
                <div className="min-w-0">
                  <h2
                    data-testid="btt-weekly-overlay-title"
                    className={`btt-font-rajdhani text-[14px] font-extrabold uppercase tracking-[0.09em] leading-tight truncate ${
                      isGold
                        ? 'text-[#FFE27A] [text-shadow:0_0_10px_rgba(250,204,21,0.45)]'
                        : 'text-[#FFD1E8] [text-shadow:0_0_10px_rgba(255,46,147,0.45)]'
                    }`}
                  >
                    {titleText}
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1 text-[9.5px] font-medium text-slate-300/80 truncate">
                    <CalendarClock strokeWidth={2} className="w-3 h-3 shrink-0 text-slate-400" />
                    <span>Top 10 acumulado · Zera domingo 00:00</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                data-testid="btt-weekly-overlay-close"
                onClick={onClose}
                aria-label="Fechar ranking semanal"
                className="w-11 h-11 sm:w-8 sm:h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.18] flex items-center justify-center text-slate-200 transition-colors cursor-pointer shrink-0"
              >
                <X strokeWidth={2} className="w-4 h-4" />
              </button>
            </div>

            {/* Switcher tabs */}
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="btt-weekly-overlay-tab-coins"
                onClick={() => onSwitchTab('coins')}
                className={`min-h-[44px] sm:min-h-[32px] rounded-lg border px-2 flex items-center justify-center gap-1.5 btt-font-rajdhani text-[11px] font-bold uppercase tracking-[0.08em] transition-all cursor-pointer ${
                  isGold
                    ? 'border-[#FFE27A]/70 bg-gradient-to-r from-[#FFE27A]/22 to-[#C98A1A]/20 text-[#FFF4B8] shadow-[0_0_12px_rgba(250,204,21,0.25),inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'border-white/[0.1] bg-white/[0.03] text-slate-400 hover:text-slate-200 hover:border-white/[0.2]'
                }`}
              >
                <Coins strokeWidth={2} className="w-3.5 h-3.5 text-[#FFE27A] shrink-0" />
                <span className="truncate">TOP 10 MOEDAS</span>
              </button>

              <button
                type="button"
                data-testid="btt-weekly-overlay-tab-likes"
                onClick={() => onSwitchTab('likes')}
                className={`min-h-[44px] sm:min-h-[32px] rounded-lg border px-2 flex items-center justify-center gap-1.5 btt-font-rajdhani text-[11px] font-bold uppercase tracking-[0.08em] transition-all cursor-pointer ${
                  !isGold
                    ? 'border-[#FF2E93]/75 bg-gradient-to-r from-[#FF2E93]/24 to-[#7B2CBF]/24 text-[#FFD6EB] shadow-[0_0_12px_rgba(255,46,147,0.28),inset_0_1px_0_rgba(255,255,255,0.2)]'
                    : 'border-white/[0.1] bg-white/[0.03] text-slate-400 hover:text-slate-200 hover:border-white/[0.2]'
                }`}
              >
                <Heart strokeWidth={2} className="w-3.5 h-3.5 text-[#FF2E93] shrink-0" />
                <span className="truncate">TOP 10 CURTIDAS</span>
              </button>
            </div>
          </div>

          {/* Exact 10-position list */}
          <div
            data-testid="btt-weekly-overlay-list"
            className="grid flex-1 min-h-0 auto-rows-[minmax(38px,1fr)] gap-1 px-2.5 py-2 overflow-y-auto"
          >
            {slots.map((entry, idx) => {
              const rank = idx + 1;
              const isEmpty = !entry;
              const isTop1 = rank === 1 && !isEmpty;
              const displayName = isEmpty ? 'Aguardando' : entry.nickname || entry.userKey;
              const championFrame =
                !isEmpty && resolveFrame
                  ? resolveFrame(entry.userKey, isGold ? 'coins' : 'likes')
                  : null;

              const rowSurface =
                rank === 1
                  ? isEmpty
                    ? isGold
                      ? 'border border-[#FFE27A]/20 bg-[#121622]'
                      : 'border border-[#FF2E93]/22 bg-[#141122]'
                    : isGold
                      ? 'border border-[#FFE27A]/55 bg-gradient-to-r from-[#F59E0B]/[0.24] via-[#1C160C] to-[#0B0F1A] shadow-[inset_0_1px_0_rgba(254,240,138,0.22)] pl-2'
                      : 'border border-[#FF2E93]/55 bg-gradient-to-r from-[#FF2E93]/[0.22] via-[#230E26] to-[#0B0F1A] shadow-[inset_0_1px_0_rgba(255,160,210,0.22)] pl-2'
                  : rank === 2
                    ? isEmpty
                      ? 'border border-slate-400/16 bg-[#0E1525]'
                      : 'border border-slate-300/38 bg-gradient-to-r from-slate-200/[0.16] via-[#141D30] to-[#0B0F1A] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                    : rank === 3
                      ? isEmpty
                        ? 'border border-[#EA580C]/18 bg-[#0E1423]'
                        : 'border border-[#EA580C]/40 bg-gradient-to-r from-[#EA580C]/[0.18] via-[#1A1522] to-[#0B0F1A] shadow-[inset_0_1px_0_rgba(253,186,116,0.14)]'
                      : 'border border-white/[0.06] bg-[#0B1221]';

              const ringClass =
                rank === 1
                  ? 'border-[#FFE27A]/60'
                  : rank === 2
                    ? 'border-slate-300/55'
                    : rank === 3
                      ? 'border-[#FB923C]/60'
                      : 'border-slate-500/40';

              return (
                <div
                  key={entry ? entry.userKey : `weekly_empty_${rank}`}
                  data-testid={`btt-weekly-overlay-row-${rank}`}
                  data-empty-slot={isEmpty ? 'true' : 'false'}
                  className={`relative h-full w-full min-h-0 min-w-0 rounded-lg px-2 flex items-center justify-between gap-2 overflow-hidden ${rowSurface}`}
                >
                  {isTop1 && (
                    <>
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 z-10 btt-prestige-shimmer ${
                          isGold
                            ? 'bg-gradient-to-r from-transparent via-[#FFE27A]/30 to-transparent'
                            : 'bg-gradient-to-r from-transparent via-[#FF2E93]/30 to-transparent'
                        }`}
                      />
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute left-0 inset-y-0.5 w-[3px] rounded-r-sm z-20 ${
                          isGold
                            ? 'bg-gradient-to-b from-[#FFFBEB] via-[#FFE27A] to-[#C98A1A] shadow-[0_0_8px_#FFE27A]'
                            : 'bg-gradient-to-b from-[#FFE4E6] via-[#FF2E93] to-[#7B2CBF] shadow-[0_0_8px_#FF2E93]'
                        }`}
                      />
                    </>
                  )}

                  {/* Left: Medal + Avatar + Name */}
                  <div className="relative z-10 flex items-center gap-2 flex-1 min-w-0 overflow-hidden">
                    <RankMedalBadge
                      rank={rank}
                      accent={isGold ? 'gold' : 'crimson'}
                      sizeClass={rank <= 3 ? 'w-5 h-5' : 'w-[18px] h-[18px]'}
                    />
                    <div className="relative flex items-center justify-center shrink-0">
                      {championFrame ? (
                        <WinnerFramedAvatar
                          variant={championFrame}
                          avatarUrl={entry?.avatarUrl ?? null}
                          alt={displayName}
                          frameSizeClass={
                            isGrandChampionFrame(championFrame) ? 'w-7 h-7' : 'w-6 h-6'
                          }
                          iconSizeClass="w-3 h-3"
                        />
                      ) : (
                        <ParticipantAvatar
                          avatarUrl={entry?.avatarUrl ?? null}
                          alt={displayName}
                          sizeClass={rank <= 3 ? 'w-6 h-6' : 'w-5 h-5'}
                          iconSizeClass="w-3 h-3"
                          ringClass={ringClass}
                        />
                      )}
                    </div>
                    <span
                      className={`min-w-0 flex-1 truncate ${
                        isEmpty
                          ? 'text-[11px] font-semibold text-slate-500'
                          : rank === 1
                            ? 'text-[12px] font-extrabold text-white'
                            : rank <= 3
                              ? 'text-[11.5px] font-bold text-slate-100'
                              : 'text-[11px] font-semibold text-slate-200'
                      }`}
                    >
                      {displayName}
                    </span>
                  </div>

                  {/* Right: Cumulative Score */}
                  <div className="relative z-10 flex items-baseline gap-1 shrink-0 text-right">
                    <span
                      data-testid={`btt-weekly-overlay-row-${rank}-score`}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className={`btt-font-rajdhani tabular-nums font-bold leading-none whitespace-nowrap ${
                        isEmpty
                          ? isGold
                            ? 'text-[13px] text-[#FFE27A]/40'
                            : 'text-[13px] text-[#FF88C4]/40'
                          : rank === 1
                            ? isGold
                              ? 'text-[15px] text-[#FFE27A] [text-shadow:0_0_8px_rgba(250,204,21,0.5)]'
                              : 'text-[15px] text-[#FF7AB8] [text-shadow:0_0_8px_rgba(255,46,147,0.5)]'
                            : isGold
                              ? 'text-[13px] text-[#FDE047]/95'
                              : 'text-[13px] text-[#FDA4AF]/95'
                      }`}
                    >
                      {formatScorePtBr(entry?.total ?? 0)}
                    </span>
                    <span
                      className={`text-[8.5px] font-semibold uppercase tracking-[0.04em] ${
                        isEmpty ? 'text-slate-600' : 'text-slate-400'
                      }`}
                    >
                      {unitLabel}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Bar */}
          <div className="shrink-0 px-3 py-2 border-t border-white/[0.08] bg-[#060B17]/80 flex items-center justify-between gap-2">
            <span className="text-[9.5px] font-semibold text-slate-400 truncate">
              {isShowcaseDemo ? 'Prévia demonstrativa' : 'Ranking real da semana atual'}
            </span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[32px] px-3.5 rounded-lg border border-white/[0.16] bg-white/[0.06] hover:bg-white/[0.14] btt-font-rajdhani text-[11px] font-bold uppercase tracking-[0.08em] text-slate-100 transition-colors cursor-pointer shrink-0"
            >
              Voltar ao Jogo
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
