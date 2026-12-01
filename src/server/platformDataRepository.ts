import crypto from 'node:crypto';
import type {
  PartnershipRequestRecord,
  PartnershipStatus,
  PlatformSystemEventRecord,
} from '../types/account.ts';
import { getServerSupabaseClient } from './quizDatabase.ts';

const SYS_PARTNERSHIP_CATEGORY = '__sys_partnership_v1__';
const SYS_PLATFORM_EVENT_CATEGORY = '__sys_platform_evt_v1__';
const MAX_LOCAL_EVENTS = 250;

function getScopePrefix(scope = 'prod'): string {
  if (!scope || scope === 'prod') return '';
  const hash = crypto.createHash('sha256').update(scope).digest('hex').slice(0, 10);
  return `__t_${hash}__`;
}

function toDbId(id: string, scope = 'prod'): string {
  const prefix = getScopePrefix(scope);
  return prefix && !id.startsWith(prefix) ? `${prefix}${id}` : id;
}

function fromDbId(id: string, scope = 'prod'): string {
  const prefix = getScopePrefix(scope);
  return prefix && id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

function toDeterministicUuid(rawId: string): string {
  const hex = crypto.createHash('sha256').update(rawId).digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    String(err.message || '').toLowerCase().includes('does not exist') ||
    String(err.message || '').toLowerCase().includes('could not find the table')
  );
}

export class PlatformDataRepository {
  private readonly scope: string;
  private partnerships: PartnershipRequestRecord[] = [];
  private events: PlatformSystemEventRecord[] = [];
  private hydrated = false;
  private tableSupport = {
    partnerships: true,
    events: true,
  };

  constructor(scope = 'prod') {
    this.scope = scope;
  }

  private getScopedCategory(base: string): string {
    const prefix = getScopePrefix(this.scope);
    return prefix ? `${prefix}${base}` : base;
  }

  async ensureHydratedAsync(force = false): Promise<void> {
    if (this.hydrated && !force) return;
    const supabase = getServerSupabaseClient();
    if (!supabase) return;

    // 1. Load Partnerships
    if (this.tableSupport.partnerships) {
      const { data, error } = await supabase
        .from('partnership_requests')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (error && isMissingRelationError(error)) {
        this.tableSupport.partnerships = false;
      } else if (!error && Array.isArray(data)) {
        const prefix = getScopePrefix(this.scope);
        this.partnerships = data
          .filter((row) =>
            prefix ? String(row.id || '').startsWith(prefix) : !String(row.id || '').startsWith('__t_'),
          )
          .map((row) => ({
            id: fromDbId(String(row.id), this.scope),
            fullName: String(row.full_name || ''),
            tiktokUsername: String(row.tiktok_username || ''),
            email: String(row.email || ''),
            whatsapp: String(row.whatsapp || ''),
            followersCount: Number(row.followers_count) || 0,
            partnershipType: row.partnership_type as PartnershipRequestRecord['partnershipType'],
            proposal: String(row.proposal || ''),
            status: (row.status || 'pending') as PartnershipStatus,
            adminNote: typeof row.admin_note === 'string' ? row.admin_note : null,
            accountId: typeof row.account_id === 'string' ? row.account_id : null,
            createdAt: Number(row.created_at) || Date.now(),
            updatedAt: Number(row.updated_at) || Date.now(),
          }));
      }
    }

    if (!this.tableSupport.partnerships) {
      const cat = this.getScopedCategory(SYS_PARTNERSHIP_CATEGORY);
      const { data } = await supabase
        .from('quiz_questions')
        .select('id, option_b')
        .eq('category', cat)
        .limit(200);
      if (Array.isArray(data)) {
        const parsed: PartnershipRequestRecord[] = [];
        for (const row of data) {
          try {
            const obj = JSON.parse(String(row.option_b || '{}')) as PartnershipRequestRecord;
            if (obj && obj.id) parsed.push(obj);
          } catch {
            // Skip malformed row
          }
        }
        parsed.sort((a, b) => b.createdAt - a.createdAt);
        this.partnerships = parsed;
      }
    }

    // 2. Load Platform Events
    if (this.tableSupport.events) {
      const { data, error } = await supabase
        .from('platform_events')
        .select('*')
        .order('timestamp', { ascending: false })
        .limit(MAX_LOCAL_EVENTS);

      if (error && isMissingRelationError(error)) {
        this.tableSupport.events = false;
      } else if (!error && Array.isArray(data)) {
        const prefix = getScopePrefix(this.scope);
        this.events = data
          .filter((row) =>
            prefix ? String(row.id || '').startsWith(prefix) : !String(row.id || '').startsWith('__t_'),
          )
          .map((row) => ({
            id: fromDbId(String(row.id), this.scope),
            category: row.category as PlatformSystemEventRecord['category'],
            severity: (row.severity || 'info') as PlatformSystemEventRecord['severity'],
            message: String(row.message || ''),
            detail: typeof row.detail === 'string' ? row.detail : null,
            userId: typeof row.user_id === 'string' ? row.user_id : null,
            userEmail: typeof row.user_email === 'string' ? row.user_email : null,
            tiktokUsername: typeof row.tiktok_username === 'string' ? row.tiktok_username : null,
            timestamp: Number(row.timestamp) || Date.now(),
          }));
      }
    }

    if (!this.tableSupport.events) {
      const cat = this.getScopedCategory(SYS_PLATFORM_EVENT_CATEGORY);
      const { data } = await supabase
        .from('quiz_questions')
        .select('id, option_b')
        .eq('category', cat)
        .limit(MAX_LOCAL_EVENTS);
      if (Array.isArray(data)) {
        const parsed: PlatformSystemEventRecord[] = [];
        for (const row of data) {
          try {
            const obj = JSON.parse(String(row.option_b || '{}')) as PlatformSystemEventRecord;
            if (obj && obj.id) parsed.push(obj);
          } catch {
            // Skip malformed row
          }
        }
        parsed.sort((a, b) => b.timestamp - a.timestamp);
        this.events = parsed.slice(0, MAX_LOCAL_EVENTS);
      }
    }

    this.hydrated = true;
  }

