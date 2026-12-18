import crypto from 'node:crypto';
import type {
  PartnershipRequestRecord,
  PartnershipStatus,
  PlatformSystemEventRecord,
} from '../types/account.ts';
import {
  type CreditPackageOverride,
  sanitizeCreditPackageOverrides,
  setRuntimeCreditPackages,
} from '../utils/paymentsHelpers.ts';
import {
  type DefaultGameGiftsMap,
  sanitizeDefaultGameGiftsMap,
  setRuntimeDefaultGameGifts,
} from '../utils/globalGiftConfig.ts';
import {
  type TikTokLiveCaptureConfig,
  createDefaultLiveCaptureConfig,
  normalizeCaptureUsername,
  sanitizeLiveCaptureConfig,
} from '../utils/liveCaptureHelpers.ts';
import { getServerSupabaseClient } from './quizDatabase.ts';

const SYS_PARTNERSHIP_CATEGORY = '__sys_partnership_v1__';
const SYS_PLATFORM_EVENT_CATEGORY = '__sys_platform_evt_v1__';
const SYS_PLATFORM_CONFIG_CATEGORY = '__sys_platform_cfg_v1__';
const MAX_LOCAL_EVENTS = 250;
const MAX_LIVE_CAPTURE_USERS = 500;

function escapeSqlLikeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export interface PlatformDynamicConfig {
  packageOverrides: Record<string, CreditPackageOverride>;
  defaultGameGifts: DefaultGameGiftsMap;
  liveCapture?: TikTokLiveCaptureConfig;
  liveCaptureByUsername?: Record<string, TikTokLiveCaptureConfig>;
  updatedAt: number;
}

function createDefaultPlatformConfig(): PlatformDynamicConfig {
  return {
    packageOverrides: {},
    defaultGameGifts: sanitizeDefaultGameGiftsMap({}),
    liveCapture: createDefaultLiveCaptureConfig(''),
    liveCaptureByUsername: {},
    updatedAt: 0,
  };
}

