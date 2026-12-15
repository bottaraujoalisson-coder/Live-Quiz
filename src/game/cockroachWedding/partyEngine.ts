import { PARTY_CONFIG, buildConcentricRings } from './partyConfig';
import type {
  AccessoryId,
  CockroachSkinId,
  CommentPayload,
  DanceStyle,
  GiftPayload,
  GiftTier,
  JoinPayload,
  LikePayload,
  OutfitId,
  PartyEventData,
  PartyEventType,
  PartyFxCue,
  PartyGuest,
  PartyNotification,
  PartySettings,
  PartyState,
  QueuedSpeechItem,
  SocialPayload,
  StandardAccessoryId,
  StandardCockroachSkinId,
  StandardOutfitId,
} from './types';

export const STANDARD_SKINS: readonly StandardCockroachSkinId[] = [
  'ballerina',
  'ballerina_purple',
  'gala_dress',
  'leopard_dress',
  'fitness_crop',
  'cowboy',
  'straw_country',
  'suit',
  'tux_vest',
  'party_chic',
  'bucket_street',
  'fedora_jazz',
  'diva_curls',
  'braids_boho',
  'overalls',
  'disco_glam',
] as const;

export const STANDARD_OUTFITS: readonly StandardOutfitId[] = [
  'tutu_pink',
  'yellow_polka',
  'leopard_dress',
  'denim_jacket',
  'plaid_shirt',
  'suspenders',
  'purple_suit',
  'gala_dress',
  'fitness_crop',
  'overalls',
  'disco_glam',
  'party_chic',
] as const;

export const STANDARD_ACCESSORIES: readonly StandardAccessoryId[] = [
  'pink_wide_hat',
  'cowboy_hat',
  'red_beret',
  'sunglasses',
  'bowtie',
  'hair_bow',
  'necklace',
  'heels',
  'sneakers',
  'bucket_hat',
  'fedora_hat',
] as const;

export const ALL_ACCESSORIES: readonly AccessoryId[] = [
  ...STANDARD_ACCESSORIES,
  'crown_vip',
] as const;

export const SKIN_LABELS_PT: Record<CockroachSkinId, string> = {
  ballerina: 'Bailarina Rosa',
  ballerina_purple: 'Bailarina Roxa',
  gala_dress: 'Vestido de Gala',
  leopard_dress: 'Vestido de Oncinha',
  fitness_crop: 'Look Fitness Cropped',
  cowboy: 'Cowboy Xadrez',
  straw_country: 'Chapéu de Palha',
  suit: 'Terno Social',
  tux_vest: 'Terno com Colete',
  party_chic: 'Festa Chique',
  bucket_street: 'Chapéu Bucket',
  fedora_jazz: 'Fedora Vintage',
  diva_curls: 'Diva dos Cachos',
  braids_boho: 'Tranças & Colar',
  overalls: 'Macacão Colorido',
  disco_glam: 'Look Balada Glam',
  vip: 'VIP Coroa Dourada',
};

export const AVATAR_PALETTE = [
  '#F59E0B',
  '#EC4899',
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#EF4444',
  '#14B8A6',
  '#F97316',
  '#EAB308',
  '#06B6D4',
  '#D946EF',
  '#84CC16',
] as const;

export const DEFAULT_PARTY_SETTINGS: PartySettings = {
  signTitle: 'FESTA DAS BARATAS',
  ctaText: 'MANDE PRESENTE E ENTRE NA FESTA',
  vipThreshold: 50,
  maxGuests: PARTY_CONFIG.DEFAULT_MAX_GUESTS,
  allowCommentJoin: true,
  showGuestCounter: true,
  autoDemo: false,
  cameraMode: 'auto',
  musicMood: 'forro',
  baladaMode: false,
  cleanLiveMode: false,
  musicEnabled: true,
  musicVolume: 0.58,
  sfxVolume: 0.72,
  beatSensitivity: 1.0,
};

export const MAX_NOTIFICATIONS = PARTY_CONFIG.NOTIFICATION_MAX_VISIBLE;
export const SPEECH_BUBBLE_TTL_MS = 3200;
export const NOTIFICATION_TTL_MS = PARTY_CONFIG.NOTIFICATION_DURATION_MS;
export const VIP_SPOTLIGHT_TTL_MS = 4000;
export const BOUQUET_AURA_TTL_MS = 10000;
export const BOUQUET_BANNER_TTL_MS = 4800;

interface RingConfig {
  radius: number;
  capacity: number;
  angleOffset: number;
}

/**
 * Anéis concêntricos gerados dinamicamente:
 *   r_k = R0 + k * espaçamento
 *   capacidade = floor(2π * r_k / largura_da_barata)
 * Cobre 540+ vagas sem sobreposição (suporta 500 baratas com folga).
 */
export const DANCE_RINGS: readonly RingConfig[] = buildConcentricRings().map((ring) => ({
  radius: ring.radius,
  capacity: ring.capacity,
  angleOffset: ring.phaseOffset,
}));

export const FUNNY_WEDDING_COMMENTS: readonly string[] = [
  'a noiva pegou meu irmão 😱',
  'o noivo nem engraxou o sapato 😂',
  'vim só pelo bolo e pelos docinhos 🎂',
  'UIII VAI CASAL!! 💃🕺',
  'essa banda tá tocando demais 🎷🔥',
  'quem pegou o buquê?! 💐',
  'eu conheço essa barata de terno 👀',
  'bota o forró pra torar DJ!! 🥁',
  'casamento mais chique da rua ✨',
  'tô dançando até perder a antena 🪳',
  'guarda um bem-casado pra mim 😋',
  'olha o passinho do noivo kkkk 🤣',
  'o tio já dormiu na cadeira 😴',
  'manda mais presente pra trocar o look 👑',
  'a cantora de boá rosa arrasou 🎤💖',
  'se jogar chinelo eu saio voando 🩴💨',
  'meu vestido de oncinha tá um luxo 🐆✨',
  'felicidades pros noivos!! 💍❤️',
  'cadê o open bar de água com açúcar? 🍹',
  'a sogra tá de olho na mesa do bolo 👀🎂',
  'essa pista tá pegando fogo hoje 🔥🪩',
  'meu chapéu de palha é de grife 🤠',
  'tô no fundão só na fofoca kkkk 🤭',
  'alguém segura minha bolsa que eu vou dançar 💃',
];

export const TABLE_GOSSIP_COMMENTS: readonly string[] = [
  'tô aqui na mesa só observando 👀',
  'menina, tu viu o vestido da noiva?! 👰✨',
  'já comi 12 brigadeiros dessa mesa 🍫😂',
  'a banda hoje tá melhor que show! 🎷',
  'guarda a cadeira que eu vou pegar bolo 🎂',
  'essa barata de boá rosa canta demais 🎤💖',
  'o noivo pisou no pé da noiva kkkk 🤣',
  'vou levar uns docinhos na bolsa 🤭🍬',
  'se tocar axé eu levanto dessa cadeira! 🥁',
  'fofoca boa é na mesa do fundão ☕👀',
];

