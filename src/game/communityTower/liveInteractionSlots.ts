export type LiveInteractionCategory = 'follower' | 'like' | 'gift' | 'share' | 'member';

export const LIVE_SLOT_COLLAPSE_MS = 3000;

export interface CommunityLiveSlotItem {
  queueId: string;
  senderNickname: string;
  senderAvatarUrl?: string | null;
  giftName?: string;
  giftImageUrl?: string | null;
  repeatCount: number;
  effectLabel: string;
  polarity: 'positive' | 'negative' | 'neutral';
}

export interface CommunityLiveSlotEntry {
  item: CommunityLiveSlotItem;
  receivedAtMs: number;
}

export type CommunityLiveSlotsMap = Record<LiveInteractionCategory, CommunityLiveSlotEntry | null>;

export interface LiveInteractionSlotDefinition {
  category: LiveInteractionCategory;
  title: string;
  borderIdle: string;
  borderActive: string;
  labelColor: string;
  avatarTone: 'amber' | 'rose' | 'emerald' | 'sky';
}

/**
 * Dedicated vertical interaction slots in exact Torre Espiral 3D order:
 * 1. Seguidores, 2. Curtidas, 3. Presentes, 4. Compartilhamentos, 5. Entrou na Live
 */
export const LIVE_INTERACTION_SLOT_DEFS: readonly LiveInteractionSlotDefinition[] = [
  {
    category: 'follower',
    title: 'Seguidores',
    borderIdle: 'border-amber-400/55 text-amber-300',
    borderActive: 'border-amber-400/90 bg-slate-950/94 text-white',
    labelColor: 'text-amber-300',
    avatarTone: 'amber',
  },
  {
    category: 'like',
    title: 'Curtidas',
    borderIdle: 'border-rose-400/55 text-rose-300',
    borderActive: 'border-rose-400/90 bg-slate-950/94 text-white',
    labelColor: 'text-rose-300',
    avatarTone: 'rose',
  },
  {
    category: 'gift',
    title: 'Presentes',
    borderIdle: 'border-emerald-400/55 text-emerald-300',
    borderActive: 'border-emerald-400/90 bg-slate-950/94 text-white',
    labelColor: 'text-emerald-300',
    avatarTone: 'emerald',
  },
  {
    category: 'share',
    title: 'Compartilhamentos',
    borderIdle: 'border-teal-400/55 text-teal-300',
    borderActive: 'border-teal-400/90 bg-slate-950/94 text-white',
    labelColor: 'text-teal-300',
    avatarTone: 'emerald',
  },
  {
    category: 'member',
    title: 'Entrou na live',
    borderIdle: 'border-sky-400/55 text-sky-300',
    borderActive: 'border-sky-400/90 bg-slate-950/94 text-white',
    labelColor: 'text-sky-300',
    avatarTone: 'sky',
  },
] as const;

export function createEmptyLiveSlotsMap(): CommunityLiveSlotsMap {
  return {
    follower: null,
    like: null,
    gift: null,
    share: null,
    member: null,
  };
}

export function createInitialExpandedSlotIds(): Record<LiveInteractionCategory, string | null> {
  return {
    follower: null,
    like: null,
    gift: null,
    share: null,
    member: null,
  };
}

export function upsertLiveInteractionSlot(
  prev: CommunityLiveSlotsMap,
  category: LiveInteractionCategory,
  item: CommunityLiveSlotItem,
  receivedAtMs = Date.now(),
): CommunityLiveSlotsMap {
  return {
    ...prev,
    [category]: {
      item,
      receivedAtMs,
    },
  };
}

export interface BoundedEventDeduper {
  markIfNew: (eventId?: string | null) => boolean;
  clear: () => void;
  size: () => number;
}

/**
 * Bounded FIFO Set deduplicator so duplicate TikTok Live events never trigger twice
 * and memory stays strictly bounded across multi-hour streams.
 */
export function createBoundedEventDeduper(maxSize = 500): BoundedEventDeduper {
  const safeMax = Math.max(10, Math.floor(maxSize));
  const seen = new Set<string>();

  return {
    markIfNew(eventId?: string | null): boolean {
      const normalized = typeof eventId === 'string' ? eventId.trim() : '';
      if (!normalized) return true;
      if (seen.has(normalized)) return false;

      seen.add(normalized);
      while (seen.size > safeMax) {
        const oldest = seen.values().next().value;
        if (oldest === undefined) break;
        seen.delete(oldest);
      }
      return true;
    },
    clear(): void {
      seen.clear();
    },
    size(): number {
      return seen.size;
    },
  };
}
