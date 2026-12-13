import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { QUIZ_BANK_500 } from '../data/quizQuestions500.ts';

type RowRecord = Record<string, unknown>;

interface FilterOp {
  kind: 'eq' | 'neq' | 'in' | 'like' | 'ilike' | 'not' | 'gt' | 'gte' | 'lt' | 'lte' | 'is';
  column: string;
  operator?: string;
  value: unknown;
}

const DEFAULT_PK_BY_TABLE: Record<string, string> = {
  app_accounts: 'id',
  app_sessions: 'token',
  quiz_questions: 'id',
  live_session_history: 'id',
  partnership_requests: 'id',
  platform_events: 'id',
  partners: 'user_id',
  partner_wallets: 'user_id',
  partner_referrals: 'id',
  partner_commissions: 'id',
  partner_withdrawal_requests: 'id',
  partner_wallet_ledger: 'id',
  partner_program_settings: 'id',
  partner_admin_audit_logs: 'id',
  partner_payout_provider_config: 'config_key',
};

function cloneRow<T>(row: T): T {
  return structuredClone(row);
}

function sqlLikeMatch(input: string, pattern: string, caseInsensitive: boolean): boolean {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regexBody = escaped.replace(/%/g, '.*').replace(/_/g, '.');
  const re = new RegExp(`^${regexBody}$`, caseInsensitive ? 'is' : 's');
  return re.test(input);
}

function evalSingleOp(rowValue: unknown, op: string, target: unknown): boolean {
  switch (op) {
    case 'eq':
      return rowValue === target;
    case 'neq':
      return rowValue !== target;
    case 'in':
      return Array.isArray(target) && target.includes(rowValue);
    case 'like':
      return typeof rowValue === 'string' && typeof target === 'string'
        ? sqlLikeMatch(rowValue, target, false)
        : false;
    case 'ilike':
      return typeof rowValue === 'string' && typeof target === 'string'
        ? sqlLikeMatch(rowValue, target, true)
        : false;
    case 'gt':
      return (rowValue as number | string) > (target as number | string);
    case 'gte':
      return (rowValue as number | string) >= (target as number | string);
    case 'lt':
      return (rowValue as number | string) < (target as number | string);
    case 'lte':
      return (rowValue as number | string) <= (target as number | string);
    case 'is':
      return rowValue === target;
    default:
      return true;
  }
}

function matchesFilters(row: RowRecord, filters: FilterOp[]): boolean {
  for (const f of filters) {
    const val = row[f.column];
    if (f.kind === 'not') {
      const inner = evalSingleOp(val, f.operator || 'eq', f.value);
      if (inner) return false;
    } else {
      if (!evalSingleOp(val, f.kind, f.value)) return false;
    }
  }
  return true;
}