export const DEMO_GUEST_CATALOG: readonly { userId: string; username: string }[] = [
  { userId: 'demo_luana', username: 'Luana_BR ✨' },
  { userId: 'demo_pedrao', username: 'PedraoDoGrau' },
  { userId: 'demo_bia', username: 'BiaFesteira 💃' },
  { userId: 'demo_ze', username: 'ZeDaSanfona' },
  { userId: 'demo_camila', username: 'CamilaVip 👑' },
  { userId: 'demo_thiago', username: 'Thiago_Live' },
  { userId: 'demo_duda', username: 'Duda_Rosa 🌸' },
  { userId: 'demo_rafa', username: 'RafaChurras' },
  { userId: 'demo_ju', username: 'JuBailarina' },
  { userId: 'demo_marcos', username: 'MarcosCowboy 🤠' },
  { userId: 'demo_leticia', username: 'LeticiaGlam' },
  { userId: 'demo_gabriel', username: 'GabrielBeat' },
  { userId: 'demo_sofia', username: 'Sofia_99' },
  { userId: 'demo_vini', username: 'ViniDoBolo 🎂' },
  { userId: 'demo_amanda', username: 'AmandaShow' },
  { userId: 'demo_leo', username: 'LeoPiseiro' },
  { userId: 'demo_carol', username: 'CarolEstrela ⭐' },
  { userId: 'demo_bruno', username: 'Bruno_SP' },
  { userId: 'demo_naty', username: 'NatyOficial' },
  { userId: 'demo_kaue', username: 'KaueRei' },
  { userId: 'demo_mila', username: 'MilaChique' },
  { userId: 'demo_diego', username: 'DiegoFesta' },
  { userId: 'demo_lari', username: 'LariOncinha 🐆' },
  { userId: 'demo_gui', username: 'GuiDoForro' },
  { userId: 'demo_mari', username: 'MariDiva' },
  { userId: 'demo_lucas', username: 'Lucas_RJ' },
  { userId: 'demo_isa', username: 'Isa_Fit' },
  { userId: 'demo_matheus', username: 'MatheusDJ 🎧' },
  { userId: 'demo_gabi', username: 'GabiCachos' },
  { userId: 'demo_joao', username: 'JoaoSertao' },
  { userId: 'demo_yasmin', username: 'YasminGlow' },
  { userId: 'demo_felipe', username: 'Felipe_MG' },
  { userId: 'demo_bianca', username: 'BiancaTutu' },
  { userId: 'demo_caio', username: 'CaioBalada' },
  { userId: 'demo_thais', username: 'Thais_BA' },
  { userId: 'demo_igao', username: 'IgaoResenha' },
  { userId: 'demo_raquel', username: 'RaquelLuxo' },
  { userId: 'demo_renan', username: 'RenanGroove' },
  { userId: 'demo_paty', username: 'PatyGala' },
  { userId: 'demo_junior', username: 'JuniorSanfona' },
  { userId: 'demo_clara', username: 'Clara_CE' },
  { userId: 'demo_davi', username: 'DaviPassinho' },
  { userId: 'demo_helena', username: 'HelenaChic' },
  { userId: 'demo_gustavo', username: 'GuVaneira' },
  { userId: 'demo_livia', username: 'LiviaTrancas' },
  { userId: 'demo_murilo', username: 'Murilo_PR' },
  { userId: 'demo_lorena', username: 'LorenaVip' },
  { userId: 'demo_arthur', username: 'ArthurAxe' },
  { userId: 'demo_vitoria', username: 'VitoriaPop' },
  { userId: 'demo_enzo', username: 'EnzoBucket' },
  { userId: 'demo_fernanda', username: 'NandaBolo' },
  { userId: 'demo_rodrigo', username: 'Rodrigo_RS' },
  { userId: 'demo_alice', username: 'AliceBrilho' },
  { userId: 'demo_samuel', username: 'SamukaLive' },
  { userId: 'demo_manuela', username: 'Manu_PE' },
  { userId: 'demo_henrique', username: 'RickFedora' },
  { userId: 'demo_nicole', username: 'NicoleStar' },
  { userId: 'demo_otavio', username: 'OtavioSamba' },
  { userId: 'demo_rebeca', username: 'RebecaFlor' },
  { userId: 'demo_danilo', username: 'Danilo_GO' },
  { userId: 'demo_debora', username: 'DebyFesta' },
  { userId: 'demo_pablo', username: 'PabloPiseiro' },
  { userId: 'demo_juliana', username: 'Juju_SC' },
  { userId: 'demo_andre', username: 'AndreVibe' },
  { userId: 'demo_rayssa', username: 'RayssaNeon' },
  { userId: 'demo_leandro', username: 'Leandro_DF' },
  { userId: 'demo_bruna', username: 'BruninhaRJ' },
  { userId: 'demo_wagner', username: 'WagnerShow' },
  { userId: 'demo_sabrina', username: 'SabrinaGlam' },
  { userId: 'demo_tiago', username: 'TiagoDoPagode' },
  { userId: 'demo_keila', username: 'Keila_AM' },
  { userId: 'demo_elton', username: 'EltonCowboy' },
  { userId: 'demo_mayara', username: 'MayaraTop' },
  { userId: 'demo_wesley', username: 'WesleyBatuque' },
  { userId: 'demo_taina', username: 'Taina_PA' },
  { userId: 'demo_fabio', username: 'FabioTerno' },
  { userId: 'demo_karen', username: 'KarenDanca' },
  { userId: 'demo_alan', username: 'Alan_ES' },
  { userId: 'demo_priscila', username: 'PriBuque' },
  { userId: 'demo_natan', username: 'Natan_RN' },
];

const PROCEDURAL_FIRST_NAMES = [
  'Ana', 'Beto', 'Cami', 'Dudu', 'Eva', 'Fefe', 'Guga', 'Hana',
  'Igor', 'Jaja', 'Kaka', 'Lulu', 'Malu', 'Nino', 'Otto', 'Pepe',
  'Riri', 'Sasa', 'Tete', 'Vava', 'Yuri', 'Zaza', 'Tati', 'Rafa',
  'Maju', 'Kiko', 'Babi', 'Dede', 'Lipe', 'Gigi', 'Tutu', 'Nana',
] as const;

const PROCEDURAL_SUFFIXES = [
  '_Live', 'Festa', 'Show', 'Dança', '_BR', 'Vip', 'Forró', 'Piseiro',
  'Glam', 'Pop', 'Top', '_SP', '_RJ', '_BA', '_MG', 'Estrela',
  '💃', '🔥', '✨', '🎉', '🪩', '👑',
] as const;

export function getDemoGuestIdentity(index: number): { userId: string; username: string } {
  if (index < DEMO_GUEST_CATALOG.length) {
    return DEMO_GUEST_CATALOG[index];
  }
  const offset = index - DEMO_GUEST_CATALOG.length;
  const first = PROCEDURAL_FIRST_NAMES[offset % PROCEDURAL_FIRST_NAMES.length];
  const suffix =
    PROCEDURAL_SUFFIXES[Math.floor(offset / PROCEDURAL_FIRST_NAMES.length) % PROCEDURAL_SUFFIXES.length];
  const serial = Math.floor(offset / (PROCEDURAL_FIRST_NAMES.length * PROCEDURAL_SUFFIXES.length));
  const needsSpace = suffix.charCodeAt(0) > 127;
  const username = `${first}${needsSpace ? ' ' : ''}${suffix}${serial > 0 ? serial + 1 : ''}`;
  return {
    userId: `demo_crowd_${index + 1}`,
    username,
  };
}

export const DEMO_STANDARD_GIFTS = [
  { giftName: 'Rosa', coins: 1, repeatCount: 1 },
  { giftName: 'TikTok', coins: 1, repeatCount: 3 },
  { giftName: 'Café da Festa', coins: 5, repeatCount: 1 },
  { giftName: 'Confete', coins: 10, repeatCount: 2 },
  { giftName: 'Microfone', coins: 25, repeatCount: 1 },
  { giftName: 'Fogos de Festa', coins: 45, repeatCount: 1 },
] as const;

export const DEMO_MEDIUM_GIFTS = [
  { giftName: 'Buquê de Flores', coins: 25, repeatCount: 1 },
  { giftName: 'Fogos de Festa', coins: 45, repeatCount: 1 },
  { giftName: 'Champagne Dourado', coins: 65, repeatCount: 1 },
  { giftName: 'Coroa Dourada', coins: 99, repeatCount: 1 },
] as const;

export const DEMO_LARGE_GIFTS = [
  { giftName: 'Aliança Real', coins: 150, repeatCount: 1 },
  { giftName: 'Buquê de Diamante', coins: 199, repeatCount: 1 },
  { giftName: 'Bolo Real dos Noivos', coins: 299, repeatCount: 1 },
  { giftName: 'Carroça Real', coins: 500, repeatCount: 1 },
] as const;

export const DEMO_VIP_GIFTS = [
  { giftName: 'Coroa Dourada', coins: 99, repeatCount: 1 },
  { giftName: 'Buquê de Diamante', coins: 199, repeatCount: 1 },
  { giftName: 'Anel de Casamento', coins: 299, repeatCount: 1 },
  { giftName: 'Carroça Real', coins: 500, repeatCount: 1 },
] as const;

// Lista enxuta de bloqueio de palavrões/ofensas graves PT-BR para proteção em live
const PROFANITY_REGEX =
  /\b(porra|caralho|krl|buceta|boceta|piroca|pau\s+no\s+cu|tomar\s+no\s+cu|tnc|vtnc|fdp|filho\s+da\s+puta|puta\s+que|arrombado|arrombada|cuzao|cuz[aã]o|desgracado|desgra[cç]ado|viado\s+de\s+merda|macaco\s+lixo|vai\s+se\s+fuder|vai\s+se\s+foder|foda-se|fodase|xoxota|chupa\s+meu)\b/i;

const URL_LINK_REGEX =
  /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|com\.br|net|org|gg|io|me|ly|tv|xyz|br|app|site)\b|t\.me\/|wa\.me\/|discord\.gg)/i;

const REPEAT_SPAM_REGEX = /(.)\1{7,}/u;

