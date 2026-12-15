import type { QualityTier } from './partyConfig';

export type CockroachSkinId =
  | 'ballerina'
  | 'ballerina_purple'
  | 'gala_dress'
  | 'leopard_dress'
  | 'fitness_crop'
  | 'cowboy'
  | 'straw_country'
  | 'suit'
  | 'tux_vest'
  | 'party_chic'
  | 'bucket_street'
  | 'fedora_jazz'
  | 'diva_curls'
  | 'braids_boho'
  | 'overalls'
  | 'disco_glam'
  | 'vip';

export type StandardCockroachSkinId = Exclude<CockroachSkinId, 'vip'>;

/** 13 roupas instanciadas na GPU (12 padrão + traje VIP real). */
export type OutfitId =
  | 'tutu_pink'
  | 'yellow_polka'
  | 'leopard_dress'
  | 'denim_jacket'
  | 'plaid_shirt'
  | 'suspenders'
  | 'purple_suit'
  | 'gala_dress'
  | 'fitness_crop'
  | 'overalls'
  | 'disco_glam'
  | 'party_chic'
  | 'vip_royal';

export type StandardOutfitId = Exclude<OutfitId, 'vip_royal'>;

/** 12 acessórios combináveis instanciados na GPU. */
export type AccessoryId =
  | 'pink_wide_hat'
  | 'cowboy_hat'
  | 'red_beret'
  | 'sunglasses'
  | 'bowtie'
  | 'hair_bow'
  | 'necklace'
  | 'heels'
  | 'sneakers'
  | 'bucket_hat'
  | 'fedora_hat'
  | 'crown_vip';

export type StandardAccessoryId = Exclude<AccessoryId, 'crown_vip'>;

export type GiftTier = 'small' | 'medium' | 'large';

export type CameraMode =
  | 'auto'
  | 'orbit'
  | 'crowd'
  | 'band'
  | 'couple'
  | 'focus'
  | 'vip_event';

export type ActiveCameraShot = Exclude<CameraMode, 'auto'>;

export type MusicMood = 'forro' | 'axe' | 'pop' | 'valsa' | 'custom';

export type ExternalBeatSourceMode = 'none' | 'tab' | 'mic';

export type PartyEventType =
  | 'confetti'
  | 'bouquet'
  | 'vip_spotlight'
  | 'vip_celebration'
  | 'hora_casorio'
  | 'large_gift_celebration';

export interface PartyEventData {
  userId?: string;
  username?: string;
  giftName?: string;
  coins?: number;
}

export interface GiftPayload {
  userId: string;
  username: string;
  avatarUrl?: string;
  giftName: string;
  coins: number;
  repeatCount?: number;
}

export interface LikePayload {
  userId?: string;
  username?: string;
  likeCount: number;
}

export interface CommentPayload {
  userId: string;
  username: string;
  avatarUrl?: string;
  text: string;
}

export interface JoinPayload {
  userId: string;
  username: string;
  avatarUrl?: string;
}

export interface SocialPayload {
  userId?: string;
  username: string;
  avatarUrl?: string;
  action: 'follow' | 'share';
}

export interface GuestSpeechBubble {
  id: string;
  text: string;
  createdAt: number;
  expiresAt: number;
}

export interface QueuedSpeechItem {
  userId: string;
  username: string;
  avatarUrl?: string;
  text: string;
  enqueuedAt: number;
}

export type DanceStyle = 0 | 1 | 2 | 3;

export interface PartyGuest {
  userId: string;
  username: string;
  avatarUrl?: string;
  avatarColor: string;
  skin: CockroachSkinId;
  outfitId: OutfitId;
  accessoryId: AccessoryId;
  toneVariant: number;
  danceStyle: DanceStyle;
  isVip: boolean;
  vipRank: number;
  isTopGifter: boolean;
  hasBouquetUntil: number;
  ringIndex: number;
  slotIndex: number;
  worldX: number;
  worldZ: number;
  facingAngle: number;
  phaseOffset: number;
  scale: number;
  joinedAt: number;
  lastInteractionAt: number;
  jumpTriggerAt: number;
  beamTriggerAt: number;
  outfitChangeAt: number;
  totalCoins: number;
  shouldWalkIn?: boolean;
  speechBubble: GuestSpeechBubble | null;
}