function resolveConflictKeys(table: string, onConflict?: string): string[] {
  if (onConflict && onConflict.trim()) {
    return onConflict
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [DEFAULT_PK_BY_TABLE[table] || 'id'];
}

function findMatchingRowIndex(rows: RowRecord[], candidate: RowRecord, keys: string[]): number {
  return rows.findIndex((existing) =>
    keys.every((k) => existing[k] !== undefined && existing[k] === candidate[k]),
  );
}

class InMemoryQueryBuilder {
  private readonly tables: Map<string, RowRecord[]>;
  private readonly table: string;
  private mode: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
  private payload: RowRecord | RowRecord[] | null = null;
  private onConflict?: string;
  private filters: FilterOp[] = [];
  private orderBy: Array<{ column: string; ascending: boolean }> = [];
  private limitCount: number | null = null;
  private rangeSlice: [number, number] | null = null;
  private returnMode: 'many' | 'single' | 'maybeSingle' = 'many';
  private returningSelect = false;
  private selectCountMode = false;
  private selectHeadOnly = false;

  constructor(tables: Map<string, RowRecord[]>, table: string) {
    this.tables = tables;
    this.table = table;
  }

  private getTableRows(): RowRecord[] {
    let rows = this.tables.get(this.table);
    if (!rows) {
      rows = [];
      this.tables.set(this.table, rows);
    }
    return rows;
  }

  select(_columns?: string, opts?: { count?: string; head?: boolean }): this {
    if (opts?.count) this.selectCountMode = true;
    if (opts?.head) this.selectHeadOnly = true;
    if (this.mode === 'select') {
      this.mode = 'select';
    } else {
      this.returningSelect = true;
    }
    return this;
  }

  insert(values: RowRecord | RowRecord[]): this {
    this.mode = 'insert';
    this.payload = values;
    return this;
  }

  upsert(values: RowRecord | RowRecord[], opts?: { onConflict?: string }): this {
    this.mode = 'upsert';
    this.payload = values;
    this.onConflict = opts?.onConflict;
    return this;
  }

  update(patch: RowRecord): this {
    this.mode = 'update';
    this.payload = patch;
    return this;
  }

  delete(): this {
    this.mode = 'delete';
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ kind: 'eq', column, value });
    return this;
  }

  neq(column: string, value: unknown): this {
    this.filters.push({ kind: 'neq', column, value });
    return this;
  }

  in(column: string, values: unknown[]): this {
    this.filters.push({ kind: 'in', column, value: values });
    return this;
  }

  like(column: string, pattern: string): this {
    this.filters.push({ kind: 'like', column, value: pattern });
    return this;
  }

  ilike(column: string, pattern: string): this {
    this.filters.push({ kind: 'ilike', column, value: pattern });
    return this;
  }

  not(column: string, operator: string, value: unknown): this {
    this.filters.push({ kind: 'not', column, operator, value });
    return this;
  }

  gt(column: string, value: unknown): this {
    this.filters.push({ kind: 'gt', column, value });
    return this;
  }

  gte(column: string, value: unknown): this {
    this.filters.push({ kind: 'gte', column, value });
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filters.push({ kind: 'lt', column, value });
    return this;
  }

  lte(column: string, value: unknown): this {
    this.filters.push({ kind: 'lte', column, value });
    return this;
  }

  is(column: string, value: unknown): this {
    this.filters.push({ kind: 'is', column, value });
    return this;
  }

  order(column: string, opts?: { ascending?: boolean }): this {
    this.orderBy.push({ column, ascending: opts?.ascending !== false });
    return this;
  }

  limit(count: number): this {
    this.limitCount = count;
    return this;
  }

  range(from: number, to: number): this {
    this.rangeSlice = [from, to];
    return this;
  }

  single(): this {
    this.returnMode = 'single';
    return this;
  }

  maybeSingle(): this {
    this.returnMode = 'maybeSingle';
    return this;
  }

  private normalizeInsertRow(raw: RowRecord): RowRecord {
    const copy = cloneRow(raw);
    const pk = DEFAULT_PK_BY_TABLE[this.table] || 'id';
    if (pk === 'id' && (copy.id === undefined || copy.id === null || copy.id === '')) {
      copy.id = crypto.randomUUID();
    }
    if (copy.created_at === undefined) {
      copy.created_at =
        this.table === 'app_accounts' || this.table === 'app_sessions'
          ? Date.now()
          : new Date().toISOString();
    }
    return copy;
  }

  private execute(): {
    data: unknown;
    count?: number | null;
    error: { code?: string; message: string } | null;
  } {
    const rows = this.getTableRows();

    if (this.mode === 'select') {
      let matched = rows.filter((r) => matchesFilters(r, this.filters)).map(cloneRow);
      const totalMatched = matched.length;
      if (this.orderBy.length > 0) {
        matched.sort((a, b) => {
          for (const ord of this.orderBy) {
            const av = a[ord.column];
            const bv = b[ord.column];
            if (av === bv) continue;
            if (av === undefined || av === null) return ord.ascending ? 1 : -1;
            if (bv === undefined || bv === null) return ord.ascending ? -1 : 1;
            const cmp = av < bv ? -1 : 1;
            return ord.ascending ? cmp : -cmp;
          }
          return 0;
        });
      }
      if (this.rangeSlice) {
        matched = matched.slice(this.rangeSlice[0], this.rangeSlice[1] + 1);
      }
      if (this.limitCount !== null) {
        matched = matched.slice(0, this.limitCount);
      }
      if (this.selectHeadOnly) {
        return { data: null, count: this.selectCountMode ? totalMatched : null, error: null };
      }
      const res = this.formatResult(matched);
      return this.selectCountMode ? { ...res, count: totalMatched } : res;
    }

    if (this.mode === 'insert') {
      const items = (Array.isArray(this.payload) ? this.payload : this.payload ? [this.payload] : []).map((r) =>
        this.normalizeInsertRow(r),
      );
      const keys = resolveConflictKeys(this.table);
      for (const item of items) {
        if (findMatchingRowIndex(rows, item, keys) >= 0) {
          return {
            data: null,
            error: { code: '23505', message: `duplicate key value violates unique constraint on ${this.table}` },
          };
        }
        rows.push(item);
      }
      return this.formatResult(this.returningSelect ? items.map(cloneRow) : items.map(cloneRow));
    }

    if (this.mode === 'upsert') {
      const items = (Array.isArray(this.payload) ? this.payload : this.payload ? [this.payload] : []).map((r) =>
        this.normalizeInsertRow(r),
      );
      const keys = resolveConflictKeys(this.table, this.onConflict);
      const saved: RowRecord[] = [];
      for (const item of items) {
        const idx = findMatchingRowIndex(rows, item, keys);
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...item };
          saved.push(cloneRow(rows[idx]));
        } else {
          rows.push(item);
          saved.push(cloneRow(item));
        }
      }
      return this.formatResult(saved);
    }

    if (this.mode === 'update') {
      const patch = (this.payload && !Array.isArray(this.payload) ? this.payload : {}) as RowRecord;
      const updated: RowRecord[] = [];
      for (let i = 0; i < rows.length; i++) {
        if (matchesFilters(rows[i], this.filters)) {
          rows[i] = { ...rows[i], ...cloneRow(patch) };
          updated.push(cloneRow(rows[i]));
        }
      }
      return this.formatResult(updated);
    }

    if (this.mode === 'delete') {
      const removed: RowRecord[] = [];
      for (let i = rows.length - 1; i >= 0; i--) {
        if (matchesFilters(rows[i], this.filters)) {
          removed.push(cloneRow(rows[i]));
          rows.splice(i, 1);
        }
      }
      if (this.table === 'app_accounts' && removed.length > 0) {
        const deletedIds = new Set(removed.map((r) => r.id));
        const sessions = this.tables.get('app_sessions');
        if (sessions) {
          for (let i = sessions.length - 1; i >= 0; i--) {
            if (deletedIds.has(sessions[i].user_id)) {
              sessions.splice(i, 1);
            }
          }
        }
      }
      return this.formatResult(removed);
    }

    return { data: [], error: null };
  }

  private formatResult(items: RowRecord[]): { data: unknown; error: { code?: string; message: string } | null } {
    if (this.returnMode === 'single') {
      if (items.length === 0) {
        return { data: null, error: { code: 'PGRST116', message: 'The result contains 0 rows' } };
      }
      return { data: items[0], error: null };
    }
    if (this.returnMode === 'maybeSingle') {
      return { data: items[0] ?? null, error: null };
    }
    return { data: items, error: null };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: { code?: string; message: string } | null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
  }
}