let nextUniqueIdCounter = 1;
function makeId(prefix: string, nowMs: number): string {
  nextUniqueIdCounter += 1;
  return `${prefix}_${nowMs}_${nextUniqueIdCounter}`;
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function pickAvatarColor(userId: string): string {
  return AVATAR_PALETTE[hashString(userId) % AVATAR_PALETTE.length];
}

export function sanitizeUsername(username: string): string {
  const clean = (username || '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Convidado';
  // Preserva emojis corretamente usando Array.from (code points)
  const chars = Array.from(clean);
  return chars.slice(0, 24).join('');
}

/**
 * Filtra spam, links/URLs e palavrões; trunca em 80 caracteres (com reticências).
 * Retorna string vazia se o comentário deve ser ignorado.
 */
export function sanitizeCommentText(text: string): string {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (URL_LINK_REGEX.test(clean)) return '';
  if (REPEAT_SPAM_REGEX.test(clean)) return '';

  const normalizedForProfanity = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[@4]/g, 'a')
    .replace(/[3]/g, 'e')
    .replace(/[1!]/g, 'i')
    .replace(/[0]/g, 'o');
  if (PROFANITY_REGEX.test(normalizedForProfanity)) return '';

  const chars = Array.from(clean);
  if (chars.length > PARTY_CONFIG.SPEECH_MAX_CHARS) {
    return `${chars.slice(0, PARTY_CONFIG.SPEECH_MAX_CHARS - 1).join('').trimEnd()}…`;
  }
  return clean;
}

export function computeSpeechDurationMs(text: string): number {
  const len = Array.from(text).length;
  const proportional = PARTY_CONFIG.SPEECH_MIN_DURATION_MS + len * 26;
  return Math.min(PARTY_CONFIG.SPEECH_MAX_DURATION_MS, Math.max(PARTY_CONFIG.SPEECH_MIN_DURATION_MS, proportional));
}

export function classifyGiftTier(coins: number): GiftTier {
  if (coins >= PARTY_CONFIG.GIFT_TIER_LARGE_COINS) return 'large';
  if (coins >= PARTY_CONFIG.GIFT_TIER_MEDIUM_COINS) return 'medium';
  return 'small';
}

export function createInitialPartyState(): PartyState {
  return {
    guests: [],
    notifications: [],
    notificationQueue: [],
    speechQueue: [],
    vipSpotlight: null,
    bouquetBanner: null,
    topGifterUserId: null,
    partyEnergy: 0,
    horaCasorioUntil: 0,
    coupleKissUntil: 0,
    lastMilestoneReached: 0,
    recentCommentHashes: {},
    fxQueue: [],
    totalGiftsReceived: 0,
    totalCommentsReceived: 0,
    totalLikesReceived: 0,
  };
}

function recomputeRanksAndTopGifter(
  guests: readonly PartyGuest[],
  currentTopId: string | null,
): { guests: PartyGuest[]; topGifterUserId: string | null } {
  let bestGuest: PartyGuest | null = null;
  for (const g of guests) {
    if (g.totalCoins <= 0) continue;
    if (!bestGuest) {
      bestGuest = g;
    } else if (g.totalCoins > bestGuest.totalCoins) {
      bestGuest = g;
    } else if (
      g.totalCoins === bestGuest.totalCoins &&
      currentTopId &&
      g.userId === currentTopId
    ) {
      bestGuest = g;
    }
  }
  const topId = bestGuest ? bestGuest.userId : null;

  // Ordena VIPs por totalCoins desc para atribuir vipRank #1, #2, #3...
  const vipOrder = guests
    .filter((g) => g.isVip)
    .sort((a, b) => b.totalCoins - a.totalCoins || a.joinedAt - b.joinedAt);
  const vipRankMap = new Map<string, number>();
  for (let i = 0; i < vipOrder.length; i += 1) {
    vipRankMap.set(vipOrder[i].userId, i + 1);
  }

  let changed = false;
  const nextGuests = guests.map((g) => {
    const nextIsTop = g.userId === topId;
    const nextVipRank = g.isVip ? (vipRankMap.get(g.userId) ?? 1) : 0;
    if (g.isTopGifter === nextIsTop && g.vipRank === nextVipRank) return g;
    changed = true;
    return {
      ...g,
      isTopGifter: nextIsTop,
      vipRank: nextVipRank,
    };
  });

  return { guests: changed ? nextGuests : (guests as PartyGuest[]), topGifterUserId: topId };
}

export function pickRandomStandardSkin(
  exclude?: CockroachSkinId,
  rng: () => number = Math.random,
): StandardCockroachSkinId {
  const candidates = exclude
    ? STANDARD_SKINS.filter((skin) => skin !== exclude)
    : [...STANDARD_SKINS];
  const idx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[idx] ?? 'ballerina';
}

export function pickRandomOutfit(
  exclude?: OutfitId,
  rng: () => number = Math.random,
): StandardOutfitId {
  const candidates = exclude
    ? STANDARD_OUTFITS.filter((o) => o !== exclude)
    : [...STANDARD_OUTFITS];
  const idx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[idx] ?? 'tutu_pink';
}

export function pickRandomAccessory(
  exclude?: AccessoryId,
  rng: () => number = Math.random,
): StandardAccessoryId {
  const candidates = exclude
    ? STANDARD_ACCESSORIES.filter((a) => a !== exclude)
    : [...STANDARD_ACCESSORIES];
  const idx = Math.floor(rng() * candidates.length) % candidates.length;
  return candidates[idx] ?? 'pink_wide_hat';
}

export function mapSkinToDefaultOutfit(skin: CockroachSkinId, rng: () => number = Math.random): OutfitId {
  switch (skin) {
    case 'vip':
      return 'vip_royal';
    case 'ballerina':
    case 'ballerina_purple':
      return 'tutu_pink';
    case 'leopard_dress':
      return 'leopard_dress';
    case 'cowboy':
    case 'straw_country':
      return 'plaid_shirt';
    case 'suit':
    case 'tux_vest':
      return 'purple_suit';
    case 'gala_dress':
      return 'gala_dress';
    case 'fitness_crop':
      return 'fitness_crop';
    case 'overalls':
      return 'overalls';
    case 'disco_glam':
      return 'disco_glam';
    case 'party_chic':
      return 'party_chic';
    case 'bucket_street':
      return 'denim_jacket';
    case 'fedora_jazz':
      return 'suspenders';
    case 'diva_curls':
    case 'braids_boho':
      return 'yellow_polka';
    default:
      return pickRandomOutfit(undefined, rng);
  }
}

export function pickRandomDanceStyle(rng: () => number = Math.random): DanceStyle {
  const idx = Math.floor(rng() * 4) % 4;
  return idx as DanceStyle;
}

export interface RingSlotPlacement {
  ringIndex: number;
  slotIndex: number;
  worldX: number;
  worldZ: number;
  facingAngle: number;
}

export function computeSlotWorldPosition(ringIndex: number, slotIndex: number): RingSlotPlacement {
  const clampedRing = Math.max(0, Math.min(DANCE_RINGS.length - 1, ringIndex));
  const ring = DANCE_RINGS[clampedRing];
  const angle = ring.angleOffset + (slotIndex / ring.capacity) * Math.PI * 2;
  const r = ring.radius;
  const worldX = Math.sin(angle) * r;
  const worldZ = Math.cos(angle) * r;
  const facingAngle = Math.atan2(-worldX, -worldZ);
  return {
    ringIndex: clampedRing,
    slotIndex,
    worldX,
    worldZ,
    facingAngle,
  };
}

/**
 * Aloca a melhor vaga livre na roda concêntrica.
 * VIPs e maiores presenteadores ocupam o anel 0 (frente da roda).
 * Demais convidados preenchem de dentro para fora (anel 1, 2, ..., N, depois anel 0 se sobrar).
 */
export function allocateDanceSlot(
  existingGuests: readonly PartyGuest[],
  isVip: boolean,
  excludeUserId?: string,
): RingSlotPlacement {
  const occupied = new Set<string>();
  for (const guest of existingGuests) {
    if (excludeUserId && guest.userId === excludeUserId) continue;
    occupied.add(`${guest.ringIndex}:${guest.slotIndex}`);
  }

  const ringIndices: number[] = [];
  if (isVip) {
    for (let i = 0; i < DANCE_RINGS.length; i += 1) ringIndices.push(i);
  } else {
    for (let i = 1; i < DANCE_RINGS.length; i += 1) ringIndices.push(i);
    ringIndices.push(0);
  }

  for (const ringIndex of ringIndices) {
    const ring = DANCE_RINGS[ringIndex];
    // Passo coprimo espalha a chegada ao redor do círculo de forma equilibrada
    let coprimeStep = 3;
    if (ring.capacity % 3 === 0) coprimeStep = 5;
    if (ring.capacity % coprimeStep === 0) coprimeStep = 7;
    if (ring.capacity % coprimeStep === 0) coprimeStep = 1;

    for (let i = 0; i < ring.capacity; i += 1) {
      const slotIndex = (i * coprimeStep) % ring.capacity;
      if (!occupied.has(`${ringIndex}:${slotIndex}`)) {
        return computeSlotWorldPosition(ringIndex, slotIndex);
      }
    }
  }

  const overflowIdx = existingGuests.length;
  const lastRadius = DANCE_RINGS[DANCE_RINGS.length - 1]?.radius ?? 14.2;
  const r = lastRadius + PARTY_CONFIG.RING_SPACING;
  const angle = (overflowIdx * 2.39996) % (Math.PI * 2);
  const worldX = Math.sin(angle) * r;
  const worldZ = Math.cos(angle) * r;
  return {
    ringIndex: DANCE_RINGS.length - 1,
    slotIndex: overflowIdx,
    worldX,
    worldZ,
    facingAngle: Math.atan2(-worldX, -worldZ),
  };
}

/**
 * Reorganiza suavemente a roda quando abre uma vaga interna (puxa o convidado mais externo
 * para preencher o buraco sem mexer nos VIPs da frente).
 */
export function compactDanceRings(guests: PartyGuest[], freedSlot?: { ringIndex: number; slotIndex: number }): PartyGuest[] {
  if (!freedSlot || guests.length === 0) return guests;
  // Busca o convidado não-VIP no anel mais externo que esteja além da vaga liberada
  let outerIdx = -1;
  let maxRing = freedSlot.ringIndex;
  for (let i = 0; i < guests.length; i += 1) {
    const g = guests[i];
    if (g.isVip && freedSlot.ringIndex > 0) continue;
    if (g.ringIndex > maxRing) {
      maxRing = g.ringIndex;
      outerIdx = i;
    }
  }
  if (outerIdx === -1) return guests;

  const placement = computeSlotWorldPosition(freedSlot.ringIndex, freedSlot.slotIndex);
  return guests.map((g, idx) =>
    idx === outerIdx
      ? {
          ...g,
          ringIndex: placement.ringIndex,
          slotIndex: placement.slotIndex,
          worldX: placement.worldX,
          worldZ: placement.worldZ,
          facingAngle: placement.facingAngle,
        }
      : g,
  );
}

function evictGuestIfFull(
  guests: PartyGuest[],
  maxGuests: number,
): { guests: PartyGuest[]; freedSlot?: { ringIndex: number; slotIndex: number } } {
  const limit = Math.max(5, Math.min(PARTY_CONFIG.MAX_GUESTS_HARD_CAP, Math.round(maxGuests)));
  if (guests.length < limit) return { guests };

  let evictIndex = -1;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = 0; i < guests.length; i += 1) {
    const g = guests[i];
    const vipBias = g.isVip ? 1e15 : 0;
    const bubbleBias = g.speechBubble ? 1e12 : 0;
    const score = vipBias + bubbleBias + g.lastInteractionAt;
    if (score < bestScore) {
      bestScore = score;
      evictIndex = i;
    }
  }

  if (evictIndex === -1) return { guests };
  const removed = guests[evictIndex];
  const remaining = [...guests.slice(0, evictIndex), ...guests.slice(evictIndex + 1)];
  return {
    guests: remaining,
    freedSlot: { ringIndex: removed.ringIndex, slotIndex: removed.slotIndex },
  };
}

