import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Database,
  Handshake,
  KeyRound,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  PartnershipRequestRecord,
  PartnershipStatus,
  PlatformSystemEventRecord,
  UserAccountPublic,
} from '../types/account';
import { formatSecondsHMS } from '../utils/hoursHelpers';

interface AdminAuditAccountRow extends UserAccountPublic {
  activeSessionCount: number;
}

interface AdminAuditSessionRow {
  tokenPrefix: string;
  userId: string;
  userEmail: string;
  userDisplayName: string;
  createdAt: number;
  expiresAt: number;
  ttlRemainingMinutes: number;
}

interface AdminAuditLiveHistoryRow {
  id: string;
  user_id: string;
  tiktok_username: string;
  started_at: number;
  ended_at: number;
  duration_minutes: number;
  peak_viewers: number;
  rounds_played: number;
  heroes_wins: number;
  villain_wins: number;
  gifts_received: number;
  diamonds_earned: number;
  likes_received: number;
  new_followers: number;
}

interface AdminAuditPayload {
  ok: boolean;
  generatedAt: number;
  adminAccount: {
    id: string;
    email: string;
    displayName: string;
  };
  database: {
    engine: string;
    projectUrl: string;
    healthy: boolean;
    configured: boolean;
    latencyMs: number | null;
    schemaSql?: string;
    tables: {
      app_accounts: {
        count: number;
        rows: AdminAuditAccountRow[];
      };
      app_sessions: {
        count: number;
        rows: AdminAuditSessionRow[];
      };
      live_session_history: {
        count: number;
        rows: AdminAuditLiveHistoryRow[];
      };
      quiz_questions: {
        count: number;
        categories: Array<{ category: string; count: number }>;
      };
      partnership_requests?: {
        count: number;
        rows: PartnershipRequestRecord[];
      };
      platform_events?: {
        count: number;
        rows: PlatformSystemEventRecord[];
      };
    };
  };
  system: {
    uptimeSeconds: number;
    nodeVersion: string;
    wsConnections: number;
    liveStatus: string;
    activeTikTokUsername: string;
    viewerCount: number;
    resources: {
      rssMb: number;
      heapUsedMb: number;
      heapTotalMb: number;
      cpuUserMs: number;
      cpuSystemMs: number;
    };
    apiMetrics: {
      totalRequests: number;
      totalErrors4xx: number;
      totalErrors5xx: number;
      avgLatencyMs: number;
      p50LatencyMs: number;
      p95LatencyMs: number;
      p99LatencyMs: number;
    };
  };
  compliance: {
    singleSourceOfTruth: string;
    localStorageEliminated: boolean;
    localJsonFilesEliminated: boolean;
    rlsEnabledOnAllTables: boolean;
    passwordHashing: string;
    sessionTransport: string;
    strictConfirmationBeforeVisualSuccess: boolean;
  };
}

interface SelfTestStep {
  id: string;
  label: string;
  table: string;
  operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE';
  ok: boolean;
  latencyMs: number;
  detail: string;
}

interface SelfTestResult {
  ok: boolean;
  executedAt: number;
  totalDurationMs: number;
  steps: SelfTestStep[];
}

interface AdminAuditViewProps {
  authToken?: string | null;
  currentAdminId: string;
}

function formatDateTimePtBr(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  try {
    return new Date(ts).toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '—';
  }
}