function isSyntheticTestPartnership(row: {
  id?: string | null;
  email?: string | null;
  fullName?: string | null;
  tiktokUsername?: string | null;
}): boolean {
  const id = String(row.id ?? '').trim().toLowerCase();
  const email = String(row.email ?? '').trim().toLowerCase();
  const fullName = String(row.fullName ?? '').trim().toLowerCase();
  const handle = String(row.tiktokUsername ?? '').trim().toLowerCase();
  if (id.startsWith('__t_')) return true;
  if (
    email.endsWith('@audit.leveluplive.local') ||
    email.endsWith('@levelup.test') ||
    email.endsWith('@leveluplive.test') ||
    email.endsWith('@levelup-test.local') ||
    email.endsWith('@example.com') ||
    email.endsWith('@test.com') ||
    email.endsWith('@test.local')
  ) {
    return true;
  }
  if (
    fullName.startsWith('sonda auditoria') ||
    fullName.includes('teste fictício') ||
    fullName.startsWith('qa ')
  ) {
    return true;
  }
  if (
    handle.startsWith('__t_') ||
    handle === 'test_probe' ||
    handle === 'dghhdcv' ||
    handle.startsWith('offline_user_')
  ) {
    return true;
  }
  return false;
}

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
  private platformConfig: PlatformDynamicConfig = createDefaultPlatformConfig();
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

  private applyRuntimePlatformConfig(): void {
    if (this.scope === 'prod') {
      setRuntimeCreditPackages(this.platformConfig.packageOverrides);
      setRuntimeDefaultGameGifts(this.platformConfig.defaultGameGifts);
    }
  }

  async ensureHydratedAsync(force = false): Promise<void> {
    if (this.hydrated && !force) return;
    const supabase = getServerSupabaseClient();
    if (!supabase) return;

    // 1. Load Partnerships
    if (this.tableSupport.partnerships) {
      const { data, error } = await supabase
        .from('partnership_requests')
        .select(
          'id, full_name, tiktok_username, email, whatsapp, followers_count, partnership_type, proposal, status, admin_note, account_id, created_at, updated_at',
        )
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

    // 2. Load Dynamic Platform Configuration (package prices & default gifts per game)
    const cfgCategory = this.getScopedCategory(SYS_PLATFORM_CONFIG_CATEGORY);
    const cfgId = toDeterministicUuid(toDbId('platform_cfg_singleton', this.scope));
    const { data: cfgRow } = await supabase
      .from('quiz_questions')
      .select('id, option_b')
      .eq('category', cfgCategory)
      .eq('id', cfgId)
      .maybeSingle();

    if (cfgRow && typeof cfgRow.option_b === 'string') {
      try {
        const rawCfg = JSON.parse(cfgRow.option_b) as Partial<PlatformDynamicConfig>;
        const sanitizedByUsername: Record<string, TikTokLiveCaptureConfig> = {};
        if (rawCfg.liveCaptureByUsername && typeof rawCfg.liveCaptureByUsername === 'object') {
          for (const [k, v] of Object.entries(rawCfg.liveCaptureByUsername)) {
            const norm = normalizeCaptureUsername(k).toLowerCase();
            if (norm) {
              sanitizedByUsername[norm] = sanitizeLiveCaptureConfig(v, norm);
            }
          }
        }
        this.platformConfig = {
          packageOverrides: sanitizeCreditPackageOverrides(rawCfg.packageOverrides),
          defaultGameGifts: sanitizeDefaultGameGiftsMap(rawCfg.defaultGameGifts),
          liveCapture: sanitizeLiveCaptureConfig(rawCfg.liveCapture),
          liveCaptureByUsername: sanitizedByUsername,
          updatedAt: Number(rawCfg.updatedAt) || Date.now(),
        };
      } catch {
        this.platformConfig = createDefaultPlatformConfig();
      }
    }
    this.applyRuntimePlatformConfig();

    this.hydrated = true;
  }

  private async persistPlatformConfigAsync(): Promise<{ ok: boolean; error?: string }> {
    const supabase = getServerSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Banco de dados indisponível no momento.' };
    }
    const cfgCategory = this.getScopedCategory(SYS_PLATFORM_CONFIG_CATEGORY);
    const cfgId = toDeterministicUuid(toDbId('platform_cfg_singleton', this.scope));
    const { error } = await supabase.from('quiz_questions').upsert({
      id: cfgId,
      category: cfgCategory,
      question: 'Platform Dynamic Configuration (Packages & Default Game Gifts)',
      option_a: 'v1',
      option_b: JSON.stringify(this.platformConfig),
      option_c: String(this.platformConfig.updatedAt),
      correct_option: 0,
    });
    if (error) {
      return { ok: false, error: 'Não foi possível salvar a configuração da plataforma no Supabase.' };
    }
    this.applyRuntimePlatformConfig();
    return { ok: true };
  }

  async getPlatformConfigAsync(): Promise<PlatformDynamicConfig> {
    await this.ensureHydratedAsync(false);
    return structuredClone(this.platformConfig);
  }

  async updatePackageOverridesAsync(
    rawOverrides: unknown,
  ): Promise<{ ok: true; config: PlatformDynamicConfig } | { ok: false; error: string }> {
    await this.ensureHydratedAsync(false);
    const prev = structuredClone(this.platformConfig);
    this.platformConfig = {
      ...this.platformConfig,
      packageOverrides: sanitizeCreditPackageOverrides(rawOverrides),
      updatedAt: Date.now(),
    };
    const saved = await this.persistPlatformConfigAsync();
    if (!saved.ok) {
      this.platformConfig = prev;
      this.applyRuntimePlatformConfig();
      return { ok: false, error: saved.error || 'Erro ao salvar pacotes.' };
    }
    return { ok: true, config: structuredClone(this.platformConfig) };
  }

  async updateDefaultGameGiftsAsync(
    rawDefaultGameGifts: unknown,
  ): Promise<{ ok: true; config: PlatformDynamicConfig } | { ok: false; error: string }> {
    await this.ensureHydratedAsync(false);
    const prev = structuredClone(this.platformConfig);
    this.platformConfig = {
      ...this.platformConfig,
      defaultGameGifts: sanitizeDefaultGameGiftsMap(rawDefaultGameGifts),
      updatedAt: Date.now(),
    };
    const saved = await this.persistPlatformConfigAsync();
    if (!saved.ok) {
      this.platformConfig = prev;
      this.applyRuntimePlatformConfig();
      return { ok: false, error: saved.error || 'Erro ao salvar presentes padrão.' };
    }
    return { ok: true, config: structuredClone(this.platformConfig) };
  }

  async getLiveCaptureConfigAsync(
    requestedUsername?: string | null,
  ): Promise<TikTokLiveCaptureConfig> {
    await this.ensureHydratedAsync(false);
    const norm = normalizeCaptureUsername(requestedUsername).toLowerCase();
    if (norm && this.platformConfig.liveCaptureByUsername?.[norm]) {
      return structuredClone(this.platformConfig.liveCaptureByUsername[norm]);
    }
    return structuredClone(
      this.platformConfig.liveCapture ?? createDefaultLiveCaptureConfig(norm),
    );
  }

  async updateLiveCaptureConfigAsync(
    rawInput: unknown,
    boundUsername?: string | null,
    options?: { isAdmin?: boolean },
  ): Promise<{ ok: true; captureConfig: TikTokLiveCaptureConfig } | { ok: false; error: string }> {
    await this.ensureHydratedAsync(false);
    const prev = structuredClone(this.platformConfig);
    const now = Date.now();
    const sanitized = sanitizeLiveCaptureConfig(rawInput, boundUsername || '', now);
    const normUser = normalizeCaptureUsername(
      sanitized.tiktokUsername || boundUsername || '',
    ).toLowerCase();

    const nextByUser = { ...(this.platformConfig.liveCaptureByUsername ?? {}) };
    if (normUser) {
      nextByUser[normUser] = sanitized;
      const keys = Object.keys(nextByUser);
      if (keys.length > MAX_LIVE_CAPTURE_USERS) {
        const sortedByOldest = keys.sort(
          (a, b) => (nextByUser[a]?.updatedAt ?? 0) - (nextByUser[b]?.updatedAt ?? 0),
        );
        for (const staleKey of sortedByOldest.slice(0, keys.length - MAX_LIVE_CAPTURE_USERS)) {
          if (staleKey !== normUser) {
            delete nextByUser[staleKey];
          }
        }
      }
    }

    const isAdmin = options?.isAdmin === true;
    this.platformConfig = {
      ...this.platformConfig,
      // Only administrators may update the global fallback liveCapture config; streamers update strictly their own key
      liveCapture: isAdmin ? sanitized : this.platformConfig.liveCapture,
      liveCaptureByUsername: nextByUser,
      updatedAt: now,
    };

    const supabase = getServerSupabaseClient();
    if (supabase) {
      const saved = await this.persistPlatformConfigAsync();
      if (!saved.ok) {
        this.platformConfig = prev;
        this.applyRuntimePlatformConfig();
        return {
          ok: false,
          error: saved.error || 'Não foi possível salvar a configuração de captura no banco de dados.',
        };
      }
    }
    return { ok: true, captureConfig: structuredClone(sanitized) };
  }

  async purgeSyntheticTestDataAsync(): Promise<{
    purgedPartnershipsCount: number;
    purgedEventsCount: number;
  }> {
    await this.ensureHydratedAsync(false);
    const supabase = getServerSupabaseClient();
    const syntheticIds = this.partnerships
      .filter((p) =>
        isSyntheticTestPartnership({
          id: p.id,
          email: p.email,
          fullName: p.fullName,
          tiktokUsername: p.tiktokUsername,
        }),
      )
      .map((p) => p.id);

    this.partnerships = this.partnerships.filter((p) => !syntheticIds.includes(p.id));

    if (supabase && syntheticIds.length > 0) {
      const tasks: Array<PromiseLike<unknown>> = [];
      if (this.tableSupport.partnerships) {
        tasks.push(
          supabase
            .from('partnership_requests')
            .delete()
            .in(
              'id',
              syntheticIds.map((id) => toDbId(id, this.scope)),
            ),
        );
      }
      tasks.push(
        supabase
          .from('quiz_questions')
          .delete()
          .eq('category', this.getScopedCategory(SYS_PARTNERSHIP_CATEGORY))
          .in(
            'id',
            syntheticIds.map((id) => toDeterministicUuid(toDbId(id, this.scope))),
          ),
      );
      await Promise.allSettled(tasks);
    }

    const beforeEvents = this.events.length;
    this.events = this.events.filter(
      (evt) =>
        !String(evt.userEmail ?? '').toLowerCase().endsWith('@audit.leveluplive.local') &&
        !String(evt.userEmail ?? '').toLowerCase().endsWith('@example.com') &&
        !String(evt.userId ?? '').startsWith('__t_'),
    );
    return {
      purgedPartnershipsCount: syntheticIds.length,
      purgedEventsCount: Math.max(0, beforeEvents - this.events.length),
    };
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

    await this.ensureHydratedAsync();
    let idx = this.partnerships.findIndex((p) => p.id === partnershipId);
    if (idx < 0) {
      await this.ensureHydratedAsync(true);
      idx = this.partnerships.findIndex((p) => p.id === partnershipId);
    }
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
    await this.ensureHydratedAsync(false);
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
    // Keep only bounded volatile in-memory ring buffer; never persist event histories to database
    this.events = [item, ...this.events].slice(0, MAX_LOCAL_EVENTS);
  }

  async listSystemEventsAsync(): Promise<PlatformSystemEventRecord[]> {
    return [...this.events];
  }

  async purgeScopeFromSupabaseAsync(): Promise<void> {
    if (this.scope === 'prod') return;
    const supabase = getServerSupabaseClient();
    if (!supabase) return;
    const prefix = getScopePrefix(this.scope);
    if (!prefix) return;

    const escapedPrefix = escapeSqlLikeLiteral(prefix);
    await Promise.allSettled([
      supabase.from('partnership_requests').delete().like('id', `${escapedPrefix}%`),
      supabase.from('platform_events').delete().like('id', `${escapedPrefix}%`),
      supabase.from('quiz_questions').delete().eq('category', this.getScopedCategory(SYS_PARTNERSHIP_CATEGORY)),
      supabase.from('quiz_questions').delete().eq('category', this.getScopedCategory(SYS_PLATFORM_EVENT_CATEGORY)),
      supabase.from('quiz_questions').delete().eq('category', this.getScopedCategory(SYS_PLATFORM_CONFIG_CATEGORY)),
    ]);
    this.partnerships = [];
    this.events = [];
  }
}