/**
 * Empilha aviso no topo (máx. 3 visíveis, mais novo em cima).
 * Em rajadas muito rápidas (< 450ms com 3 cards já visíveis), enfileira para não perder eventos.
 */
function enqueueOrPushNotification(
  notifications: readonly PartyNotification[],
  queue: readonly PartyNotification[],
  item: PartyNotification,
  nowMs: number,
): { notifications: PartyNotification[]; notificationQueue: PartyNotification[] } {
  const isRapidBurst =
    notifications.length >= MAX_NOTIFICATIONS &&
    nowMs - notifications[0].createdAt < 450;

  if (isRapidBurst) {
    return {
      notifications: [...notifications],
      notificationQueue: [...queue.slice(-(PARTY_CONFIG.NOTIFICATION_QUEUE_LIMIT - 1)), item],
    };
  }

  const nextVisible = [item, ...notifications].slice(0, MAX_NOTIFICATIONS);
  return {
    notifications: nextVisible,
    notificationQueue: [...queue],
  };
}

function appendFx(existing: readonly PartyFxCue[], cue: PartyFxCue): PartyFxCue[] {
  return [...existing.slice(-36), cue];
}

function checkCrowdMilestone(
  guestCount: number,
  lastMilestoneReached: number,
  fxQueue: readonly PartyFxCue[],
  nowMs: number,
): { lastMilestoneReached: number; fxQueue: PartyFxCue[] } {
  let nextMilestone = lastMilestoneReached;
  let nextFx = [...fxQueue];
  for (const milestone of PARTY_CONFIG.CROWD_MILESTONES) {
    if (guestCount >= milestone && milestone > nextMilestone) {
      nextMilestone = milestone;
      nextFx = appendFx(nextFx, {
        id: makeId('ms', nowMs),
        kind: 'milestone',
        worldX: 0,
        worldZ: 0,
        milestoneCount: milestone,
        createdAt: nowMs,
      });
    }
  }
  return { lastMilestoneReached: nextMilestone, fxQueue: nextFx };
}

function applyEnergyDelta(
  currentEnergy: number,
  currentHoraUntil: number,
  delta: number,
  fxQueue: readonly PartyFxCue[],
  notifications: readonly PartyNotification[],
  notificationQueue: readonly PartyNotification[],
  nowMs: number,
): {
  partyEnergy: number;
  horaCasorioUntil: number;
  fxQueue: PartyFxCue[];
  notifications: PartyNotification[];
  notificationQueue: PartyNotification[];
} {
  if (delta <= 0) {
    return {
      partyEnergy: currentEnergy,
      horaCasorioUntil: currentHoraUntil,
      fxQueue: [...fxQueue],
      notifications: [...notifications],
      notificationQueue: [...notificationQueue],
    };
  }

  // Durante a Hora do Casório a barra fica pulsando cheia sem retriggerar
  if (currentHoraUntil > nowMs) {
    return {
      partyEnergy: PARTY_CONFIG.PARTY_ENERGY_MAX,
      horaCasorioUntil: currentHoraUntil,
      fxQueue: [...fxQueue],
      notifications: [...notifications],
      notificationQueue: [...notificationQueue],
    };
  }

  const nextEnergy = currentEnergy + delta;
  if (nextEnergy < PARTY_CONFIG.PARTY_ENERGY_MAX) {
    return {
      partyEnergy: Number(nextEnergy.toFixed(2)),
      horaCasorioUntil: currentHoraUntil,
      fxQueue: [...fxQueue],
      notifications: [...notifications],
      notificationQueue: [...notificationQueue],
    };
  }

  // 100% atingido -> HORA DO CASÓRIO (10s de show especial!)
  let nextFx = appendFx(fxQueue, {
    id: makeId('hc', nowMs),
    kind: 'hora_casorio',
    worldX: 0,
    worldZ: 0,
    createdAt: nowMs,
  });
  nextFx = appendFx(nextFx, {
    id: makeId('hc_fw', nowMs),
    kind: 'fireworks',
    worldX: 0,
    worldZ: 0,
    createdAt: nowMs,
  });
  nextFx = appendFx(nextFx, {
    id: makeId('hc_pt', nowMs),
    kind: 'petals',
    worldX: 0,
    worldZ: 0,
    createdAt: nowMs,
  });

  const bannerNotif: PartyNotification = {
    id: makeId('notif_hc', nowMs),
    userId: 'hora_casorio',
    username: 'HORA DO CASÓRIO!',
    avatarColor: '#F59E0B',
    actionText: 'Energia 100%! Show de luzes 💍🎆',
    isVip: true,
    createdAt: nowMs,
    expiresAt: nowMs + NOTIFICATION_TTL_MS,
  };
  const notifResult = enqueueOrPushNotification(notifications, notificationQueue, bannerNotif, nowMs);

  return {
    partyEnergy: 0,
    horaCasorioUntil: nowMs + PARTY_CONFIG.HORA_CASORIO_DURATION_MS,
    fxQueue: nextFx,
    notifications: notifResult.notifications,
    notificationQueue: notifResult.notificationQueue,
  };
}

export function applyJoinToParty(
  state: PartyState,
  payload: JoinPayload,
  settings: PartySettings,
  nowMs: number,
  rng: () => number = Math.random,
): PartyState {
  const userId = (payload.userId || payload.username || '').trim();
  if (!userId) return state;

  const username = sanitizeUsername(payload.username || userId);
  const existing = state.guests.find((g) => g.userId === userId);
  if (existing) {
    const guests = state.guests.map((g) =>
      g.userId === userId
        ? {
            ...g,
            username,
            avatarUrl: payload.avatarUrl || g.avatarUrl,
            lastInteractionAt: nowMs,
            jumpTriggerAt: nowMs,
          }
        : g,
    );
    return { ...state, guests };
  }

  const evicted = evictGuestIfFull(state.guests, settings.maxGuests);
  const compacted = evicted.freedSlot
    ? compactDanceRings(evicted.guests, evicted.freedSlot)
    : evicted.guests;
  const slot = allocateDanceSlot(compacted, false);
  const skin = pickRandomStandardSkin(undefined, rng);
  const outfitId = pickRandomOutfit(undefined, rng);
  const accessoryId = pickRandomAccessory(undefined, rng);
  const avatarColor = pickAvatarColor(userId);
  const h = hashString(userId);

  const newGuest: PartyGuest = {
    userId,
    username,
    avatarUrl: payload.avatarUrl,
    avatarColor,
    skin,
    outfitId,
    accessoryId,
    toneVariant: h % 4,
    danceStyle: pickRandomDanceStyle(rng),
    isVip: false,
    vipRank: 0,
    isTopGifter: false,
    hasBouquetUntil: 0,
    ringIndex: slot.ringIndex,
    slotIndex: slot.slotIndex,
    worldX: slot.worldX,
    worldZ: slot.worldZ,
    facingAngle: slot.facingAngle,
    phaseOffset: (h % 628) / 100,
    scale: 0.93 + ((h % 15) / 100),
    joinedAt: nowMs,
    lastInteractionAt: nowMs,
    jumpTriggerAt: nowMs,
    beamTriggerAt: nowMs,
    outfitChangeAt: nowMs,
    totalCoins: 0,
    shouldWalkIn: true,
    speechBubble: null,
  };

  const notification: PartyNotification = {
    id: makeId('notif', nowMs),
    userId,
    username,
    avatarUrl: payload.avatarUrl,
    avatarColor,
    actionText: 'Entrou na roda',
    isVip: false,
    createdAt: nowMs,
    expiresAt: nowMs + NOTIFICATION_TTL_MS,
  };

  const ranked = recomputeRanksAndTopGifter([...compacted, newGuest], state.topGifterUserId);
  const notifState = enqueueOrPushNotification(
    state.notifications,
    state.notificationQueue,
    notification,
    nowMs,
  );
  const baseFx = appendFx(state.fxQueue, {
    id: makeId('fx', nowMs),
    kind: 'join',
    worldX: slot.worldX,
    worldZ: slot.worldZ,
    createdAt: nowMs,
  });
  const milestone = checkCrowdMilestone(
    ranked.guests.length,
    state.lastMilestoneReached,
    baseFx,
    nowMs,
  );

  return {
    ...state,
    guests: ranked.guests,
    topGifterUserId: ranked.topGifterUserId,
    notifications: notifState.notifications,
    notificationQueue: notifState.notificationQueue,
    lastMilestoneReached: milestone.lastMilestoneReached,
    fxQueue: milestone.fxQueue,
  };
}

