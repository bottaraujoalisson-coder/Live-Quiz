import { memo, useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import type {
  GiftFireworkInstance,
  GiftFireworkPayload,
} from '../../game/battleTikTok/giftFireworks';
import {
  GIFT_FIREWORK_DOM_EVENT,
  MAX_CONCURRENT_FIREWORKS,
  createGiftFireworkInstance,
} from '../../game/battleTikTok/giftFireworks';
import {
  playFireworkExplosionSound,
  playFireworkLaunchSound,
} from '../../game/battleTikTok/soundEffects';
import type { BattleTikTokChampionFrameKind } from '../../game/battleTikTok/types';
import {
  ParticipantAvatar,
  WinnerFramedAvatar,
  formatScorePtBr,
  isGrandChampionFrame,
} from './BattleTikTokHudIcons';

const RAY_ANGLES_DEG = [0, 45, 90, 135, 180, 225, 270, 315] as const;

const RisingGiftVisual = memo(function RisingGiftVisual({
  giftImageUrl,
  giftName,
  primaryColor,
  coreGlowColor,
}: {
  giftImageUrl: string | null;
  giftName: string;
  primaryColor: string;
  coreGlowColor: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [giftImageUrl]);

  if (giftImageUrl && !imgFailed) {
    return (
      <img
        src={giftImageUrl}
        alt={giftName}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        style={{
          filter: `drop-shadow(0 0 10px ${primaryColor}) drop-shadow(0 0 18px ${coreGlowColor})`,
        }}
        className="w-10 h-10 object-contain select-none"
      />
    );
  }

  return (
    <span
      style={{
        borderColor: primaryColor,
        boxShadow: `0 0 14px ${primaryColor}, 0 0 24px ${coreGlowColor}`,
      }}
      className="w-10 h-10 rounded-full bg-[#090E1C]/90 border-2 flex items-center justify-center"
    >
      <Gift className="w-5 h-5" style={{ color: primaryColor }} />
    </span>
  );
});

const SingleGiftFirework = memo(function SingleGiftFirework({
  instance,
  championFrame,
}: {
  instance: GiftFireworkInstance;
  championFrame: BattleTikTokChampionFrameKind | null;
}) {
  const startDxPx = Math.round((instance.startXPct - instance.targetXPct) * 3.2);
  const riseDistancePx = Math.round((88 - instance.targetYPct) * 6.2);
  const explosionDelayCss = `${instance.ascentDurationMs}ms`;

  return (
    <div
      data-testid="btt-gift-firework-item"
      data-firework-id={instance.id}
      data-sender-nickname={instance.nickname}
      style={{
        left: `clamp(72px, ${instance.targetXPct}%, calc(100% - 72px))`,
        top: `${instance.targetYPct}%`,
      }}
      className="pointer-events-none absolute z-35"
    >
      {/* 1 & 2. SUBIDA DO PRÓPRIO PRESENTE (sem foguete separado) + Rastro luminoso e partículas brilhantes */}
      <div
        data-testid="btt-gift-firework-ascending-gift"
        style={{
          ['--fw-start-dx' as string]: `${startDxPx}px`,
          ['--fw-rise-distance' as string]: `${riseDistancePx}px`,
        }}
        className="relative -translate-x-1/2 -translate-y-1/2 flex flex-col items-center btt-fw-gift-ascent"
      >
        {/* O próprio presente que sobe pelo céu */}
        <div className="relative z-10">
          <RisingGiftVisual
            giftImageUrl={instance.giftImageUrl}
            giftName={instance.giftName}
            primaryColor={instance.primaryColor}
            coreGlowColor={instance.coreGlowColor}
          />
        </div>

        {/* Rastro luminoso incandescente abaixo do presente durante a subida */}
        <span
          aria-hidden="true"
          style={{
            background: `linear-gradient(to bottom, ${instance.primaryColor}, ${instance.secondaryColor} 48%, transparent 100%)`,
            boxShadow: `0 0 12px ${instance.coreGlowColor}`,
          }}
          className="w-[4px] h-24 -mt-1 rounded-full opacity-95"
        />

        {/* Partículas cintilantes ao longo do rastro */}
        {instance.trailParticles.map((tp) => (
          <span
            key={tp.id}
            aria-hidden="true"
            style={{
              left: `calc(50% + ${tp.offsetX}px)`,
              top: `${32 + tp.offsetY}px`,
              width: `${tp.sizePx}px`,
              height: `${tp.sizePx}px`,
              backgroundColor: tp.color,
              boxShadow: `0 0 8px ${tp.color}`,
              animationDelay: `${tp.delayMs}ms`,
            }}
            className="absolute rounded-full btt-fw-trail-spark"
          />
        ))}
      </div>

      {/* 3. EXPLOSÃO NO CÉU: Flash central, ondas de choque, raios luminosos e partículas pirotécnicas realistas */}
      <span
        aria-hidden="true"
        style={{
          animationDelay: explosionDelayCss,
          background: `radial-gradient(circle, #FFFFFF 0%, ${instance.primaryColor} 38%, ${instance.secondaryColor} 68%, transparent 100%)`,
          boxShadow: `0 0 36px ${instance.coreGlowColor}`,
        }}
        className="pointer-events-none absolute left-0 top-0 w-24 h-24 rounded-full btt-fw-core-flash"
      />

      <span
        aria-hidden="true"
        style={{
          animationDelay: explosionDelayCss,
          borderColor: instance.primaryColor,
          boxShadow: `0 0 20px ${instance.coreGlowColor}, inset 0 0 14px ${instance.coreGlowColor}`,
        }}
        className="pointer-events-none absolute left-0 top-0 w-24 h-24 rounded-full border-2 btt-fw-shockwave-ring"
      />

      {/* Raios estelares da explosão */}
      {RAY_ANGLES_DEG.map((deg) => (
        <span
          key={deg}
          aria-hidden="true"
          style={{
            ['--fw-ray-deg' as string]: `${deg}deg`,
            animationDelay: explosionDelayCss,
            background: `linear-gradient(90deg, transparent 0%, ${instance.primaryColor} 30%, #FFFFFF 50%, ${instance.secondaryColor} 70%, transparent 100%)`,
          }}
          className="pointer-events-none absolute left-0 top-0 w-36 h-[2px] rounded-full btt-fw-ray-burst"
        />
      ))}

      {/* Partículas pirotécnicas multi-anéis com queda gravitacional e cintilação */}
      {instance.sparks.map((sp) => (
        <span
          key={sp.id}
          aria-hidden="true"
          style={{
            ['--fw-dx' as string]: `${sp.dxPx}px`,
            ['--fw-dy' as string]: `${sp.dyPx}px`,
            ['--fw-spark-dur' as string]: `${sp.durationMs}ms`,
            width: `${sp.sizePx}px`,
            height: `${sp.sizePx}px`,
            backgroundColor: sp.color,
            boxShadow: `0 0 10px ${sp.color}, 0 0 16px ${sp.glowColor}`,
            animationDelay: `${instance.ascentDurationMs + sp.delayMs}ms`,
          }}
          className="pointer-events-none absolute -left-[2px] -top-[2px] rounded-full btt-fw-spark-burst"
        />
      ))}

      {/* 4. FOTO DE QUEM ENVIOU INTEGRADA AO CENTRO EXATO DA EXPLOSÃO */}
      <div
        data-testid="btt-gift-firework-sender-reveal"
        style={{
          animationDelay: explosionDelayCss,
        }}
        className="pointer-events-none absolute left-0 top-0 flex flex-col items-center btt-fw-avatar-reveal"
      >
        {/* Halo luminoso ao redor da foto no núcleo da explosão */}
        <div
          style={{
            boxShadow: `0 0 22px ${instance.coreGlowColor}, 0 0 38px ${instance.primaryColor}`,
          }}
          className="relative rounded-full flex items-center justify-center"
        >
          {championFrame ? (
            <WinnerFramedAvatar
              variant={championFrame}
              avatarUrl={instance.avatarUrl}
              alt={instance.nickname}
              frameSizeClass={
                isGrandChampionFrame(championFrame)
                  ? 'w-[76px] h-[76px]'
                  : 'w-[60px] h-[60px]'
              }
              iconSizeClass="w-5 h-5"
            />
          ) : (
            <div
              style={{
                borderColor: instance.primaryColor,
                boxShadow: `0 0 16px ${instance.coreGlowColor}`,
              }}
              className="rounded-full p-[2px] bg-[#060A14] border-2"
            >
              <ParticipantAvatar
                avatarUrl={instance.avatarUrl}
                alt={instance.nickname}
                sizeClass="w-11 h-11"
                iconSizeClass="w-5 h-5"
                ringClass="border-white/80"
              />
            </div>
          )}
        </div>

        {/* Identificação nítida do remetente e do presente logo abaixo do centro da explosão */}
        <div className="mt-1 px-2 py-0.5 rounded-md bg-[#050814]/92 border border-white/25 shadow-[0_4px_14px_rgba(0,0,0,0.95)] flex flex-col items-center text-center max-w-[140px]">
          <span
            data-testid="btt-gift-firework-sender-name"
            className="text-[10px] font-black text-white truncate max-w-full leading-tight [text-shadow:0_1px_4px_rgba(0,0,0,0.98)]"
          >
            {instance.nickname}
          </span>
          <span
            style={{ color: instance.primaryColor }}
            className="font-display text-[10px] font-black uppercase tracking-wide truncate max-w-full leading-tight"
          >
            {instance.giftName}
            {instance.comboCount > 1
              ? ` ×${formatScorePtBr(instance.comboCount)}`
              : ` +${formatScorePtBr(instance.coins)}`}
          </span>
        </div>
      </div>
    </div>
  );
});

export interface GiftFireworksOverlayProps {
  fireworks: GiftFireworkInstance[];
  resolveFrame?: (
    userKeyOrNickname: string | null | undefined,
    preferredContext?: 'coins' | 'likes',
  ) => BattleTikTokChampionFrameKind | null;
  testId?: string;
}

export function GiftFireworksOverlay({
  fireworks,
  resolveFrame,
  testId = 'btt-gift-fireworks-overlay',
}: GiftFireworksOverlayProps) {
  if (fireworks.length === 0) {
    return (
      <div
        data-testid={testId}
        data-active-count="0"
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-35 overflow-hidden"
      />
    );
  }

  return (
    <div
      data-testid={testId}
      data-active-count={String(fireworks.length)}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-35 overflow-hidden"
    >
      {fireworks.map((fw) => {
        const frame = resolveFrame
          ? resolveFrame(fw.userKey || fw.nickname, 'coins')
          : null;
        return (
          <SingleGiftFirework key={fw.id} instance={fw} championFrame={frame} />
        );
      })}
    </div>
  );
}

/**
 * Global listener overlay that can be mounted at the platform level (AuthenticatedStudio)
 * so gifts received in ANY game mode trigger the fireworks spectacle.
 */
export function PlatformGiftFireworksLayer({
  muted = false,
  disabled = false,
}: {
  muted?: boolean;
  disabled?: boolean;
}) {
  const [items, setItems] = useState<GiftFireworkInstance[]>([]);

  useEffect(() => {
    if (disabled) {
      setItems([]);
      return;
    }

    const activeTimers = new Set<number>();

    const handleGiftEvent = (evt: Event) => {
      const custom = evt as CustomEvent<GiftFireworkPayload>;
      if (!custom.detail) return;
      const instance = createGiftFireworkInstance(custom.detail, Date.now());
      setItems((prev) => [...prev.slice(-(MAX_CONCURRENT_FIREWORKS - 1)), instance]);

      playFireworkLaunchSound(muted);

      const expTimer = window.setTimeout(() => {
        activeTimers.delete(expTimer);
        playFireworkExplosionSound(muted, instance.coins);
      }, instance.ascentDurationMs);
      activeTimers.add(expTimer);

      const cleanTimer = window.setTimeout(() => {
        activeTimers.delete(cleanTimer);
        setItems((prev) => prev.filter((item) => item.id !== instance.id));
      }, instance.totalDurationMs + 80);
      activeTimers.add(cleanTimer);
    };

    window.addEventListener(GIFT_FIREWORK_DOM_EVENT, handleGiftEvent);
    return () => {
      window.removeEventListener(GIFT_FIREWORK_DOM_EVENT, handleGiftEvent);
      activeTimers.forEach((id) => window.clearTimeout(id));
      activeTimers.clear();
    };
  }, [muted, disabled]);

  if (disabled || items.length === 0) return null;

  return (
    <div
      data-testid="platform-gift-fireworks-layer"
      data-active-count={String(items.length)}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      {items.map((fw) => (
        <SingleGiftFirework key={fw.id} instance={fw} championFrame={null} />
      ))}
    </div>
  );
}
