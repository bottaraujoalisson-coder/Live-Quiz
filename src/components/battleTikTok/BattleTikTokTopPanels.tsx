import { useEffect, useRef, useState } from 'react';
import { Gift, Heart, LogIn, Trophy, UserPlus } from 'lucide-react';
import type { TimerTensionTier } from '../../game/battleTikTok/reactiveHud';
import type {
  BattleTikTokChampionFrameKind,
  BattleTikTokHeaderChampion,
  BattleTikTokInteractionCategory,
  BattleTikTokInteractionSlotItem,
  BattleTikTokLiveMetrics,
} from '../../game/battleTikTok/types';
import type { BattleTikTokWeeklyTopState } from '../../game/battleTikTok/weeklyRecords';
import {
  ParticipantAvatar,
  WinnerFramedAvatar,
  formatScorePtBr,
  isGrandChampionFrame,
} from './BattleTikTokHudIcons';

function formatCompactCount(value: number): string {
  const safe = Math.max(0, Math.round(value));
  if (safe >= 100_000) {
    return `${(safe / 1000).toFixed(0)}k`;
  }
  if (safe >= 10_000) {
    return `${(safe / 1000).toFixed(1).replace('.', ',')}k`;
  }
  return formatScorePtBr(safe);
}

function GiftMiniIcon({
  imageUrl,
  alt,
  fallback,
  sizeClass = 'w-6 h-6',
}: {
  imageUrl?: string | null;
  alt: string;
  fallback: 'gift' | 'combo';
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [imageUrl]);

  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${sizeClass} object-contain shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]`}
      />
    );
  }

  return fallback === 'combo' ? (
    <span
      className={`${sizeClass} rounded-full bg-[#EA580C]/25 border border-[#FB923C]/85 flex items-center justify-center shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]`}
      aria-hidden="true"
    >
      <Gift className="w-[56%] h-[56%] text-[#FB923C]" />
    </span>
  ) : (
    <span
      className={`${sizeClass} rounded-full bg-[#EAB308]/25 border border-[#FDE047]/85 flex items-center justify-center shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]`}
      aria-hidden="true"
    >
      <Gift className="w-[56%] h-[56%] text-[#FDE047]" />
    </span>
  );
}

/**
 * ÁREA 1 — LINHA 1 · 10%
 * [ Maior presente (transparente, ampliado e com foto tamanho normal) | BATTLE ARENA (com RODADA #N) | Cronômetro | Maior combo (transparente, ampliado e com foto tamanho normal) ]
 */