export function applyGiftToParty(
  state: PartyState,
  payload: GiftPayload,
  settings: PartySettings,
  nowMs: number,
  rng: () => number = Math.random,
): PartyState {
  const userId = (payload.userId || payload.username || '').trim();
  if (!userId) return state;

  const username = sanitizeUsername(payload.username || userId);
  const coins = Math.max(1, Math.round(Number(payload.coins) || 1));
  const repeatCount = Math.max(1, Math.round(Number(payload.repeatCount) || 1));
  const giftName = (payload.giftName || 'Presente').trim().slice(0, 32);
  const isVipGift = coins >= Math.max(1, settings.vipThreshold);
  const tier = classifyGiftTier(coins);
  const avatarColor = pickAvatarColor(userId);
  const h = hashString(userId);

  const existingIndex = state.guests.findIndex((g) => g.userId === userId);
  let nextGuests: PartyGuest[];
  let fxKind: PartyFxCue['kind'];
  let targetX = 0;
  let targetZ = 0;
  let isNewJoin = false;
  let becameVipNow = false;

  if (existingIndex === -1) {
    isNewJoin = true;
    const evicted = evictGuestIfFull(state.guests, settings.maxGuests);
    const compacted = evicted.freedSlot
      ? compactDanceRings(evicted.guests, evicted.freedSlot)
      : evicted.guests;
    const slot = allocateDanceSlot(compacted, isVipGift);
    const skin: CockroachSkinId = isVipGift ? 'vip' : pickRandomStandardSkin(undefined, rng);
    const outfitId: OutfitId = isVipGift ? 'vip_royal' : pickRandomOutfit(undefined, rng);
    const accessoryId: AccessoryId = isVipGift ? 'crown_vip' : pickRandomAccessory(undefined, rng);

    const newGuest: PartyGuest = {
      userId,
      username,
      avatarUrl: payload.avatarUrl,
      avatarColor,
      skin,
      outfitId,
      accessoryId,
      toneVariant: h % 4,
      danceStyle: pickRandomDanceStyle(rng),
      isVip: isVipGift,
      vipRank: isVipGift ? 1 : 0,
      isTopGifter: false,
      hasBouquetUntil: 0,
      ringIndex: slot.ringIndex,
      slotIndex: slot.slotIndex,
      worldX: slot.worldX,
      worldZ: slot.worldZ,
      facingAngle: slot.facingAngle,
      phaseOffset: (h % 628) / 100,
      scale: isVipGift ? 1.22 : 0.93 + ((h % 15) / 100),
      joinedAt: nowMs,
      lastInteractionAt: nowMs,
      jumpTriggerAt: nowMs,
      beamTriggerAt: nowMs,
      outfitChangeAt: nowMs,
      totalCoins: coins,
      shouldWalkIn: true,
      speechBubble: null,
    };
    nextGuests = [...compacted, newGuest];
    becameVipNow = isVipGift;
    fxKind = isVipGift ? 'vip' : 'join';
    targetX = slot.worldX;
    targetZ = slot.worldZ;
  } else {
    const current = state.guests[existingIndex];
    const becomesVip = isVipGift || current.isVip;
    becameVipNow = isVipGift;
    const nextSkin: CockroachSkinId = becomesVip
      ? 'vip'
      : pickRandomStandardSkin(current.skin, rng);
    const nextOutfit: OutfitId = isVipGift
      ? 'vip_royal'
      : pickRandomOutfit(current.outfitId, rng);
    const nextAccessory: AccessoryId = becomesVip
      ? 'crown_vip'
      : pickRandomAccessory(current.accessoryId, rng);

    let slot: RingSlotPlacement = {
      ringIndex: current.ringIndex,
      slotIndex: current.slotIndex,
      worldX: current.worldX,
      worldZ: current.worldZ,
      facingAngle: current.facingAngle,
    };

    if (isVipGift && current.ringIndex !== 0) {
      const candidateSlot = allocateDanceSlot(state.guests, true, userId);
      if (candidateSlot.ringIndex === 0) {
        slot = candidateSlot;
      }
    }

    const updatedGuest: PartyGuest = {
      ...current,
      username,
      avatarUrl: payload.avatarUrl || current.avatarUrl,
      skin: nextSkin,
      outfitId: nextOutfit,
      accessoryId: nextAccessory,
      danceStyle: pickRandomDanceStyle(rng),
      isVip: becomesVip,
      ringIndex: slot.ringIndex,
      slotIndex: slot.slotIndex,
      worldX: slot.worldX,
      worldZ: slot.worldZ,
      facingAngle: slot.facingAngle,
      scale: becomesVip ? 1.22 : current.scale,
      lastInteractionAt: nowMs,
      jumpTriggerAt: nowMs,
      beamTriggerAt: nowMs,
      outfitChangeAt: nowMs,
      totalCoins: current.totalCoins + coins,
    };

    nextGuests = state.guests.map((g, idx) => (idx === existingIndex ? updatedGuest : g));
    fxKind = isVipGift ? 'vip' : 'outfit';
    targetX = slot.worldX;
    targetZ = slot.worldZ;
  }

  const ranked = recomputeRanksAndTopGifter(nextGuests, state.topGifterUserId);
  const updatedSelf = ranked.guests.find((g) => g.userId === userId);
  const vipRank = Math.max(1, updatedSelf?.vipRank ?? 1);

  let actionText: string;
  if (becameVipNow) {
    actionText = `Virou VIP #${vipRank} 👑`;
  } else if (isNewJoin && coins < PARTY_CONFIG.GIFT_TIER_MEDIUM_COINS && repeatCount === 1) {
    actionText = 'Entrou na roda';
  } else if (coins < 5 && repeatCount === 1) {
    actionText = 'Trocou de roupa';
  } else {
    actionText = `Mandou ${giftName} ×${repeatCount} 🎁`;
  }

  const notification: PartyNotification = {
    id: makeId('notif', nowMs),
    userId,
    username,
    avatarUrl: payload.avatarUrl,
    avatarColor,
    actionText,
    giftName,
    isVip: isVipGift,
    createdAt: nowMs,
    expiresAt: nowMs + NOTIFICATION_TTL_MS,
  };

  const shouldSpotlight = isVipGift || tier === 'medium' || tier === 'large';
  const vipSpotlight = shouldSpotlight
    ? {
        id: makeId('vip', nowMs),
        userId,
        username,
        avatarUrl: payload.avatarUrl,
        avatarColor,
        giftName,
        coins,
        tier,
        startedAt: nowMs,
        expiresAt:
          nowMs +
          (tier === 'large'
            ? PARTY_CONFIG.LARGE_GIFT_CELEBRATION_MS
            : VIP_SPOTLIGHT_TTL_MS),
      }
    : state.vipSpotlight;

  let nextFx = appendFx(state.fxQueue, {
    id: makeId('fx', nowMs),
    kind: fxKind,
    worldX: targetX,
    worldZ: targetZ,
    createdAt: nowMs,
  });

  // Presentes por tier (pequeno / médio / grande)
  if (tier === 'small') {
    nextFx = appendFx(nextFx, {
      id: makeId('cf_s', nowMs),
      kind: 'confetti',
      worldX: targetX,
      worldZ: targetZ,
      createdAt: nowMs,
    });
  } else if (tier === 'medium') {
    nextFx = appendFx(nextFx, {
      id: makeId('fw_m', nowMs),
      kind: 'fireworks',
      worldX: targetX,
      worldZ: targetZ,
      targetUserId: userId,
      createdAt: nowMs,
    });
  } else {
    // Grande (>= 100 moedas): beijo do casal com corações, buquê voando, brilho no bolo e chuva de pétalas!
    nextFx = appendFx(nextFx, {
      id: makeId('fw_l', nowMs),
      kind: 'fireworks',
      worldX: targetX,
      worldZ: targetZ,
      targetUserId: userId,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('hr_l', nowMs),
      kind: 'hearts',
      worldX: 0,
      worldZ: 0,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('pt_l', nowMs),
      kind: 'petals',
      worldX: 0,
      worldZ: 0,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('ck_l', nowMs),
      kind: 'cake_cut',
      worldX: 0,
      worldZ: -7.1,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('bq_l', nowMs),
      kind: 'bouquet',
      worldX: 0,
      worldZ: 0,
      targetUserId: userId,
      targetX,
      targetZ,
      createdAt: nowMs,
    });
  }

  const notifState = enqueueOrPushNotification(
    state.notifications,
    state.notificationQueue,
    notification,
    nowMs,
  );

  const energyDelta = Math.min(35, coins * PARTY_CONFIG.ENERGY_PER_COIN);
  const energyRes = applyEnergyDelta(
    state.partyEnergy,
    state.horaCasorioUntil,
    energyDelta,
    nextFx,
    notifState.notifications,
    notifState.notificationQueue,
    nowMs,
  );

  const milestone = checkCrowdMilestone(
    ranked.guests.length,
    state.lastMilestoneReached,
    energyRes.fxQueue,
    nowMs,
  );

  return {
    ...state,
    guests: ranked.guests,
    topGifterUserId: ranked.topGifterUserId,
    notifications: energyRes.notifications,
    notificationQueue: energyRes.notificationQueue,
    vipSpotlight,
    partyEnergy: energyRes.partyEnergy,
    horaCasorioUntil: energyRes.horaCasorioUntil,
    coupleKissUntil:
      tier === 'large'
        ? Math.max(state.coupleKissUntil, nowMs + PARTY_CONFIG.LARGE_GIFT_CELEBRATION_MS)
        : state.coupleKissUntil,
    lastMilestoneReached: milestone.lastMilestoneReached,
    fxQueue: milestone.fxQueue,
    totalGiftsReceived: state.totalGiftsReceived + 1,
  };
}

export function applyLikeToParty(
  state: PartyState,
  payload: LikePayload,
  nowMs: number,
): PartyState {
  const count = Math.max(1, Math.min(500, Math.round(Number(payload.likeCount) || 1)));
  const energyDelta = Math.min(28, count * PARTY_CONFIG.ENERGY_PER_LIKE);
  const energyRes = applyEnergyDelta(
    state.partyEnergy,
    state.horaCasorioUntil,
    energyDelta,
    state.fxQueue,
    state.notifications,
    state.notificationQueue,
    nowMs,
  );
  return {
    ...state,
    partyEnergy: energyRes.partyEnergy,
    horaCasorioUntil: energyRes.horaCasorioUntil,
    fxQueue: energyRes.fxQueue,
    notifications: energyRes.notifications,
    notificationQueue: energyRes.notificationQueue,
    totalLikesReceived: state.totalLikesReceived + count,
  };
}