  async createPartnershipAsync(
    record: Omit<PartnershipRequestRecord, 'id' | 'status' | 'adminNote' | 'createdAt' | 'updatedAt'>,
  ): Promise<{ ok: true; record: PartnershipRequestRecord } | { ok: false; error: string }> {
    const now = Date.now();
    const item: PartnershipRequestRecord = {
      ...record,
      id: `prt_${crypto.randomUUID().slice(0, 12)}`,
      status: 'pending',
      adminNote: null,
      createdAt: now,
      updatedAt: now,
    };

    const supabase = getServerSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Banco de dados indisponível no momento.' };
    }

    await this.ensureHydratedAsync();

    if (this.tableSupport.partnerships) {
      const { error } = await supabase.from('partnership_requests').insert({
        id: toDbId(item.id, this.scope),
        full_name: item.fullName,
        tiktok_username: item.tiktokUsername,
        email: item.email,
        whatsapp: item.whatsapp,
        followers_count: item.followersCount,
        partnership_type: item.partnershipType,
        proposal: item.proposal,
        status: item.status,
        admin_note: item.adminNote,
        account_id: item.accountId ?? null,
        created_at: item.createdAt,
        updated_at: item.updatedAt,
      });

      if (error && isMissingRelationError(error)) {
        this.tableSupport.partnerships = false;
      } else if (error) {
        return { ok: false, error: 'Não foi possível registrar sua solicitação de parceria.' };
      }
    }

    if (!this.tableSupport.partnerships) {
      const { error } = await supabase.from('quiz_questions').upsert({
        id: toDeterministicUuid(toDbId(item.id, this.scope)),
        category: this.getScopedCategory(SYS_PARTNERSHIP_CATEGORY),
        question: `Parceria: ${item.fullName} (@${item.tiktokUsername})`,
        option_a: item.partnershipType,
        option_b: JSON.stringify(item),
        option_c: item.status,
        correct_option: 0,
      });
      if (error) {
        return { ok: false, error: 'Não foi possível registrar sua solicitação de parceria.' };
      }
    }