export function BattleTikTokArea1Row1({
  liveMetrics,
  roundNumber,
  formattedClock,
  timerTension,
  timerProgressPct,
  isConnecting,
  resolveFrame,
  giftRecordFlashKey = 0,
  comboRecordFlashKey = 0,
}: {
  liveMetrics: BattleTikTokLiveMetrics;
  roundNumber: number;
  formattedClock: string;
  timerTension: TimerTensionTier;
  timerProgressPct: number;
  isConnecting: boolean;
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
  giftRecordFlashKey?: number;
  comboRecordFlashKey?: number;
}) {
  const [altPhase, setAltPhase] = useState<'profile' | 'gift'>('profile');

  useEffect(() => {
    const interval = window.setInterval(() => {
      setAltPhase((prev) => (prev === 'profile' ? 'gift' : 'profile'));
    }, 3000);
    return () => window.clearInterval(interval);
  }, []);

  const biggestGift = liveMetrics.biggestGift;
  const biggestCombo = liveMetrics.biggestCombo;
  const biggestGiftFrame =
    biggestGift && resolveFrame
      ? resolveFrame(biggestGift.userKey || biggestGift.nickname, 'coins')
      : null;
  const biggestComboFrame =
    biggestCombo && resolveFrame
      ? resolveFrame(biggestCombo.userKey || biggestCombo.nickname, 'coins')
      : null;

  const giftActivePhase: 'profile' | 'gift' = biggestGift ? altPhase : 'gift';
  const comboActivePhase: 'profile' | 'gift' = biggestCombo ? altPhase : 'gift';

  const prevGiftCoinsRef = useRef<number>(biggestGift?.coins ?? 0);
  const prevComboCountRef = useRef<number>(biggestCombo?.comboCount ?? 0);
  const [localGiftFlash, setLocalGiftFlash] = useState(0);
  const [localComboFlash, setLocalComboFlash] = useState(0);

  useEffect(() => {
    const nextCoins = biggestGift?.coins ?? 0;
    if (nextCoins > prevGiftCoinsRef.current && prevGiftCoinsRef.current > 0) {
      setLocalGiftFlash((k) => k + 1);
    }
    prevGiftCoinsRef.current = nextCoins;
  }, [biggestGift?.coins]);

  useEffect(() => {
    const nextCombo = biggestCombo?.comboCount ?? 0;
    if (nextCombo > prevComboCountRef.current && prevComboCountRef.current > 0) {
      setLocalComboFlash((k) => k + 1);
    }
    prevComboCountRef.current = nextCombo;
  }, [biggestCombo?.comboCount]);

  const activeGiftFlash = giftRecordFlashKey || localGiftFlash;
  const activeComboFlash = comboRecordFlashKey || localComboFlash;

  return (
    <div
      data-testid="btt-area1-row1"
      className="relative z-10 h-[8%] w-full shrink-0 px-2 py-0.5"
    >
      <div className="h-full w-full grid grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)_minmax(0,0.94fr)_minmax(0,1.08fr)] gap-1 items-stretch">
        {/* 1. Maior presente — intercala foto+moldura com foto do presente, mantendo a quantidade sempre visível */}
        <div
          key={activeGiftFlash > 0 ? `gift-rec-${activeGiftFlash}` : 'gift-rec-0'}
          data-testid="btt-card-biggest-gift"
          data-alt-phase={giftActivePhase}
          data-record-flash={activeGiftFlash > 0 ? 'true' : 'false'}
          className={`relative h-full min-w-0 min-h-0 flex flex-col items-center justify-between py-0.5 px-1 text-center overflow-hidden bg-transparent ${
            activeGiftFlash > 0 ? 'btt-record-flash' : ''
          }`}
        >
          {activeGiftFlash > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-md border border-[#FEF08A] shadow-[inset_0_0_12px_rgba(254,240,138,0.75)] btt-virada-border-pulse"
            />
          )}
          <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.06em] text-[#FEF08A] leading-none whitespace-nowrap [text-shadow:0_1px_5px_rgba(0,0,0,0.98)]">
            Maior presente
          </span>

          <div className="flex-1 min-h-0 flex items-center justify-center gap-1.5 min-w-0 max-w-full">
            {/* Slot visual alternado: Foto/Moldura <-> Presente */}
            <div className="relative w-[clamp(28px,3.8vh,36px)] h-[clamp(28px,3.8vh,36px)] shrink-0 flex items-center justify-center">
              <div
                data-testid="btt-header-gift-profile-layer"
                className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                  giftActivePhase === 'profile'
                    ? 'opacity-100 scale-100'
                    : 'opacity-0 scale-90 pointer-events-none'
                }`}
              >
                {biggestGift && biggestGiftFrame ? (
                  <WinnerFramedAvatar
                    variant={biggestGiftFrame}
                    avatarUrl={biggestGift.avatarUrl}
                    alt={biggestGift.nickname}
                    frameSizeClass={
                      isGrandChampionFrame(biggestGiftFrame)
                        ? 'w-[clamp(28px,3.8vh,36px)] h-[clamp(28px,3.8vh,36px)]'
                        : 'w-[clamp(25px,3.4vh,32px)] h-[clamp(25px,3.4vh,32px)]'
                    }
                    iconSizeClass="w-2.5 h-2.5"
                    testId="btt-biggest-gift-champion-frame"
                  />
                ) : (
                  <ParticipantAvatar
                    avatarUrl={biggestGift?.avatarUrl ?? null}
                    alt={biggestGift?.nickname ?? 'Aguardando'}
                    sizeClass="w-[clamp(22px,3vh,28px)] h-[clamp(22px,3vh,28px)]"
                    iconSizeClass="w-3 h-3"
                    ringClass="border-[#FDE047]/90"
                  />
                )}
              </div>

              <div
                data-testid="btt-header-gift-prize-layer"
                className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                  giftActivePhase === 'gift'
                    ? 'opacity-100 scale-100'
                    : 'opacity-0 scale-90 pointer-events-none'
                }`}
              >
                <GiftMiniIcon
                  imageUrl={biggestGift?.giftImageUrl}
                  alt={biggestGift?.giftName || 'Presente'}
                  fallback="gift"
                  sizeClass="w-[clamp(22px,3.1vh,30px)] h-[clamp(22px,3.1vh,30px)]"
                />
              </div>
            </div>

            {/* Quantidade/valor SEMPRE visível em ambas as fases */}
            <span
              data-testid="btt-biggest-gift-value"
              className="font-display text-[clamp(13px,1.9vh,17px)] font-black text-[#FDE047] tabular-nums leading-none truncate [text-shadow:0_2px_5px_rgba(0,0,0,0.98),0_0_12px_rgba(250,204,21,0.65)]"
            >
              {biggestGift ? formatCompactCount(biggestGift.coins) : '—'}
            </span>
          </div>

          <span
            data-testid="btt-biggest-gift-name"
            className="w-full px-0.5 text-[8.5px] sm:text-[9.5px] font-black text-white truncate leading-none [text-shadow:0_1px_5px_rgba(0,0,0,0.98)]"
          >
            {biggestGift ? biggestGift.nickname : 'Aguardando'}
          </span>
        </div>

        {/* 2. BATTLE ARENA — Cabeçalho técnico metálico com linhas geométricas afiadas e iluminação controlada */}
        <div
          data-testid="btt-card-battle-arena"
          className="relative h-full bg-gradient-to-b from-slate-200/85 via-[#D97706]/65 to-slate-500/80 p-[1px] btt-chamfer-sm shadow-[0_8px_18px_rgba(0,0,0,0.75)]"
        >
          <div className="relative btt-chamfer-sm h-full w-full btt-metallic-obsidian backdrop-blur-md px-1 py-0.5 flex flex-col items-center justify-between text-center overflow-hidden">
            <svg
              viewBox="0 0 100 60"
              preserveAspectRatio="none"
              className="pointer-events-none absolute inset-0 w-full h-full opacity-55"
              aria-hidden="true"
            >
              <line x1="12" y1="2" x2="88" y2="2" stroke="#FDE047" strokeWidth="0.9" strokeOpacity="0.6" />
              <path d="M4 14 L4 7 L11 2 M96 14 L96 7 L89 2" fill="none" stroke="#E2E8F0" strokeWidth="1.1" />
              <path d="M4 46 L4 53 L11 58 M96 46 L96 53 L89 58" fill="none" stroke="#94A3B8" strokeWidth="1.1" />
              <line x1="16" y1="43" x2="84" y2="43" stroke="#475569" strokeWidth="0.7" />
            </svg>

            <span className="relative z-10 inline-flex items-center gap-1 px-1.5 py-[1px] rounded-sm border border-[#E11D48]/90 bg-[#4C0519]/85 text-[6px] font-black uppercase tracking-[0.14em] text-[#FFE4E6] leading-none shrink-0 shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              <span className="relative flex items-center justify-center w-1.5 h-1.5">
                <span
                  aria-hidden="true"
                  className="absolute inset-0 rounded-full bg-[#FF1E42]/85 btt-live-radar-ring"
                />
                <span
                  className={`relative w-1.5 h-1.5 rounded-full ${
                    isConnecting ? 'bg-[#F59E0B]' : 'bg-[#FF1E42]'
                  } btt-live-dot-pulse`}
                />
              </span>
              LIVE
            </span>

            <div className="relative z-10 flex flex-col items-center leading-[0.92]">
              <span className="font-display text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-[0.14em] bg-gradient-to-b from-[#FFFFFF] via-[#E2E8F0] to-[#94A3B8] bg-clip-text text-transparent drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                BATTLE
              </span>
              <span className="font-display text-[8px] sm:text-[9px] font-black uppercase tracking-[0.18em] bg-gradient-to-r from-[#FDE047] via-[#F59E0B] to-[#FB7185] bg-clip-text text-transparent drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                ARENA
              </span>
            </div>

            <span
              data-testid="btt-round-badge"
              className="relative z-10 px-1.5 py-[1px] rounded-sm bg-gradient-to-b from-[#1E293B] to-[#090D16] border border-[#F59E0B]/65 font-display text-[6.5px] font-black uppercase tracking-[0.08em] text-[#FEF08A] leading-none tabular-nums whitespace-nowrap shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
            >
              RODADA #{roundNumber}
            </span>
          </div>
        </div>

        {/* 3. Cronômetro — Números estáveis (tabular-nums) e transição limpa de cor sem trepidação */}
        <div
          data-testid="btt-header-center-timer"
          data-timer-tension={timerTension}
          className={`relative h-full p-[1px] btt-chamfer-sm transition-colors duration-300 shadow-[0_8px_18px_rgba(0,0,0,0.75)] ${
            timerTension === 'critical'
              ? 'bg-gradient-to-b from-[#FF1E42] via-slate-100/50 to-[#9F1239]'
              : timerTension === 'warning'
                ? 'bg-gradient-to-b from-[#F59E0B] via-slate-200/45 to-[#B45309]'
                : 'bg-gradient-to-b from-slate-200/75 via-slate-400/35 to-[#10B981]/80'
          }`}
        >
          <div className="relative btt-chamfer-sm h-full w-full btt-metallic-obsidian backdrop-blur-md px-1 py-0.5 flex flex-col items-center justify-between text-center overflow-hidden">
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 ${
                timerTension === 'critical'
                  ? 'bg-[radial-gradient(ellipse_at_50%_75%,rgba(255,30,66,0.28),transparent_70%)]'
                  : timerTension === 'warning'
                    ? 'bg-[radial-gradient(ellipse_at_50%_75%,rgba(245,158,11,0.22),transparent_70%)]'
                    : 'bg-[radial-gradient(ellipse_at_50%_75%,rgba(16,185,129,0.16),transparent_68%)]'
              }`}
            />
            <span className="relative z-10 font-display text-[6.5px] sm:text-[7px] font-black uppercase tracking-[0.08em] text-slate-200 leading-none whitespace-nowrap">
              Cronômetro
            </span>
            <div
              className={`relative z-10 inline-flex items-center justify-center px-1 ${
                timerTension === 'critical'
                  ? 'btt-timer-critical-pulse'
                  : timerTension === 'warning'
                    ? 'btt-timer-warn-pulse'
                    : ''
              }`}
            >
              <span
                data-testid="btt-countdown-timer"
                style={{ fontVariantNumeric: 'tabular-nums' }}
                className={`font-display text-[clamp(14px,2.1vh,17px)] font-black tabular-nums leading-none tracking-tight transition-colors duration-300 ${
                  timerTension === 'critical'
                    ? 'text-[#FF2A54] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_12px_rgba(255,42,84,0.9)]'
                    : timerTension === 'warning'
                      ? 'text-[#FBBF24] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_10px_rgba(245,158,11,0.85)]'
                      : 'text-[#22FF88] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_10px_rgba(34,255,136,0.8)]'
                }`}
              >
                {formattedClock}
              </span>
            </div>
            <div
              className="relative z-10 w-[88%] h-1 rounded-full bg-white/10 overflow-hidden"
              aria-hidden="true"
            >
              <div
                style={{ width: `${timerProgressPct}%` }}
                className={`h-full transition-all duration-300 ${
                  timerTension === 'critical'
                    ? 'bg-gradient-to-r from-[#FF1E42] to-[#FB7185]'
                    : timerTension === 'warning'
                      ? 'bg-gradient-to-r from-[#D97706] to-[#FDE047]'
                      : 'bg-gradient-to-r from-[#10B981] to-[#22FF88]'
                }`}
              />
            </div>
          </div>
        </div>

        {/* 4. Maior combo — intercala foto+moldura com foto do presente, mantendo a quantidade sempre visível */}
        <div
          key={activeComboFlash > 0 ? `combo-rec-${activeComboFlash}` : 'combo-rec-0'}
          data-testid="btt-card-biggest-combo"
          data-alt-phase={comboActivePhase}
          data-record-flash={activeComboFlash > 0 ? 'true' : 'false'}
          className={`relative h-full min-w-0 min-h-0 flex flex-col items-center justify-between py-0.5 px-1 text-center overflow-hidden bg-transparent ${
            activeComboFlash > 0 ? 'btt-record-flash' : ''
          }`}
        >
          {activeComboFlash > 0 && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-md border border-[#FDBA74] shadow-[inset_0_0_12px_rgba(251,146,60,0.75)] btt-virada-border-pulse"
            />
          )}
          <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.06em] text-[#FED7AA] leading-none whitespace-nowrap [text-shadow:0_1px_5px_rgba(0,0,0,0.98)]">
            Maior combo
          </span>

          <div className="flex-1 min-h-0 flex items-center justify-center gap-1.5 min-w-0 max-w-full">
            {/* Slot visual alternado: Foto/Moldura <-> Presente */}
            <div className="relative w-[clamp(28px,3.8vh,36px)] h-[clamp(28px,3.8vh,36px)] shrink-0 flex items-center justify-center">
              <div
                data-testid="btt-header-combo-profile-layer"
                className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                  comboActivePhase === 'profile'
                    ? 'opacity-100 scale-100'
                    : 'opacity-0 scale-90 pointer-events-none'
                }`}
              >
                {biggestCombo && biggestComboFrame ? (
                  <WinnerFramedAvatar
                    variant={biggestComboFrame}
                    avatarUrl={biggestCombo.avatarUrl}
                    alt={biggestCombo.nickname}
                    frameSizeClass={
                      isGrandChampionFrame(biggestComboFrame)
                        ? 'w-[clamp(28px,3.8vh,36px)] h-[clamp(28px,3.8vh,36px)]'
                        : 'w-[clamp(25px,3.4vh,32px)] h-[clamp(25px,3.4vh,32px)]'
                    }
                    iconSizeClass="w-2.5 h-2.5"
                    testId="btt-biggest-combo-champion-frame"
                  />
                ) : (
                  <ParticipantAvatar
                    avatarUrl={biggestCombo?.avatarUrl ?? null}
                    alt={biggestCombo?.nickname ?? 'Aguardando'}
                    sizeClass="w-[clamp(22px,3vh,28px)] h-[clamp(22px,3vh,28px)]"
                    iconSizeClass="w-3 h-3"
                    ringClass="border-[#FB923C]/90"
                  />
                )}
              </div>

              <div
                data-testid="btt-header-combo-prize-layer"
                className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                  comboActivePhase === 'gift'
                    ? 'opacity-100 scale-100'
                    : 'opacity-0 scale-90 pointer-events-none'
                }`}
              >
                <GiftMiniIcon
                  imageUrl={biggestCombo?.giftImageUrl}
                  alt={biggestCombo?.giftName || 'Combo'}
                  fallback="combo"
                  sizeClass="w-[clamp(22px,3.1vh,30px)] h-[clamp(22px,3.1vh,30px)]"
                />
              </div>
            </div>

            {/* Quantidade do combo SEMPRE visível em ambas as fases */}
            <span
              data-testid="btt-biggest-combo-value"
              className="font-display text-[clamp(13px,1.9vh,17px)] font-black text-[#FB923C] tabular-nums leading-none truncate [text-shadow:0_2px_5px_rgba(0,0,0,0.98),0_0_12px_rgba(249,115,22,0.65)]"
            >
              {biggestCombo ? `${formatScorePtBr(biggestCombo.comboCount)}×` : '—'}
            </span>
          </div>

          <span
            data-testid="btt-biggest-combo-name"
            className="w-full px-0.5 text-[8.5px] sm:text-[9.5px] font-black text-white truncate leading-none [text-shadow:0_1px_5px_rgba(0,0,0,0.98)]"
          >
            {biggestCombo ? biggestCombo.nickname : 'Aguardando'}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * TOP DA SEMANA · 12% (posicionada diretamente ACIMA da Arena de Moedas)
 * Card único maior "TOP DA SEMANA" (sem cards individuais internos) com aproveitamento máximo
 * da altura para ampliar fotos/molduras e quantidade sempre visível em ambas as fases:
 * 1) Vencedor moedas — quem venceu mais nas batalhas de moedas (moldura semanal de moedas)
 * 2) Vencedor curtidas — quem venceu mais nas batalhas de curtidas (moldura semanal de curtidas)
 * 3) Top presente — quem mandou o presente de maior valor (intercala foto+moldura com foto do presente, quantidade sempre visível)
 * 4) Top combo — quem mandou o maior combo de presente (intercala foto+moldura com foto do presente, quantidade sempre visível)
 */
export function BattleTikTokWeeklyTopBar({
  weeklyTop,
  resolveFrame,
}: {
  weeklyTop: BattleTikTokWeeklyTopState;
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
}) {
  const [altPhase, setAltPhase] = useState<'profile' | 'gift'>('profile');

  useEffect(() => {
    const interval = window.setInterval(() => {
      setAltPhase((prev) => (prev === 'profile' ? 'gift' : 'profile'));
    }, 3000);
    return () => window.clearInterval(interval);
  }, []);

  const topCoins = weeklyTop.topCoinsWinner;
  const topLikes = weeklyTop.topLikesWinner;
  const topGift = weeklyTop.biggestGift;
  const topCombo = weeklyTop.biggestCombo;

  const giftProfileFrame =
    topGift && resolveFrame ? resolveFrame(topGift.userKey || topGift.nickname, 'coins') : null;
  const comboProfileFrame =
    topCombo && resolveFrame ? resolveFrame(topCombo.userKey || topCombo.nickname, 'coins') : null;

  const giftActivePhase: 'profile' | 'gift' = topGift ? altPhase : 'profile';
  const comboActivePhase: 'profile' | 'gift' = topCombo ? altPhase : 'profile';

  return (
    <div
      data-testid="btt-weekly-top-10"
      data-area-pct="13.5"
      className="relative z-10 h-[13.5%] w-full shrink-0 px-2 py-0.5 flex flex-col justify-center overflow-visible"
    >
      {/* Cabeçalho MVPs DA SEMANA livre sobre o fundo, padronizado com TOP DIÁRIO */}
      <div className="shrink-0 mb-0.5 flex items-center justify-center gap-2 leading-none">
        <span aria-hidden="true" className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#FACC15]/45" />
        <span
          data-testid="btt-weekly-mvps-header"
          className="inline-flex items-center gap-1 font-display text-[7.5px] sm:text-[9px] font-black uppercase tracking-[0.16em] text-[#FEF08A] whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.5)]"
        >
          <Trophy className="w-2.5 h-2.5 text-[#FACC15] shrink-0" aria-hidden="true" />
          MVPs DA SEMANA
        </span>
        <span aria-hidden="true" className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#A855F7]/45" />
      </div>

      {/* 4 colunas totalmente livres (sem card/caixa/borda em volta), seguindo o mesmo padrão da área de Campeões */}
      <div className="flex-1 min-h-0 w-full grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1.5 items-center overflow-visible">
        {/* 1. Campeão moedas — moldura semanal dourada + escrita livre padrão Campeão */}
        <div
          data-testid="btt-weekly-coins-winner"
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#FACC15] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.5)]">
            Campeão moedas
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="weekly_coins"
              avatarUrl={topCoins?.avatarUrl ?? null}
              alt={topCoins?.nickname ?? 'Aguardando'}
              frameSizeClass="w-[clamp(36px,4.9vh,50px)] h-[clamp(36px,4.9vh,50px)]"
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-weekly-coins-frame"
            />
          </div>

          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-weekly-coins-winner-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {topCoins ? topCoins.nickname : 'Aguardando'}
            </span>
            <div className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 leading-none max-w-full">
              <span
                data-testid="btt-weekly-coins-winner-value"
                className="font-display text-[8.5px] sm:text-[9.5px] font-black text-[#FDE047] tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.55)]"
              >
                {topCoins ? `${topCoins.wins}x` : '0x'}
              </span>
              <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.04em] text-[#FACC15] [text-shadow:0_2px_4px_rgba(0,0,0,0.98)]">
                Campeão
              </span>
            </div>
          </div>
        </div>

        {/* 2. Campeão curtidas — moldura semanal vermelha + escrita livre vermelha */}
        <div
          data-testid="btt-weekly-likes-winner"
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#FF2A54] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(255,42,84,0.6)]">
            Campeão curtidas
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="weekly_likes"
              avatarUrl={topLikes?.avatarUrl ?? null}
              alt={topLikes?.nickname ?? 'Aguardando'}
              frameSizeClass="w-[clamp(36px,4.9vh,50px)] h-[clamp(36px,4.9vh,50px)]"
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-weekly-likes-frame"
            />
          </div>

          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-weekly-likes-winner-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {topLikes ? topLikes.nickname : 'Aguardando'}
            </span>
            <div className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 leading-none max-w-full">
              <span
                data-testid="btt-weekly-likes-winner-value"
                className="font-display text-[8.5px] sm:text-[9.5px] font-black text-[#FF2A54] tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(255,42,84,0.65)]"
              >
                {topLikes ? `${topLikes.wins}x` : '0x'}
              </span>
              <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.04em] text-[#FF2A54] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(255,42,84,0.55)]">
                Campeão
              </span>
            </div>
          </div>
        </div>

        {/* 3. Top presente — intercala foto+moldura com foto do presente, escrita livre padrão Campeão sempre visível */}
        <div
          data-testid="btt-weekly-biggest-gift"
          data-alt-phase={giftActivePhase}
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#FEF08A] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.5)]">
            Top presente
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            {/* Fase 1: Foto do participante (com moldura de Top da Semana / Maior Campeão / Campeão caso possua) */}
            <div
              data-testid="btt-weekly-gift-profile-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                giftActivePhase === 'profile'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              {topGift && giftProfileFrame ? (
                <WinnerFramedAvatar
                  variant={giftProfileFrame}
                  avatarUrl={topGift.avatarUrl}
                  alt={topGift.nickname}
                  frameSizeClass={
                    isGrandChampionFrame(giftProfileFrame)
                      ? 'w-[clamp(36px,4.9vh,50px)] h-[clamp(36px,4.9vh,50px)]'
                      : 'w-[clamp(32px,4.4vh,44px)] h-[clamp(32px,4.4vh,44px)]'
                  }
                  iconSizeClass="w-3.5 h-3.5"
                  testId="btt-weekly-gift-avatar"
                />
              ) : (
                <div data-testid="btt-weekly-gift-avatar" data-champion-frame="default">
                  <ParticipantAvatar
                    avatarUrl={topGift?.avatarUrl ?? null}
                    alt={topGift?.nickname ?? 'Aguardando'}
                    sizeClass="w-[clamp(28px,4vh,38px)] h-[clamp(28px,4vh,38px)]"
                    iconSizeClass="w-3.5 h-3.5"
                    ringClass="border-[#FDE047]/85"
                  />
                </div>
              )}
            </div>

            {/* Fase 2: Foto do presente ampliada */}
            <div
              data-testid="btt-weekly-gift-prize-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                giftActivePhase === 'gift'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <GiftMiniIcon
                imageUrl={topGift?.giftImageUrl}
                alt={topGift?.giftName || 'Presente'}
                fallback="gift"
                sizeClass="w-[clamp(28px,4vh,38px)] h-[clamp(28px,4vh,38px)]"
              />
            </div>
          </div>

          {/* Nome + valor livre abaixo (SEMPRE visível em ambas as fases) */}
          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-weekly-biggest-gift-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {topGift ? topGift.nickname : 'Aguardando'}
            </span>
            <span
              data-testid="btt-weekly-biggest-gift-value"
              className="mt-0.5 font-display text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-[0.04em] text-[#FDE047] tabular-nums leading-none whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.55)]"
            >
              {topGift ? formatCompactCount(topGift.coins) : '—'}
            </span>
          </div>
        </div>

        {/* 4. Top combo — intercala foto+moldura com foto do presente, escrita livre padrão Campeão sempre visível */}
        <div
          data-testid="btt-weekly-biggest-combo"
          data-alt-phase={comboActivePhase}
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#FB923C] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(249,115,22,0.55)]">
            Top combo
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            {/* Fase 1: Foto do participante (com moldura de Top da Semana / Maior Campeão / Campeão caso possua) */}
            <div
              data-testid="btt-weekly-combo-profile-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                comboActivePhase === 'profile'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              {topCombo && comboProfileFrame ? (
                <WinnerFramedAvatar
                  variant={comboProfileFrame}
                  avatarUrl={topCombo.avatarUrl}
                  alt={topCombo.nickname}
                  frameSizeClass={
                    isGrandChampionFrame(comboProfileFrame)
                      ? 'w-[clamp(36px,4.9vh,50px)] h-[clamp(36px,4.9vh,50px)]'
                      : 'w-[clamp(32px,4.4vh,44px)] h-[clamp(32px,4.4vh,44px)]'
                  }
                  iconSizeClass="w-3.5 h-3.5"
                  testId="btt-weekly-combo-avatar"
                />
              ) : (
                <div data-testid="btt-weekly-combo-avatar" data-champion-frame="default">
                  <ParticipantAvatar
                    avatarUrl={topCombo?.avatarUrl ?? null}
                    alt={topCombo?.nickname ?? 'Aguardando'}
                    sizeClass="w-[clamp(28px,4vh,38px)] h-[clamp(28px,4vh,38px)]"
                    iconSizeClass="w-3.5 h-3.5"
                    ringClass="border-[#FB923C]/85"
                  />
                </div>
              )}
            </div>

            {/* Fase 2: Foto do presente ampliada */}
            <div
              data-testid="btt-weekly-combo-prize-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ease-in-out ${
                comboActivePhase === 'gift'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <GiftMiniIcon
                imageUrl={topCombo?.giftImageUrl}
                alt={topCombo?.giftName || 'Combo'}
                fallback="combo"
                sizeClass="w-[clamp(28px,4vh,38px)] h-[clamp(28px,4vh,38px)]"
              />
            </div>
          </div>

          {/* Nome + quantidade do combo livre abaixo (SEMPRE visível em ambas as fases) */}
          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-weekly-biggest-combo-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {topCombo ? topCombo.nickname : 'Aguardando'}
            </span>
            <span
              data-testid="btt-weekly-biggest-combo-value"
              className="mt-0.5 font-display text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-[0.04em] text-[#FB923C] tabular-nums leading-none whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(249,115,22,0.65)]"
            >
              {topCombo ? `${formatScorePtBr(topCombo.comboCount)}×` : '—'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

const INTERACTION_SLOT_META: ReadonlyArray<{
  category: BattleTikTokInteractionCategory;
  title: string;
  Icon: typeof Heart;
  isHighPriority: boolean;
  rim: string;
  tint: string;
  iconColor: string;
  ringColor: string;
  labelColor: string;
}> = [
  {
    category: 'like',
    title: 'Curtidas',
    Icon: Heart,
    isHighPriority: true,
    rim: 'from-[#FF2A54] via-[#FDA4AF]/75 to-[#9F1239]',
    tint: 'bg-gradient-to-r from-[#881337]/45 to-[#090D16]/40',
    iconColor: 'text-[#FF4D6D]',
    ringColor: 'border-[#FF4D6D]',
    labelColor: 'text-rose-200',
  },
  {
    category: 'gift',
    title: 'Presentes',
    Icon: Gift,
    isHighPriority: true,
    rim: 'from-[#FEF08A] via-[#F59E0B] to-[#9A3412]',
    tint: 'bg-gradient-to-r from-[#78350F]/50 to-[#090D16]/40',
    iconColor: 'text-[#FDE047]',
    ringColor: 'border-[#FDE047]',
    labelColor: 'text-[#FEF08A]',
  },
  {
    category: 'follower',
    title: 'Seguidores',
    Icon: UserPlus,
    isHighPriority: false,
    rim: 'from-slate-400/55 via-slate-600/40 to-slate-800/65',
    tint: 'bg-[#0F172A]/45',
    iconColor: 'text-sky-300',
    ringColor: 'border-slate-400/75',
    labelColor: 'text-slate-300',
  },
  {
    category: 'member',
    title: 'Entradas',
    Icon: LogIn,
    isHighPriority: false,
    rim: 'from-slate-500/45 via-slate-700/35 to-slate-900/60',
    tint: 'bg-[#090D16]/55',
    iconColor: 'text-slate-400',
    ringColor: 'border-slate-500/65',
    labelColor: 'text-slate-400',
  },
];

/**
 * LINHA DOS CARDS DE INTERAÇÕES (TICKER INFERIOR) · 5% (posicionada logo abaixo do Top Ranking de 25%)
 * - Sem o card de compartilhamento (4 colunas: Curtidas, Presentes, Seguidores e Entradas).
 * - Fotos com ou sem moldura possuem exatamente o mesmo diâmetro base (w-5 h-5).
 */
export function BattleTikTokArea1Row2({
  activeInteractions,
  resolveFrame,
}: {
  activeInteractions: Partial<
    Record<BattleTikTokInteractionCategory, BattleTikTokInteractionSlotItem>
  >;
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
}) {
  return (
    <div
      data-testid="btt-area1-row2"
      className="relative z-10 h-[5%] w-full shrink-0 px-2 py-0.5 btt-ticker-mask"
    >
      <div className="h-full w-full grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1.5 items-stretch">
        {INTERACTION_SLOT_META.map((slot) => {
          const item = activeInteractions[slot.category];
          const IconComponent = slot.Icon;

          if (!item) {
            return (
              <div
                key={slot.category}
                data-testid={`btt-interaction-slot-${slot.category}`}
                data-active="false"
                aria-hidden="true"
                className="h-full w-full min-w-0"
              />
            );
          }

          const itemFrame = resolveFrame
            ? resolveFrame(
                item.userKey || item.nickname,
                slot.category === 'like' ? 'likes' : 'coins',
              )
            : null;

          return (
            <div
              key={`${slot.category}-${item.id}`}
              data-testid={`btt-interaction-slot-${slot.category}`}
              data-active="true"
              data-priority={slot.isHighPriority ? 'high' : 'low'}
              className={`h-full min-w-0 rounded-md bg-gradient-to-b ${slot.rim} p-[1px] ${
                slot.isHighPriority
                  ? 'opacity-100 shadow-[0_6px_16px_rgba(0,0,0,0.8),0_0_10px_rgba(245,158,11,0.2)]'
                  : 'opacity-85 shadow-[0_4px_10px_rgba(0,0,0,0.6)]'
              } btt-challenger-enter`}
            >
              <div className="relative h-full w-full min-w-0 rounded-[5px] btt-metallic-obsidian backdrop-blur-md overflow-hidden flex items-center gap-1 px-1.5 py-0.5">
                <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${slot.tint}`} />

                {/* Foto/Moldura do usuário contida perfeitamente na altura do card */}
                <div className="relative z-10 flex items-center justify-center shrink-0">
                  {itemFrame ? (
                    <WinnerFramedAvatar
                      variant={itemFrame}
                      avatarUrl={item.avatarUrl}
                      alt={item.nickname}
                      frameSizeClass={
                        isGrandChampionFrame(itemFrame)
                          ? 'w-[clamp(22px,3vh,27px)] h-[clamp(22px,3vh,27px)]'
                          : 'w-[clamp(20px,2.6vh,24px)] h-[clamp(20px,2.6vh,24px)]'
                      }
                      iconSizeClass="w-2.5 h-2.5"
                      testId={`btt-interaction-card-${slot.category}-champion-frame`}
                    />
                  ) : (
                    <ParticipantAvatar
                      avatarUrl={item.avatarUrl}
                      alt={item.nickname}
                      sizeClass="w-[clamp(18px,2.3vh,20px)] h-[clamp(18px,2.3vh,20px)]"
                      iconSizeClass="w-2.5 h-2.5"
                      ringClass={slot.ringColor}
                    />
                  )}
                  <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 z-20 rounded-full bg-[#050814]/95 p-[1.5px] border border-white/20 flex items-center justify-center">
                    {slot.category === 'gift' && item.giftImageUrl ? (
                      <GiftMiniIcon
                        imageUrl={item.giftImageUrl}
                        alt={item.label}
                        fallback="gift"
                        sizeClass="w-2.5 h-2.5"
                      />
                    ) : (
                      <IconComponent
                        className={`w-2 h-2 shrink-0 ${slot.iconColor}`}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </div>

                {/* Nome individual do usuário + Ação */}
                <div className="relative z-10 flex flex-col justify-center min-w-0 flex-1 leading-tight">
                  <span
                    data-testid={`btt-interaction-${slot.category}-user`}
                    className={`text-[10px] sm:text-[10.5px] font-black truncate leading-none ${
                      slot.isHighPriority ? 'text-white' : 'text-slate-200'
                    }`}
                  >
                    {item.nickname}
                  </span>
                  <span
                    data-testid={`btt-interaction-${slot.category}-label`}
                    className={`text-[8.5px] sm:text-[9px] font-extrabold truncate leading-none mt-0.5 ${slot.labelColor}`}
                  >
                    {item.label}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface BattleTikTokRoundChampionSlot {
  userKey: string;
  nickname: string;
  avatarUrl: string | null;
  wins: number;
}

/**
 * TOP DIÁRIO (LENDA 1º LUGAR DIÁRIO & DESTAQUE 2º LUGAR DIÁRIO) · 13.5%
 * Padronizado exatamente com a mesma porcentagem de área (13.5%) e 4 colunas iguais de MVPs da Semana:
 * [ Lenda Moedas (1º) | Destaque Moedas (2º) | Lenda Curtidas (1º) | Destaque Curtidas (2º) ]
 * - Título "Lenda" e "Destaque" ACIMA do emblema/moldura.
 * - Nome do jogador e "{wins}x Campeão" ABAIXO do emblema/moldura.
 */
export function BattleTikTokGrandChampionsRow({
  topCoinsWinner,
  roundCoinsChampion,
  topLikesWinner,
  roundLikesChampion,
}: {
  topCoinsWinner: BattleTikTokHeaderChampion;
  roundCoinsChampion: BattleTikTokRoundChampionSlot | null;
  topLikesWinner: BattleTikTokHeaderChampion;
  roundLikesChampion: BattleTikTokRoundChampionSlot | null;
}) {
  return (
    <div
      data-testid="btt-grand-champions-15"
      data-area-pct="13.5"
      className="relative z-10 h-[13.5%] w-full shrink-0 px-2 py-0.5 flex flex-col justify-center overflow-visible"
    >
      {/* Cabeçalho TOP DIÁRIO livre sobre o fundo, padronizado com MVPs DA SEMANA */}
      <div className="shrink-0 mb-0.5 flex items-center justify-center gap-2 leading-none">
        <span aria-hidden="true" className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#FACC15]/45" />
        <span
          data-testid="btt-daily-top-header"
          className="inline-flex items-center gap-1 font-display text-[7.5px] sm:text-[9px] font-black uppercase tracking-[0.16em] text-[#FEF08A] whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.5)]"
        >
          <Trophy className="w-2.5 h-2.5 text-[#FACC15] shrink-0" aria-hidden="true" />
          TOP DIÁRIO
        </span>
        <span aria-hidden="true" className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#FF2A54]/45" />
      </div>

      {/* 4 colunas padronizadas idênticas à área de MVPs da Semana */}
      <div className="flex-1 min-h-0 w-full grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] gap-1.5 items-center overflow-visible">
        {/* 1º Slot: Lenda (1º lugar vitórias diárias de Moedas) */}
        <div
          data-testid="btt-header-top-coins"
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span
            data-testid="btt-top-coins-wins-label"
            className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#FACC15] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.5)]"
          >
            Lenda
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="grand_coins"
              avatarUrl={topCoinsWinner.avatarUrl}
              alt={topCoinsWinner.nickname}
              frameSizeClass="w-[clamp(36px,4.9vh,50px)] h-[clamp(36px,4.9vh,50px)]"
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-top-coins-winner-frame"
            />
          </div>

          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-top-coins-winner-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {topCoinsWinner.nickname}
            </span>
            <div className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 leading-none max-w-full">
              <span
                data-testid="btt-top-coins-wins-value"
                className="font-display text-[8.5px] sm:text-[9.5px] font-black text-[#FDE047] tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.55)]"
              >
                {topCoinsWinner.wins}x
              </span>
              <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.04em] text-[#FACC15] [text-shadow:0_2px_4px_rgba(0,0,0,0.98)]">
                Campeão
              </span>
            </div>
          </div>
        </div>

        {/* 2º Slot: Destaque (2º lugar vitórias diárias de Moedas) */}
        <div
          data-testid="btt-round-coins-champion"
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span
            data-testid="btt-round-coins-champion-label"
            className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#FBBF24] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.45)]"
          >
            Destaque
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="round_coins"
              avatarUrl={roundCoinsChampion?.avatarUrl ?? null}
              alt={roundCoinsChampion?.nickname ?? 'Aguardando'}
              frameSizeClass="w-[clamp(34px,4.6vh,46px)] h-[clamp(34px,4.6vh,46px)]"
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-round-coins-champion-frame"
            />
          </div>

          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-round-coins-champion-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {roundCoinsChampion ? roundCoinsChampion.nickname : 'Aguardando'}
            </span>
            <div
              data-testid="btt-round-coins-champion-wins"
              className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 leading-none max-w-full"
            >
              <span className="font-display text-[8.5px] sm:text-[9.5px] font-black text-[#FDE047] tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(250,204,21,0.55)]">
                {roundCoinsChampion ? `${Math.max(1, roundCoinsChampion.wins)}x` : '0x'}
              </span>
              <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.04em] text-[#FBBF24] [text-shadow:0_2px_4px_rgba(0,0,0,0.98)]">
                Campeão
              </span>
            </div>
          </div>
        </div>

        {/* 3º Slot: Lenda (1º lugar vitórias diárias de Curtidas) */}
        <div
          data-testid="btt-header-top-likes"
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span
            data-testid="btt-top-likes-wins-label"
            className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#FF2A54] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(255,42,84,0.6)]"
          >
            Lenda
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="grand_likes"
              avatarUrl={topLikesWinner.avatarUrl}
              alt={topLikesWinner.nickname}
              frameSizeClass="w-[clamp(36px,4.9vh,50px)] h-[clamp(36px,4.9vh,50px)]"
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-top-likes-winner-frame"
            />
          </div>

          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-top-likes-winner-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {topLikesWinner.nickname}
            </span>
            <div className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 leading-none max-w-full">
              <span
                data-testid="btt-top-likes-wins-value"
                className="font-display text-[8.5px] sm:text-[9.5px] font-black text-[#FF2A54] tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(255,42,84,0.65)]"
              >
                {topLikesWinner.wins}x
              </span>
              <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.04em] text-[#FF2A54] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(255,42,84,0.55)]">
                Campeão
              </span>
            </div>
          </div>
        </div>

        {/* 4º Slot: Destaque (2º lugar vitórias diárias de Curtidas) */}
        <div
          data-testid="btt-round-likes-champion"
          className="h-full min-w-0 min-h-0 px-0.5 flex flex-col items-center justify-center text-center overflow-visible"
        >
          <span
            data-testid="btt-round-likes-champion-label"
            className="mb-0.5 font-display text-[6.3px] sm:text-[7.5px] font-black uppercase tracking-[0.02em] sm:tracking-[0.04em] text-[#C084FC] leading-none truncate w-full shrink-0 [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(168,85,247,0.65)]"
          >
            Destaque
          </span>

          <div className="relative h-[clamp(36px,4.9vh,50px)] w-full flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="round_likes"
              avatarUrl={roundLikesChampion?.avatarUrl ?? null}
              alt={roundLikesChampion?.nickname ?? 'Aguardando'}
              frameSizeClass="w-[clamp(34px,4.6vh,46px)] h-[clamp(34px,4.6vh,46px)]"
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-round-likes-champion-frame"
            />
          </div>

          <div className="mt-0.5 w-full flex flex-col items-center leading-none shrink-0">
            <span
              data-testid="btt-round-likes-champion-name"
              className="w-full px-0.5 text-[8.5px] sm:text-[10px] font-black text-white truncate leading-tight [text-shadow:0_1px_5px_rgba(0,0,0,0.98),0_0_8px_rgba(0,0,0,0.95)]"
            >
              {roundLikesChampion ? roundLikesChampion.nickname : 'Aguardando'}
            </span>
            <div
              data-testid="btt-round-likes-champion-wins"
              className="mt-0.5 inline-flex items-baseline justify-center gap-0.5 leading-none max-w-full"
            >
              <span className="font-display text-[8.5px] sm:text-[9.5px] font-black text-[#C084FC] tabular-nums [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(168,85,247,0.65)]">
                {roundLikesChampion ? `${Math.max(1, roundLikesChampion.wins)}x` : '0x'}
              </span>
              <span className="font-display text-[7px] sm:text-[8px] font-black uppercase tracking-[0.04em] text-[#C084FC] [text-shadow:0_2px_4px_rgba(0,0,0,0.98),0_0_8px_rgba(168,85,247,0.55)]">
                Campeão
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