export function applySocialToParty(
  state: PartyState,
  payload: SocialPayload,
  settings: PartySettings,
  nowMs: number,
  rng: () => number = Math.random,
): PartyState {
  const cleanUser = sanitizeUsername(payload.username);
  const userId = (payload.userId || cleanUser).trim();
  if (!userId) return state;

  const spamKey = `social:${payload.action}:${userId}`;
  const lastAt = state.recentCommentHashes[spamKey] ?? 0;
  if (lastAt > 0 && nowMs - lastAt < 25000) {
    return state;
  }

  let workingState = state;
  const hasGuest = workingState.guests.some((g) => g.userId === userId);
  if (!hasGuest && workingState.guests.length < Math.min(PARTY_CONFIG.MAX_GUESTS_HARD_CAP, settings.maxGuests)) {
    workingState = applyJoinToParty(
      workingState,
      {
        userId,
        username: cleanUser,
        avatarUrl: payload.avatarUrl,
      },
      settings,
      nowMs,
      rng,
    );
  } else if (hasGuest) {
    workingState = {
      ...workingState,
      guests: workingState.guests.map((g) =>
        g.userId === userId
          ? { ...g, lastInteractionAt: nowMs, jumpTriggerAt: nowMs }
          : g,
      ),
    };
  }

  const nextHashes: Record<string, number> = {
    ...workingState.recentCommentHashes,
    [spamKey]: nowMs,
  };

  const guest = workingState.guests.find((g) => g.userId === userId);
  const actionText =
    payload.action === 'share' ? 'Compartilhou a live 📣' : 'Começou a seguir 💖';
  const notification: PartyNotification = {
    id: makeId('notif_soc', nowMs),
    userId,
    username: cleanUser,
    avatarUrl: payload.avatarUrl || guest?.avatarUrl,
    avatarColor: guest?.avatarColor || pickAvatarColor(userId),
    actionText,
    isVip: Boolean(guest?.isVip),
    createdAt: nowMs,
    expiresAt: nowMs + NOTIFICATION_TTL_MS,
  };

  const notifState = enqueueOrPushNotification(
    workingState.notifications,
    workingState.notificationQueue,
    notification,
    nowMs,
  );

  const energyDelta = payload.action === 'share' ? 6 : 4;
  const energyRes = applyEnergyDelta(
    workingState.partyEnergy,
    workingState.horaCasorioUntil,
    energyDelta,
    workingState.fxQueue,
    notifState.notifications,
    notifState.notificationQueue,
    nowMs,
  );

  return {
    ...workingState,
    recentCommentHashes: nextHashes,
    partyEnergy: energyRes.partyEnergy,
    horaCasorioUntil: energyRes.horaCasorioUntil,
    fxQueue: energyRes.fxQueue,
    notifications: energyRes.notifications,
    notificationQueue: energyRes.notificationQueue,
  };
}

export function clearDemoGuestsFromParty(state: PartyState): PartyState {
  const hasDemoGuest = state.guests.some((g) => g.userId.startsWith('demo_'));
  const hasDemoNotif = state.notifications.some((n) => n.userId.startsWith('demo_'));
  const hasDemoQueuedNotif = state.notificationQueue.some((n) => n.userId.startsWith('demo_'));
  const hasDemoSpeech = state.speechQueue.some((q) => q.userId.startsWith('demo_'));
  const hasDemoSpotlight = Boolean(state.vipSpotlight?.userId.startsWith('demo_'));

  if (!hasDemoGuest && !hasDemoNotif && !hasDemoQueuedNotif && !hasDemoSpeech && !hasDemoSpotlight) {
    return state;
  }

  const remainingGuests = state.guests.filter((g) => !g.userId.startsWith('demo_'));
  const ranked = recomputeRanksAndTopGifter(
    remainingGuests,
    state.topGifterUserId?.startsWith('demo_') ? null : state.topGifterUserId,
  );

  let milestoneReached = 0;
  for (const m of PARTY_CONFIG.CROWD_MILESTONES) {
    if (ranked.guests.length >= m) {
      milestoneReached = m;
    }
  }

  const demoUsernames = new Set(
    state.guests.filter((g) => g.userId.startsWith('demo_')).map((g) => g.username),
  );
  const clearBouquet =
    state.bouquetBanner && demoUsernames.has(state.bouquetBanner.username)
      ? null
      : state.bouquetBanner;

  return {
    ...state,
    guests: ranked.guests,
    topGifterUserId: ranked.topGifterUserId,
    notifications: state.notifications.filter((n) => !n.userId.startsWith('demo_')),
    notificationQueue: state.notificationQueue.filter((n) => !n.userId.startsWith('demo_')),
    speechQueue: state.speechQueue.filter((q) => !q.userId.startsWith('demo_')),
    vipSpotlight: hasDemoSpotlight ? null : state.vipSpotlight,
    bouquetBanner: clearBouquet,
    lastMilestoneReached: milestoneReached,
  };
}

export function applyCommentToParty(
  state: PartyState,
  payload: CommentPayload,
  settings: PartySettings,
  nowMs: number,
  rng: () => number = Math.random,
): PartyState {
  const userId = (payload.userId || payload.username || '').trim();
  const text = sanitizeCommentText(payload.text);
  if (!userId || !text) return state;

  // Filtro anti-spam (mesma mensagem repetida do mesmo usuário em janela curta)
  const spamKey = `${userId}|${text.toLowerCase()}`;
  const lastSameAt = state.recentCommentHashes[spamKey] ?? 0;
  if (lastSameAt > 0 && nowMs - lastSameAt < PARTY_CONFIG.SPEECH_SPAM_COOLDOWN_MS) {
    return state;
  }

  let workingState = state;
  const hasGuest = workingState.guests.some((g) => g.userId === userId);
  if (!hasGuest) {
    if (!settings.allowCommentJoin) {
      return state;
    }
    workingState = applyJoinToParty(
      workingState,
      {
        userId,
        username: payload.username,
        avatarUrl: payload.avatarUrl,
      },
      settings,
      nowMs,
      rng,
    );
  }

  const nextCommentHashes: Record<string, number> = {
    ...workingState.recentCommentHashes,
    [spamKey]: nowMs,
  };

  // Conta quantos balões simultâneos estão ativos (excluindo o próprio usuário se estiver substituindo)
  let activeBubbleCount = 0;
  for (const g of workingState.guests) {
    if (g.userId === userId) continue;
    if (g.speechBubble && g.speechBubble.expiresAt > nowMs) {
      activeBubbleCount += 1;
    }
  }

  const durationMs = computeSpeechDurationMs(text);
  let nextGuests = workingState.guests;
  let nextSpeechQueue = workingState.speechQueue;

  if (activeBubbleCount < PARTY_CONFIG.SPEECH_MAX_SIMULTANEOUS) {
    const bubble = {
      id: makeId('bubble', nowMs),
      text,
      createdAt: nowMs,
      expiresAt: nowMs + durationMs,
    };

    nextGuests = workingState.guests.map((g) =>
      g.userId === userId
        ? {
            ...g,
            username: sanitizeUsername(payload.username || g.username),
            avatarUrl: payload.avatarUrl || g.avatarUrl,
            lastInteractionAt: nowMs,
            jumpTriggerAt: nowMs,
            speechBubble: bubble,
          }
        : g,
    );
  } else {
    // Máx. 8 balões simultâneos: coloca na fila sem perder o comentário
    const filteredQueue = workingState.speechQueue.filter((q) => q.userId !== userId);
    const queued: QueuedSpeechItem = {
      userId,
      username: sanitizeUsername(payload.username || userId),
      avatarUrl: payload.avatarUrl,
      text,
      enqueuedAt: nowMs,
    };
    nextSpeechQueue = [...filteredQueue.slice(-(PARTY_CONFIG.SPEECH_QUEUE_LIMIT - 1)), queued];
  }

  const energyRes = applyEnergyDelta(
    workingState.partyEnergy,
    workingState.horaCasorioUntil,
    PARTY_CONFIG.ENERGY_PER_COMMENT,
    workingState.fxQueue,
    workingState.notifications,
    workingState.notificationQueue,
    nowMs,
  );

  return {
    ...workingState,
    guests: nextGuests,
    speechQueue: nextSpeechQueue,
    recentCommentHashes: nextCommentHashes,
    partyEnergy: energyRes.partyEnergy,
    horaCasorioUntil: energyRes.horaCasorioUntil,
    fxQueue: energyRes.fxQueue,
    notifications: energyRes.notifications,
    notificationQueue: energyRes.notificationQueue,
    totalCommentsReceived: workingState.totalCommentsReceived + 1,
  };
}