    this.partnerships = [item, ...this.partnerships].slice(0, 200);
    return { ok: true, record: item };
  }

  async updatePartnershipStatusAsync(
    partnershipId: string,
    status: PartnershipStatus,
    adminNote?: string | null,
  ): Promise<{ ok: true; record: PartnershipRequestRecord } | { ok: false; error: string }> {
    const supabase = getServerSupabaseClient();
    if (!supabase) return { ok: false, error: 'Banco de dados indisponível.' };

    await this.ensureHydratedAsync(true);
    const idx = this.partnerships.findIndex((p) => p.id === partnershipId);
    if (idx < 0) {
      return { ok: false, error: 'Solicitação de parceria não encontrada.' };
    }

    const updated: PartnershipRequestRecord = {
      ...this.partnerships[idx],
      status,
      adminNote: adminNote === undefined ? this.partnerships[idx].adminNote : adminNote,
      updatedAt: Date.now(),
    };

    if (this.tableSupport.partnerships) {
      const { error } = await supabase
        .from('partnership_requests')
        .update({
          status: updated.status,
          admin_note: updated.adminNote,
          updated_at: updated.updatedAt,
        })
        .eq('id', toDbId(updated.id, this.scope));
      if (error && isMissingRelationError(error)) {
        this.tableSupport.partnerships = false;
      } else if (error) {
        return { ok: false, error: 'Não foi possível atualizar a solicitação.' };
      }
    }

    if (!this.tableSupport.partnerships) {
      const { error } = await supabase.from('quiz_questions').upsert({
        id: toDeterministicUuid(toDbId(updated.id, this.scope)),
        category: this.getScopedCategory(SYS_PARTNERSHIP_CATEGORY),
        question: `Parceria: ${updated.fullName} (@${updated.tiktokUsername})`,
        option_a: updated.partnershipType,
        option_b: JSON.stringify(updated),
        option_c: updated.status,
        correct_option: 0,
      });
      if (error) {
        return { ok: false, error: 'Não foi possível atualizar a solicitação.' };
      }
    }

    this.partnerships[idx] = updated;
    return { ok: true, record: updated };
  }

  async listPartnershipsAsync(): Promise<PartnershipRequestRecord[]> {
    await this.ensureHydratedAsync(true);
    return [...this.partnerships];
  }

  async recordSystemEventAsync(
    event: Omit<PlatformSystemEventRecord, 'id' | 'timestamp'>,
  ): Promise<void> {
    const item: PlatformSystemEventRecord = {
      ...event,
      id: `evt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: Date.now(),
    };
    this.events = [item, ...this.events].slice(0, MAX_LOCAL_EVENTS);

    const supabase = getServerSupabaseClient();
    if (!supabase) return;

    if (this.tableSupport.events) {
      const { error } = await supabase.from('platform_events').insert({
        id: toDbId(item.id, this.scope),
        category: item.category,
        severity: item.severity,
        message: item.message.slice(0, 300),
        detail: item.detail ? item.detail.slice(0, 800) : null,
        user_id: item.userId ?? null,
        user_email: item.userEmail ?? null,
        tiktok_username: item.tiktokUsername ?? null,
        timestamp: item.timestamp,
      });
      if (error && isMissingRelationError(error)) {
        this.tableSupport.events = false;
      } else {
        return;
      }
    }

    if (!this.tableSupport.events) {
      await supabase.from('quiz_questions').upsert({
        id: toDeterministicUuid(toDbId(item.id, this.scope)),
        category: this.getScopedCategory(SYS_PLATFORM_EVENT_CATEGORY),
        question: item.message.slice(0, 200),
        option_a: item.category,
        option_b: JSON.stringify(item),
        option_c: item.severity,
        correct_option: 0,
      });
    }
  }

  async listSystemEventsAsync(): Promise<PlatformSystemEventRecord[]> {
    await this.ensureHydratedAsync(true);
    return [...this.events];
  }

  async purgeScopeFromSupabaseAsync(): Promise<void> {
    if (this.scope === 'prod') return;
    const supabase = getServerSupabaseClient();
    if (!supabase) return;
    const prefix = getScopePrefix(this.scope);
    if (!prefix) return;

    await Promise.allSettled([
      supabase.from('partnership_requests').delete().like('id', `${prefix}%`),
      supabase.from('platform_events').delete().like('id', `${prefix}%`),
      supabase.from('quiz_questions').delete().eq('category', this.getScopedCategory(SYS_PARTNERSHIP_CATEGORY)),
      supabase.from('quiz_questions').delete().eq('category', this.getScopedCategory(SYS_PLATFORM_EVENT_CATEGORY)),
    ]);
    this.partnerships = [];
    this.events = [];
  }
}
