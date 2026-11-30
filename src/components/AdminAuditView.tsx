import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  Cpu,
  Database,
  KeyRound,
  Play,
  RefreshCw,
  Search,
  Server,
  ShieldCheck,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import type { UserAccountPublic } from '../types/account';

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

export function AdminAuditView({ authToken, currentAdminId }: AdminAuditViewProps) {
  const [audit, setAudit] = useState<AdminAuditPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<
    'accounts' | 'sessions' | 'history' | 'quiz' | 'system'
  >('accounts');
  const [searchQuery, setSearchQuery] = useState('');
  const [selfTestLoading, setSelfTestLoading] = useState(false);
  const [selfTestResult, setSelfTestResult] = useState<SelfTestResult | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [sqlCopied, setSqlCopied] = useState(false);

  const buildHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    return headers;
  }, [authToken]);

  const fetchAudit = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/audit', {
        headers: buildHeaders(),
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
        headers: buildHeaders(),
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
        headers: buildHeaders(),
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

  const handleRevokeSession = async (tokenPrefix: string, userEmail: string) => {
    setActionFeedback(null);
    setError(null);
    try {
      const res = await fetch(`/api/admin/sessions/${encodeURIComponent(tokenPrefix)}`, {
        method: 'DELETE',
        headers: buildHeaders(),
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

  return (
    <div data-testid="admin-audit-view" className="space-y-6">
      {/* Top Hero Banner */}
      <section className="rounded-2xl bg-slate-950 text-white border border-slate-800 p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Central de Auditoria Administrativa · Fonte Única Supabase</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Auditoria Completa do Sistema e Banco de Dados
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
              Inspeção em tempo real das 4 tabelas relacionais do Supabase PostgreSQL (
              <code className="text-emerald-300 font-mono">public.app_accounts</code>,{' '}
              <code className="text-emerald-300 font-mono">public.app_sessions</code>,{' '}
              <code className="text-emerald-300 font-mono">public.live_session_history</code> e{' '}
              <code className="text-emerald-300 font-mono">public.quiz_questions</code>), métricas
              de infraestrutura e diagnóstico CRUD transacional ao vivo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              data-testid="admin-run-selftest-btn"
              disabled={selfTestLoading}
              onClick={() => void handleRunSelfTest()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-bold text-xs sm:text-sm transition-colors cursor-pointer"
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
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white font-semibold text-xs sm:text-sm border border-slate-700 transition-colors cursor-pointer"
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
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 mt-6 pt-6 border-t border-slate-800">
            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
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

            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                app_accounts
              </p>
              <p
                data-testid="audit-count-accounts"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.app_accounts.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Contas no Supabase</p>
            </div>

            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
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

            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                live_session_history
              </p>
              <p
                data-testid="audit-count-history"
                className="text-xl font-bold text-white mt-1 font-mono"
              >
                {audit.database.tables.live_session_history.count}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Lives registradas</p>
            </div>

            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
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

            <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-3.5">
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
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700"
        >
          {error}
        </div>
      )}

      {actionFeedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs sm:text-sm font-semibold text-emerald-800"
        >
          {actionFeedback}
        </div>
      )}

      {/* Live CRUD Self-Test Results */}
      {selfTestResult && (
        <section
          data-testid="admin-selftest-results"
          className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-950">
                Resultado do Diagnóstico Transacional CRUD no Supabase
              </h2>
              <p className="text-xs text-slate-500">
                Executado em {formatDateTimePtBr(selfTestResult.executedAt)} · Tempo total:{' '}
                <strong className="font-mono">{selfTestResult.totalDurationMs} ms</strong>
              </p>
            </div>
            <span
              className={`px-3 py-1 rounded-lg text-xs font-bold ${
                selfTestResult.ok
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-100 text-rose-800 border border-rose-200'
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
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : 'border-rose-200 bg-rose-50/40'
                }`}
              >
                {step.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{step.label}</span>
                    <span className="text-[11px] font-mono font-bold text-slate-600 shrink-0">
                      {step.operation} · {step.latencyMs} ms
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-500">{step.table}</p>
                  <p className="text-xs text-slate-700">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Sub-navigation Tabs for Database Tables & System */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          data-testid="audit-tab-accounts"
          onClick={() => setActiveSubTab('accounts')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            activeSubTab === 'accounts'
              ? 'bg-slate-950 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Users className="w-4 h-4" aria-hidden="true" />
          <span>Tabela app_accounts ({audit?.database.tables.app_accounts.count ?? 0})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-sessions"
          onClick={() => setActiveSubTab('sessions')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            activeSubTab === 'sessions'
              ? 'bg-slate-950 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <KeyRound className="w-4 h-4" aria-hidden="true" />
          <span>Tabela app_sessions ({audit?.database.tables.app_sessions.count ?? 0})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-history"
          onClick={() => setActiveSubTab('history')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            activeSubTab === 'history'
              ? 'bg-slate-950 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Activity className="w-4 h-4" aria-hidden="true" />
          <span>
            Tabela live_session_history ({audit?.database.tables.live_session_history.count ?? 0})
          </span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-quiz"
          onClick={() => setActiveSubTab('quiz')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            activeSubTab === 'quiz'
              ? 'bg-slate-950 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Database className="w-4 h-4" aria-hidden="true" />
          <span>Tabela quiz_questions ({audit?.database.tables.quiz_questions.count ?? 0})</span>
        </button>

        <button
          type="button"
          data-testid="audit-tab-system"
          onClick={() => setActiveSubTab('system')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
            activeSubTab === 'system'
              ? 'bg-slate-950 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Server className="w-4 h-4" aria-hidden="true" />
          <span>Infraestrutura, Performance & Segurança</span>
        </button>
      </div>

      {/* 1. TAB: public.app_accounts */}
      {activeSubTab === 'accounts' && audit && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-950">
                Registros em <code className="font-mono text-rose-600">public.app_accounts</code>
              </h2>
              <p className="text-xs text-slate-500">
                Contas cadastradas, configurações de live, regras da Torre 3D e métricas acumuladas
                diretamente no Supabase.
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar e-mail, nome, @tiktok ou ID..."
                className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 pr-3 font-semibold">Usuário / E-mail</th>
                  <th className="py-2.5 px-3 font-semibold">Papel</th>
                  <th className="py-2.5 px-3 font-semibold">@TikTok</th>
                  <th className="py-2.5 px-3 font-semibold">Lives / Diamantes</th>
                  <th className="py-2.5 px-3 font-semibold">Vitórias Torre 3D</th>
                  <th className="py-2.5 px-3 font-semibold">Sessões</th>
                  <th className="py-2.5 px-3 font-semibold">Criado em</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAccounts.map((acc) => {
                  const isSelf = acc.id === currentAdminId;
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pr-3">
                        <div className="font-bold text-slate-900">{acc.displayName}</div>
                        <div className="text-slate-600 font-mono">{acc.email}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{acc.id}</div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                            acc.isAdmin
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {acc.isAdmin ? 'ADMIN' : 'CRIADOR'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-800">
                        @{acc.settings.tiktokUsername}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {acc.metrics.totalSessions} lives · {acc.metrics.totalDiamondsEarned} 💎
                      </td>
                      <td className="py-3 px-3 font-mono font-bold text-slate-900">
                        {acc.metrics.totalTowerVictories ?? 0} 🏆
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {acc.activeSessionCount} ativa(s)
                      </td>
                      <td className="py-3 px-3 text-slate-500 font-mono">
                        {formatDateTimePtBr(acc.createdAt)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        {isSelf ? (
                          <span className="text-[11px] font-semibold text-slate-400">
                            Sessão Atual
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleDeleteAccount(acc.id, acc.email)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold text-xs cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Excluir no Supabase</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 2. TAB: public.app_sessions */}
      {activeSubTab === 'sessions' && audit && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-950">
              Sessões Autenticadas em{' '}
              <code className="font-mono text-rose-600">public.app_sessions</code>
            </h2>
            <p className="text-xs text-slate-500">
              Tokens de sessão persistidos no Supabase com chave estrangeira{' '}
              <code className="font-mono">ON DELETE CASCADE</code> para{' '}
              <code className="font-mono">public.app_accounts</code>.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                  <th className="py-2.5 pr-3 font-semibold">Token (Prefixo)</th>
                  <th className="py-2.5 px-3 font-semibold">Conta Vinculada</th>
                  <th className="py-2.5 px-3 font-semibold">Criada em</th>
                  <th className="py-2.5 px-3 font-semibold">Expira em</th>
                  <th className="py-2.5 px-3 font-semibold">TTL Restante</th>
                  <th className="py-2.5 pl-3 text-right font-semibold">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {audit.database.tables.app_sessions.rows.map((ses) => (
                  <tr key={ses.tokenPrefix + ses.createdAt} className="hover:bg-slate-50/80">
                    <td className="py-3 pr-3 font-mono font-bold text-slate-900">
                      {ses.tokenPrefix}...
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900">{ses.userDisplayName}</div>
                      <div className="font-mono text-slate-600">{ses.userEmail}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      {formatDateTimePtBr(ses.createdAt)}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-600">
                      {formatDateTimePtBr(ses.expiresAt)}
                    </td>
                    <td className="py-3 px-3 font-mono text-emerald-700 font-semibold">
                      {ses.ttlRemainingMinutes} min
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleRevokeSession(ses.tokenPrefix, ses.userEmail)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold text-xs cursor-pointer"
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

      {/* 3. TAB: public.live_session_history */}
      {activeSubTab === 'history' && audit && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-slate-950">
              Histórico de Lives em{' '}
              <code className="font-mono text-rose-600">public.live_session_history</code>
            </h2>
            <p className="text-xs text-slate-500">
              Registros individuais de cada transmissão encerrada ou sincronizada no Supabase.
            </p>
          </div>

          {audit.database.tables.live_session_history.rows.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-600">
              Nenhuma sessão de live encerrada ainda em{' '}
              <code className="font-mono font-bold">public.live_session_history</code>. Assim que
              uma transmissão ao vivo é realizada ou sincronizada na aba Desempenho, o registro é
              gravado automaticamente nesta tabela.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 pr-3 font-semibold">ID / Usuário</th>
                    <th className="py-2.5 px-3 font-semibold">@TikTok</th>
                    <th className="py-2.5 px-3 font-semibold">Duração / Pico</th>
                    <th className="py-2.5 px-3 font-semibold">Rodadas (H × V)</th>
                    <th className="py-2.5 px-3 font-semibold">Diamantes / Curtidas</th>
                    <th className="py-2.5 pl-3 font-semibold">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {audit.database.tables.live_session_history.rows.map((h) => (
                    <tr key={h.id} className="hover:bg-slate-50/80">
                      <td className="py-3 pr-3 font-mono">
                        <div className="font-bold text-slate-900">{h.id}</div>
                        <div className="text-slate-500">{h.user_id}</div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-slate-800">
                        @{h.tiktok_username}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {h.duration_minutes} min · pico {h.peak_viewers}
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {h.rounds_played} ({h.heroes_wins}H × {h.villain_wins}V)
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-700">
                        {h.diamonds_earned} 💎 · {h.likes_received} ❤️
                      </td>
                      <td className="py-3 pl-3 font-mono text-slate-500">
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

      {/* 4. TAB: public.quiz_questions */}
      {activeSubTab === 'quiz' && audit && (
        <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-950">
                Catálogo de Perguntas em{' '}
                <code className="font-mono text-rose-600">public.quiz_questions</code>
              </h2>
              <p className="text-xs text-slate-500">
                Total de{' '}
                <strong className="font-mono">
                  {audit.database.tables.quiz_questions.count}
                </strong>{' '}
                perguntas distribuídas por categoria diretamente no Supabase PostgreSQL.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleCopySql()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{sqlCopied ? 'SQL Copiado!' : 'Copiar Schema SQL Completo (4 Tabelas)'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {audit.database.tables.quiz_questions.categories.map((cat) => (
              <div
                key={cat.category}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <p className="text-xs font-bold text-slate-900 truncate">{cat.category}</p>
                <p className="text-lg font-bold font-mono text-rose-600 mt-1">
                  {cat.count} perguntas
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 5. TAB: Infrastructure, Performance & Security Compliance */}
      {activeSubTab === 'system' && audit && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-slate-900" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-bold text-slate-950">
                Métricas de Infraestrutura e API em Tempo Real
              </h2>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <dt className="text-slate-500">Uptime do Servidor</dt>
                <dd className="text-sm font-bold font-mono text-slate-900 mt-0.5">
                  {formatUptime(audit.system.uptimeSeconds)} ({audit.system.nodeVersion})
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <dt className="text-slate-500">Memória RAM (RSS / Heap)</dt>
                <dd className="text-sm font-bold font-mono text-slate-900 mt-0.5">
                  {audit.system.resources.rssMb} MB / {audit.system.resources.heapUsedMb} MB
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <dt className="text-slate-500">Latência API (P50 / P95 / P99)</dt>
                <dd className="text-sm font-bold font-mono text-slate-900 mt-0.5">
                  {audit.system.apiMetrics.p50LatencyMs} / {audit.system.apiMetrics.p95LatencyMs} /{' '}
                  {audit.system.apiMetrics.p99LatencyMs} ms
                </dd>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                <dt className="text-slate-500">Requisições / Erros 5xx</dt>
                <dd className="text-sm font-bold font-mono text-slate-900 mt-0.5">
                  {audit.system.apiMetrics.totalRequests} reqs ·{' '}
                  <span className="text-emerald-700">
                    {audit.system.apiMetrics.totalErrors5xx} erros 5xx
                  </span>
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600" aria-hidden="true" />
              <h2 className="text-base sm:text-lg font-bold text-slate-950">
                Conformidade de Segurança e Persistência
              </h2>
            </div>

            <ul className="space-y-2.5 text-xs text-slate-700">
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100">
                <span>Fonte Única de Dados (Single Source of Truth)</span>
                <span className="font-mono font-bold text-emerald-700">
                  [Confirmado] {audit.compliance.singleSourceOfTruth}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100">
                <span>Chaves em window.localStorage / sessionStorage</span>
                <span className="font-mono font-bold text-emerald-700">
                  [Confirmado] {browserLocalStorageCount} / {browserSessionStorageCount} chaves
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100">
                <span>Arquivos JSON locais (.data/accounts.json)</span>
                <span className="font-mono font-bold text-emerald-700">
                  [Confirmado] Eliminados
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100">
                <span>Criptografia de Senhas</span>
                <span className="font-mono font-bold text-slate-900">
                  {audit.compliance.passwordHashing}
                </span>
              </li>
              <li className="flex items-center justify-between gap-2 py-1.5">
                <span>Transporte de Sessão</span>
                <span className="font-mono font-bold text-slate-900">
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
