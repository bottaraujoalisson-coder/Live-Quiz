import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';
import { resolveParticipantDisplayName } from '../../game/battleTikTok/engine';
import { buildStableTop10Slots } from '../../game/battleTikTok/reactiveHud';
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
const TOP_5_SLOT_TOP_PCT = [0, 22, 42.5, 62, 81] as const;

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
    ? 'bg-gradient-to-b from-[#F59E0B]/85 via-slate-300/35 to-[#9A3412]/80 shadow-[0_10px_24px_rgba(0,0,0,0.75)]'
    : 'bg-gradient-to-b from-[#E11D48]/85 via-purple-300/35 to-[#9333EA]/80 shadow-[0_10px_24px_rgba(0,0,0,0.75)]';
  const headerBg = isGold
    ? 'bg-gradient-to-r from-[#F59E0B]/24 via-[#EA580C]/12 to-transparent border-b border-[#F59E0B]/40'
    : 'bg-gradient-to-r from-[#E11D48]/24 via-[#9333EA]/16 to-transparent border-b border-[#E11D48]/40';
  const titleColor = isGold ? 'text-[#FEF08A]' : 'text-[#FFE4E6]';

  const paddedRows: BattleTikTokRankingRow[] = buildStableTop10Slots(rows, limit);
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
      className={`relative h-full w-full min-w-0 rounded-xl p-[1px] ${outerRim} flex flex-col min-h-0 overflow-hidden`}
    >
      <div className="relative h-full w-full min-w-0 rounded-[11px] btt-metallic-obsidian backdrop-blur-md flex flex-col min-h-0 overflow-hidden">
        <div className={`shrink-0 flex items-center justify-center gap-1.5 py-1 px-2 ${headerBg}`}>
          {isGold ? <HudCoinEmblem /> : <HudHeartEmblem />}
          <h3
            className={`font-display text-[10.5px] sm:text-[11.5px] font-black uppercase tracking-wider leading-none truncate ${titleColor}`}
          >
            {title}
          </h3>
        </div>

        <div
          ref={listRef}
          style={{
            gridTemplateRows:
              limit === 5 ? '22% 20.5% 19.5% 19% 19%' : '14% 12% 11% repeat(7, 9%)',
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
                    photoSize: 'w-[clamp(19px,2.6vh,23px)] h-[clamp(19px,2.6vh,23px)]',
                    grandFrameSize: 'w-[clamp(25px,3.4vh,32px)] h-[clamp(25px,3.4vh,32px)]',
                    roundFrameSize: 'w-[clamp(22px,3vh,28px)] h-[clamp(22px,3vh,28px)]',
                    iconSize: 'w-3 h-3',
                    ringClass: isGold ? 'border-[#FACC15]/85' : 'border-[#FF2A54]/85',
                    rowSurface: isEmptyRow
                      ? 'border border-white/5 bg-white/[0.02]'
                      : isGold
                        ? 'border border-[#F59E0B]/55 bg-gradient-to-r from-[#291D0A]/95 via-[#181410]/90 to-[#0B0F1A]/85 shadow-[inset_0_1px_0_rgba(254,240,138,0.22)] pl-1.5'
                        : 'border border-[#E11D48]/55 bg-gradient-to-r from-[#2D0B16]/95 via-[#1B0F26]/90 to-[#0B0F1A]/85 shadow-[inset_0_1px_0_rgba(253,164,175,0.22)] pl-1.5',
                    nameClass: 'text-[10px] sm:text-[11px] font-black text-white',
                    scoreClass: isGold
                      ? 'text-[11px] sm:text-[12px] font-black text-[#FEF08A] [text-shadow:0_1px_4px_rgba(0,0,0,0.95),0_0_8px_rgba(250,204,21,0.55)]'
                      : 'text-[11px] sm:text-[12px] font-black text-[#FDA4AF] [text-shadow:0_1px_4px_rgba(0,0,0,0.95),0_0_8px_rgba(255,42,84,0.6)]',
                    subClass: 'text-[8px] font-black text-[#FDE047]',
                  }
                : idx === 1
                  ? {
                      medalSize: 'w-[17px] h-[17px]',
                      photoSize: 'w-[clamp(18px,2.5vh,22px)] h-[clamp(18px,2.5vh,22px)]',
                      grandFrameSize: 'w-[clamp(24px,3.2vh,30px)] h-[clamp(24px,3.2vh,30px)]',
                      roundFrameSize: 'w-[clamp(21px,2.8vh,27px)] h-[clamp(21px,2.8vh,27px)]',
                      iconSize: 'w-3 h-3',
                      ringClass: isGold ? 'border-slate-200/75' : 'border-[#C084FC]/80',
                      rowSurface: isEmptyRow
                        ? 'border border-white/5 bg-white/[0.015]'
                        : isGold
                          ? 'border border-slate-300/35 bg-gradient-to-r from-slate-300/14 via-slate-500/5 to-transparent shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                          : 'border border-[#A855F7]/45 bg-gradient-to-r from-[#9333EA]/22 via-[#1E1030]/25 to-transparent shadow-[inset_0_1px_0_rgba(233,213,255,0.16)]',
                      nameClass: 'text-[9.5px] sm:text-[10.5px] font-extrabold text-white',
                      scoreClass: isGold
                        ? 'text-[10.5px] sm:text-[11.5px] font-black text-white'
                        : 'text-[10.5px] sm:text-[11.5px] font-black text-[#E9D5FF]',
                      subClass: 'text-[7.5px] font-extrabold text-[#FDE047]',
                    }
                  : idx === 2
                    ? {
                        medalSize: 'w-4 h-4',
                        photoSize: 'w-[clamp(18px,2.4vh,21px)] h-[clamp(18px,2.4vh,21px)]',
                        grandFrameSize: 'w-[clamp(23px,3vh,29px)] h-[clamp(23px,3vh,29px)]',
                        roundFrameSize: 'w-[clamp(20px,2.7vh,26px)] h-[clamp(20px,2.7vh,26px)]',
                        iconSize: 'w-2.5 h-2.5',
                        ringClass: isGold ? 'border-[#FB923C]/75' : 'border-[#FB7185]/75',
                        rowSurface: isEmptyRow
                          ? 'border border-white/5 bg-white/[0.01]'
                          : isGold
                            ? 'border border-[#EA580C]/40 bg-gradient-to-r from-[#EA580C]/16 via-[#FB923C]/6 to-transparent'
                            : 'border border-[#FB7185]/38 bg-gradient-to-r from-[#E11D48]/15 via-[#1B0F26]/20 to-transparent',
                        nameClass: 'text-[9.5px] sm:text-[10.5px] font-bold text-slate-100',
                        scoreClass: 'text-[10px] sm:text-[11px] font-extrabold text-slate-100',
                        subClass: 'text-[7.5px] font-bold text-[#FCD34D]',
                      }
                    : {
                        medalSize: 'w-4 h-4',
                        photoSize: 'w-[clamp(17px,2.3vh,20px)] h-[clamp(17px,2.3vh,20px)]',
                        grandFrameSize: 'w-[clamp(22px,2.9vh,28px)] h-[clamp(22px,2.9vh,28px)]',
                        roundFrameSize: 'w-[clamp(19px,2.6vh,25px)] h-[clamp(19px,2.6vh,25px)]',
                        iconSize: 'w-2.5 h-2.5',
                        ringClass: 'border-slate-400/55',
                        rowSurface: 'px-0.5 border border-white/[0.04] bg-white/[0.015]',
                        nameClass: 'text-[9px] sm:text-[10px] font-bold text-slate-100 leading-tight',
                        scoreClass: 'text-[9.5px] sm:text-[10.5px] font-extrabold text-slate-100 leading-none',
                        subClass: 'text-[7px] font-bold text-[#FCD34D] leading-none',
                      };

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
                className={`relative h-full w-full min-w-0 flex flex-col justify-center overflow-hidden py-[1px] ${
                  isEmptyRow ? 'opacity-45' : 'opacity-100'
                }`}
              >
                <div
                  data-testid={`${testId}-row-${idx + 1}`}
                  data-rank-tier={idx < 3 ? 'podium' : 'standard'}
                  className={`relative flex items-center justify-between gap-1 px-1 h-full w-full min-w-0 rounded-md overflow-hidden ${tierStyle.rowSurface}`}
                >
                  {/* Barra vertical fina iluminada na borda esquerda exclusiva para o 1º colocado */}
                  {idx === 0 && !isEmptyRow && (
                    <span
                      aria-hidden="true"
                      data-testid={`${testId}-row-1-left-bar`}
                      className={`pointer-events-none absolute left-0 inset-y-0.5 w-[3px] rounded-r-sm ${
                        isGold
                          ? 'bg-gradient-to-b from-[#FFFBEB] via-[#FACC15] to-[#EA580C] shadow-[0_0_8px_#FACC15]'
                          : 'bg-gradient-to-b from-[#FFE4E6] via-[#FF1E42] to-[#A855F7] shadow-[0_0_8px_#FF1E42]'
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
                          ? 'bg-gradient-to-r from-transparent via-[#FEF08A]/55 to-transparent'
                          : 'bg-gradient-to-r from-transparent via-white/55 to-transparent'
                      }`}
                    />
                  )}

                  {isScoreBumped && !isFlashing && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-y-0 w-1/2 btt-score-row-bump ${
                        isGold
                          ? 'bg-gradient-to-r from-transparent via-[#FACC15]/35 to-transparent'
                          : 'bg-gradient-to-r from-transparent via-[#C084FC]/35 to-transparent'
                      }`}
                    />
                  )}

                  {/* Esquerda: Medalha Metálica + Foto/Moldura contida na linha + Nome truncado blindado */}
                  <div className="relative z-10 flex items-center gap-1 flex-1 min-w-0 overflow-hidden pr-0.5">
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
                      <span className={`block w-full ${tierStyle.nameClass} truncate`}>
                        {displayName}
                      </span>
                      {showWinsTrophy && (
                        <span
                          data-testid={`${testId}-row-${idx + 1}-wins-trophy`}
                          className={`inline-flex items-center gap-0.5 ${tierStyle.subClass} tabular-nums mt-[1px] leading-none`}
                        >
                          <Trophy
                            className="w-2.5 h-2.5 text-[#FDE047] fill-[#FDE047]/35 shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]"
                            aria-hidden="true"
                          />
                          <span>{row.x1Wins}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Direita: Pontuação estável 100% protegida contra corte + Movimento */}
                  <div className="relative z-10 flex flex-col items-end justify-center leading-none shrink-0 pl-1 text-right">
                    <span
                      data-testid={`${testId}-row-${idx + 1}-score`}
                      style={{ fontVariantNumeric: 'tabular-nums' }}
                      className={`${tierStyle.scoreClass} tabular-nums whitespace-nowrap ${
                        isScoreBumped ? 'btt-score-pop' : ''
                      }`}
                    >
                      {formatScorePtBr(row.score)}
                    </span>
                    <span className="text-[7px] mt-[1px] whitespace-nowrap">
                      <RankMovementLabel delta={displayDelta} />
                    </span>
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
