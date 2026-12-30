import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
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
import type {
  GiftFeedbackTier,
  TimerTensionTier,
} from '../../game/battleTikTok/reactiveHud';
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
      <Gift strokeWidth={2} className="w-[56%] h-[56%] text-[#E879F9]" />
    </span>
  ) : (
    <span
      className={`${sizeClass} rounded-full bg-[#EAB308]/25 border border-[#FDE047]/85 flex items-center justify-center shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]`}
      aria-hidden="true"
    >
      <Gift strokeWidth={2} className="w-[56%] h-[56%] text-[#FDE047]" />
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
          <span className="btt-font-rajdhani text-[clamp(8.5px,1.05cqh,9.5px)] font-bold uppercase tracking-[0.05em] text-[#FACC15] leading-[1.2] pt-[1px] truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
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
            className="w-full px-0.5 text-[clamp(8.5px,1.1cqh,9.8px)] font-extrabold text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topCoins ? topCoins.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-weekly-coins-winner-value"
            className="mt-[1px] inline-flex items-center justify-center rounded-full border border-[#FACC15]/50 bg-[#060913]/92 px-1.5 py-[1px] btt-font-rajdhani text-[clamp(8px,0.98cqh,9px)] font-bold uppercase tracking-[0.03em] text-[#FEF08A] tabular-nums leading-[1.15] whitespace-nowrap max-w-full truncate shadow-[0_1px_4px_rgba(0,0,0,0.8)]"
          >
            {topCoins ? `${topCoins.wins}x CAMPEÃO` : '0x CAMPEÃO'}
          </span>
        </div>

        {/* Linha Inferior (50%): Campeão Curtidas */}
        <div
          data-testid="btt-weekly-likes-winner"
          className="h-full min-h-0 min-w-0 flex flex-col items-center justify-center text-center overflow-hidden"
        >
          <span className="btt-font-rajdhani text-[clamp(8.5px,1.05cqh,9.5px)] font-bold uppercase tracking-[0.05em] text-[#FF4D6D] leading-[1.2] pt-[1px] truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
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
            className="w-full px-0.5 text-[clamp(8.5px,1.1cqh,9.8px)] font-extrabold text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topLikes ? topLikes.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-weekly-likes-winner-value"
            className="mt-[1px] inline-flex items-center justify-center rounded-full border border-[#FB7185]/55 bg-[#060913]/92 px-1.5 py-[1px] btt-font-rajdhani text-[clamp(8px,0.98cqh,9px)] font-bold uppercase tracking-[0.03em] text-[#FDA4AF] tabular-nums leading-[1.15] whitespace-nowrap max-w-full truncate shadow-[0_1px_4px_rgba(0,0,0,0.8)]"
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
          className="relative h-full w-full rounded-xl border border-white/[0.12] bg-[#060B16]/85 backdrop-blur-md overflow-hidden shadow-[0_8px_24px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.09)] flex items-center justify-center"
        >
          {/* Cantoneiras luminosas em azul-ciano (#38BDF8) com leve glow externo */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 left-1 z-20 w-3 h-3 border-t-2 border-l-2 border-[#38BDF8] rounded-tl-[3px] drop-shadow-[0_0_6px_rgba(56,189,248,0.85)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1 right-1 z-20 w-3 h-3 border-t-2 border-r-2 border-[#38BDF8] rounded-tr-[3px] drop-shadow-[0_0_6px_rgba(56,189,248,0.85)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 left-1 z-20 w-3 h-3 border-b-2 border-l-2 border-[#38BDF8] rounded-bl-[3px] drop-shadow-[0_0_6px_rgba(56,189,248,0.85)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1 right-1 z-20 w-3 h-3 border-b-2 border-r-2 border-[#38BDF8] rounded-br-[3px] drop-shadow-[0_0_6px_rgba(56,189,248,0.85)]"
          />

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
              <Loader2 strokeWidth={2} className="w-5 h-5 text-[#38BDF8] animate-spin" aria-hidden="true" />
              <span className="text-[10.5px] font-bold text-slate-200">Ativando câmera...</span>
            </div>
          )}

          {/* Erro ao acessar câmera */}
          {cameraEnabled && camera?.status === 'error' && (
            <div
              data-testid="btt-camera-error-state"
              className="flex flex-col items-center justify-center gap-1.5 text-center px-3"
            >
              <CameraOff strokeWidth={2} className="w-5 h-5 text-rose-400" aria-hidden="true" />
              <span className="text-[10px] font-bold text-rose-200 leading-tight max-w-[170px]">
                {camera.error || 'Câmera indisponível neste dispositivo'}
              </span>
              {!captureMode && (
                <button
                  type="button"
                  onClick={() => void camera.enableCamera()}
                  className="relative after:content-[''] after:absolute after:-inset-1 inline-flex items-center justify-center gap-1.5 min-h-[36px] min-w-[36px] rounded-full border border-white/20 bg-white/10 hover:bg-white/20 px-3 py-1 text-[10.5px] font-bold text-white cursor-pointer transition-colors"
                >
                  <RefreshCw strokeWidth={2} className="w-3 h-3 shrink-0" aria-hidden="true" />
                  Tentar novamente
                </button>
              )}
            </div>
          )}

          {/* Câmera desativada — convite limpo e centralizado com pílula dark-glass e borda ciano sutil */}
          {!cameraEnabled && (
            <div
              data-testid="btt-camera-idle-state"
              className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-center px-3 bg-[radial-gradient(ellipse_at_50%_30%,rgba(30,58,138,0.22),rgba(6,9,19,0.95)_74%)]"
            >
              <div className="w-9 h-9 rounded-full border border-white/[0.14] bg-slate-900/75 backdrop-blur-md flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.65)]">
                <Camera strokeWidth={2} className="w-4 h-4 text-slate-200" aria-hidden="true" />
              </div>
              {camera && !captureMode ? (
                <button
                  type="button"
                  data-testid="btt-stage-activate-camera-btn"
                  onClick={() => void camera.enableCamera()}
                  className="relative after:content-[''] after:absolute after:-inset-1 inline-flex items-center justify-center gap-1.5 min-h-[40px] rounded-full border border-[#38BDF8]/45 bg-[#0A1326]/75 hover:bg-[#0F1E3A]/90 backdrop-blur-md px-3.5 py-1.5 text-xs font-bold tracking-wide text-[#E0F2FE] transition-colors cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_0_14px_rgba(56,189,248,0.22)]"
                >
                  <Camera strokeWidth={2} className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  Ativar Câmera
                </button>
              ) : (
                <span className="btt-font-rajdhani text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Câmera Desativada
                </span>
              )}
            </div>
          )}

          {/* Badge AO VIVO no canto superior esquerdo */}
          <span
            data-testid="btt-camera-live-badge"
            className={`pointer-events-none absolute top-1.5 left-1.5 z-20 inline-flex items-center gap-1 rounded-full px-1.5 py-[2px] btt-font-rajdhani text-[8.5px] font-bold uppercase tracking-[0.06em] text-white ${
              cameraEnabled || isLive
                ? 'bg-[#E11D48] border border-rose-300/45 shadow-[0_0_12px_rgba(225,29,72,0.58)]'
                : isConnecting
                  ? 'bg-amber-600/90 border border-amber-300/40 shadow-[0_2px_8px_rgba(0,0,0,0.65)]'
                  : 'bg-[#E11D48]/90 border border-rose-300/35 shadow-[0_0_10px_rgba(225,29,72,0.42)]'
            }`}
          >
            <motion.span
              aria-hidden="true"
              animate={{ opacity: [1, 0.35, 1], scale: [1, 0.85, 1] }}
              transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
              className="w-1.5 h-1.5 rounded-full bg-white shrink-0"
            />
            AO VIVO
          </span>

          {/* Controles confortáveis de câmera ativa no canto superior direito */}
          {cameraEnabled && camera && !captureMode && (
            <div className="absolute top-1.5 right-1.5 z-20 flex items-center gap-2">
              {camera.canSwitchCamera && (
                <button
                  type="button"
                  onClick={() => void camera.switchCamera()}
                  aria-label="Alternar câmera frontal e traseira"
                  title="Alternar câmera"
                  className="relative after:content-[''] after:absolute after:-inset-0.5 min-h-[36px] min-w-[36px] rounded-full bg-slate-900/75 backdrop-blur-md hover:bg-slate-800/90 border border-white/[0.18] flex items-center justify-center text-slate-200 cursor-pointer transition-all active:scale-95 touch-manipulation"
                >
                  <RefreshCw strokeWidth={2} className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={camera.toggleMirror}
                aria-label="Espelhar câmera"
                title={camera.mirrored ? 'Desespelhar' : 'Espelhar'}
                className={`relative after:content-[''] after:absolute after:-inset-0.5 min-h-[36px] min-w-[36px] rounded-full border backdrop-blur-md flex items-center justify-center cursor-pointer transition-all active:scale-95 touch-manipulation ${
                  camera.mirrored
                    ? 'bg-[#38BDF8]/25 border-[#38BDF8]/60 text-[#E0F2FE]'
                    : 'bg-slate-900/75 hover:bg-slate-800/90 border-white/[0.18] text-slate-200'
                }`}
              >
                <FlipHorizontal2 strokeWidth={2} className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="btt-stage-disable-camera-btn"
                onClick={camera.disableCamera}
                aria-label="Desativar câmera"
                title="Desativar câmera"
                className="relative after:content-[''] after:absolute after:-inset-0.5 min-h-[36px] min-w-[36px] rounded-full bg-[#E11D48]/85 hover:bg-[#E11D48] border border-rose-300/45 flex items-center justify-center text-white cursor-pointer transition-all active:scale-95 touch-manipulation"
              >
                <CameraOff strokeWidth={2} className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Atalho discreto para ADM editar MVPs se habilitado */}
          {canEditMvps && onOpenAdminMvpEditor && !captureMode && (
            <button
              type="button"
              data-testid="btt-mvp-inline-edit-btn"
              onClick={onOpenAdminMvpEditor}
              aria-label="Editar Ranking Semanal"
              title="Editar Ranking Semanal"
              className="absolute bottom-2 right-2 z-20 inline-flex items-center gap-1 min-h-[32px] rounded-full border border-emerald-400/50 bg-[#060913]/85 backdrop-blur-md hover:bg-emerald-950/85 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-emerald-200 cursor-pointer transition-all active:scale-95 touch-manipulation"
            >
              <Pencil strokeWidth={2} className="w-2.5 h-2.5" aria-hidden="true" />
              Semanal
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
          <span className="btt-font-rajdhani text-[clamp(8.5px,1.05cqh,9.5px)] font-bold uppercase tracking-[0.05em] text-[#FEF08A] leading-none truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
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
            className="w-full px-0.5 text-[clamp(8.5px,1.1cqh,9.8px)] font-extrabold text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topGift ? topGift.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-weekly-biggest-gift-value"
            className="mt-[1px] inline-flex items-center justify-center rounded-full border border-[#FACC15]/50 bg-[#060913]/92 px-1.5 py-[0.5px] btt-font-rajdhani text-[clamp(8.5px,1.08cqh,9.5px)] font-bold text-[#FEF08A] tabular-nums leading-none whitespace-nowrap shadow-[0_1px_4px_rgba(0,0,0,0.8)]"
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
          <span className="btt-font-rajdhani text-[clamp(8.5px,1.05cqh,9.5px)] font-bold uppercase tracking-[0.05em] text-[#E879F9] leading-none truncate max-w-full [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]">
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
            className="w-full px-0.5 text-[clamp(8.5px,1.1cqh,9.8px)] font-extrabold text-white truncate leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {topCombo ? topCombo.nickname : 'Aguardando'}
          </span>
          <span
            key={`combo-val-${topCombo?.comboCount ?? 0}`}
            data-testid="btt-weekly-biggest-combo-value"
            className={`mt-[1px] inline-flex items-center justify-center rounded-full border border-[#E879F9]/55 bg-[#060913]/92 px-1.5 py-[0.5px] btt-font-rajdhani text-[clamp(8.5px,1.08cqh,9.5px)] font-bold text-[#F0ABFC] tabular-nums leading-none whitespace-nowrap shadow-[0_1px_4px_rgba(0,0,0,0.8)] ${
              topCombo && topCombo.comboCount > 1 ? 'btt-combo-punch' : ''
            }`}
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
  remainingMs,
  activeInteractions,
  giftFeedback = null,
  resolveFrame,
}: {
  roundNumber: number;
  formattedClock: string;
  timerTension: TimerTensionTier;
  remainingMs?: number;
  activeInteractions: Partial<
    Record<BattleTikTokInteractionCategory, BattleTikTokInteractionSlotItem>
  >;
  giftFeedback?: {
    key: number;
    tier: GiftFeedbackTier;
    comboCount: number;
  } | null;
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
}) {
  const giftItem = activeInteractions.gift ?? null;
  const likeItem = activeInteractions.like ?? null;
  const isFinal10Sec =
    timerTension === 'critical' ||
    (typeof remainingMs === 'number' && remainingMs > 0 && remainingMs <= 10_000);
  const isFinal30Sec =
    isFinal10Sec ||
    timerTension === 'warning' ||
    (typeof remainingMs === 'number' && remainingMs > 0 && remainingMs <= 30_000);

  const giftTier = giftFeedback?.tier ?? null;
  const giftCardMotionClass =
    giftTier === 3
      ? 'btt-gift-tier3-sender-pop'
      : giftTier === 1
        ? 'btt-gift-tier1-pulse'
        : giftItem
          ? 'btt-social-card-pop'
          : '';
  const giftCardBorderClass =
    giftTier === 3
      ? 'border-[#FFE27A] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_0_18px_rgba(255,226,122,0.58)]'
      : giftTier === 2
        ? 'border-[#FFE27A]/70 shadow-[inset_0_1px_0_rgba(255,255,255,0.14),0_0_12px_rgba(201,138,26,0.34)]'
        : 'border-[#FFE27A]/28 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_4px_14px_rgba(0,0,0,0.6)]';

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
            data-gift-tier={giftTier ?? 0}
            className={`relative h-full w-full rounded-lg border ${giftCardBorderClass} bg-gradient-to-b from-[#23190B]/72 via-[#11121B]/84 to-[#070B16]/90 backdrop-blur-md px-1.5 pt-1.5 pb-0.5 flex items-center gap-1 ${giftCardMotionClass}`}
          >
            {/* Sheen rápido de prova social / impacto de presente */}
            {giftItem && (
              <span className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden">
                <span
                  aria-hidden="true"
                  className={`absolute inset-y-0 left-0 w-1/2 btt-social-card-sheen ${
                    giftTier === 3
                      ? 'bg-gradient-to-r from-transparent via-[#FFE27A]/65 to-transparent'
                      : 'bg-gradient-to-r from-transparent via-[#FFE27A]/35 to-transparent'
                  }`}
                />
              </span>
            )}

            {/* Tag superior centralizada PRESENTE */}
            <span className="pointer-events-none absolute -top-[5px] left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-0.5 rounded-full border border-[#FFE27A]/55 bg-[#1B1306] px-1.5 py-[0.5px] btt-font-rajdhani text-[6.5px] font-bold uppercase tracking-wider text-[#FFE27A] leading-none whitespace-nowrap shadow">
              <Gift strokeWidth={2} className="w-2 h-2 text-[#FFE27A] shrink-0" aria-hidden="true" />
              PRESENTE
            </span>

            <div
              className={`relative z-10 shrink-0 flex items-center justify-center transition-transform duration-300 ${
                giftTier === 3
                  ? 'scale-[1.14] rounded-full shadow-[0_0_12px_rgba(255,226,122,0.9)]'
                  : ''
              }`}
            >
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
                  ringClass={giftTier === 3 ? 'border-[#FFE27A]' : 'border-[#FFE27A]/55'}
                />
              )}
            </div>

            <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center leading-none">
              <span
                data-testid="btt-interaction-gift-user"
                className={`text-[clamp(7.5px,1.02cqh,9px)] font-extrabold truncate leading-tight transition-transform duration-300 origin-left ${
                  giftTier === 3
                    ? 'text-[#FFE27A] scale-[1.06] [text-shadow:0_0_10px_rgba(255,226,122,0.85)]'
                    : 'text-white'
                }`}
              >
                {giftItem ? giftItem.nickname : 'Aguardando'}
              </span>
              <span
                key={`gift-lbl-${giftItem?.id ?? 'idle'}`}
                data-testid="btt-interaction-gift-label"
                className={`text-[clamp(6.5px,0.88cqh,7.5px)] font-bold text-[#FDE68A]/90 truncate leading-none mt-[1px] origin-left ${
                  giftItem && giftItem.label.includes('×') ? 'btt-combo-punch' : ''
                }`}
              >
                {giftItem ? giftItem.label : 'Enviou Presente'}
              </span>
            </div>
          </div>
        </div>

        {/* 2ª Coluna (25%) — BATTLE ARENA / (RODADA #N) */}
        <div
          data-testid="btt-card-battle-arena"
          className="h-full min-h-0 min-w-0 rounded-l-lg border-y border-l border-white/[0.14] bg-gradient-to-b from-[#0F192E]/76 to-[#070B16]/90 backdrop-blur-md px-1 flex flex-col items-center justify-center text-center overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.09)]"
        >
          <span className="btt-font-rajdhani text-[clamp(8.5px,1.22cqh,11px)] font-bold uppercase tracking-[0.08em] text-white leading-none whitespace-nowrap">
            BATTLE ARENA
          </span>
          <span
            data-testid="btt-round-badge"
            className="mt-[2px] btt-font-rajdhani text-[clamp(7.2px,1cqh,8.8px)] font-bold uppercase tracking-[0.06em] text-[#FFE27A] tabular-nums leading-none whitespace-nowrap"
          >
            (RODADA #{roundNumber})
          </span>
        </div>

        {/* 3ª Coluna (25%) — CRONÔMETRO / 05:00 (FOMO 30s heartbeat -> 10s acelerado em #FF3B30) */}
        <div
          data-testid="btt-header-center-timer"
          data-timer-tension={isFinal10Sec ? 'critical' : isFinal30Sec ? 'warning' : 'normal'}
          className={`h-full min-h-0 min-w-0 rounded-r-lg border-y border-r border-l border-l-white/[0.1] px-1 flex flex-col items-center justify-center text-center overflow-hidden backdrop-blur-md transition-colors duration-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.09)] ${
            isFinal10Sec
              ? 'border-[#FF3B30]/85 bg-gradient-to-b from-[#3A0A10]/90 to-[#0A0814]/94 shadow-[inset_0_0_14px_rgba(255,59,48,0.28)]'
              : isFinal30Sec
                ? 'border-[#FF3B30]/60 bg-gradient-to-b from-[#2B0A12]/86 to-[#0A0814]/92'
                : 'border-white/[0.14] bg-gradient-to-b from-[#0F192E]/76 to-[#070B16]/90'
          }`}
        >
          <span className="btt-font-rajdhani text-[clamp(6.5px,0.88cqh,7.6px)] font-bold uppercase tracking-[0.1em] text-slate-300 leading-[1.15] whitespace-nowrap">
            CRONÔMETRO
          </span>
          <span
            data-testid="btt-countdown-timer"
            data-urgency={isFinal10Sec ? '10s' : isFinal30Sec ? '30s' : 'normal'}
            style={{ fontVariantNumeric: 'tabular-nums' }}
            className={`mt-[1px] btt-font-rajdhani text-[clamp(12px,1.88cqh,16.5px)] font-bold tabular-nums leading-none tracking-[0.04em] ${
              isFinal10Sec
                ? 'text-[#FF3B30] btt-heartbeat-10 [text-shadow:0_0_14px_rgba(255,59,48,0.95),0_0_24px_rgba(255,59,48,0.62)]'
                : isFinal30Sec
                  ? 'text-[#FF3B30] btt-heartbeat-30 [text-shadow:0_0_12px_rgba(255,59,48,0.85),0_0_20px_rgba(255,59,48,0.48)]'
                  : 'text-[#E0F2FE] [text-shadow:0_0_12px_rgba(56,189,248,0.72),0_0_20px_rgba(14,165,233,0.35)]'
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
            className={`relative h-full w-full rounded-lg border border-[#FF2E93]/28 bg-gradient-to-b from-[#2A0B20]/72 via-[#150C1B]/84 to-[#070B16]/90 backdrop-blur-md px-1.5 pt-1.5 pb-0.5 flex items-center gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_4px_14px_rgba(0,0,0,0.6)] ${
              likeItem ? 'btt-social-card-pop' : ''
            }`}
          >
            {likeItem && (
              <span className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden">
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-1/2 btt-social-card-sheen bg-gradient-to-r from-transparent via-[#FF2E93]/35 to-transparent"
                />
              </span>
            )}

            {/* Tag superior centralizada CURTIDAS */}
            <span className="pointer-events-none absolute -top-[5px] left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-0.5 rounded-full border border-[#FF2E93]/55 bg-[#2C0A20] px-1.5 py-[0.5px] btt-font-rajdhani text-[6.5px] font-bold uppercase tracking-wider text-[#FBCFE8] leading-none whitespace-nowrap shadow">
              <Heart strokeWidth={2} className="w-2 h-2 text-[#FF2E93] fill-current shrink-0" aria-hidden="true" />
              CURTIDAS
            </span>

            <div className="relative z-10 shrink-0 flex items-center justify-center">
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
                  ringClass="border-[#FF2E93]/55"
                />
              )}
            </div>

            <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center leading-none">
              <span
                data-testid="btt-interaction-like-user"
                className="text-[clamp(7.5px,1.02cqh,9px)] font-extrabold text-white truncate leading-tight"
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
  sheenClass: string;
}> = [
  {
    category: 'member',
    tag: 'ENTROU',
    defaultLabel: 'Entrou na live',
    Icon: LogIn,
    borderClass:
      'border-[#22D3EE]/26 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_4px_14px_rgba(0,0,0,0.55)]',
    bgClass: 'bg-gradient-to-b from-[#082538]/70 via-[#081524]/82 to-[#060913]/90 backdrop-blur-md',
    tagClass: 'border-[#22D3EE]/50 bg-[#062030] text-[#A5F3FC]',
    iconClass: 'text-[#22D3EE]',
    ringClass: 'border-[#22D3EE]/55',
    subTextClass: 'text-cyan-200/80',
    sheenClass: 'via-[#22D3EE]/40',
  },
  {
    category: 'follower',
    tag: 'SEGUIU',
    defaultLabel: 'Seguiu a live',
    Icon: UserPlus,
    borderClass:
      'border-[#D946EF]/26 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_4px_14px_rgba(0,0,0,0.55)]',
    bgClass: 'bg-gradient-to-b from-[#2A0E3D]/70 via-[#170C27]/82 to-[#060913]/90 backdrop-blur-md',
    tagClass: 'border-[#E879F9]/50 bg-[#250D38] text-[#F5D0FE]',
    iconClass: 'text-[#E879F9]',
    ringClass: 'border-[#E879F9]/55',
    subTextClass: 'text-fuchsia-200/80',
    sheenClass: 'via-[#E879F9]/40',
  },
  {
    category: 'share',
    tag: 'COMPARTILHOU',
    defaultLabel: 'Compartilhou a live',
    Icon: Share2,
    borderClass:
      'border-[#14B8A6]/26 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_4px_14px_rgba(0,0,0,0.55)]',
    bgClass: 'bg-gradient-to-b from-[#072B27]/70 via-[#07191B]/82 to-[#060913]/90 backdrop-blur-md',
    tagClass: 'border-[#2DD4BF]/50 bg-[#062724] text-[#99F6E4]',
    iconClass: 'text-[#2DD4BF]',
    ringClass: 'border-[#2DD4BF]/55',
    subTextClass: 'text-teal-200/80',
    sheenClass: 'via-[#2DD4BF]/40',
  },
];

/**
 * FAIXA 8 — CARDS DE INTERAÇÕES AO VIVO (5% da altura total | Faixa 90% – 95%)
 * 3 colunas iguais (33,33% cada): ENTROU (ciano) | SEGUIU (roxo/magenta) | COMPARTILHOU (esmeralda/turquesa)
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
              className={`relative h-full w-full min-w-0 rounded-lg border ${slot.borderClass} ${slot.bgClass} px-1.5 pt-2 pb-0.5 flex items-center gap-1.5 ${
                item ? 'btt-social-card-pop' : ''
              }`}
            >
              {/* Brilho rápido de prova social quando chega novo evento */}
              {item && (
                <span className="pointer-events-none absolute inset-0 rounded-lg overflow-hidden">
                  <span
                    aria-hidden="true"
                    className={`absolute inset-y-0 left-0 w-1/2 btt-social-card-sheen bg-gradient-to-r from-transparent ${slot.sheenClass} to-transparent`}
                  />
                </span>
              )}

              {/* Tag superior centralizada */}
              <span
                className={`pointer-events-none absolute -top-[5px] left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-0.5 rounded-full border px-1.5 py-[0.5px] btt-font-rajdhani text-[6.5px] font-bold uppercase tracking-wider leading-none whitespace-nowrap shadow ${slot.tagClass}`}
              >
                <IconComponent
                  strokeWidth={2}
                  className={`w-2 h-2 shrink-0 ${slot.iconClass}`}
                  aria-hidden="true"
                />
                {slot.tag}
              </span>

              <div className="relative z-10 shrink-0 flex items-center justify-center">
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

              <div className="relative z-10 min-w-0 flex-1 flex flex-col justify-center leading-none">
                <span
                  data-testid={`btt-interaction-${slot.category}-user`}
                  className="text-[clamp(7.5px,1.02cqh,9px)] font-extrabold text-white truncate leading-tight"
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
 * Sublinha 6.2 (10%): 4 colunas iguais (25% cada): LENDA (dourado) | DESTAQUE (dourado/âmbar) | LENDA (carmesim) | DESTAQUE (roxo)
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
          className="h-[1px] flex-1 bg-gradient-to-r from-transparent via-slate-500/40 to-[#FACC15]/55"
        />
        <span
          data-testid="btt-daily-top-header"
          className="inline-flex items-center gap-1 btt-font-rajdhani text-[clamp(8px,1.1cqh,9.8px)] font-bold uppercase tracking-[0.16em] text-[#FEF08A] whitespace-nowrap [text-shadow:0_2px_4px_rgba(0,0,0,0.98)]"
        >
          <Trophy strokeWidth={2} className="w-2.5 h-2.5 text-[#FACC15] shrink-0" aria-hidden="true" />
          TOP DIÁRIO
        </span>
        <span
          aria-hidden="true"
          className="h-[1px] flex-1 bg-gradient-to-l from-transparent via-slate-500/40 to-[#EC4899]/55"
        />
      </div>

      {/* Sublinha 6.2 (10%) — 4 Emblemas simétricos com fundo transparente e reflexo metálico nos títulos */}
      <div className="min-h-0 w-full grid grid-cols-4 gap-1 items-center bg-transparent overflow-hidden">
        {/* 1ª Coluna (25%): LENDA (dourado) */}
        <div
          data-testid="btt-header-top-coins"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-top-coins-wins-label"
            className="btt-font-rajdhani btt-shiny-text-gold text-[clamp(7.2px,1cqh,8.6px)] font-bold uppercase tracking-[0.08em] leading-none"
          >
            LENDA
          </span>
          <div className="relative my-[1px] flex items-center justify-center shrink-0 overflow-hidden rounded-full">
            <WinnerFramedAvatar
              variant="grand_coins"
              avatarUrl={topCoinsWinner.avatarUrl}
              alt={topCoinsWinner.nickname}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-top-coins-winner-frame"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 btt-prestige-shimmer bg-gradient-to-r from-transparent via-[#FFE27A]/45 to-transparent"
            />
          </div>
          <span
            data-testid="btt-top-coins-winner-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-extrabold text-white truncate leading-tight"
          >
            {topCoinsWinner.nickname}
          </span>
          <span
            data-testid="btt-top-coins-wins-value"
            className="btt-font-rajdhani text-[clamp(7px,0.96cqh,8.2px)] font-bold uppercase text-[#FFE27A] tabular-nums leading-none whitespace-nowrap"
          >
            {topCoinsWinner.wins}x CAMPEÃO
          </span>
        </div>

        {/* 2ª Coluna (25%): DESTAQUE (dourado/âmbar) */}
        <div
          data-testid="btt-round-coins-champion"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-round-coins-champion-label"
            className="btt-font-rajdhani btt-shiny-text-amber text-[clamp(7.2px,1cqh,8.6px)] font-bold uppercase tracking-[0.08em] leading-none"
          >
            DESTAQUE
          </span>
          <div className="relative my-[1px] flex items-center justify-center shrink-0 overflow-hidden rounded-full">
            <WinnerFramedAvatar
              variant="round_coins"
              avatarUrl={roundCoinsChampion?.avatarUrl ?? null}
              alt={roundCoinsChampion?.nickname ?? 'Aguardando'}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-round-coins-champion-frame"
            />
            <span
              aria-hidden="true"
              style={{ animationDelay: '1.1s' }}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 btt-prestige-shimmer bg-gradient-to-r from-transparent via-[#FFE27A]/40 to-transparent"
            />
          </div>
          <span
            data-testid="btt-round-coins-champion-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-extrabold text-white truncate leading-tight"
          >
            {roundCoinsChampion ? roundCoinsChampion.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-round-coins-champion-wins"
            className="btt-font-rajdhani text-[clamp(7px,0.96cqh,8.2px)] font-bold uppercase text-[#FBBF24] tabular-nums leading-none whitespace-nowrap"
          >
            {roundCoinsChampion ? `${Math.max(1, roundCoinsChampion.wins)}x CAMPEÃO` : '0x CAMPEÃO'}
          </span>
        </div>

        {/* 3ª Coluna (25%): LENDA (magenta/carmesim) */}
        <div
          data-testid="btt-header-top-likes"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-top-likes-wins-label"
            className="btt-font-rajdhani btt-shiny-text-crimson text-[clamp(7.2px,1cqh,8.6px)] font-bold uppercase tracking-[0.08em] leading-none"
          >
            LENDA
          </span>
          <div className="relative my-[1px] flex items-center justify-center shrink-0 overflow-hidden rounded-full">
            <WinnerFramedAvatar
              variant="grand_likes"
              avatarUrl={topLikesWinner.avatarUrl}
              alt={topLikesWinner.nickname}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-top-likes-winner-frame"
            />
            <span
              aria-hidden="true"
              style={{ animationDelay: '2.2s' }}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 btt-prestige-shimmer bg-gradient-to-r from-transparent via-[#FF2E93]/42 to-transparent"
            />
          </div>
          <span
            data-testid="btt-top-likes-winner-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-extrabold text-white truncate leading-tight"
          >
            {topLikesWinner.nickname}
          </span>
          <span
            data-testid="btt-top-likes-wins-value"
            className="btt-font-rajdhani text-[clamp(7px,0.96cqh,8.2px)] font-bold uppercase text-[#FF5CA8] tabular-nums leading-none whitespace-nowrap"
          >
            {topLikesWinner.wins}x CAMPEÃO
          </span>
        </div>

        {/* 4ª Coluna (25%): DESTAQUE (roxo elétrico) */}
        <div
          data-testid="btt-round-likes-champion"
          className="h-full min-w-0 min-h-0 flex flex-col items-center justify-center text-center bg-transparent"
        >
          <span
            data-testid="btt-round-likes-champion-label"
            className="btt-font-rajdhani btt-shiny-text-purple text-[clamp(7.2px,1cqh,8.6px)] font-bold uppercase tracking-[0.08em] leading-none"
          >
            DESTAQUE
          </span>
          <div className="relative my-[1px] flex items-center justify-center shrink-0 overflow-hidden rounded-full">
            <WinnerFramedAvatar
              variant="round_likes"
              avatarUrl={roundLikesChampion?.avatarUrl ?? null}
              alt={roundLikesChampion?.nickname ?? 'Aguardando'}
              frameSizeClass={frameSize}
              iconSizeClass="w-3.5 h-3.5"
              testId="btt-round-likes-champion-frame"
            />
            <span
              aria-hidden="true"
              style={{ animationDelay: '3.3s' }}
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 btt-prestige-shimmer bg-gradient-to-r from-transparent via-[#C084FC]/42 to-transparent"
            />
          </div>
          <span
            data-testid="btt-round-likes-champion-name"
            className="w-full px-0.5 text-[clamp(7.5px,1.05cqh,9px)] font-extrabold text-white truncate leading-tight"
          >
            {roundLikesChampion ? roundLikesChampion.nickname : 'Aguardando'}
          </span>
          <span
            data-testid="btt-round-likes-champion-wins"
            className="btt-font-rajdhani text-[clamp(7px,0.96cqh,8.2px)] font-bold uppercase text-[#D8B4FE] tabular-nums leading-none whitespace-nowrap"
          >
            {roundLikesChampion ? `${Math.max(1, roundLikesChampion.wins)}x CAMPEÃO` : '0x CAMPEÃO'}
          </span>
        </div>
      </div>
    </div>
  );
}