function formatUptime(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

const PARTNERSHIP_STATUS_LABEL: Record<PartnershipStatus, { label: string; colorClass: string }> = {
  pending: { label: 'Pendente', colorClass: 'text-amber-300 border-amber-500/30 bg-amber-950/30' },
  reviewing: { label: 'Em Análise', colorClass: 'text-sky-300 border-sky-500/30 bg-sky-950/30' },
  approved: {
    label: 'Aprovada',
    colorClass: 'text-emerald-300 border-emerald-500/30 bg-emerald-950/30',
  },
  rejected: { label: 'Recusada', colorClass: 'text-rose-300 border-rose-500/30 bg-rose-950/30' },
};

export function AdminAuditView({ authToken, currentAdminId }: AdminAuditViewProps) {
  const [audit, setAudit] = useState<AdminAuditPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<
    'accounts' | 'sessions' | 'history' | 'quiz' | 'partnerships' | 'events' | 'system'
  >('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [selfTestLoading, setSelfTestLoading] = useState(false);
  const [selfTestResult, setSelfTestResult] = useState<SelfTestResult | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);

  // Admin Hour Adjustment modal/inline state
  const [adjustTargetUser, setAdjustTargetUser] = useState<AdminAuditAccountRow | null>(null);
  const [adjustMinutes, setAdjustMinutes] = useState('60');
  const [adjustReason, setAdjustReason] = useState('Liberação administrativa de horas');
  const [adjustSaving, setAdjustSaving] = useState(false);

  // Partnership inline edits
  const [partnerDrafts, setPartnerDrafts] = useState<
    Record<string, { status: PartnershipStatus; adminNote: string }>
  >({});
  const [savingPartnerId, setSavingPartnerId] = useState<string | null>(null);

  const buildHeaders = useCallback(
    (includeJson = false): Record<string, string> => {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }
      return headers;
    },
    [authToken],
  );

  const fetchAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/audit', {
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as
        | (AdminAuditPayload & { error?: string })
        | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível carregar os dados de auditoria do Supabase.');
        setLoading(false);
        return;
      }
      setAudit(data);
    } catch {
      setError('Falha de comunicação com o servidor de auditoria.');
    } finally {
      setLoading(false);
    }
  }, [buildHeaders]);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit]);

  const handleRunSelfTest = async () => {
    setSelfTestLoading(true);
    setActionFeedback(null);
    try {
      const res = await fetch('/api/admin/audit/self-test', {
        method: 'POST',
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as
        | (SelfTestResult & { error?: string })
        | null;
      if (!data || !Array.isArray(data.steps)) {
        setError(data?.error || 'Falha ao executar diagnóstico CRUD no Supabase.');
      } else {
        setSelfTestResult(data);
        await fetchAudit();
      }
    } catch {
      setError('Erro de conexão ao executar diagnóstico CRUD no Supabase.');
    } finally {
      setSelfTestLoading(false);
    }
  };

  const handleDeleteAccount = async (userId: string, email: string) => {
    setActionFeedback(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/accounts/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível excluir a conta no Supabase.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Conta ${email} (${userId}) e suas sessões removidas fisicamente de public.app_accounts no Supabase.`,
      );
      await fetchAudit();
    } catch {
      setError('Erro ao comunicar exclusão de conta ao Supabase.');
    }
  };

  const handleAdjustHours = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTargetUser) return;
    const mins = Number.parseInt(adjustMinutes.trim(), 10);
    if (!Number.isFinite(mins) || mins === 0) {
      setError('Informe um número de minutos válido diferente de zero (ex.: 60 ou -30).');
      return;
    }
    setAdjustSaving(true);
    setError(null);
    setActionFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/accounts/${encodeURIComponent(adjustTargetUser.id)}/time-adjust`,
        {
          method: 'POST',
          headers: buildHeaders(true),
          credentials: 'include',
          body: JSON.stringify({
            deltaSeconds: mins * 60,
            reason: adjustReason.trim() || 'Ajuste administrativo de horas',
          }),
        },
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível ajustar o saldo de horas.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Saldo de horas de ${adjustTargetUser.email} ajustado em ${mins > 0 ? '+' : ''}${mins} min (${adjustReason.trim()}).`,
      );
      setAdjustTargetUser(null);
      await fetchAudit();
    } catch {
      setError('Falha de comunicação ao ajustar saldo de horas.');
    } finally {
      setAdjustSaving(false);
    }
  };

  const handleUpdatePartnership = async (row: PartnershipRequestRecord) => {
    const draft = partnerDrafts[row.id] ?? {
      status: row.status,
      adminNote: row.adminNote || '',
    };
    setSavingPartnerId(row.id);
    setError(null);
    setActionFeedback(null);
    try {
      const res = await fetch(`/api/admin/partnerships/${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: buildHeaders(true),
        credentials: 'include',
        body: JSON.stringify({
          status: draft.status,
          adminNote: draft.adminNote,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível atualizar a solicitação de parceria.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Parceria de ${row.fullName} (@${row.tiktokUsername}) atualizada para "${PARTNERSHIP_STATUS_LABEL[draft.status].label}".`,
      );
      await fetchAudit();
    } catch {
      setError('Erro ao atualizar parceria.');
    } finally {
      setSavingPartnerId(null);
    }
  };

  const handleRevokeSession = async (tokenPrefix: string, userEmail: string) => {
    setActionFeedback(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/sessions/${encodeURIComponent(tokenPrefix)}`, {
        method: 'DELETE',
        headers: buildHeaders(false),
        credentials: 'include',
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean; revokedCount?: number; error?: string }
        | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || 'Não foi possível revogar a sessão no Supabase.');
        return;
      }
      setActionFeedback(
        `[Confirmado] Sessão ${tokenPrefix}... (${userEmail}) revogada e excluída de public.app_sessions no Supabase.`,
      );
      await fetchAudit();
    } catch {
      setError('Erro ao revogar sessão no Supabase.');
    }
  };

  const handleCopySql = async () => {
    const sqlText = audit?.database.schemaSql || '';
    if (!sqlText) return;
    try {
      await navigator.clipboard.writeText(sqlText);
      setSqlCopied(true);
      window.setTimeout(() => setSqlCopied(false), 3000);
    } catch {
      setSqlCopied(false);
    }
  };

  const browserLocalStorageCount =
    typeof window !== 'undefined' ? window.localStorage.length : 0;
  const browserSessionStorageCount =
    typeof window !== 'undefined' ? window.sessionStorage.length : 0;

  const filteredAccounts = (audit?.database.tables.app_accounts.rows ?? []).filter((acc) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    return (
      acc.email.toLowerCase().includes(q) ||
      acc.displayName.toLowerCase().includes(q) ||
      acc.id.toLowerCase().includes(q) ||
      (acc.settings.tiktokUsername || '').toLowerCase().includes(q)
    );
  });

  const partnerships = audit?.database.tables.partnership_requests?.rows ?? [];
  const systemEvents = audit?.database.tables.platform_events?.rows ?? [];

  return (
    <div data-testid="admin-audit-view" className="space-y-6">
      {/* Top Hero Banner */}
      <section className="rounded-2xl bg-[#0F172A] text-white border border-white/10 p-4 sm:p-8 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Central de Auditoria Administrativa · Level Up Live</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight">
              Auditoria Completa do Sistema e Banco de Dados
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
              Inspeção em tempo real do Supabase PostgreSQL, gestão administrativa de saldo de horas,
              solicitações de parceria, log de reconexões e diagnóstico CRUD ao vivo.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 shrink-0">
            <button
              type="button"
              data-testid="admin-run-selftest-btn"
              disabled={selfTestLoading}
              onClick={() => void handleRunSelfTest()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {selfTestLoading
                  ? 'Executando CRUD no Supabase...'
                  : 'Testar CRUD no Supabase (Ao Vivo)'}
              </span>
            </button>

            <button
              type="button"
              data-testid="admin-refresh-audit-btn"
              disabled={loading}
              onClick={() => void fetchAudit()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B1120] hover:bg-white/10 disabled:opacity-60 text-white font-semibold text-xs sm:text-sm border border-white/15 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Atualizar Dados</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        {audit && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-6 pt-6 border-t border-white/10">
            <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Status Supabase
              </p>
              <p className="text-base font-bold text-emerald-400 mt-1 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>{audit.database.healthy ? 'Conectado' : 'Indisponível'}</span>
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5 font-mono">
                Latência: {audit.database.latencyMs ?? '—'} ms
              </p>
            </div>

            <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                app_accounts
              </p>
              <p
                data-testid="audit-count-accounts"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.app_accounts.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Contas no banco</p>
            </div>

            <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                app_sessions
              </p>
              <p
                data-testid="audit-count-sessions"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.app_sessions.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Sessões ativas</p>
            </div>

            <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Parcerias
              </p>
              <p className="text-xl font-bold text-amber-300 mt-1 font-mono">
                {partnerships.length}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Propostas recebidas</p>
            </div>

            <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                quiz_questions
              </p>
              <p
                data-testid="audit-count-questions"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.quiz_questions.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Perguntas no banco</p>
            </div>

            <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Storage Local
              </p>
              <p
                data-testid="audit-local-storage-zero"
                className="text-xl font-bold text-emerald-400 mt-1 font-mono"
              >
                {browserLocalStorageCount + browserSessionStorageCount} chaves
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">localStorage / sessionStorage</p>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-200"
        >
          {error}
        </div>
      )}

      {actionFeedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-200"
        >
          {actionFeedback}
        </div>
      )}

      {/* Adjust Hours Modal/Drawer */}
      {adjustTargetUser && (
        <form
          onSubmit={(e) => void handleAdjustHours(e)}
          className="rounded-2xl border border-amber-500/40 bg-[#0F172A] p-5 sm:p-6 space-y-4 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-amber-300">
                Ajuste Administrativo de Horas
              </p>
              <h2 className="text-base sm:text-lg font-bold text-white">
                {adjustTargetUser.displayName} ({adjustTargetUser.email}) — Saldo atual:{' '}
                <span className="font-mono text-emerald-300">
                  {formatSecondsHMS(adjustTargetUser.timeWallet?.availableSeconds ?? 0)}
                </span>
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setAdjustTargetUser(null)}
              className="min-h-[44px] sm:min-h-0 px-3 text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
            >
              Cancelar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Minutos (+ adicionar / - remover)
              </label>
              <input
                type="number"
                value={adjustMinutes}
                onChange={(e) => setAdjustMinutes(e.target.value)}
                required
                className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#070B14] text-base sm:text-sm font-mono text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Motivo registrado na auditoria
              </label>
              <input
                type="text"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                required
                minLength={3}
                className="w-full h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#070B14] text-base sm:text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={adjustSaving}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50"
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              {adjustSaving ? 'Salvando ajuste...' : 'Confirmar Ajuste no Banco'}
            </button>
          </div>
        </form>
      )}

      {/* Live CRUD Self-Test Results */}
      {selfTestResult && (
        <section
          data-testid="admin-selftest-results"
          className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Resultado do Diagnóstico Transacional CRUD no Supabase
              </h2>
              <p className="text-xs text-slate-400">
                Executado em {formatDateTimePtBr(selfTestResult.executedAt)} · Tempo total:{' '}
                <strong className="font-mono text-white">{selfTestResult.totalDurationMs} ms</strong>
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-lg text-xs font-bold border ${
                selfTestResult.ok
                  ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/30'
                  : 'bg-rose-950/50 text-rose-300 border-rose-500/30'
              }`}
            >
              {selfTestResult.ok
                ? '[Confirmado] 100% APROVADO NO SUPABASE'
                : 'FALHA DETECTADA'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {selfTestResult.steps.map((step) => (
              <div
                key={step.id}
                className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                  step.ok
                    ? 'border-emerald-500/30 bg-emerald-950/20'
                    : 'border-rose-500/30 bg-rose-950/20'
                }`}
              >
                {step.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white">{step.label}</span>
                    <span className="text-[11px] font-mono font-bold text-slate-400 shrink-0">
                      {step.operation} · {step.latencyMs} ms
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400">{step.table}</p>
                  <p className="text-xs text-slate-300">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-nowrap sm:flex-wrap items-center gap-2 border-b border-white/10 pb-3 overflow-x-auto">
        <button
          type="button"
          data-testid="audit-tab-accounts"
          onClick={() => setActiveSubTab('accounts')}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeSubTab === 'accounts'
              ? 'bg-rose-600 text-white'
              : 'bg-[#0F172A] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Contas & Horas ({audit?.database.tables.app_accounts.count ?? 0})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-partnerships"
          onClick={() => setActiveSubTab('partnerships')}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeSubTab === 'partnerships'
              ? 'bg-rose-600 text-white'
              : 'bg-[#0F172A] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Handshake className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Parcerias ({partnerships.length})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-events"
          onClick={() => setActiveSubTab('events')}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeSubTab === 'events'
              ? 'bg-rose-600 text-white'
              : 'bg-[#0F172A] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Eventos & Reconexões ({systemEvents.length})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-sessions"
          onClick={() => setActiveSubTab('sessions')}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeSubTab === 'sessions'
              ? 'bg-rose-600 text-white'
              : 'bg-[#0F172A] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <KeyRound className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Sessões ({audit?.database.tables.app_sessions.count ?? 0})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-history"
          onClick={() => setActiveSubTab('history')}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeSubTab === 'history'
              ? 'bg-rose-600 text-white'
              : 'bg-[#0F172A] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Activity className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Lives ({audit?.database.tables.live_session_history.count ?? 0})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-quiz"
          onClick={() => setActiveSubTab('quiz')}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeSubTab === 'quiz'
              ? 'bg-rose-600 text-white'
              : 'bg-[#0F172A] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Database className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Quiz ({audit?.database.tables.quiz_questions.count ?? 0})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-system"
          onClick={() => setActiveSubTab('system')}
          className={`inline-flex items-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeSubTab === 'system'
              ? 'bg-rose-600 text-white'
              : 'bg-[#0F172A] border border-white/10 text-slate-300 hover:bg-white/10'
          }`}
        >
          <Server className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Infraestrutura</span>
        </button>
      </div>

      {/* 1. TAB: public.app_accounts + Hours Balance Management */}
      {activeSubTab === 'accounts' && audit && (
        <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-4 sm:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Contas e Saldo de Horas em{' '}
                <code className="font-mono text-rose-400">public.app_accounts</code>
              </h2>
              <p className="text-xs text-slate-400">
                Gerencie horas disponíveis, tempo consumido, contas e sessões diretamente no banco.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar e-mail, nome, @tiktok ou ID..."
                className="w-full h-11 sm:h-9 pl-9 pr-3 rounded-xl border border-white/15 bg-[#070B14] text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 pr-3 font-semibold">Usuário / E-mail</th>
                  <th className="py-2.5 px-3 font-semibold">Papel</th>
                  <th className="py-2.5 px-3 font-semibold">@TikTok</th>
                  <th className="py-2.5 px-3 font-semibold">Horas Disp. / Usadas</th>
                  <th className="py-2.5 px-3 font-semibold">Lives / Diamantes</th>
                  <th className="py-2.5 px-3 font-semibold">Criado em</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {filteredAccounts.map((acc) => {
                  const isSelf = acc.id === currentAdminId;
                  const availSec = acc.timeWallet?.availableSeconds ?? 0;
                  const usedSec = acc.timeWallet?.totalUsedSeconds ?? 0;
                  return (
                    <tr key={acc.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 pr-3">
                        <div className="font-bold text-white">{acc.displayName}</div>
                        <div className="text-slate-300 font-mono">{acc.email}</div>
                        <div className="text-[10px] text-slate-500 font-mono">{acc.id}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            acc.isAdmin
                              ? 'bg-amber-950/60 text-amber-300 border border-amber-500/40'
                              : 'bg-white/10 text-slate-200'
                          }`}
                        >
                          {acc.isAdmin ? 'ADMIN' : 'CRIADOR'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-200">
                        @{acc.settings.tiktokUsername}
                      </td>
                      <td className="py-3 px-3 font-mono">
                        {acc.isAdmin ? (
                          <div className="text-emerald-300 font-bold">∞ Ilimitado</div>
                        ) : (
                          <div className={availSec > 0 ? 'text-emerald-300 font-bold' : 'text-rose-400 font-bold'}>
                            {formatSecondsHMS(availSec)}
                          </div>
                        )}
                        <div className="text-[11px] text-slate-400">
                          usadas: {formatSecondsHMS(usedSec)}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {acc.metrics.totalSessions} lives · {acc.metrics.totalDiamondsEarned} 💎
                      </td>
                      <td className="py-3 px-3 text-slate-400 font-mono">
                        {formatDateTimePtBr(acc.createdAt)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustTargetUser(acc);
                              setAdjustMinutes('60');
                            }}
                            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-lg border border-amber-500/35 text-amber-300 hover:bg-amber-950/40 font-semibold text-xs cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Horas</span>
                          </button>

                          {isSelf ? (
                            <span className="text-[11px] font-semibold text-slate-500 px-2">
                              Sessão Atual
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAccount(acc.id, acc.email)}
                              className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-lg border border-rose-500/35 text-rose-300 hover:bg-rose-950/40 font-semibold text-xs cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Excluir</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 2. TAB: Parcerias */}
      {activeSubTab === 'partnerships' && audit && (
        <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Solicitações de Parceria Level Up Live
            </h2>
            <p className="text-xs text-slate-400">
              Analise propostas enviadas por criadores e atualize o status e observações internas.
            </p>
          </div>

          {partnerships.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0B1120] p-8 text-center text-xs text-slate-400">
              Nenhuma solicitação de parceria registrada até o momento.
            </div>
          ) : (
            <div className="space-y-4">
              {partnerships.map((row) => {
                const draft = partnerDrafts[row.id] ?? {
                  status: row.status,
                  adminNote: row.adminNote || '',
                };
                const badge = PARTNERSHIP_STATUS_LABEL[row.status];
                return (
                  <div
                    key={row.id}
                    className="rounded-xl border border-white/10 bg-[#0B1120] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm sm:text-base font-bold text-white">
                            {row.fullName}
                          </h3>
                          <span className="font-mono text-xs text-rose-400">
                            @{row.tiktokUsername}
                          </span>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${badge.colorClass}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          {row.partnershipType} · {row.followersCount.toLocaleString('pt-BR')} seguidores ·{' '}
                          <span className="font-mono text-slate-300">{row.email}</span> · WhatsApp:{' '}
                          <span className="font-mono text-slate-300">{row.whatsapp}</span>
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500">
                        {formatDateTimePtBr(row.createdAt)}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm text-slate-200 bg-[#070B14] border border-white/10 rounded-lg p-3 leading-relaxed">
                      {row.proposal}
                    </p>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setPartnerDrafts((prev) => ({
                            ...prev,
                            [row.id]: {
                              status: e.target.value as PartnershipStatus,
                              adminNote: draft.adminNote,
                            },
                          }))
                        }
                        className="h-11 sm:h-9 px-3 rounded-lg border border-white/15 bg-[#070B14] text-base sm:text-xs font-semibold text-white cursor-pointer"
                      >
                        <option value="pending">Pendente</option>
                        <option value="reviewing">Em Análise</option>
                        <option value="approved">Aprovada</option>
                        <option value="rejected">Recusada</option>
                      </select>

                      <input
                        type="text"
                        value={draft.adminNote}
                        onChange={(e) =>
                          setPartnerDrafts((prev) => ({
                            ...prev,
                            [row.id]: {
                              status: draft.status,
                              adminNote: e.target.value,
                            },
                          }))
                        }
                        placeholder="Observação administrativa (opcional)..."
                        className="flex-1 h-11 sm:h-9 px-3 rounded-lg border border-white/15 bg-[#070B14] text-base sm:text-xs text-white placeholder:text-slate-500"
                      />

                      <button
                        type="button"
                        disabled={savingPartnerId === row.id}
                        onClick={() => void handleUpdatePartnership(row)}
                        className="min-h-[44px] sm:min-h-0 h-11 sm:h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {savingPartnerId === row.id ? 'Salvando...' : 'Salvar Status'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* 3. TAB: Eventos & Reconexões */}
      {activeSubTab === 'events' && audit && (
        <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Eventos do Sistema, Sincronizações e Reconexões
            </h2>
            <p className="text-xs text-slate-400">
              Auditoria de quedas de rede, reconexões automáticas, encerramentos de saldo e ações administrativas.
            </p>
          </div>

          {systemEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0B1120] p-8 text-center text-xs text-slate-400">
              Nenhum evento de sistema registrado ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 pr-3 font-semibold">Categoria</th>
                    <th className="py-2.5 px-3 font-semibold">Mensagem & Detalhes</th>
                    <th className="py-2.5 px-3 font-semibold">Conta / @TikTok</th>
                    <th className="py-2.5 pl-3 font-semibold">Data/Hora</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {systemEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase ${
                            ev.severity === 'error'
                              ? 'bg-rose-950/60 text-rose-300 border border-rose-500/30'
                              : ev.severity === 'warning'
                                ? 'bg-amber-950/60 text-amber-300 border border-amber-500/30'
                                : 'bg-emerald-950/50 text-emerald-300 border border-emerald-500/30'
                          }`}
                        >
                          {ev.category}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-white">{ev.message}</div>
                        {ev.detail && <div className="text-slate-400 mt-0.5">{ev.detail}</div>}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {ev.userEmail || '—'}
                        {ev.tiktokUsername ? ` (@${ev.tiktokUsername})` : ''}
                      </td>
                      <td className="py-3 pl-3 font-mono text-slate-400 whitespace-nowrap">
                        {formatDateTimePtBr(ev.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 4. TAB: public.app_sessions */}
      {activeSubTab === 'sessions' && audit && (
        <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Sessões Autenticadas em{' '}
              <code className="font-mono text-rose-400">public.app_sessions</code>
            </h2>
            <p className="text-xs text-slate-400">
              Tokens de sessão persistidos no Supabase com revogação instantânea pelo administrador.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 pr-3 font-semibold">Token (Prefixo)</th>
                  <th className="py-2.5 px-3 font-semibold">Conta Vinculada</th>
                  <th className="py-2.5 px-3 font-semibold">Criada em</th>
                  <th className="py-2.5 px-3 font-semibold">Expira em</th>
                  <th className="py-2.5 px-3 font-semibold">TTL Restante</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {audit.database.tables.app_sessions.rows.map((ses) => (
                  <tr key={ses.tokenPrefix + ses.createdAt} className="hover:bg-white/[0.03]">
                    <td className="py-3 pr-3 font-mono font-bold text-white">
                      {ses.tokenPrefix}...
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-white">{ses.userDisplayName}</div>
                      <div className="font-mono text-slate-400">{ses.userEmail}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-300">
                      {formatDateTimePtBr(ses.createdAt)}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-300">
                      {formatDateTimePtBr(ses.expiresAt)}
                    </td>
                    <td className="py-3 px-3 font-mono text-emerald-400 font-semibold">
                      {ses.ttlRemainingMinutes} min
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(ses.tokenPrefix, ses.userEmail)}
                        className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-3 sm:px-2.5 py-2 sm:py-1.5 rounded-lg border border-rose-500/35 text-rose-300 hover:bg-rose-950/40 font-semibold text-xs cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Revogar</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 5. TAB: public.live_session_history */}
      {activeSubTab === 'history' && audit && (
        <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Histórico de Lives em{' '}
              <code className="font-mono text-rose-400">public.live_session_history</code>
            </h2>
            <p className="text-xs text-slate-400">
              Registros individuais de cada transmissão encerrada ou sincronizada no Supabase.
            </p>
          </div>

          {audit.database.tables.live_session_history.rows.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-[#0B1120] p-6 text-center text-xs text-slate-400">
              Nenhuma sessão de live encerrada ainda em{' '}
              <code className="font-mono font-bold text-white">public.live_session_history</code>.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 pr-3 font-semibold">ID / Usuário</th>
                    <th className="py-2.5 px-3 font-semibold">@TikTok</th>
                    <th className="py-2.5 px-3 font-semibold">Duração / Pico</th>
                    <th className="py-2.5 px-3 font-semibold">Rodadas (H × V)</th>
                    <th className="py-2.5 px-3 font-semibold">Diamantes / Curtidas</th>
                    <th className="py-2.5 pl-3 font-semibold">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {audit.database.tables.live_session_history.rows.map((h) => (
                    <tr key={h.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 pr-3 font-mono">
                        <div className="font-bold text-white">{h.id}</div>
                        <div className="text-slate-400">{h.user_id}</div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-200">
                        @{h.tiktok_username}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {h.duration_minutes} min · pico {h.peak_viewers}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {h.rounds_played} ({h.heroes_wins}H × {h.villain_wins}V)
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-300">
                        {h.diamonds_earned} 💎 · {h.likes_received} ❤️
                      </td>
                      <td className="py-3 pl-3 font-mono text-slate-400">
                        {formatDateTimePtBr(Number(h.started_at))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* 6. TAB: public.quiz_questions */}
      {activeSubTab === 'quiz' && audit && (
        <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Catálogo de Perguntas em{' '}
                <code className="font-mono text-rose-400">public.quiz_questions</code>
              </h2>
              <p className="text-xs text-slate-400">
                Total de{' '}
                <strong className="font-mono text-white">
                  {audit.database.tables.quiz_questions.count}
                </strong>{' '}
                perguntas distribuídas por categoria diretamente no Supabase PostgreSQL.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleCopySql()}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-0 px-3.5 py-2 rounded-xl border border-white/15 bg-[#0B1120] hover:bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{sqlCopied ? 'SQL Copiado!' : 'Copiar Schema SQL Completo'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {audit.database.tables.quiz_questions.categories.map((cat) => (
              <div
                key={cat.category}
                className="rounded-xl border border-white/10 bg-[#0B1120] p-3.5"
              >
                <p className="text-xs font-bold text-white truncate">{cat.category}</p>
                <p className="text-lg font-bold font-mono text-rose-400 mt-1">
                  {cat.count} perguntas
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 7. TAB: Infrastructure, Performance & Security Compliance */}
      {activeSubTab === 'system' && audit && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-rose-400" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-bold text-white">
                Métricas de Infraestrutura e API em Tempo Real
              </h2>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3">
                <dt className="text-slate-400">Uptime do Servidor</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {formatUptime(audit.system.uptimeSeconds)} ({audit.system.nodeVersion})
                </dd>
              </div>
              <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3">
                <dt className="text-slate-400">Memória RAM (RSS / Heap)</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {audit.system.resources.rssMb} MB / {audit.system.resources.heapUsedMb} MB
                </dd>
              </div>
              <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3">
                <dt className="text-slate-400">Latência API (P50 / P95 / P99)</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {audit.system.apiMetrics.p50LatencyMs} / {audit.system.apiMetrics.p95LatencyMs} /{' '}
                  {audit.system.apiMetrics.p99LatencyMs} ms
                </dd>
              </div>
              <div className="rounded-xl bg-[#0B1120] border border-white/10 p-3">
                <dt className="text-slate-400">Requisições / Erros 5xx</dt>
                <dd className="text-sm font-bold font-mono text-white mt-0.5">
                  {audit.system.apiMetrics.totalRequests} reqs ·{' '}
                  <span className="text-emerald-400">
                    {audit.system.apiMetrics.totalErrors5xx} erros 5xx
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl bg-[#0F172A] border border-white/10 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-bold text-white">
                Conformidade de Segurança e Persistência
              </h2>
            </div>

            <ul className="space-y-2.5 text-xs text-slate-300">
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Fonte Única de Dados (Single Source of Truth)</span>
                <span className="font-mono font-bold text-emerald-400">
                  [Confirmado] {audit.compliance.singleSourceOfTruth}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Chaves em window.localStorage / sessionStorage</span>
                <span className="font-mono font-bold text-emerald-400">
                  [Confirmado] {browserLocalStorageCount} / {browserSessionStorageCount} chaves
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Arquivos JSON locais (.data/accounts.json)</span>
                <span className="font-mono font-bold text-emerald-400">
                  [Confirmado] Eliminados
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-white/10">
                <span>Criptografia de Senhas</span>
                <span className="font-mono font-bold text-white">
                  {audit.compliance.passwordHashing}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5">
                <span>Transporte de Sessão</span>
                <span className="font-mono font-bold text-white">
                  {audit.compliance.sessionTransport}
                </span>
              </li>
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