let singletonClient: SupabaseClient | null = null;

/**
 * Isolated in-memory Supabase client shim strictly for automated CI test runs
 * when CI_INMEMORY_SUPABASE=1 and no real Supabase credentials are provided.
 * Never enabled in production.
 */
export function getInMemorySupabaseTestClient(): SupabaseClient {
  if (singletonClient) return singletonClient;
  const tables = new Map<string, RowRecord[]>();
  const baseTs = Date.now() - QUIZ_BANK_500.length * 1000;
  tables.set(
    'quiz_questions',
    QUIZ_BANK_500.map((q, idx) => ({
      id: `seed-q-${idx + 1}`,
      category: q.category,
      question: q.question,
      option_a: q.options[0],
      option_b: q.options[1],
      option_c: q.options[2],
      correct_option: q.correctOption,
      created_at: new Date(baseTs + idx * 1000).toISOString(),
    })),
  );
  const client = {
    from(table: string) {
      return new InMemoryQueryBuilder(tables, table);
    },
    async rpc(_fn: string, _params?: Record<string, unknown>) {
      return {
        data: null,
        error: {
          code: '42883',
          message: 'function does not exist in in-memory CI test shim',
        },
      };
    },
  };
  singletonClient = client as unknown as SupabaseClient;
  return singletonClient;
}