export function applyOutfitChangeToParty(
  state: PartyState,
  nameOrId: string,
  settings: PartySettings,
  nowMs: number,
  rng: () => number = Math.random,
): PartyState {
  const needle = (nameOrId || '').trim();
  if (!needle) return state;
  const lowerNeedle = needle.toLowerCase();

  let workingState = state;
  let didAutoJoin = false;
  let existingIndex = workingState.guests.findIndex(
    (g) => g.userId.toLowerCase() === lowerNeedle || g.username.toLowerCase() === lowerNeedle,
  );

  if (existingIndex === -1) {
    didAutoJoin = true;
    workingState = applyJoinToParty(
      workingState,
      { userId: lowerNeedle, username: needle },
      settings,
      nowMs,
      rng,
    );
    existingIndex = workingState.guests.findIndex((g) => g.userId === lowerNeedle);
    if (existingIndex === -1) return workingState;
  }

  const current = workingState.guests[existingIndex];
  const nextSkin = pickRandomStandardSkin(current.skin, rng);
  const nextOutfit = pickRandomOutfit(current.outfitId, rng);
  const nextAccessory = current.isVip
    ? 'crown_vip'
    : pickRandomAccessory(current.accessoryId, rng);

  const updatedGuest: PartyGuest = {
    ...current,
    skin: nextSkin,
    outfitId: nextOutfit,
    accessoryId: nextAccessory,
    danceStyle: pickRandomDanceStyle(rng),
    lastInteractionAt: nowMs,
    jumpTriggerAt: nowMs,
    beamTriggerAt: nowMs,
    outfitChangeAt: nowMs,
  };

  const guests = workingState.guests.map((g, idx) => (idx === existingIndex ? updatedGuest : g));

  const notification: PartyNotification = {
    id: makeId('notif', nowMs),
    userId: current.userId,
    username: current.username,
    avatarUrl: current.avatarUrl,
    avatarColor: current.avatarColor,
    actionText: 'Trocou de roupa',
    isVip: current.isVip,
    createdAt: nowMs,
    expiresAt: nowMs + NOTIFICATION_TTL_MS,
  };

  const notifState = enqueueOrPushNotification(
    didAutoJoin ? state.notifications : workingState.notifications,
    didAutoJoin ? state.notificationQueue : workingState.notificationQueue,
    notification,
    nowMs,
  );

  return {
    ...workingState,
    guests,
    notifications: notifState.notifications,
    notificationQueue: notifState.notificationQueue,
    fxQueue: appendFx(workingState.fxQueue, {
      id: makeId('fx', nowMs),
      kind: 'outfit',
      worldX: current.worldX,
      worldZ: current.worldZ,
      createdAt: nowMs,
    }),
  };
}

export function applyPartyEventTrigger(
  state: PartyState,
  event: PartyEventType,
  nowMs: number,
  data?: PartyEventData,
  rng: () => number = Math.random,
): PartyState {
  if (event === 'hora_casorio') {
    const energyRes = applyEnergyDelta(
      PARTY_CONFIG.PARTY_ENERGY_MAX,
      0,
      1,
      state.fxQueue,
      state.notifications,
      state.notificationQueue,
      nowMs,
    );
    return {
      ...state,
      partyEnergy: 0,
      horaCasorioUntil: energyRes.horaCasorioUntil,
      coupleKissUntil: Math.max(state.coupleKissUntil, nowMs + 6000),
      fxQueue: energyRes.fxQueue,
      notifications: energyRes.notifications,
      notificationQueue: energyRes.notificationQueue,
    };
  }

  if (event === 'large_gift_celebration') {
    let nextFx = appendFx(state.fxQueue, {
      id: makeId('hr_e', nowMs),
      kind: 'hearts',
      worldX: 0,
      worldZ: 0,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('pt_e', nowMs),
      kind: 'petals',
      worldX: 0,
      worldZ: 0,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('ck_e', nowMs),
      kind: 'cake_cut',
      worldX: 0,
      worldZ: -7.1,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('fw_e', nowMs),
      kind: 'fireworks',
      worldX: 0,
      worldZ: 0,
      createdAt: nowMs,
    });
    return {
      ...state,
      coupleKissUntil: Math.max(state.coupleKissUntil, nowMs + PARTY_CONFIG.LARGE_GIFT_CELEBRATION_MS),
      fxQueue: nextFx,
    };
  }

  if (event === 'confetti') {
    return {
      ...state,
      fxQueue: appendFx(state.fxQueue, {
        id: makeId('fx', nowMs),
        kind: 'confetti',
        worldX: 0,
        worldZ: 0,
        createdAt: nowMs,
      }),
    };
  }

  if (event === 'bouquet') {
    let catcher: PartyGuest | undefined;
    if (data?.userId) {
      catcher = state.guests.find((g) => g.userId === data.userId);
    }
    if (!catcher && data?.username) {
      const targetName = data.username.trim().toLowerCase();
      catcher = state.guests.find((g) => g.username.toLowerCase() === targetName);
    }
    if (!catcher && state.guests.length > 0) {
      const idx = Math.floor(rng() * state.guests.length) % state.guests.length;
      catcher = state.guests[idx];
    }

    if (!catcher) {
      return {
        ...state,
        fxQueue: appendFx(state.fxQueue, {
          id: makeId('fx', nowMs),
          kind: 'bouquet',
          worldX: 0,
          worldZ: 0,
          targetX: 0,
          targetZ: 2.95,
          createdAt: nowMs,
        }),
      };
    }

    const catchDelayMs = 880;
    const guests = state.guests.map((g) => {
      if (g.userId === catcher.userId) {
        return {
          ...g,
          hasBouquetUntil: nowMs + BOUQUET_AURA_TTL_MS,
          jumpTriggerAt: nowMs + catchDelayMs,
          beamTriggerAt: nowMs + catchDelayMs,
          lastInteractionAt: nowMs,
        };
      }
      const distToCatcher = Math.hypot(g.worldX - catcher.worldX, g.worldZ - catcher.worldZ);
      if (distToCatcher < 2.35) {
        return {
          ...g,
          hasBouquetUntil: 0,
          jumpTriggerAt: nowMs + Math.round(catchDelayMs - 140 + distToCatcher * 75),
        };
      }
      return { ...g, hasBouquetUntil: 0 };
    });

    const notification: PartyNotification = {
      id: makeId('notif', nowMs),
      userId: catcher.userId,
      username: catcher.username,
      avatarUrl: catcher.avatarUrl,
      avatarColor: catcher.avatarColor,
      actionText: 'Pegou o buquê! Próximo a casar! 💐',
      isVip: catcher.isVip,
      createdAt: nowMs,
      expiresAt: nowMs + NOTIFICATION_TTL_MS,
    };

    const notifState = enqueueOrPushNotification(
      state.notifications,
      state.notificationQueue,
      notification,
      nowMs,
    );

    let nextFx = appendFx(state.fxQueue, {
      id: makeId('fx_bq_conf', nowMs),
      kind: 'confetti',
      worldX: catcher.worldX,
      worldZ: catcher.worldZ,
      createdAt: nowMs,
    });
    nextFx = appendFx(nextFx, {
      id: makeId('fx', nowMs),
      kind: 'bouquet',
      worldX: 0,
      worldZ: 0,
      targetUserId: catcher.userId,
      targetX: catcher.worldX,
      targetZ: catcher.worldZ,
      createdAt: nowMs,
    });

    return {
      ...state,
      guests,
      notifications: notifState.notifications,
      notificationQueue: notifState.notificationQueue,
      bouquetBanner: {
        id: makeId('bouquet', nowMs),
        username: catcher.username,
        expiresAt: nowMs + BOUQUET_BANNER_TTL_MS,
      },
      fxQueue: nextFx,
    };
  }

  // vip_celebration or vip_spotlight
  let vipCandidate: PartyGuest | undefined;
  if (data?.userId) {
    vipCandidate = state.guests.find((g) => g.userId === data.userId);
  }
  if (!vipCandidate && data?.username) {
    const clean = data.username.trim().toLowerCase();
    vipCandidate = state.guests.find((g) => g.username.toLowerCase() === clean);
  }
  if (!vipCandidate) {
    vipCandidate =
      state.guests.find((g) => g.isTopGifter) ??
      [...state.guests].reverse().find((g) => g.isVip) ??
      state.guests[state.guests.length - 1];
  }

  if (!vipCandidate) {
    return {
      ...state,
      fxQueue: appendFx(state.fxQueue, {
        id: makeId('fw', nowMs),
        kind: 'fireworks',
        worldX: 0,
        worldZ: 0,
        createdAt: nowMs,
      }),
    };
  }

  let nextFx = appendFx(state.fxQueue, {
    id: makeId('fx', nowMs),
    kind: 'vip',
    worldX: vipCandidate.worldX,
    worldZ: vipCandidate.worldZ,
    createdAt: nowMs,
  });
  nextFx = appendFx(nextFx, {
    id: makeId('fw', nowMs),
    kind: 'fireworks',
    worldX: vipCandidate.worldX,
    worldZ: vipCandidate.worldZ,
    targetUserId: vipCandidate.userId,
    createdAt: nowMs,
  });

  const guests = state.guests.map((g) =>
    g.userId === vipCandidate.userId
      ? { ...g, jumpTriggerAt: nowMs, beamTriggerAt: nowMs }
      : g,
  );

  return {
    ...state,
    guests,
    vipSpotlight: {
      id: makeId('vip', nowMs),
      userId: vipCandidate.userId,
      username: vipCandidate.username,
      avatarUrl: vipCandidate.avatarUrl,
      avatarColor: vipCandidate.avatarColor,
      giftName: data?.giftName || 'Destaque VIP Dourado',
      coins: Math.max(50, data?.coins ?? vipCandidate.totalCoins),
      tier: 'medium',
      startedAt: nowMs,
      expiresAt: nowMs + VIP_SPOTLIGHT_TTL_MS,
    },
    fxQueue: nextFx,
  };
}

