import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';
import { resolveParticipantDisplayName } from '../../game/battleTikTok/engine';
import {
  buildStableTop10Slots,
  isCloseTopRace,
} from '../../game/battleTikTok/reactiveHud';
import type {
  BattleTikTokChampionFrameKind,
  BattleTikTokRankingRow,
} from '../../game/battleTikTok/types';
import {
  HudCoinEmblem,
  HudHeartEmblem,
  ParticipantAvatar,
  RankMedalBadge,
  RankMovementLabel,
  WinnerFramedAvatar,
  formatScorePtBr,
  isGrandChampionFrame,
} from './BattleTikTokHudIcons';

const TOP_10_SLOT_TOP_PCT = [0, 14, 26, 37, 46, 55, 64, 73, 82, 91] as const;
const TOP_5_SLOT_TOP_PCT = [0, 20, 40, 60, 80] as const;

export function BattleTikTokTop10Table({
  title,
  rows,
  theme,
  testId,
  flashingUserKeys,
  rankDeltas,
  resolveFrame,
  limit = 10,
}: {
  title: string;
  rows: BattleTikTokRankingRow[];
  theme: 'gold' | 'crimson';
  testId: string;
  flashingUserKeys: Set<string>;
  rankDeltas: Map<string, number>;
  resolveFrame?: (userKey: string) => BattleTikTokChampionFrameKind | null;
  limit?: 5 | 10;
}) {
  const isGold = theme === 'gold';
  const outerRim = isGold
    ? 'bg-gradient-to-b from-[#FFE27A]/28 via-white/[0.08] to-[#C98A1A]/24 shadow-[0_8px_22px_rgba(0,0,0,0.68)]'
    : 'bg-gradient-to-b from-[#FF2E93]/28 via-white/[0.08] to-[#7B2CBF]/26 shadow-[0_8px_22px_rgba(0,0,0,0.68)]';
  const headerBg = isGold
    ? 'bg-gradient-to-r from-[#FFE27A]/16 via-[#C98A1A]/10 to-transparent border-b border-[#FFE27A]/20'
    : 'bg-gradient-to-r from-[#FF2E93]/16 via-[#7B2CBF]/12 to-transparent border-b border-[#FF2E93]/20';
  const titleColor = isGold ? 'text-[#FFE27A]' : 'text-[#FCE7F3]';

  const paddedRows: BattleTikTokRankingRow[] = buildStableTop10Slots(rows, limit);
  const closeTopRace = isCloseTopRace(paddedRows);
  const slotTopPct = limit === 5 ? TOP_5_SLOT_TOP_PCT : TOP_10_SLOT_TOP_PCT;

  const listRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevIndexByKeyRef = useRef<Map<string, number>>(new Map());
  const prevScoresRef = useRef<Map<string, number>>(new Map());
  const [scoreBumpKeys, setScoreBumpKeys] = useState<Set<string>>(() => new Set());

  const slotSignature = paddedRows.map((r) => `${r.userKey}:${r.score}`).join('|');

  useLayoutEffect(() => {
    const container = listRef.current;
    const prevIndices = prevIndexByKeyRef.current;
    const prevScores = prevScoresRef.current;
    const nextIndices = new Map<string, number>();
    const nextScores = new Map<string, number>();
    const bumpedNow: string[] = [];

    const containerHeight = container ? container.clientHeight : 0;

    paddedRows.forEach((row, idx) => {
      if (!row.userKey.startsWith('empty_slot_')) {
        nextIndices.set(row.userKey, idx);
        nextScores.set(row.userKey, row.score);
        const oldScore = prevScores.get(row.userKey);
        if (typeof oldScore === 'number' && row.score > oldScore) {
          bumpedNow.push(row.userKey);
        }
      }

      const el = rowRefs.current.get(row.userKey);
      if (!el) return;

      let liveOffsetY = 0;
      const activeAnims = typeof el.getAnimations === 'function' ? el.getAnimations() : [];
      if (activeAnims.length > 0) {
        const transformStr = window.getComputedStyle(el).transform;
        if (transformStr && transformStr !== 'none') {
          try {
            liveOffsetY = new DOMMatrix(transformStr).m42;
          } catch {
            liveOffsetY = 0;
          }
        }
        for (const anim of activeAnims) {
          anim.cancel();
        }
      }
      el.style.zIndex = '';

      if (row.userKey.startsWith('empty_slot_') || containerHeight <= 0) return;

      const prevIdx = prevIndices.get(row.userKey);
      if (typeof prevIdx === 'number') {
        const prevTopPct = slotTopPct[prevIdx] ?? prevIdx * (100 / limit);
        const currTopPct = slotTopPct[idx] ?? idx * (100 / limit);
        const deltaY = ((prevTopPct - currTopPct) / 100) * containerHeight + liveOffsetY;
        if (Math.abs(deltaY) > 1 && typeof el.animate === 'function') {
          el.style.zIndex = idx < prevIdx ? '20' : '10';
          const anim = el.animate(
            [{ transform: `translateY(${deltaY}px)` }, { transform: 'translateY(0px)' }],
            {
              duration: 300,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            },
          );
          const clearZ = () => {
            el.style.zIndex = '';
          };
          anim.onfinish = clearZ;
          anim.oncancel = clearZ;
        }
      } else if (prevIndices.size > 0 && typeof el.animate === 'function') {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(5px)' },
            { opacity: 1, transform: 'translateY(0px)' },
          ],
          {
            delay: 110,
            duration: 210,
            easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
            fill: 'backwards',
          },
        );
      }
    });

    prevIndexByKeyRef.current = nextIndices;
    prevScoresRef.current = nextScores;

    if (bumpedNow.length > 0) {
      setScoreBumpKeys((curr) => {
        const next = new Set(curr);
        bumpedNow.forEach((k) => next.add(k));
        return next;
      });
      const timer = window.setTimeout(() => {
        setScoreBumpKeys((curr) => {
          const next = new Set(curr);
          bumpedNow.forEach((k) => next.delete(k));
          return next;
        });
      }, 650);
      return () => window.clearTimeout(timer);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slotSignature]);

  return (
    <div
      data-testid={testId}
      data-close-race={closeTopRace ? 'true' : 'false'}
      className={`relative h-full w-full min-w-0 rounded-xl p-[1px] ${outerRim} flex flex-col min-h-0 overflow-hidden`}
    >
      <div className="relative h-full w-full min-w-0 rounded-[11px] btt-metallic-obsidian flex flex-col min-h-0 overflow-hidden">
        <div className={`shrink-0 flex items-center justify-center gap-1.5 py-1 px-2 ${headerBg}`}>
          {isGold ? <HudCoinEmblem /> : <HudHeartEmblem />}
          <h3
            className={`btt-font-rajdhani text-[11px] font-bold uppercase tracking-[0.12em] leading-none truncate ${titleColor}`}
          >
            {title}
          </h3>
        </div>

        <div
          ref={listRef}
          style={{
            gridTemplateRows:
              limit === 5 ? 'repeat(5, minmax(0, 1fr))' : '14% 12% 11% repeat(7, 9%)',
          }}
          className="relative grid grid-cols-[minmax(0,1fr)] flex-1 min-h-0 min-w-0 mx-1 my-0.5 overflow-hidden"
        >
          {paddedRows.map((row, idx) => {
            const isFlashing = flashingUserKeys.has(row.userKey);
            const isScoreBumped = scoreBumpKeys.has(row.userKey);
            const isEmptyRow = row.userKey.startsWith('empty_slot_');
            const displayName = isEmptyRow
              ? 'Aguardando'
              : resolveParticipantDisplayName({
                  incomingNickname: row.nickname,
                  incomingUniqueId: row.uniqueId,
                  userKey: row.userKey,
                });
            const displayDelta = isEmptyRow ? 0 : (rankDeltas.get(row.userKey) ?? 0);
            const championFrame =
              !isEmptyRow && resolveFrame ? resolveFrame(row.userKey) : null;
            const showWinsTrophy = !isEmptyRow && row.x1Wins >= 1;

            const tierStyle =
              idx === 0
                ? {
                    medalSize: 'w-[18px] h-[18px]',
                    photoSize: 'w-[clamp(18px,2.5cqh,22px)] h-[clamp(18px,2.5cqh,22px)]',
                    grandFrameSize: 'w-[clamp(24px,3.2cqh,29px)] h-[clamp(24px,3.2cqh,29px)]',
                    roundFrameSize: 'w-[clamp(21px,2.9cqh,26px)] h-[clamp(21px,2.9cqh,26px)]',
                    iconSize: 'w-3 h-3',
                    ringClass: 'border-[#FACC15]/80',
                    rowSurface: isEmptyRow
                      ? 'border border-[#F59E0B]/28 bg-gradient-to-r from-[#F59E0B]/[0.16] via-[#FACC15]/[0.06] to-transparent shadow-[inset_0_1px_0_rgba(254,240,138,0.12)]'
                      : isGold
                        ? 'border border-[#F59E0B]/55 bg-gradient-to-r from-[#F59E0B]/[0.24] via-[#1C160C]/85 to-[#0B0F1A]/80 shadow-[inset_0_1px_0_rgba(254,240,138,0.22)] pl-1.5'
                        : 'border border-[#F59E0B]/50 bg-gradient-to-r from-[#F59E0B]/[0.20] via-[#240D1B]/85 to-[#0B0F1A]/80 shadow-[inset_0_1px_0_rgba(254,240,138,0.2)] pl-1.5',
                    nameClass: isEmptyRow
                      ? 'text-[10px] font-bold text-slate-300/75'
                      : 'text-[10.5px] font-extrabold text-white',
                    scoreClass: isGold
                      ? 'btt-font-rajdhani text-[12.5px] font-bold text-[#FEF08A] [text-shadow:0_1px_4px_rgba(0,0,0,0.95),0_0_8px_rgba(250,204,21,0.55)]'
                      : 'btt-font-rajdhani text-[12.5px] font-bold text-[#FF80A0] [text-shadow:0_1px_4px_rgba(0,0,0,0.95),0_0_8px_rgba(255,92,135,0.55)]',
                    subClass: 'text-[8.5px] font-extrabold text-[#FDE047]',
                  }
                : idx === 1
                  ? {
                      medalSize: 'w-[17px] h-[17px]',
                      photoSize: 'w-[clamp(17px,2.3cqh,21px)] h-[clamp(17px,2.3cqh,21px)]',
                      grandFrameSize: 'w-[clamp(22px,3.0cqh,27px)] h-[clamp(22px,3.0cqh,27px)]',
                      roundFrameSize: 'w-[clamp(20px,2.7cqh,24px)] h-[clamp(20px,2.7cqh,24px)]',
                      iconSize: 'w-3 h-3',
                      ringClass: 'border-slate-300/75',
                      rowSurface: isEmptyRow
                        ? 'border border-slate-300/22 bg-gradient-to-r from-slate-200/[0.13] via-slate-400/[0.05] to-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                        : 'border border-slate-300/40 bg-gradient-to-r from-slate-200/[0.2] via-slate-500/[0.08] to-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]',
                      nameClass: isEmptyRow
                        ? 'text-[9.5px] font-bold text-slate-300/75'
                        : 'text-[10px] font-extrabold text-white',
                      scoreClass: isGold
                        ? 'btt-font-rajdhani text-[12px] font-bold text-[#FEF08A]/95'
                        : 'btt-font-rajdhani text-[12px] font-bold text-[#FDA4AF]',
                      subClass: 'text-[8px] font-extrabold text-[#FDE047]',
                    }
                  : idx === 2
                    ? {
                        medalSize: 'w-4 h-4',
                        photoSize: 'w-[clamp(16px,2.2cqh,20px)] h-[clamp(16px,2.2cqh,20px)]',
                        grandFrameSize: 'w-[clamp(21px,2.8cqh,26px)] h-[clamp(21px,2.8cqh,26px)]',
                        roundFrameSize: 'w-[clamp(19px,2.5cqh,23px)] h-[clamp(19px,2.5cqh,23px)]',
                        iconSize: 'w-2.5 h-2.5',
                        ringClass: 'border-[#FB923C]/75',
                        rowSurface: isEmptyRow
                          ? 'border border-[#EA580C]/24 bg-gradient-to-r from-[#EA580C]/[0.14] via-[#FB923C]/[0.05] to-transparent shadow-[inset_0_1px_0_rgba(253,186,116,0.1)]'
                          : 'border border-[#EA580C]/42 bg-gradient-to-r from-[#EA580C]/[0.2] via-[#FB923C]/[0.08] to-transparent shadow-[inset_0_1px_0_rgba(253,186,116,0.14)]',
                        nameClass: isEmptyRow
                          ? 'text-[9.5px] font-bold text-slate-300/75'
                          : 'text-[10px] font-bold text-slate-100',
                        scoreClass: isGold
                          ? 'btt-font-rajdhani text-[11.5px] font-bold text-[#FDE047]/95'
                          : 'btt-font-rajdhani text-[11.5px] font-bold text-[#FDA4AF]/95',
                        subClass: 'text-[8px] font-bold text-[#FCD34D]',
                      }
                    : {
                        medalSize: 'w-4 h-4',
                        photoSize: 'w-[clamp(16px,2.1cqh,19px)] h-[clamp(16px,2.1cqh,19px)]',
                        grandFrameSize: 'w-[clamp(20px,2.7cqh,25px)] h-[clamp(20px,2.7cqh,25px)]',
                        roundFrameSize: 'w-[clamp(18px,2.4cqh,22px)] h-[clamp(18px,2.4cqh,22px)]',
                        iconSize: 'w-2.5 h-2.5',
                        ringClass: 'border-slate-500/45',
                        rowSurface: 'px-0.5 border border-white/[0.04] bg-white/[0.015]',
                        nameClass: isEmptyRow
                          ? 'text-[9.5px] font-semibold text-slate-400/75 leading-tight'
                          : 'text-[9.5px] font-bold text-slate-100 leading-tight',
                        scoreClass: isGold
                          ? 'btt-font-rajdhani text-[11.5px] font-bold text-[#FDE047]/85 leading-none'
                          : 'btt-font-rajdhani text-[11.5px] font-bold text-[#FDA4AF]/85 leading-none',
                        subClass: 'text-[8px] font-bold text-[#FCD34D] leading-none',
                      };

            const isTop1OvertakeRisk = idx === 0 && !isEmptyRow && closeTopRace;
            const isTop1Active = idx === 0 && !isEmptyRow;

            return (
              <div
                key={row.userKey}
                ref={(el) => {
                  if (el) {
                    rowRefs.current.set(row.userKey, el);
                  } else {
                    rowRefs.current.delete(row.userKey);
                  }
                }}
                className={`relative h-full w-full min-w-0 flex flex-col justify-center overflow-hidden py-[1px] transition-opacity duration-200 ${
                  isEmptyRow ? (idx === 0 ? 'opacity-[0.44]' : 'opacity-[0.38]') : 'opacity-100'
                }`}
              >
                <div
                  data-testid={`${testId}-row-${idx + 1}`}
                  data-rank-tier={idx < 3 ? 'podium' : 'standard'}
                  data-empty-slot={isEmptyRow ? 'true' : 'false'}
                  data-overtake-risk={isTop1OvertakeRisk ? 'true' : 'false'}
                  className={`relative flex items-center justify-between gap-0.5 sm:gap-1 px-1 h-full w-full min-w-0 rounded-md overflow-hidden ${tierStyle.rowSurface}`}
                >
                  {/* Aversão à Perda: borda pulsando em vermelho/laranja no 1º lugar quando disputa está acirrada */}
                  {isTop1OvertakeRisk && (
                    <span
                      aria-hidden="true"
                      data-testid={`${testId}-row-1-overtake-border`}
                      className="pointer-events-none absolute inset-0 rounded-md border border-[#FF3B30] shadow-[inset_0_0_10px_rgba(255,59,48,0.45)] z-20 btt-overtake-alert-ring"
                    />
                  )}

                  {/* Status & Reconhecimento Social: brilho metálico periódico (shimmer) sobre o 1º lugar */}
                  {isTop1Active && (
                    <span
                      aria-hidden="true"
                      data-testid={`${testId}-row-1-prestige-shimmer`}
                      className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 z-10 btt-prestige-shimmer ${
                        isGold
                          ? 'bg-gradient-to-r from-transparent via-[#FFE27A]/35 to-transparent'
                          : 'bg-gradient-to-r from-transparent via-[#FF2E93]/32 to-transparent'
                      }`}
                    />
                  )}

                  {/* Barra vertical fina iluminada na borda esquerda exclusiva para o 1º colocado */}
                  {isTop1Active && (
                    <span
                      aria-hidden="true"
                      data-testid={`${testId}-row-1-left-bar`}
                      className={`pointer-events-none absolute left-0 inset-y-0.5 w-[3px] rounded-r-sm z-20 ${
                        isTop1OvertakeRisk
                          ? 'bg-gradient-to-b from-[#FF8A7A] via-[#FF3B30] to-[#F97316] shadow-[0_0_10px_#FF3B30]'
                          : isGold
                            ? 'bg-gradient-to-b from-[#FFFBEB] via-[#FFE27A] to-[#C98A1A] shadow-[0_0_8px_#FFE27A]'
                            : 'bg-gradient-to-b from-[#FFE4E6] via-[#FF2E93] to-[#7B2CBF] shadow-[0_0_8px_#FF2E93]'
                      }`}
                    />
                  )}

                  {/* Varrimento horizontal de luz (light sweep) na linha que subiu no ranking */}
                  {isFlashing && (
                    <span
                      aria-hidden="true"
                      data-testid={`${testId}-row-${idx + 1}-climb-flash`}
                      className={`pointer-events-none absolute inset-y-0 left-0 w-2/3 z-20 btt-rank-up-flash ${
                        isGold
                          ? 'bg-gradient-to-r from-transparent via-[#FFE27A]/55 to-transparent'
                          : 'bg-gradient-to-r from-transparent via-white/55 to-transparent'
                      }`}
                    />
                  )}

                  {isScoreBumped && !isFlashing && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-y-0 w-1/2 btt-score-row-bump ${
                        isGold
                          ? 'bg-gradient-to-r from-transparent via-[#FFE27A]/35 to-transparent'
                          : 'bg-gradient-to-r from-transparent via-[#FF2E93]/35 to-transparent'
                      }`}
                    />
                  )}

                  {/* Esquerda: Medalha Metálica + Foto/Moldura contida na linha + Nome truncado blindado */}
                  <div className="relative z-10 flex items-center gap-0.5 sm:gap-1 flex-1 min-w-0 overflow-hidden pr-0.5">
                    <RankMedalBadge
                      rank={idx + 1}
                      accent={isGold ? 'gold' : 'crimson'}
                      sizeClass={tierStyle.medalSize}
                    />
                    <div className="relative flex items-center justify-center shrink-0">
                      {championFrame ? (
                        <WinnerFramedAvatar
                          variant={championFrame}
                          avatarUrl={row.avatarUrl}
                          alt={displayName}
                          frameSizeClass={
                            isGrandChampionFrame(championFrame)
                              ? tierStyle.grandFrameSize
                              : tierStyle.roundFrameSize
                          }
                          iconSizeClass={tierStyle.iconSize}
                          testId={`${testId}-row-${idx + 1}-champion-frame`}
                        />
                      ) : (
                        <ParticipantAvatar
                          avatarUrl={row.avatarUrl}
                          alt={displayName}
                          sizeClass={tierStyle.photoSize}
                          iconSizeClass={tierStyle.iconSize}
                          ringClass={tierStyle.ringClass}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 overflow-hidden flex flex-col justify-center leading-tight">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className={`block min-w-0 ${tierStyle.nameClass} truncate`}>
                          {displayName}
                        </span>
                        {isTop1OvertakeRisk && (
                          <span
                            data-testid={`${testId}-row-1-risk-tag`}
                            className="hidden min-[380px]:inline shrink-0 rounded px-1 py-[0.5px] bg-[#FF3B30]/25 border border-[#FF3B30]/75 btt-font-rajdhani text-[7.5px] font-bold uppercase tracking-wider text-[#FF9B8A] leading-none"
                          >
                            RISCO
                          </span>
                        )}
                      </div>
                      {showWinsTrophy && (
                        <span
                          data-testid={`${testId}-row-${idx + 1}-wins-trophy`}
                          className={`inline-flex items-center gap-0.5 ${tierStyle.subClass} tabular-nums mt-[1px] leading-none`}
                        >
                          <Trophy
                            strokeWidth={2}
                            className="w-2.5 h-2.5 text-[#FDE047] fill-[#FDE047]/35 shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                            aria-hidden="true"
                          />
                          <span>{row.x1Wins}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Direita: Pontuação estável 100% protegida contra corte + Movimento */}
                  <div className="relative z-10 flex flex-col items-end justify-center leading-none shrink-0 pl-0.5 sm:pl-1 text-right">
                    <span
                      data-testid={`${testId}-row-${idx + 1}-score`}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className={`${tierStyle.scoreClass} tabular-nums whitespace-nowrap ${
                        isScoreBumped ? 'btt-score-pop' : ''
                      }`}
                    >
                      {formatScorePtBr(row.score)}
                    </span>
                    {displayDelta !== 0 && (
                      <span className="text-[8px] mt-[1px] whitespace-nowrap">
                        <RankMovementLabel delta={displayDelta} />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