export interface TableGossipBubble {
  id: string;
  guestIndex: number;
  username: string;
  avatarColor: string;
  text: string;
  screenX: number;
  screenY: number;
  scaleFactor: number;
  opacity: number;
  tailOffsetPx: number;
}

export interface PartyNotification {
  id: string;
  userId: string;
  username: string;
  avatarUrl?: string;
  avatarColor: string;
  actionText: string;
  giftName?: string;
  isVip: boolean;
  createdAt: number;
  expiresAt: number;
}

export interface VipSpotlightState {
  id: string;
  userId: string;
  username: string;
  avatarUrl?: string;
  avatarColor: string;
  giftName: string;
  coins: number;
  tier?: GiftTier;
  startedAt: number;
  expiresAt: number;
}

export interface BouquetBannerState {
  id: string;
  username: string;
  expiresAt: number;
}

export interface PartySettings {
  signTitle: string;
  ctaText: string;
  vipThreshold: number;
  maxGuests: number;
  allowCommentJoin: boolean;
  showGuestCounter: boolean;
  autoDemo: boolean;
  cameraMode: CameraMode;
  musicMood: MusicMood;
  baladaMode: boolean;
  cleanLiveMode: boolean;
  musicEnabled: boolean;
  musicVolume: number;
  sfxVolume: number;
  beatSensitivity: number;
}

export interface PartyFxCue {
  id: string;
  kind:
    | 'join'
    | 'outfit'
    | 'vip'
    | 'confetti'
    | 'bouquet'
    | 'fireworks'
    | 'poof'
    | 'petals'
    | 'hearts'
    | 'cake_cut'
    | 'hora_casorio'
    | 'milestone';
  worldX: number;
  worldZ: number;
  targetUserId?: string;
  targetX?: number;
  targetZ?: number;
  milestoneCount?: number;
  createdAt: number;
}

export interface PartyState {
  guests: PartyGuest[];
  notifications: PartyNotification[];
  notificationQueue: PartyNotification[];
  speechQueue: QueuedSpeechItem[];
  vipSpotlight: VipSpotlightState | null;
  bouquetBanner: BouquetBannerState | null;
  topGifterUserId: string | null;
  partyEnergy: number;
  horaCasorioUntil: number;
  coupleKissUntil: number;
  lastMilestoneReached: number;
  recentCommentHashes: Record<string, number>;
  fxQueue: PartyFxCue[];
  totalGiftsReceived: number;
  totalCommentsReceived: number;
  totalLikesReceived: number;
}

export interface ProjectedGuestOverlay {
  userId: string;
  username: string;
  avatarUrl?: string;
  avatarColor: string;
  isVip: boolean;
  vipRank: number;
  isTopGifter: boolean;
  hasBouquet: boolean;
  screenX: number;
  screenY: number;
  distance: number;
  scaleFactor: number;
  opacity: number;
  tailOffsetPx: number;
  showNametag: boolean;
  speechBubble: GuestSpeechBubble | null;
}

export interface ProjectedDotMarker {
  screenX: number;
  screenY: number;
  color: string;
  isVip: boolean;
  radius: number;
}

export interface PerformanceTelemetry {
  fps: number;
  qualityTier: QualityTier;
  visibleGuests: number;
  totalGuests: number;
  drawCalls: number;
  pixelRatio: number;
}

export interface PartyGameBridgeApi {
  onGift: (payload: GiftPayload) => void;
  onComment: (payload: CommentPayload) => void;
  onJoin: (payload: JoinPayload) => void;
  onLike?: (payload: LikePayload) => void;
  triggerPartyEvent: (event: PartyEventType, data?: PartyEventData) => void;
  getStateSummary?: () => {
    guestCount: number;
    cameraMode: CameraMode;
    signTitle: string;
    activeShot: ActiveCameraShot;
    topGifterUserId: string | null;
    baladaMode: boolean;
    partyEnergy: number;
    horaCasorioActive: boolean;
  };
}

export type FestaBaratasEventName = 'buque' | 'balada' | 'confete' | 'casorio';

export interface FestaBaratasGlobalApi {
  entrar: (nome: string, avatarUrl?: string) => void;
  comentar: (nome: string, texto: string) => void;
  presente: (nome: string, moedas: number, nomePresente?: string, quantidade?: number) => void;
  trocarRoupa: (nome: string) => void;
  curtidas?: (quantidade: number) => void;
  dispararEvento: (evento: FestaBaratasEventName) => void;
}