export function pruneExpiredPartyItems(state: PartyState, nowMs: number): PartyState {
  let changed = false;

  let notifications = state.notifications.filter((n) => n.expiresAt > nowMs);
  let notificationQueue = state.notificationQueue;
  if (notifications.length !== state.notifications.length) {
    changed = true;
  }

  // Promove itens da fila de avisos conforme vagas abrem ou após 900ms de visibilidade do topo
  const canDrainNotif =
    notificationQueue.length > 0 &&
    (notifications.length < MAX_NOTIFICATIONS ||
      nowMs - notifications[0].createdAt >= 900);
  if (canDrainNotif) {
    const [nextItem, ...restQueue] = notificationQueue;
    const promoted: PartyNotification = {
      ...nextItem,
      createdAt: nowMs,
      expiresAt: nowMs + NOTIFICATION_TTL_MS,
    };
    notifications = [promoted, ...notifications].slice(0, MAX_NOTIFICATIONS);
    notificationQueue = restQueue;
    changed = true;
  }

  const vipSpotlight =
    state.vipSpotlight && state.vipSpotlight.expiresAt > nowMs
      ? state.vipSpotlight
      : null;
  if (vipSpotlight !== state.vipSpotlight) {
    changed = true;
  }

  const bouquetBanner =
    state.bouquetBanner && state.bouquetBanner.expiresAt > nowMs
      ? state.bouquetBanner
      : null;
  if (bouquetBanner !== state.bouquetBanner) {
    changed = true;
  }

  let guestsChanged = false;
  let activeBubbles = 0;
  let guests = state.guests.map((g) => {
    const bubbleExpired = g.speechBubble && g.speechBubble.expiresAt <= nowMs;
    const bouquetExpired = g.hasBouquetUntil > 0 && g.hasBouquetUntil <= nowMs;
    if (g.speechBubble && !bubbleExpired) {
      activeBubbles += 1;
    }
    if (bubbleExpired || bouquetExpired) {
      guestsChanged = true;
      return {
        ...g,
        speechBubble: bubbleExpired ? null : g.speechBubble,
        hasBouquetUntil: bouquetExpired ? 0 : g.hasBouquetUntil,
      };
    }
    return g;
  });

  // Promove comentários da fila de balões quando houver vaga (< 8 simultâneos)
  let speechQueue = state.speechQueue;
  if (speechQueue.length > 0 && activeBubbles < PARTY_CONFIG.SPEECH_MAX_SIMULTANEOUS) {
    const remainingQueue: QueuedSpeechItem[] = [];
    const guestMap = new Map<string, number>();
    for (let i = 0; i < guests.length; i += 1) {
      guestMap.set(guests[i].userId, i);
    }
    let clonedGuests: PartyGuest[] | null = null;

    for (const queued of speechQueue) {
      const idx = guestMap.get(queued.userId);
      if (idx === undefined) continue; // Convidado saiu da roda
      if (activeBubbles < PARTY_CONFIG.SPEECH_MAX_SIMULTANEOUS) {
        if (!clonedGuests) clonedGuests = [...guests];
        const target = clonedGuests[idx];
        const duration = computeSpeechDurationMs(queued.text);
        clonedGuests[idx] = {
          ...target,
          lastInteractionAt: nowMs,
          jumpTriggerAt: nowMs,
          speechBubble: {
            id: makeId('bubble_q', nowMs),
            text: queued.text,
            createdAt: nowMs,
            expiresAt: nowMs + duration,
          },
        };
        activeBubbles += 1;
        guestsChanged = true;
      } else {
        remainingQueue.push(queued);
      }
    }

    if (clonedGuests) guests = clonedGuests;
    speechQueue = remainingQueue;
    changed = true;
  }

  // Limpa hashes antigos do anti-spam
  let recentCommentHashes = state.recentCommentHashes;
  const hashKeys = Object.keys(recentCommentHashes);
  if (hashKeys.length > 40) {
    const prunedHashes: Record<string, number> = {};
    for (const k of hashKeys) {
      if (nowMs - recentCommentHashes[k] < PARTY_CONFIG.SPEECH_SPAM_COOLDOWN_MS * 2) {
        prunedHashes[k] = recentCommentHashes[k];
      }
    }
    recentCommentHashes = prunedHashes;
    changed = true;
  }

  const fxQueue = state.fxQueue.filter((fx) => nowMs - fx.createdAt < 4500);
  if (fxQueue.length !== state.fxQueue.length) {
    changed = true;
  }

  if (!changed && !guestsChanged) return state;

  return {
    ...state,
    guests: guestsChanged ? guests : state.guests,
    notifications,
    notificationQueue,
    speechQueue,
    recentCommentHashes,
    vipSpotlight,
    bouquetBanner,
    fxQueue,
  };
}

export function seedInitialDemoCrowd(
  settings: PartySettings,
  nowMs: number,
  count: number = PARTY_CONFIG.INITIAL_DEMO_CROWD,
): PartyState {
  let state = createInitialPartyState();
  const effectiveMax = Math.max(settings.maxGuests, Math.min(PARTY_CONFIG.MAX_GUESTS_HARD_CAP, count));
  const seedSettings: PartySettings = { ...settings, maxGuests: effectiveMax };
  const limit = Math.min(count, PARTY_CONFIG.MAX_GUESTS_HARD_CAP);
  const vipCount = Math.min(14, Math.max(2, Math.floor(limit / 14)));

  // Criação rápida em lote para suportar 50 / 150 / 300 / 500 baratas sem travar o frame
  const guests: PartyGuest[] = [];
  const occupied = new Set<string>();

  const pickNextFreeSlot = (isVip: boolean): RingSlotPlacement => {
    const order: number[] = isVip
      ? DANCE_RINGS.map((_, idx) => idx)
      : [...DANCE_RINGS.map((_, idx) => idx).slice(1), 0];

    for (const ringIndex of order) {
      const ring = DANCE_RINGS[ringIndex];
      let coprimeStep = 3;
      if (ring.capacity % 3 === 0) coprimeStep = 5;
      if (ring.capacity % coprimeStep === 0) coprimeStep = 7;
      if (ring.capacity % coprimeStep === 0) coprimeStep = 1;
      for (let i = 0; i < ring.capacity; i += 1) {
        const slotIndex = (i * coprimeStep) % ring.capacity;
        const key = `${ringIndex}:${slotIndex}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          return computeSlotWorldPosition(ringIndex, slotIndex);
        }
      }
    }
    return computeSlotWorldPosition(DANCE_RINGS.length - 1, guests.length);
  };

  for (let i = 0; i < limit; i += 1) {
    const entry = getDemoGuestIdentity(i);
    const isVip = i < vipCount;
    const slot = pickNextFreeSlot(isVip);
    const h = hashString(entry.userId);
    const skin: CockroachSkinId = isVip
      ? 'vip'
      : STANDARD_SKINS[(i * 7 + 3) % STANDARD_SKINS.length];
    const outfitId: OutfitId = isVip
      ? 'vip_royal'
      : STANDARD_OUTFITS[(i * 5 + 1) % STANDARD_OUTFITS.length];
    const accessoryId: AccessoryId = isVip
      ? 'crown_vip'
      : STANDARD_ACCESSORIES[(i * 3 + 2) % STANDARD_ACCESSORIES.length];
    const coins = isVip ? Math.max(99, seedSettings.vipThreshold) + (vipCount - i) * 25 : (i % 4 === 0 ? 5 : 1);

    guests.push({
      userId: entry.userId,
      username: sanitizeUsername(entry.username),
      avatarColor: pickAvatarColor(entry.userId),
      skin,
      outfitId,
      accessoryId,
      toneVariant: h % 4,
      danceStyle: (i % 4) as DanceStyle,
      isVip,
      vipRank: isVip ? i + 1 : 0,
      isTopGifter: i === 0,
      hasBouquetUntil: 0,
      ringIndex: slot.ringIndex,
      slotIndex: slot.slotIndex,
      worldX: slot.worldX,
      worldZ: slot.worldZ,
      facingAngle: slot.facingAngle,
      phaseOffset: (h % 628) / 100,
      scale: isVip ? 1.22 : 0.93 + ((h % 15) / 100),
      joinedAt: nowMs - (limit - i) * 60,
      lastInteractionAt: nowMs - (limit - i) * 40,
      jumpTriggerAt: 0,
      beamTriggerAt: 0,
      outfitChangeAt: 0,
      totalCoins: coins,
      shouldWalkIn: false,
      speechBubble: null,
    });
  }

  const ranked = recomputeRanksAndTopGifter(guests, null);
  const initialNotifs: PartyNotification[] = ranked.guests.slice(0, 3).map((g, idx) => ({
    id: makeId('seed_notif', nowMs + idx),
    userId: g.userId,
    username: g.username,
    avatarColor: g.avatarColor,
    actionText: g.isVip ? `Virou VIP #${g.vipRank} 👑` : 'Entrou na roda',
    isVip: g.isVip,
    createdAt: nowMs - idx * 300,
    expiresAt: nowMs + NOTIFICATION_TTL_MS + idx * 300,
  }));

  // Define lastMilestoneReached conforme o tamanho inicial para evitar aplauso duplicado imediato
  let initialMilestone = 0;
  for (const m of PARTY_CONFIG.CROWD_MILESTONES) {
    if (ranked.guests.length >= m) initialMilestone = m;
  }

  state = {
    ...state,
    guests: ranked.guests,
    topGifterUserId: ranked.topGifterUserId,
    notifications: initialNotifs,
    partyEnergy: 24,
    lastMilestoneReached: initialMilestone,
  };

  if (state.guests.length >= 4) {
    state = applyCommentToParty(
      state,
      {
        userId: state.guests[2].userId,
        username: state.guests[2].username,
        text: 'UIII VAI CASAL!! 💃🕺',
      },
      seedSettings,
      nowMs,
    );
    state = applyCommentToParty(
      state,
      {
        userId: state.guests[Math.min(10, state.guests.length - 1)].userId,
        username: state.guests[Math.min(10, state.guests.length - 1)].username,
        text: 'vim só pelo bolo e pelos docinhos 🎂😂',
      },
      seedSettings,
      nowMs + 20,
    );
  }

  return state;
}
