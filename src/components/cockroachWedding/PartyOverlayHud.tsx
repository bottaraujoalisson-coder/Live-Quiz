import React, { useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { Crown, Gift, Sparkles, Users } from 'lucide-react';
import { PARTY_CONFIG } from '../../game/cockroachWedding/partyConfig';
import type {
  ActiveCameraShot,
  BouquetBannerState,
  PartyNotification,
  ProjectedDotMarker,
  ProjectedGuestOverlay,
  TableGossipBubble,
  VipSpotlightState,
} from '../../game/cockroachWedding/types';

export interface PartyOverlayHudHandle {
  updateProjectedPositions: (
    overlays: ProjectedGuestOverlay[],
    dots: ProjectedDotMarker[],
    tableBubbles?: TableGossipBubble[],
  ) => void;
}

interface PartyOverlayHudProps {
  guestCount: number;
  notifications: readonly PartyNotification[];
  vipSpotlight: VipSpotlightState | null;
  bouquetBanner: BouquetBannerState | null;
  partyEnergy: number;
  horaCasorioActive: boolean;
  signTitle: string;
  ctaText: string;
  allowCommentJoin: boolean;
  showGuestCounter: boolean;
  cleanLiveMode: boolean;
  activeShot: ActiveCameraShot;
  isFullscreen: boolean;
  studioFullscreen?: boolean;
}

const EMOJI_SAFE_FONT =
  '"Outfit", "Plus Jakarta Sans", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const BUBBLE_FONT =
  '"Plus Jakarta Sans", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

const NAMETAG_POOL_SIZE = PARTY_CONFIG.FULL_NAMETAG_MAX + 4; // 64 pre-allocated DOM slots
const SPEECH_POOL_SIZE = PARTY_CONFIG.SPEECH_MAX_SIMULTANEOUS; // 8 simultaneous constant-size speech bubbles

interface NametagSlotCache {
  userId: string;
  username: string;
  avatarUrl: string;
  avatarColor: string;
  isVip: boolean;
  isTopGifter: boolean;
  visible: boolean;
}

interface SpeechSlotCache {
  bubbleId: string;
  visible: boolean;
}

const NotificationAvatar: React.FC<{
  username: string;
  avatarUrl?: string;
}> = ({ username, avatarUrl }) => {
  const [imgError, setImgError] = React.useState(false);

  React.useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const initial = (Array.from(username.trim())[0] || 'B').toUpperCase();
  const showImage = Boolean(avatarUrl) && !imgError;

  return (
    <div
      className="relative shrink-0 w-[42px] h-[42px] sm:w-[48px] sm:h-[48px] rounded-full overflow-hidden flex items-center justify-center font-black text-white text-[18px] sm:text-[21px] select-none shadow-[0_3px_10px_rgba(0,0,0,0.45)]"
      style={{
        backgroundColor: '#653F2E',
        border: '2px solid #D8C487',
        fontFamily: EMOJI_SAFE_FONT,
      }}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt={username}
          className="w-full h-full object-cover"
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );
};

export const PartyOverlayHud = React.forwardRef<PartyOverlayHudHandle, PartyOverlayHudProps>(
  (
    {
      guestCount,
      notifications,
      vipSpotlight,
      bouquetBanner,
      partyEnergy,
      horaCasorioActive,
      signTitle,
      ctaText,
      allowCommentJoin,
      showGuestCounter,
      cleanLiveMode,
      isFullscreen,
      studioFullscreen = false,
    },
    ref,
  ) => {
    const hudRootRef = useRef<HTMLDivElement | null>(null);
    const dotCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const dotCtxRef = useRef<CanvasRenderingContext2D | null>(null);
    const dotCanvasSizeRef = useRef({ w: 0, h: 0, dpr: 1 });

    // Pre-allocated DOM pools (zero 500-node React reconciliation & zero per-frame layout reads)
    const nametagWrapRefs = useRef<(HTMLDivElement | null)[]>([]);
    const nametagPillRefs = useRef<(HTMLDivElement | null)[]>([]);
    const nametagDotRefs = useRef<(HTMLDivElement | null)[]>([]);
    const nametagImgRefs = useRef<(HTMLImageElement | null)[]>([]);
    const nametagInitRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const nametagCrownRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const nametagNameRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const nametagTopBadgeRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const nametagCacheRef = useRef<NametagSlotCache[]>(
      Array.from({ length: NAMETAG_POOL_SIZE }, () => ({
        userId: '',
        username: '',
        avatarUrl: '',
        avatarColor: '',
        isVip: false,
        isTopGifter: false,
        visible: false,
      })),
    );

    const speechWrapRefs = useRef<(HTMLDivElement | null)[]>([]);
    const speechBoxRefs = useRef<(HTMLDivElement | null)[]>([]);
    const speechTextRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const speechTailRefs = useRef<(HTMLSpanElement | null)[]>([]);
    const speechCacheRef = useRef<SpeechSlotCache[]>(
      Array.from({ length: SPEECH_POOL_SIZE }, () => ({
        bubbleId: '',
        visible: false,
      })),
    );

    // Outer-table background guest gossip bubble slot
    const tableBubbleWrapRef = useRef<HTMLDivElement | null>(null);
    const tableBubbleTextRef = useRef<HTMLSpanElement | null>(null);
    const tableBubbleNameRef = useRef<HTMLSpanElement | null>(null);
    const tableBubbleDotRef = useRef<HTMLSpanElement | null>(null);
    const tableBubbleTailRef = useRef<HTMLSpanElement | null>(null);
    const lastTableBubbleIdRef = useRef<string>('');

    const nametagIndices = useMemo(
      () => Array.from({ length: NAMETAG_POOL_SIZE }, (_, idx) => idx),
      [],
    );
    const speechIndices = useMemo(
      () => Array.from({ length: SPEECH_POOL_SIZE }, (_, idx) => idx),
      [],
    );

    // Keep the distant-dots 2D canvas crisp and synchronized to stage dimensions
    useEffect(() => {
      const root = hudRootRef.current;
      const canvas = dotCanvasRef.current;
      if (!root || !canvas) return;
      dotCtxRef.current = canvas.getContext('2d');

      const syncSize = () => {
        const w = Math.max(1, Math.round(root.clientWidth));
        const h = Math.max(1, Math.round(root.clientHeight));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        dotCanvasSizeRef.current = { w, h, dpr };
      };

      syncSize();
      const observer = new ResizeObserver(syncSize);
      observer.observe(root);
      return () => observer.disconnect();
    }, []);

    useImperativeHandle(ref, () => ({
      updateProjectedPositions: (
        overlays: ProjectedGuestOverlay[],
        dots: ProjectedDotMarker[],
        tableBubbles: TableGossipBubble[] = [],
      ) => {
        // 1. Render all distant crowd markers in a single ultra-fast 2D canvas pass
        const ctx = dotCtxRef.current;
        if (ctx) {
          const { w, h, dpr } = dotCanvasSizeRef.current;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          for (let i = 0; i < dots.length; i += 1) {
            const d = dots[i];
            ctx.beginPath();
            ctx.arc(d.screenX, d.screenY, d.radius, 0, Math.PI * 2);
            ctx.fillStyle = d.color;
            ctx.fill();
            ctx.lineWidth = d.isVip ? 1.6 : 1.1;
            ctx.strokeStyle = d.isVip ? '#FDE047' : 'rgba(18, 12, 10, 0.85)';
            ctx.stroke();
          }
        }

        // 2. Update pooled full nametags (max 60 closest + newcomers + VIPs + speakers)
        let tagSlot = 0;
        let speechSlot = 0;

        for (let i = 0; i < overlays.length; i += 1) {
          const item = overlays[i];

          // 2a. Nametag slot
          if (item.showNametag && tagSlot < NAMETAG_POOL_SIZE) {
            const wrap = nametagWrapRefs.current[tagSlot];
            if (wrap) {
              const cache = nametagCacheRef.current[tagSlot];
              wrap.style.transform = `translate3d(${item.screenX.toFixed(1)}px, ${item.screenY.toFixed(1)}px, 0) translate(-50%, -100%) scale(${item.scaleFactor.toFixed(3)})`;
              wrap.style.opacity = item.opacity.toFixed(3);
              wrap.style.zIndex = item.isTopGifter ? '26' : item.isVip ? '22' : '14';
              cache.visible = true;

              const isGold = item.isVip || item.isTopGifter;
              if (
                cache.userId !== item.userId ||
                cache.username !== item.username ||
                cache.isVip !== item.isVip ||
                cache.isTopGifter !== item.isTopGifter ||
                cache.avatarColor !== item.avatarColor ||
                cache.avatarUrl !== (item.avatarUrl || '')
              ) {
                cache.userId = item.userId;
                cache.username = item.username;
                cache.isVip = item.isVip;
                cache.isTopGifter = item.isTopGifter;
                cache.avatarColor = item.avatarColor;
                cache.avatarUrl = item.avatarUrl || '';

                const pill = nametagPillRefs.current[tagSlot];
                if (pill) {
                  if (isGold) {
                    pill.style.backgroundColor = item.isTopGifter
                      ? 'rgba(72, 42, 6, 0.9)'
                      : 'rgba(46, 26, 5, 0.84)';
                    pill.style.borderColor = 'rgba(253, 224, 71, 0.92)';
                  } else {
                    pill.style.backgroundColor = 'rgba(20, 14, 11, 0.72)';
                    pill.style.borderColor = 'rgba(255, 255, 255, 0.16)';
                  }
                }

                const dot = nametagDotRefs.current[tagSlot];
                if (dot) {
                  dot.style.backgroundColor = item.avatarColor;
                  dot.style.borderColor = isGold ? '#FDE047' : 'rgba(255,255,255,0.9)';
                }

                const img = nametagImgRefs.current[tagSlot];
                const initSpan = nametagInitRefs.current[tagSlot];
                if (img && initSpan) {
                  initSpan.textContent = (Array.from(item.username.trim())[0] || 'B').toUpperCase();
                  if (item.avatarUrl) {
                    img.src = item.avatarUrl;
                    img.style.display = 'block';
                    initSpan.style.display = 'none';
                  } else {
                    img.removeAttribute('src');
                    img.style.display = 'none';
                    initSpan.style.display = 'inline';
                  }
                }

                const crown = nametagCrownRefs.current[tagSlot];
                if (crown) {
                  crown.style.display = isGold ? 'inline-flex' : 'none';
                }

                const nameEl = nametagNameRefs.current[tagSlot];
                if (nameEl) {
                  nameEl.textContent = item.username;
                  nameEl.style.color = item.isTopGifter
                    ? '#FDE047'
                    : item.isVip
                      ? '#FEF08A'
                      : '#FFFFFF';
                }

                const topBadge = nametagTopBadgeRefs.current[tagSlot];
                if (topBadge) {
                  topBadge.style.display = item.isTopGifter ? 'inline-block' : 'none';
                }
              }
            }
            tagSlot += 1;
          }

          // 2b. Constant-size Speech Bubble slot (max 8 simultaneous)
          if (item.speechBubble && speechSlot < SPEECH_POOL_SIZE) {
            const wrap = speechWrapRefs.current[speechSlot];
            if (wrap) {
              const cache = speechCacheRef.current[speechSlot];
              const bubbleAnchorY = item.screenY - (item.showNametag ? 26 : 10);
              wrap.style.transform = `translate3d(${item.screenX.toFixed(1)}px, ${bubbleAnchorY.toFixed(1)}px, 0) translate(-50%, -100%)`;
              wrap.style.opacity = item.opacity.toFixed(3);
              cache.visible = true;

              const tail = speechTailRefs.current[speechSlot];
              if (tail) {
                tail.style.left = `calc(50% + ${item.tailOffsetPx.toFixed(1)}px)`;
              }

              if (cache.bubbleId !== item.speechBubble.id) {
                cache.bubbleId = item.speechBubble.id;
                const textEl = speechTextRefs.current[speechSlot];
                if (textEl) {
                  textEl.textContent = item.speechBubble.text;
                }
                const boxEl = speechBoxRefs.current[speechSlot];
                if (boxEl) {
                  boxEl.classList.remove('cw-bubble-pop');
                  void boxEl.offsetWidth;
                  boxEl.classList.add('cw-bubble-pop');
                }
              }
            }
            speechSlot += 1;
          }
        }

        // Hide unused nametag slots cleanly
        for (let i = tagSlot; i < NAMETAG_POOL_SIZE; i += 1) {
          const cache = nametagCacheRef.current[i];
          if (cache.visible) {
            const wrap = nametagWrapRefs.current[i];
            if (wrap) {
              wrap.style.opacity = '0';
              wrap.style.transform = 'translate3d(-9999px, -9999px, 0)';
            }
            cache.visible = false;
          }
        }

        // Hide unused speech bubble slots cleanly
        for (let i = speechSlot; i < SPEECH_POOL_SIZE; i += 1) {
          const cache = speechCacheRef.current[i];
          if (cache.visible) {
            const wrap = speechWrapRefs.current[i];
            if (wrap) {
              wrap.style.opacity = '0';
              wrap.style.transform = 'translate3d(-9999px, -9999px, 0)';
            }
            cache.visible = false;
            cache.bubbleId = '';
          }
        }

        // 3. Outer-table background guest gossip bubble slot
        const wrap = tableBubbleWrapRef.current;
        if (wrap) {
          const tb = tableBubbles[0];
          if (!tb) {
            wrap.style.opacity = '0';
          } else {
            wrap.style.opacity = tb.opacity.toFixed(3);
            wrap.style.transform = `translate3d(${tb.screenX.toFixed(1)}px, ${tb.screenY.toFixed(1)}px, 0) translate(-50%, -100%)`;
            if (tableBubbleTailRef.current) {
              tableBubbleTailRef.current.style.left = `calc(50% + ${tb.tailOffsetPx.toFixed(1)}px)`;
            }
            if (lastTableBubbleIdRef.current !== tb.id) {
              lastTableBubbleIdRef.current = tb.id;
              if (tableBubbleTextRef.current) tableBubbleTextRef.current.textContent = tb.text;
              if (tableBubbleNameRef.current) tableBubbleNameRef.current.textContent = tb.username;
              if (tableBubbleDotRef.current) {
                tableBubbleDotRef.current.style.backgroundColor = tb.avatarColor;
              }
            }
          }
        }
      },
    }));

    const topNotifOffset = studioFullscreen
      ? 'top-[9%]'
      : isFullscreen
        ? 'top-[6.2%]'
        : 'top-11';
    const topBarOffset = studioFullscreen ? 'top-12' : 'top-3';
    const energyPct = Math.max(0, Math.min(100, Math.round(partyEnergy)));

    return (
      <div
        ref={hudRootRef}
        className="pointer-events-none absolute inset-0 overflow-hidden select-none"
      >
        {/* Subtle Warm Cinematic Edge Vignette */}
        <div className="cw-vignette absolute inset-0 z-[5]" aria-hidden="true" />

        {/* Distant Crowd Markers (Single Ultra-Fast 2D Canvas Layer for up to 500 guests) */}
        <canvas
          ref={dotCanvasRef}
          className="absolute inset-0 w-full h-full z-[10]"
          aria-hidden="true"
        />

        {/* Pooled Full Nametags (up to 60 closest, newcomers, VIPs, and speaking guests) */}
        <div className="absolute inset-0 overflow-hidden z-[15]">
          {nametagIndices.map((idx) => (
            <div
              key={idx}
              ref={(node) => {
                nametagWrapRefs.current[idx] = node;
              }}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                opacity: 0,
                transform: 'translate3d(-9999px, -9999px, 0)',
                willChange: 'transform, opacity',
              }}
            >
              <div
                ref={(node) => {
                  nametagPillRefs.current[idx] = node;
                }}
                className="flex items-center gap-1 rounded-full px-1.5 py-[2px] border shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
                style={{
                  backgroundColor: 'rgba(20, 14, 11, 0.72)',
                  borderColor: 'rgba(255, 255, 255, 0.16)',
                }}
              >
                <div
                  ref={(node) => {
                    nametagDotRefs.current[idx] = node;
                  }}
                  className="relative shrink-0 w-4 h-4 rounded-full overflow-hidden flex items-center justify-center text-[9px] font-black text-white border"
                  style={{
                    backgroundColor: '#f59e0b',
                    borderColor: 'rgba(255,255,255,0.9)',
                  }}
                >
                  <img
                    ref={(node) => {
                      nametagImgRefs.current[idx] = node;
                    }}
                    alt=""
                    className="w-full h-full object-cover"
                    style={{ display: 'none' }}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                      const initEl = nametagInitRefs.current[idx];
                      if (initEl) initEl.style.display = 'inline';
                    }}
                    onLoad={(e) => {
                      if (e.currentTarget.getAttribute('src')) {
                        e.currentTarget.style.display = 'block';
                        const initEl = nametagInitRefs.current[idx];
                        if (initEl) initEl.style.display = 'none';
                      }
                    }}
                  />
                  <span
                    ref={(node) => {
                      nametagInitRefs.current[idx] = node;
                    }}
                  >
                    B
                  </span>
                </div>
                <span
                  ref={(node) => {
                    nametagCrownRefs.current[idx] = node;
                  }}
                  style={{ display: 'none' }}
                  className="items-center shrink-0"
                >
                  <Crown className="w-3 h-3 text-amber-300" />
                </span>
                <span
                  ref={(node) => {
                    nametagNameRefs.current[idx] = node;
                  }}
                  className="max-w-[96px] truncate text-[12.5px] sm:text-[13px] font-extrabold leading-none tracking-tight text-white"
                  style={{
                    fontFamily: EMOJI_SAFE_FONT,
                    textShadow:
                      '-1px -1px 0 rgba(12,8,14,0.92), 1px -1px 0 rgba(12,8,14,0.92), -1px 1px 0 rgba(12,8,14,0.92), 1px 1px 0 rgba(12,8,14,0.92), 0 2px 4px rgba(0,0,0,0.85)',
                  }}
                />
                <span
                  ref={(node) => {
                    nametagTopBadgeRefs.current[idx] = node;
                  }}
                  style={{ display: 'none' }}
                  className="rounded-full bg-amber-300 px-1.5 py-[1px] text-[8px] font-black uppercase text-slate-950"
                >
                  VIP #1
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Pooled Constant-Size Speech Bubbles (Max 8 simultaneous, #FDFAED / #1B1B1B / 18px radius) */}
        <div className="absolute inset-0 overflow-hidden z-[32]">
          {speechIndices.map((idx) => (
            <div
              key={idx}
              ref={(node) => {
                speechWrapRefs.current[idx] = node;
              }}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                opacity: 0,
                transform: 'translate3d(-9999px, -9999px, 0)',
                willChange: 'transform, opacity',
              }}
            >
              <div
                ref={(node) => {
                  speechBoxRefs.current[idx] = node;
                }}
                className="relative max-w-[220px] rounded-[18px] px-3 py-1.5 text-center text-[13.5px] sm:text-[14.5px] font-semibold leading-snug shadow-[0_6px_18px_rgba(0,0,0,0.34)] border border-[#1B1B1B]/12"
                style={{
                  backgroundColor: '#FDFAED',
                  color: '#1B1B1B',
                  fontFamily: BUBBLE_FONT,
                }}
              >
                <span
                  ref={(node) => {
                    speechTextRefs.current[idx] = node;
                  }}
                  className="break-words"
                />
                <span
                  ref={(node) => {
                    speechTailRefs.current[idx] = node;
                  }}
                  style={{ left: '50%', backgroundColor: '#FDFAED' }}
                  className="absolute -bottom-[5px] -translate-x-1/2 w-2.5 h-2.5 rotate-45 border-r border-b border-[#1B1B1B]/12"
                  aria-hidden="true"
                />
              </div>
            </div>
          ))}

          {/* Outer-Table Background Guest Gossip Bubble */}
          <div
            ref={tableBubbleWrapRef}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              opacity: 0,
              zIndex: 30,
              willChange: 'transform, opacity',
            }}
            className="flex flex-col items-center gap-0.5"
          >
            <div
              className="relative max-w-[196px] rounded-[18px] px-3 py-1.5 text-center text-[12.5px] font-semibold leading-snug shadow-[0_5px_16px_rgba(0,0,0,0.32)] border border-[#1B1B1B]/12"
              style={{
                backgroundColor: '#FDFAED',
                color: '#1B1B1B',
                fontFamily: BUBBLE_FONT,
              }}
            >
              <span ref={tableBubbleTextRef} className="break-words" />
              <span
                ref={tableBubbleTailRef}
                style={{ left: '50%', backgroundColor: '#FDFAED' }}
                className="absolute -bottom-[5px] -translate-x-1/2 w-2.5 h-2.5 rotate-45 border-r border-b border-[#1B1B1B]/12"
                aria-hidden="true"
              />
            </div>
            <div className="flex items-center gap-1 rounded-full bg-[#140e0b]/70 px-1.5 py-[1px]">
              <span
                ref={tableBubbleDotRef}
                className="w-2.5 h-2.5 rounded-full border border-white/85 shrink-0"
              />
              <span
                ref={tableBubbleNameRef}
                className="text-[10.5px] font-bold text-amber-50"
              />
            </div>
          </div>
        </div>

        {/* Top-Center Stacked Live Notification Cards (Max 3, newest on top, exact #201711 + #D8C487 palette) */}
        <div
          className={`absolute left-3 right-3 z-40 flex flex-col items-center gap-1.5 ${topNotifOffset}`}
        >
          {notifications.slice(0, PARTY_CONFIG.NOTIFICATION_MAX_VISIBLE).map((item) => (
            <div
              key={item.id}
              className="cw-notif-slide flex items-center gap-2.5 min-w-[54%] max-w-[86%] w-fit rounded-[14px] px-2.5 py-1.5 shadow-[0_10px_26px_rgba(0,0,0,0.62)]"
              style={{
                backgroundColor: 'rgba(32, 23, 17, 0.92)',
                border: '1.5px solid #D8C487',
              }}
            >
              <NotificationAvatar username={item.username} avatarUrl={item.avatarUrl} />
              <div className="min-w-0 flex-1 pr-1 leading-tight">
                <p
                  className="truncate text-[9.5px] sm:text-[10.5px] font-extrabold uppercase tracking-[0.15em]"
                  style={{ color: '#DBC095', fontFamily: EMOJI_SAFE_FONT }}
                >
                  {signTitle || 'FESTA DAS BARATAS'}
                </p>
                <p
                  className="truncate text-[16px] sm:text-[18px] font-black text-white mt-0.5"
                  style={{ fontFamily: EMOJI_SAFE_FONT }}
                >
                  {item.username}
                </p>
                <p
                  className="truncate text-[12px] sm:text-[13.5px] font-semibold mt-0.5"
                  style={{ color: '#EADFD8', fontFamily: EMOJI_SAFE_FONT }}
                >
                  {item.actionText}
                </p>
              </div>
            </div>
          ))}

          {/* Hora do Casório Climax Banner */}
          {horaCasorioActive && (
            <div
              className="cw-notif-slide mt-0.5 flex items-center gap-2 rounded-[16px] px-4 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.68)]"
              style={{
                background:
                  'linear-gradient(90deg, rgba(161, 52, 86, 0.96) 0%, rgba(217, 119, 6, 0.98) 50%, rgba(161, 52, 86, 0.96) 100%)',
                border: '2px solid #FEF08A',
              }}
            >
              <Sparkles className="w-4 h-4 text-yellow-200 shrink-0" />
              <span
                className="text-[13px] sm:text-[14px] font-black uppercase tracking-[0.12em] text-yellow-50"
                style={{ fontFamily: EMOJI_SAFE_FONT }}
              >
                💍 HORA DO CASÓRIO! 🎆
              </span>
              <Sparkles className="w-4 h-4 text-yellow-200 shrink-0" />
            </div>
          )}

          {/* VIP Spotlight Celebration Banner */}
          {vipSpotlight && !horaCasorioActive && (
            <div
              key={vipSpotlight.id}
              className="cw-notif-slide mt-0.5 flex items-center gap-2 rounded-[14px] px-3.5 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.65)]"
              style={{
                background:
                  'linear-gradient(90deg, rgba(146, 64, 14, 0.96) 0%, rgba(217, 119, 6, 0.97) 50%, rgba(146, 64, 14, 0.96) 100%)',
                border: '1.5px solid #FEF08A',
              }}
            >
              <Sparkles className="w-3.5 h-3.5 text-yellow-200 shrink-0" />
              <span
                className="text-[11.5px] font-black uppercase tracking-wider text-yellow-50 truncate max-w-[220px]"
                style={{ fontFamily: EMOJI_SAFE_FONT }}
              >
                {vipSpotlight.tier === 'large' ? '💍 SUPER PRESENTE: ' : 'DESTAQUE VIP: '}
                {vipSpotlight.username}
              </span>
              <Crown className="w-3.5 h-3.5 text-yellow-200 shrink-0" />
            </div>
          )}

          {/* Bouquet Catcher Celebration Banner */}
          {bouquetBanner && (
            <div
              key={bouquetBanner.id}
              className="cw-notif-slide mt-0.5 flex items-center gap-1.5 rounded-[14px] px-3.5 py-1.5 shadow-[0_8px_22px_rgba(0,0,0,0.68)]"
              style={{
                background:
                  'linear-gradient(90deg, rgba(159, 18, 57, 0.96) 0%, rgba(225, 29, 72, 0.97) 50%, rgba(159, 18, 57, 0.96) 100%)',
                border: '1.5px solid #FECDD3',
              }}
            >
              <span className="text-sm" aria-hidden="true">
                💐
              </span>
              <span
                className="text-[12px] font-black tracking-wide text-rose-50"
                style={{ fontFamily: EMOJI_SAFE_FONT }}
              >
                {bouquetBanner.username} pegou o buquê!
              </span>
            </div>
          )}
        </div>

        {/* Discreet Counter "👥 N na roda" (Hidden automatically in Clean Live Mode) */}
        {!cleanLiveMode && showGuestCounter && (
          <div
            className={`absolute right-3 z-40 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-extrabold text-amber-100 shadow-[0_4px_14px_rgba(0,0,0,0.48)] ${topBarOffset}`}
            style={{
              backgroundColor: 'rgba(32, 23, 17, 0.84)',
              border: '1.5px solid rgba(216, 196, 135, 0.65)',
            }}
          >
            <Users className="w-3.5 h-3.5 text-[#D8C487]" />
            <span className="tabular-nums">{guestCount} na roda</span>
          </div>
        )}

        {/* Bottom Safe-Area Stack: Energia da Festa Meter + Pulsing CTA */}
        <div className="absolute left-3 right-3 bottom-3 z-40 flex flex-col items-center gap-2">
          {/* Barra "Energia da festa" -> triggers Hora do Casório at 100% */}
          <div
            className="w-full max-w-[268px] rounded-full px-2.5 py-1 shadow-[0_6px_16px_rgba(0,0,0,0.5)]"
            style={{
              backgroundColor: 'rgba(32, 23, 17, 0.86)',
              border: horaCasorioActive
                ? '1.5px solid #FEF08A'
                : '1.5px solid rgba(216, 196, 135, 0.55)',
            }}
          >
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-[0.08em] mb-1">
              <span style={{ color: '#DBC095' }}>
                {horaCasorioActive ? '🎆 Hora do Casório!' : '⚡ Energia da festa'}
              </span>
              <span className="tabular-nums text-white">
                {horaCasorioActive ? '100%' : `${energyPct}%`}
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-black/55 overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${horaCasorioActive ? 100 : Math.max(4, energyPct)}%`,
                  background: horaCasorioActive
                    ? 'linear-gradient(90deg, #FDE047 0%, #FB7185 50%, #FDE047 100%)'
                    : 'linear-gradient(90deg, #D97706 0%, #FBBF24 55%, #F472B6 100%)',
                }}
              />
            </div>
          </div>

          {/* Pulsing Glow CTA ("MANDE PRESENTE E ENTRE NA FESTA" + optional 2nd line) */}
          {ctaText.trim().length > 0 && (
            <div className="flex flex-col items-center max-w-[92%]">
              <div
                className="cw-cta-pulse relative overflow-hidden flex items-center justify-center gap-2 rounded-2xl px-4 py-2 text-center"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(217, 119, 6, 0.98) 0%, rgba(251, 191, 36, 1) 52%, rgba(217, 119, 6, 0.98) 100%)',
                  border: '2px solid #FEF9C3',
                }}
              >
                <span
                  aria-hidden="true"
                  className="cw-cta-shimmer pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-transparent via-white/50 to-transparent"
                />
                <Gift className="relative z-10 w-4 h-4 text-slate-950 shrink-0" />
                <p
                  className="relative z-10 text-[11px] sm:text-[12px] font-black uppercase leading-tight tracking-wide text-slate-950"
                  style={{ textShadow: '0 1px 0 rgba(255,255,255,0.42)' }}
                >
                  {ctaText}
                </p>
              </div>
              {allowCommentJoin && (
                <p className="mt-1 rounded-full bg-[#1a110d]/82 px-2.5 py-0.5 text-[10.5px] font-bold tracking-wide text-[#F6ECE4] border border-amber-200/20 shadow-[0_2px_8px_rgba(0,0,0,0.65)]">
                  ou comente para entrar na roda
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  },
);

PartyOverlayHud.displayName = 'PartyOverlayHud';
