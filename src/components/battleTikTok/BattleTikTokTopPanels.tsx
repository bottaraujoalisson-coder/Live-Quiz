import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  FlipHorizontal2,
  Gift,
  Heart,
  Loader2,
  LogIn,
  Pencil,
  RefreshCw,
  Share2,
  Trophy,
  UserPlus,
} from 'lucide-react';
import type { LiveCameraController } from '../../hooks/useLiveCamera';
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
  getBattleArenaBand2GridColumns,
  getBattleArenaSubRowFractions,
} from '../../utils/gameCameraPresets';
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
      className={`${sizeClass} rounded-full bg-[#A855F7]/25 border border-[#E879F9]/85 flex items-center justify-center shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]`}
      aria-hidden="true"
    >
      <Gift className="w-[56%] h-[56%] text-[#E879F9]" />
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
 * FAIXA 2 — ÁREA DA CÂMERA E EMBLEMAS DE DESTAQUE (20% da altura total | Faixa 5% – 25%)
 * 3 colunas exatas: 25% (Campeão Moedas / Campeão Curtidas) | 50% (Câmera Ao Vivo) | 25% (Top Presente / Top Combo)
 */
export function BattleTikTokCameraEmblemsBand({
  weeklyTop,
  liveMetrics,
  camera,
  isLive,
  isConnecting,
  captureMode = false,
  canEditMvps = false,
  onOpenAdminMvpEditor,
  resolveFrame,
}: {
  weeklyTop: BattleTikTokWeeklyTopState;
  liveMetrics: BattleTikTokLiveMetrics;
  camera?: LiveCameraController;
  isLive: boolean;
  isConnecting: boolean;
  captureMode?: boolean;
  canEditMvps?: boolean;
  onOpenAdminMvpEditor?: () => void;
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
}) {
  const [altPhase, setAltPhase] = useState<'profile' | 'gift'>('profile');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setAltPhase((prev) => (prev === 'profile' ? 'gift' : 'profile'));
    }, 3000);
    return () => window.clearInterval(interval);
  }, []);

  const cameraEnabled = Boolean(camera?.enabled);
  const cameraStream = camera?.stream ?? null;

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (cameraEnabled && cameraStream) {
      if (el.srcObject !== cameraStream) {
        el.srcObject = cameraStream;
      }
      void el.play().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [cameraEnabled, cameraStream]);

  const topCoins = weeklyTop.topCoinsWinner;
  const topLikes = weeklyTop.topLikesWinner;
  const topGift = weeklyTop.biggestGift ?? liveMetrics.biggestGift;
  const topCombo = weeklyTop.biggestCombo ?? liveMetrics.biggestCombo;

  const giftProfileFrame =
    topGift && resolveFrame ? resolveFrame(topGift.userKey || topGift.nickname, 'coins') : null;
  const comboProfileFrame =
    topCombo && resolveFrame ? resolveFrame(topCombo.userKey || topCombo.nickname, 'coins') : null;

  const giftActivePhase: 'profile' | 'gift' = topGift && topGift.giftImageUrl ? altPhase : 'profile';
  const comboActivePhase: 'profile' | 'gift' =
    topCombo && topCombo.giftImageUrl ? altPhase : 'profile';

  const topGiftDisplayValue = topGift ? formatCompactCount(topGift.coins) : '—';
  const topComboDisplayValue = topCombo ? `${formatScorePtBr(topCombo.comboCount)}x` : '—';

  const emblemFrameSize = 'w-[clamp(28px,4.3cqh,38px)] h-[clamp(28px,4.3cqh,38px)]';

  return (
    <div
      data-testid="btt-band-camera-emblems"
      data-area-pct="20"
      style={{ gridTemplateColumns: getBattleArenaBand2GridColumns() }}
      className="relative z-10 h-full w-full min-h-0 min-w-0 grid items-stretch overflow-hidden px-0 py-[2px]"
    >
      {/* 1ª COLUNA (25%) — EMBLEMAS DE MAIOR CAMPEÃO (2 linhas iguais de 50%) */}
      <div
        data-testid="btt-band2-col-left"
        className="h-full min-h-0 min-w-0 grid grid-rows-2 items-center pl-1.5 pr-1 overflow-hidden"
      >
        {/* Linha Superior (50%): Campeão Moedas */}
        <div
          data-testid="btt-weekly-coins-winner"
          className="h-full min-h-0 min-w-0 flex flex-col items-center justify-center text-center overflow-hidden"
        >
          <span className="font-display text-[clamp(6.5px,0.92cqh,8px)] font-black uppercase tracking-[0.04em] text-[#FACC15] leading-none truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
            CAMPEÃO MOEDAS
          </span>
          <div className="my-[1px] flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="weekly_coins"
              avatarUrl={topCoins?.avatarUrl ?? null}
              alt={topCoins?.nickname ?? 'Aguardando'}
              frameSizeClass={emblemFrameSize}
              iconSizeClass="w-3 h-3"
              testId="btt-weekly-coins-frame"
            />
          </div>
          <span
            data-testid="btt-weekly-coins-winner-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.08cqh,9.5px)] font-black text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topCoins ? topCoins.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-weekly-coins-winner-value"
            className="font-display text-[clamp(6.8px,0.95cqh,8.2px)] font-black uppercase tracking-[0.03em] text-[#FDE047] tabular-nums leading-none whitespace-nowrap"
          >
            {topCoins ? `${topCoins.wins}x CAMPEÃO` : '0x CAMPEÃO'}
          </span>
        </div>

        {/* Linha Inferior (50%): Campeão Curtidas */}
        <div
          data-testid="btt-weekly-likes-winner"
          className="h-full min-h-0 min-w-0 flex flex-col items-center justify-center text-center overflow-hidden"
        >
          <span className="font-display text-[clamp(6.5px,0.92cqh,8px)] font-black uppercase tracking-[0.04em] text-[#FF3B6B] leading-none truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
            CAMPEÃO CURTIDAS
          </span>
          <div className="my-[1px] flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="weekly_likes"
              avatarUrl={topLikes?.avatarUrl ?? null}
              alt={topLikes?.nickname ?? 'Aguardando'}
              frameSizeClass={emblemFrameSize}
              iconSizeClass="w-3 h-3"
              testId="btt-weekly-likes-frame"
            />
          </div>
          <span
            data-testid="btt-weekly-likes-winner-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.08cqh,9.5px)] font-black text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topLikes ? topLikes.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-weekly-likes-winner-value"
            className="font-display text-[clamp(6.8px,0.95cqh,8.2px)] font-black uppercase tracking-[0.03em] text-[#FF4D6D] tabular-nums leading-none whitespace-nowrap"
          >
            {topLikes ? `${topLikes.wins}x CAMPEÃO` : '0x CAMPEÃO'}
          </span>
        </div>
      </div>

      {/* 2ª COLUNA (50%) — ÁREA DA CÂMERA (LIVE) */}
      <div
        data-testid="btt-band2-col-camera"
        className="h-full min-h-0 min-w-0 flex items-center justify-center px-0"
      >
        <div
          data-testid="btt-camera-stage-box"
          data-camera-active={cameraEnabled ? 'true' : 'false'}
          className="relative h-full w-full rounded-xl border border-slate-400/35 bg-[#060B16] overflow-hidden shadow-[0_8px_24px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] flex items-center justify-center"
        >
          {/* Vídeo ao vivo quando câmera ativada */}
          {cameraEnabled && camera?.status === 'active' && camera.stream && (
            <video
              ref={videoRef}
              data-testid="btt-live-camera-video"
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover ${camera.mirrored ? 'scale-x-[-1]' : ''}`}
            />
          )}

          {/* Solicitando permissão da câmera */}
          {cameraEnabled && camera?.status === 'requesting' && (
            <div className="flex flex-col items-center justify-center gap-1.5 text-center px-3">
              <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" aria-hidden="true" />
              <span className="text-[10px] font-bold text-slate-200">Ativando câmera...</span>
            </div>
          )}

          {/* Erro ao acessar câmera */}
          {cameraEnabled && camera?.status === 'error' && (
            <div
              data-testid="btt-camera-error-state"
              className="flex flex-col items-center justify-center gap-1.5 text-center px-3"
            >
              <CameraOff className="w-5 h-5 text-rose-400" aria-hidden="true" />
              <span className="text-[9.5px] font-bold text-rose-200 leading-tight max-w-[170px]">
                {camera.error || 'Câmera indisponível neste dispositivo'}
              </span>
              {!captureMode && (
                <button
                  type="button"
                  onClick={() => void camera.enableCamera()}
                  className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 hover:bg-white/20 px-2 py-0.5 text-[9px] font-bold text-white cursor-pointer"
                >
                  <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                  Tentar novamente
                </button>
              )}
            </div>
          )}

          {/* Câmera desativada — convite limpo e centralizado para ativar direto no jogo */}
          {!cameraEnabled && (
            <div
              data-testid="btt-camera-idle-state"
              className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-center px-3 bg-[radial-gradient(ellipse_at_50%_30%,rgba(30,41,59,0.55),rgba(6,11,22,0.96)_72%)]"
            >
              <div className="w-9 h-9 rounded-full border border-slate-500/40 bg-slate-900/80 flex items-center justify-center shadow-inner">
                <Camera className="w-4 h-4 text-slate-300" aria-hidden="true" />
              </div>
              {camera && !captureMode ? (
                <button
                  type="button"
                  data-testid="btt-stage-activate-camera-btn"
                  onClick={() => void camera.enableCamera()}
                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/55 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 py-1 text-[9.5px] font-extrabold text-cyan-200 transition-colors cursor-pointer shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                >
                  <Camera className="w-3 h-3" aria-hidden="true" />
                  Ativar Câmera
                </button>
              ) : (
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                  Câmera Desativada
                </span>
              )}
            </div>
          )}

          {/* Badge AO VIVO no canto superior esquerdo */}
          <span
            data-testid="btt-camera-live-badge"
            className={`pointer-events-none absolute top-1.5 left-1.5 z-20 inline-flex items-center gap-1 rounded-full px-1.5 py-[2px] text-[7.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_8px_rgba(0,0,0,0.65)] ${
              cameraEnabled || isLive
                ? 'bg-[#E11D48] border border-rose-300/50'
                : isConnecting
                  ? 'bg-amber-600/90 border border-amber-300/40'
                  : 'bg-[#E11D48]/85 border border-rose-300/35'
            }`}
          >
            <span
              aria-hidden="true"
              className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shrink-0"
            />
            AO VIVO
          </span>

          {/* Controles sutis de câmera ativa no canto superior direito */}
          {cameraEnabled && camera && !captureMode && (
            <div className="absolute top-1.5 right-1.5 z-20 flex items-center gap-1">
              {camera.canSwitchCamera && (
                <button
                  type="button"
                  onClick={() => void camera.switchCamera()}
                  aria-label="Alternar câmera frontal e traseira"
                  title="Alternar câmera"
                  className="w-5 h-5 rounded-full bg-black/65 hover:bg-black/85 border border-white/25 flex items-center justify-center text-white cursor-pointer"
                >
                  <RefreshCw className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={camera.toggleMirror}
                aria-label="Espelhar câmera"
                title={camera.mirrored ? 'Desespelhar' : 'Espelhar'}
                className={`w-5 h-5 rounded-full border flex items-center justify-center cursor-pointer ${
                  camera.mirrored
                    ? 'bg-cyan-600/80 border-cyan-300/60 text-white'
                    : 'bg-black/65 hover:bg-black/85 border-white/25 text-slate-200'
                }`}
              >
                <FlipHorizontal2 className="w-2.5 h-2.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="btt-stage-disable-camera-btn"
                onClick={camera.disableCamera}
                aria-label="Desativar câmera"
                title="Desativar câmera"
                className="w-5 h-5 rounded-full bg-rose-600/80 hover:bg-rose-500 border border-rose-300/50 flex items-center justify-center text-white cursor-pointer"
              >
                <CameraOff className="w-2.5 h-2.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Atalho discreto para ADM editar MVPs se habilitado */}
          {canEditMvps && onOpenAdminMvpEditor && !captureMode && (
            <button
              type="button"
              data-testid="btt-mvp-inline-edit-btn"
              onClick={onOpenAdminMvpEditor}
              aria-label="Editar MVPs do jogo"
              title="Editar MVPs do jogo"
              className="absolute bottom-1.5 right-1.5 z-20 inline-flex items-center gap-1 rounded-md border border-emerald-400/55 bg-black/75 hover:bg-emerald-900/85 px-1.5 py-0.5 text-[7.5px] font-black uppercase tracking-wider text-emerald-200 cursor-pointer transition-colors"
            >
              <Pencil className="w-2 h-2" aria-hidden="true" />
              MVPs
            </button>
          )}
        </div>
      </div>

      {/* 3ª COLUNA (25%) — TOP PRESENTE E TOP COMBO (2 linhas iguais de 50%) */}
      <div
        data-testid="btt-band2-col-right"
        className="h-full min-h-0 min-w-0 grid grid-rows-2 items-center pl-1 pr-1.5 overflow-hidden"
      >
        {/* Linha Superior (50%): Top Presente */}
        <div
          data-testid="btt-weekly-biggest-gift"
          data-alt-phase={giftActivePhase}
          className="h-full min-h-0 min-w-0 flex flex-col items-center justify-center text-center overflow-hidden"
        >
          <span className="font-display text-[clamp(6.5px,0.92cqh,8px)] font-black uppercase tracking-[0.04em] text-[#FEF08A] leading-none truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
            TOP PRESENTE
          </span>
          <div className="relative my-[1px] w-[clamp(28px,4.3cqh,38px)] h-[clamp(28px,4.3cqh,38px)] flex items-center justify-center shrink-0">
            <div
              data-testid="btt-weekly-gift-profile-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
                giftActivePhase === 'profile'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <WinnerFramedAvatar
                variant={giftProfileFrame ?? 'grand_coins'}
                avatarUrl={topGift?.avatarUrl ?? null}
                alt={topGift?.nickname ?? 'Aguardando'}
                frameSizeClass={emblemFrameSize}
                iconSizeClass="w-3 h-3"
                testId="btt-weekly-gift-avatar"
              />
            </div>
            <div
              data-testid="btt-weekly-gift-prize-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
                giftActivePhase === 'gift'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <GiftMiniIcon
                imageUrl={topGift?.giftImageUrl}
                alt={topGift?.giftName || 'Presente'}
                fallback="gift"
                sizeClass="w-[clamp(24px,3.6cqh,32px)] h-[clamp(24px,3.6cqh,32px)]"
              />
            </div>
          </div>
          <span
            data-testid="btt-weekly-biggest-gift-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.08cqh,9.5px)] font-black text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topGift ? topGift.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-weekly-biggest-gift-value"
            className="font-display text-[clamp(7.5px,1.02cqh,9px)] font-black text-[#FDE047] tabular-nums leading-none whitespace-nowrap"
          >
            {topGiftDisplayValue}
          </span>
        </div>

        {/* Linha Inferior (50%): Top Combo */}
        <div
          data-testid="btt-weekly-biggest-combo"
          data-alt-phase={comboActivePhase}
          className="h-full min-h-0 min-w-0 flex flex-col items-center justify-center text-center overflow-hidden"
        >
          <span className="font-display text-[clamp(6.5px,0.92cqh,8px)] font-black uppercase tracking-[0.04em] text-[#E879F9] leading-none truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
            TOP COMBO
          </span>
          <div className="relative my-[1px] w-[clamp(28px,4.3cqh,38px)] h-[clamp(28px,4.3cqh,38px)] flex items-center justify-center shrink-0">
            <div
              data-testid="btt-weekly-combo-profile-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
                comboActivePhase === 'profile'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <WinnerFramedAvatar
                variant={comboProfileFrame ?? 'round_likes'}
                avatarUrl={topCombo?.avatarUrl ?? null}
                alt={topCombo?.nickname ?? 'Aguardando'}
                frameSizeClass={emblemFrameSize}
                iconSizeClass="w-3 h-3"
                testId="btt-weekly-combo-avatar"
              />
            </div>
            <div
              data-testid="btt-weekly-combo-prize-layer"
              className={`absolute inset-0 flex items-center justify-center transition-all duration-500 ${
                comboActivePhase === 'gift'
                  ? 'opacity-100 scale-100'
                  : 'opacity-0 scale-90 pointer-events-none'
              }`}
            >
              <GiftMiniIcon
                imageUrl={topCombo?.giftImageUrl}
                alt={topCombo?.giftName || 'Combo'}
                fallback="combo"
                sizeClass="w-[clamp(24px,3.6cqh,32px)] h-[clamp(24px,3.6cqh,32px)]"
              />
            </div>
          </div>
          <span
            data-testid="btt-weekly-biggest-combo-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.08cqh,9.5px)] font-black text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topCombo ? topCombo.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-weekly-biggest-combo-value"
            className="font-display text-[clamp(7.5px,1.02cqh,9px)] font-black text-[#E879F9] tabular-nums leading-none whitespace-nowrap"
          >
            {topComboDisplayValue}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * FAIXA 3 — PLACAR, CRONÔMETRO E INTERAÇÕES DE DESTAQUE (5% da altura total | Faixa 25% – 30%)
 * 4 colunas iguais de 25% cada:
 * 1ª: Card Último Presente | 2ª: BATTLE ARENA / (RODADA #N) | 3ª: CRONÔMETRO / 05:00 | 4ª: Card Última Curtida
 */
export function BattleTikTokScoreboardBand({
  roundNumber,
  formattedClock,
  timerTension,
  activeInteractions,
  resolveFrame,
}: {
  roundNumber: number;
  formattedClock: string;
  timerTension: TimerTensionTier;
  activeInteractions: Partial<
    Record<BattleTikTokInteractionCategory, BattleTikTokInteractionSlotItem>
  >;
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
}) {
  const giftItem = activeInteractions.gift ?? null;
  const likeItem = activeInteractions.like ?? null;

  const giftFrame =
    giftItem && resolveFrame ? resolveFrame(giftItem.userKey || giftItem.nickname, 'coins') : null;
  const likeFrame =
    likeItem && resolveFrame ? resolveFrame(likeItem.userKey || likeItem.nickname, 'likes') : null;

  return (
    <div
      data-testid="btt-band-scoreboard"
      data-area-pct="5"
      className="relative z-10 h-full w-full min-h-0 px-1.5 pt-[5px] pb-[2px]"
    >
      <div className="h-full w-full grid grid-cols-4 items-stretch min-h-0">
        {/* 1ª Coluna (25%) — Card Último Presente */}
        <div className="h-full min-h-0 min-w-0 pr-1 flex items-center">
          <div
            key={giftItem ? `gift-slot-${giftItem.id}` : 'gift-slot-idle'}
            data-testid="btt-interaction-slot-gift"
            data-active={giftItem ? 'true' : 'false'}
            className="relative h-full w-full rounded-lg border border-[#EAB308]/85 bg-gradient-to-b from-[#2A1E0B]/90 via-[#15120C]/95 to-[#090D16]/95 px-1.5 pt-1 pb-0.5 flex items-center gap-1 shadow-[0_4px_12px_rgba(0,0,0,0.65),0_0_8px_rgba(234,179,8,0.18)]"
          >
            {/* Tag superior centralizada PRESENTE */}
            <span className="pointer-events-none absolute -top-[5px] left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full border border-[#FACC15]/85 bg-[#261B07] px-1.5 py-[0.5px] text-[6px] font-black uppercase tracking-wider text-[#FEF08A] leading-none whitespace-nowrap shadow">
              <Gift className="w-2 h-2 text-[#FACC15] shrink-0" aria-hidden="true" />
              PRESENTE
            </span>

            <div className="shrink-0 flex items-center justify-center">
              {giftItem && giftFrame ? (
                <WinnerFramedAvatar
                  variant={giftFrame}
                  avatarUrl={giftItem.avatarUrl}
                  alt={giftItem.nickname}
                  frameSizeClass={
                    isGrandChampionFrame(giftFrame) ? 'w-5 h-5' : 'w-[18px] h-[18px]'
                  }
                  iconSizeClass="w-2.5 h-2.5"
                />
              ) : (
                <ParticipantAvatar
                  avatarUrl={giftItem?.avatarUrl ?? null}
                  alt={giftItem?.nickname ?? 'Aguardando'}
                  sizeClass="w-[18px] h-[18px]"
                  iconSizeClass="w-2.5 h-2.5"
                  ringClass="border-[#FACC15]/85"
                />
              )}
            </div>

            <div className="min-w-0 flex-1 flex flex-col justify-center leading-none">
              <span
                data-testid="btt-interaction-gift-user"
                className="text-[clamp(7.5px,1.02cqh,9px)] font-black text-white truncate leading-tight"
              >
                {giftItem ? giftItem.nickname : 'Aguardando'}
              </span>
              <span
                data-testid="btt-interaction-gift-label"
                className="text-[clamp(6.5px,0.88cqh,7.5px)] font-bold text-[#FDE68A]/90 truncate leading-none mt-[1px]"
              >
                {giftItem ? giftItem.label : 'Enviou Presente'}
              </span>
            </div>
          </div>
        </div>

        {/* 2ª Coluna (25%) — BATTLE ARENA / (RODADA #N) */}
        <div
          data-testid="btt-card-battle-arena"
          className="h-full min-h-0 min-w-0 rounded-l-lg border-y border-l border-cyan-400/35 bg-gradient-to-b from-[#0E1729]/95 to-[#070B14]/95 px-1 flex flex-col items-center justify-center text-center overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          <span className="font-display text-[clamp(8px,1.15cqh,10.5px)] font-black uppercase tracking-[0.06em] text-white leading-none whitespace-nowrap">
            BATTLE ARENA
          </span>
          <span
            data-testid="btt-round-badge"
            className="mt-[2px] font-display text-[clamp(7px,0.96cqh,8.5px)] font-extrabold uppercase tracking-[0.04em] text-[#FDE047] tabular-nums leading-none whitespace-nowrap"
          >
            (RODADA #{roundNumber})
          </span>
        </div>

        {/* 3ª Coluna (25%) — CRONÔMETRO / 05:00 */}
        <div
          data-testid="btt-header-center-timer"
          data-timer-tension={timerTension}
          className={`h-full min-h-0 min-w-0 rounded-r-lg border-y border-r border-l border-l-white/15 px-1 flex flex-col items-center justify-center text-center overflow-hidden transition-colors duration-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] ${
            timerTension === 'critical'
              ? 'border-[#FF2A54]/70 bg-gradient-to-b from-[#2A0A14]/95 to-[#070B14]/95'
              : timerTension === 'warning'
                ? 'border-[#F59E0B]/70 bg-gradient-to-b from-[#261907]/95 to-[#070B14]/95'
                : 'border-cyan-400/35 bg-gradient-to-b from-[#0E1729]/95 to-[#070B14]/95'
          }`}
        >
          <span className="font-display text-[clamp(6px,0.84cqh,7.2px)] font-extrabold uppercase tracking-[0.08em] text-slate-300 leading-none whitespace-nowrap">
            CRONÔMETRO
          </span>
          <span
            data-testid="btt-countdown-timer"
            style={{ fontVariantNumeric: 'tabular-nums' }}
            className={`mt-[1px] font-display text-[clamp(11px,1.75cqh,15.5px)] font-black tabular-nums leading-none tracking-tight ${
              timerTension === 'critical'
                ? 'text-[#FF2A54] btt-timer-critical-pulse [text-shadow:0_0_10px_rgba(255,42,84,0.85)]'
                : timerTension === 'warning'
                  ? 'text-[#FBBF24] btt-timer-warn-pulse [text-shadow:0_0_10px_rgba(251,191,36,0.8)]'
                  : 'text-[#22FF88] [text-shadow:0_0_10px_rgba(34,255,136,0.7)]'
            }`}
          >
            {formattedClock}
          </span>
        </div>

        {/* 4ª Coluna (25%) — Card Última Curtida */}
        <div className="h-full min-h-0 min-w-0 pl-1 flex items-center">
          <div
            key={likeItem ? `like-slot-${likeItem.id}` : 'like-slot-idle'}
            data-testid="btt-interaction-slot-like"
            data-active={likeItem ? 'true' : 'false'}
            className="relative h-full w-full rounded-lg border border-[#EC4899]/85 bg-gradient-to-b from-[#300B21]/90 via-[#190B17]/95 to-[#090D16]/95 px-1.5 pt-1 pb-0.5 flex items-center gap-1 shadow-[0_4px_12px_rgba(0,0,0,0.65),0_0_8px_rgba(236,72,153,0.18)]"
          >
            {/* Tag superior centralizada CURTIDAS */}
            <span className="pointer-events-none absolute -top-[5px] left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full border border-[#F472B6]/85 bg-[#330A22] px-1.5 py-[0.5px] text-[6px] font-black uppercase tracking-wider text-[#FBCFE8] leading-none whitespace-nowrap shadow">
              <Heart className="w-2 h-2 text-[#FF4D6D] fill-current shrink-0" aria-hidden="true" />
              CURTIDAS
            </span>

            <div className="shrink-0 flex items-center justify-center">
              {likeItem && likeFrame ? (
                <WinnerFramedAvatar
                  variant={likeFrame}
                  avatarUrl={likeItem.avatarUrl}
                  alt={likeItem.nickname}
                  frameSizeClass={
                    isGrandChampionFrame(likeFrame) ? 'w-5 h-5' : 'w-[18px] h-[18px]'
                  }
                  iconSizeClass="w-2.5 h-2.5"
                />
              ) : (
                <ParticipantAvatar
                  avatarUrl={likeItem?.avatarUrl ?? null}
                  alt={likeItem?.nickname ?? 'Aguardando'}
                  sizeClass="w-[18px] h-[18px]"
                  iconSizeClass="w-2.5 h-2.5"
                  ringClass="border-[#EC4899]/85"
                />
              )}
            </div>

            <div className="min-w-0 flex-1 flex flex-col justify-center leading-none">
              <span
                data-testid="btt-interaction-like-user"
                className="text-[clamp(7.5px,1.02cqh,9px)] font-black text-white truncate leading-tight"
              >
                {likeItem ? likeItem.nickname : 'Aguardando'}
              </span>
              <span
                data-testid="btt-interaction-like-label"
                className="text-[clamp(6.5px,0.88cqh,7.5px)] font-bold text-rose-200/90 truncate leading-none mt-[1px]"
              >
                {likeItem ? likeItem.label : 'Curtiu a live'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const BOTTOM_INTERACTION_CARDS: ReadonlyArray<{
  category: Extract<BattleTikTokInteractionCategory, 'member' | 'follower' | 'share'>;
  tag: string;
  defaultLabel: string;
  Icon: typeof LogIn;
  borderClass: string;
  bgClass: string;
  tagClass: string;
  iconClass: string;
  ringClass: string;
  subTextClass: string;
}> = [
  {
    category: 'member',
    tag: 'ENTROU',
    defaultLabel: 'Entrou na live',
    Icon: LogIn,
    borderClass: 'border-[#22D3EE]/85 shadow-[0_4px_12px_rgba(0,0,0,0.6),0_0_8px_rgba(34,211,238,0.16)]',
    bgClass: 'bg-gradient-to-b from-[#082436]/90 via-[#081524]/95 to-[#070B14]/95',
    tagClass: 'border-[#22D3EE]/85 bg-[#062030] text-[#A5F3FC]',
    iconClass: 'text-[#22D3EE]',
    ringClass: 'border-[#22D3EE]/85',
    subTextClass: 'text-cyan-200/85',
  },
  {
    category: 'follower',
    tag: 'SEGUIU',
    defaultLabel: 'Seguiu a live',
    Icon: UserPlus,
    borderClass: 'border-[#A855F7]/85 shadow-[0_4px_12px_rgba(0,0,0,0.6),0_0_8px_rgba(168,85,247,0.16)]',
    bgClass: 'bg-gradient-to-b from-[#23103A]/90 via-[#150C26]/95 to-[#070B14]/95',
    tagClass: 'border-[#C084FC]/85 bg-[#200D36] text-[#E9D5FF]',
    iconClass: 'text-[#C084FC]',
    ringClass: 'border-[#C084FC]/85',
    subTextClass: 'text-purple-200/85',
  },
  {
    category: 'share',
    tag: 'COMPARTILHOU',
    defaultLabel: 'Compartilhou a live',
    Icon: Share2,
    borderClass: 'border-[#6366F1]/85 shadow-[0_4px_12px_rgba(0,0,0,0.6),0_0_8px_rgba(99,102,241,0.16)]',
    bgClass: 'bg-gradient-to-b from-[#131842]/90 via-[#0C102B]/95 to-[#070B14]/95',
    tagClass: 'border-[#818CF8]/85 bg-[#12163B] text-[#C7D2FE]',
    iconClass: 'text-[#818CF8]',
    ringClass: 'border-[#818CF8]/85',
    subTextClass: 'text-indigo-200/85',
  },
];

/**
 * FAIXA 8 — CARDS DE INTERAÇÕES AO VIVO (5% da altura total | Faixa 90% – 95%)
 * 3 colunas iguais (33,33% cada): ENTROU (ciano) | SEGUIU (roxo/lilás) | COMPARTILHOU (índigo)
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
      data-area-pct="5"
      className="relative z-10 h-full w-full min-h-0 px-1.5 pt-[5px] pb-[2px]"
    >
      <div className="h-full w-full grid grid-cols-3 gap-1.5 items-stretch min-h-0">
        {BOTTOM_INTERACTION_CARDS.map((slot) => {
          const item = activeInteractions[slot.category] ?? null;
          const IconComponent = slot.Icon;
          const itemFrame =
            item && resolveFrame
              ? resolveFrame(item.userKey || item.nickname, 'coins')
              : null;

          return (
            <div
              key={item ? `${slot.category}-${item.id}` : `${slot.category}-idle`}
              data-testid={`btt-interaction-slot-${slot.category}`}
              data-active={item ? 'true' : 'false'}
              className={`relative h-full w-full min-w-0 rounded-lg border ${slot.borderClass} ${slot.bgClass} px-1.5 pt-1 pb-0.5 flex items-center gap-1.5 ${
                item ? 'btt-challenger-enter' : ''
              }`}
            >
              {/* Tag superior centralizada */}
              <span
                className={`pointer-events-none absolute -top-[5px] left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full border px-1.5 py-[0.5px] text-[6px] font-black uppercase tracking-wider leading-none whitespace-nowrap shadow ${slot.tagClass}`}
              >
                <IconComponent
                  className={`w-2 h-2 shrink-0 ${slot.iconClass}`}
                  aria-hidden="true"
                />
                {slot.tag}
              </span>

              <div className="shrink-0 flex items-center justify-center">
                {item && itemFrame ? (
                  <WinnerFramedAvatar
                    variant={itemFrame}
                    avatarUrl={item.avatarUrl}
                    alt={item.nickname}
                    frameSizeClass={
                      isGrandChampionFrame(itemFrame) ? 'w-5 h-5' : 'w-[18px] h-[18px]'
                    }
                    iconSizeClass="w-2.5 h-2.5"
                    testId={`btt-interaction-card-${slot.category}-champion-frame`}
                  />
                ) : (
                  <ParticipantAvatar
                    avatarUrl={item?.avatarUrl ?? null}
                    alt={item?.nickname ?? 'Aguardando'}
                    sizeClass="w-[18px] h-[18px]"
                    iconSizeClass="w-2.5 h-2.5"
                    ringClass={slot.ringClass}
                  />
                )}
              </div>

              <div className="min-w-0 flex-1 flex flex-col justify-center leading-none">
                <span
                  data-testid={`btt-interaction-${slot.category}-user`}
                  className="text-[clamp(7.5px,1.02cqh,9px)] font-black text-white truncate leading-tight"
                >
                  {item ? item.nickname : 'Aguardando'}
                </span>
                <span
                  data-testid={`btt-interaction-${slot.category}-label`}
                  className={`text-[clamp(6.5px,0.88cqh,7.5px)] font-bold truncate leading-none mt-[1px] ${slot.subTextClass}`}
                >
                  {item ? item.label : slot.defaultLabel}
                </span>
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
 * FAIXA 6 — TOP DIÁRIO (FUNDO TRANSPARENTE) — 12% da altura total (Faixa 53% – 65%)
 * Sublinha 6.1 (2%): Título centralizado TOP DIÁRIO com troféu e filetes horizontais sutis
 * Sublinha 6.2 (10%): 4 colunas iguais (25% cada): LENDA (dourado) | DESTAQUE (dourado/ciano) | LENDA (rosa/magenta) | DESTAQUE (roxo/lilás)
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
  const frameSize = 'w-[clamp(30px,4.6cqh,40px)] h-[clamp(30px,4.6cqh,40px)]';

  return (
    <div
      data-testid="btt-grand-champions-15"
      data-area-pct="12"
      style={{ gridTemplateRows: getBattleArenaSubRowFractions('daily') }}
      className="relative z-10 h-full w-full min-h-0 px-2 py-0.5 grid overflow-hidden bg-transparent"
    >
      {/* Sublinha 6.1 (2%) — Título TOP DIÁRIO */}
      <div className="min-h-0 flex items-center justify-center gap-2 leading-none">
        <span
          aria-hidden="true"
          className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-slate-500/45 to-[#FACC15]/55"
        />
        <span
          data-testid="btt-daily-top-header"
          className="inline-flex items-center gap-1 font-display text-[clamp(7.5px,1.02cqh,9px)] font-black uppercase tracking-[0.14em] text-[#FEF08A] whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.98)]"
        >
          <Trophy className="w-2.5 h-2.5 text-[#FACC15] shrink-0" aria-hidden="true" />
          TOP DIÁRIO
        </span>
        <span
          aria-hidden="true"
          className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-slate-500/45 to-[#EC4899]/55"
        />
      </div>

      {/* Sublinha 6.2 (10%) — 4 Emblemas com fundo totalmente transparente */}
      <div className="min-h-0 w-full grid grid-cols-4 gap-1 items-center bg-transparent overflow-hidden">
        {/* 1ª Coluna (25%): LENDA (dourado) */}
        <div
          data-testid="btt-header-top-coins"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-top-coins-wins-label"
            className="font-display text-[clamp(6.5px,0.92cqh,7.8px)] font-black uppercase tracking-[0.06em] text-[#FACC15] leading-none"
          >
            LENDA
          </span>
          <div className="my-[1px] flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="grand_coins"
              avatarUrl={topCoinsWinner.avatarUrl}
              alt={topCoinsWinner.nickname}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-top-coins-winner-frame"
            />
          </div>
          <span
            data-testid="btt-top-coins-winner-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-black text-white truncate leading-tight"
          >
            {topCoinsWinner.nickname}
          </span>
          <span
            data-testid="btt-top-coins-wins-value"
            className="font-display text-[clamp(6.5px,0.9cqh,7.8px)] font-black uppercase text-[#FDE047] tabular-nums leading-none whitespace-nowrap"
          >
            {topCoinsWinner.wins}x CAMPEÃO
          </span>
        </div>

        {/* 2ª Coluna (25%): DESTAQUE (dourado/ciano) */}
        <div
          data-testid="btt-round-coins-champion"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-round-coins-champion-label"
            className="font-display text-[clamp(6.5px,0.92cqh,7.8px)] font-black uppercase tracking-[0.06em] text-[#FDE047] leading-none"
          >
            DESTAQUE
          </span>
          <div className="my-[1px] flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="round_coins"
              avatarUrl={roundCoinsChampion?.avatarUrl ?? null}
              alt={roundCoinsChampion?.nickname ?? 'Aguardando'}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-round-coins-champion-frame"
            />
          </div>
          <span
            data-testid="btt-round-coins-champion-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-black text-white truncate leading-tight"
          >
            {roundCoinsChampion ? roundCoinsChampion.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-round-coins-champion-wins"
            className="font-display text-[clamp(6.5px,0.9cqh,7.8px)] font-black uppercase text-[#38BDF8] tabular-nums leading-none whitespace-nowrap"
          >
            {roundCoinsChampion ? `${Math.max(1, roundCoinsChampion.wins)}x CAMPEÃO` : '0x CAMPEÃO'}
          </span>
        </div>

        {/* 3ª Coluna (25%): LENDA (rosa/magenta) */}
        <div
          data-testid="btt-header-top-likes"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-top-likes-wins-label"
            className="font-display text-[clamp(6.5px,0.92cqh,7.8px)] font-black uppercase tracking-[0.06em] text-[#FF3B6B] leading-none"
          >
            LENDA
          </span>
          <div className="my-[1px] flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="grand_likes"
              avatarUrl={topLikesWinner.avatarUrl}
              alt={topLikesWinner.nickname}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-top-likes-winner-frame"
            />
          </div>
          <span
            data-testid="btt-top-likes-winner-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-black text-white truncate leading-tight"
          >
            {topLikesWinner.nickname}
          </span>
          <span
            data-testid="btt-top-likes-wins-value"
            className="font-display text-[clamp(6.5px,0.9cqh,7.8px)] font-black uppercase text-[#FF4D6D] tabular-nums leading-none whitespace-nowrap"
          >
            {topLikesWinner.wins}x CAMPEÃO
          </span>
        </div>

        {/* 4ª Coluna (25%): DESTAQUE (roxo/lilás) */}
        <div
          data-testid="btt-round-likes-champion"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-round-likes-champion-label"
            className="font-display text-[clamp(6.5px,0.92cqh,7.8px)] font-black uppercase tracking-[0.06em] text-[#C084FC] leading-none"
          >
            DESTAQUE
          </span>
          <div className="my-[1px] flex items-center justify-center shrink-0">
            <WinnerFramedAvatar
              variant="round_likes"
              avatarUrl={roundLikesChampion?.avatarUrl ?? null}
              alt={roundLikesChampion?.nickname ?? 'Aguardando'}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-round-likes-champion-frame"
            />
          </div>
          <span
            data-testid="btt-round-likes-champion-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-black text-white truncate leading-tight"
          >
            {roundLikesChampion ? roundLikesChampion.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-round-likes-champion-wins"
            className="font-display text-[clamp(6.5px,0.9cqh,7.8px)] font-black uppercase text-[#C084FC] tabular-nums leading-none whitespace-nowrap"
          >
            {roundLikesChampion ? `${Math.max(1, roundLikesChampion.wins)}x CAMPEÃO` : '0x CAMPEÃO'}
          </span>
        </div>
      </div>
    </div>
  );
}
