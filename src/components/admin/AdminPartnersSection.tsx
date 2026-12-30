import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Database,
  Eye,
  Filter,
  FlaskConical,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Percent,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import type {
  AdminPartnerListItem,
  AdminReferralRow,
  MercadoPagoPayoutEnvironment,
  MercadoPagoPayoutsAdminConfigPublic,
  MercadoPagoPayoutsConnectionTestResult,
  PartnerAdminAuditLogRecord,
  PartnerProgramSettings,
  PartnerWithdrawalRequestRecord,
} from '../../types/partner';
import {
  formatCentsBrl,
  formatCommissionRatePercent,
  getMercadoPagoConnectionStatusLabelPtBr,
  getPartnerAuditActionLabelPtBr,
  getPartnerPixKeyTypeLabelPtBr,
  getPartnerWithdrawalStatusLabelPtBr,
} from '../../utils/partnerHelpers';
import { copyTextToClipboard } from '../../utils/clipboard';

interface AdminPartnersSectionProps {
  partners: AdminPartnerListItem[];
  referrals: AdminReferralRow[];
  auditLogs: PartnerAdminAuditLogRecord[];
  withdrawals?: PartnerWithdrawalRequestRecord[];
  payoutsConfig?: MercadoPagoPayoutsAdminConfigPublic | null;
  savingPayoutsConfig?: boolean;
  testingPayoutsConnection?: boolean;
  payoutConnectionTestResult?: MercadoPagoPayoutsConnectionTestResult | null;
  mutatingWithdrawalId?: string | null;
  programSettings?: PartnerProgramSettings;
  savingGlobalRate?: boolean;
  dedicatedTablesReady: boolean;
  mutatingUserId: string | null;
  onInspectPartner: (userId: string) => void;
  onActivatePartner: (userId: string) => void;
  onDeactivatePartner: (userId: string) => void;
  onUpdateGlobalRate?: (payload: {
    commissionRatePercent: string;
    applyToExistingPartners: boolean;
    adminNote?: string;
  }) => Promise<void> | void;
  onSavePayoutsConfig?: (payload: {
    environment?: MercadoPagoPayoutEnvironment;
    realTransfersEnabled?: boolean;
    testAccessToken?: string;
    prodAccessToken?: string;
    clearTestAccessToken?: boolean;
    clearProdAccessToken?: boolean;
    ed25519PrivateKeyPem?: string;
    generateNewEd25519Keys?: boolean;
    webhookSecret?: string;
    clearWebhookSecret?: boolean;
    webhookUrl?: string;
  }) => Promise<void> | void;
  onTestPayoutsConnection?: (payload: {
    environment: MercadoPagoPayoutEnvironment;
    runSandboxPayoutTest?: boolean;
  }) => Promise<void> | void;
  onDispatchWithdrawalPayout?: (withdrawalId: string) => Promise<void> | void;
  onSyncWithdrawalPayout?: (withdrawalId: string) => Promise<void> | void;
  onRejectWithdrawal?: (withdrawalId: string, adminNote?: string) => Promise<void> | void;
  onCopySchemaSql?: () => void;
  onGoToAccounts: () => void;
}

type PartnersViewMode = 'partners' | 'referrals' | 'withdrawals' | 'audit';

function formatDateTime(ts: number | null | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminPartnersSection: React.FC<AdminPartnersSectionProps> = ({
  partners,
  referrals,
  auditLogs,
  withdrawals = [],
  payoutsConfig = null,
  savingPayoutsConfig = false,
  testingPayoutsConnection = false,
  payoutConnectionTestResult = null,
  mutatingWithdrawalId = null,
  programSettings,
  savingGlobalRate = false,
  dedicatedTablesReady,
  mutatingUserId,
  onInspectPartner,
  onActivatePartner,
  onDeactivatePartner,
  onUpdateGlobalRate,
  onSavePayoutsConfig,
  onTestPayoutsConnection,
  onDispatchWithdrawalPayout,
  onSyncWithdrawalPayout,
  onRejectWithdrawal,
  onCopySchemaSql,
  onGoToAccounts,
}) => {
  const [viewMode, setViewMode] = useState<PartnersViewMode>('partners');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmingActionKey, setConfirmingActionKey] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmingActionKey) return;
    const timer = window.setTimeout(() => setConfirmingActionKey(null), 5000);
    return () => window.clearTimeout(timer);
  }, [confirmingActionKey]);

  const requestConfirmedAction = (key: string, action: () => void | Promise<void>) => {
    if (confirmingActionKey === key) {
      setConfirmingActionKey(null);
      void action();
    } else {
      setConfirmingActionKey(key);
    }
  };

  const defaultPercentStr = String(
    ((programSettings?.defaultCommissionRateBps ?? 1000) / 100).toString().replace('.', ','),
  );
  const [globalRateInput, setGlobalRateInput] = useState(defaultPercentStr);
  const [applyToExisting, setApplyToExisting] = useState(false);
  const [globalRateNote, setGlobalRateNote] = useState('');

  React.useEffect(() => {
    const nextStr = String(
      ((programSettings?.defaultCommissionRateBps ?? 1000) / 100).toString().replace('.', ','),
    );
    setGlobalRateInput(nextStr);
  }, [programSettings?.defaultCommissionRateBps]);

  // MP Payouts config form state (write-only for credentials)
  const [mpEnv, setMpEnv] = useState<MercadoPagoPayoutEnvironment>(
    payoutsConfig?.environment || 'test',
  );
  const [mpRealEnabled, setMpRealEnabled] = useState<boolean>(
    Boolean(payoutsConfig?.realTransfersEnabled),
  );
  const [mpTestToken, setMpTestToken] = useState('');
  const [mpProdToken, setMpProdToken] = useState('');
  const [mpWebhookUrl, setMpWebhookUrl] = useState(payoutsConfig?.webhookUrl || '');
  const [mpWebhookSecret, setMpWebhookSecret] = useState('');
  const [mpPrivateKeyPem, setMpPrivateKeyPem] = useState('');
  const [runSandboxPayoutTest, setRunSandboxPayoutTest] = useState(false);
  const [copiedPublicKey, setCopiedPublicKey] = useState(false);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);

  // Withdrawals filter + inline reject confirmation
  const [withdrawalFilter, setWithdrawalFilter] = useState<
    'all' | 'pending' | 'processing' | 'paid' | 'rejected'
  >('all');
  const [rejectingWithdrawalId, setRejectingWithdrawalId] = useState<string | null>(null);
  const [rejectNoteInput, setRejectNoteInput] = useState('');

  React.useEffect(() => {
    if (payoutsConfig) {
      setMpEnv(payoutsConfig.environment);
      setMpRealEnabled(Boolean(payoutsConfig.realTransfersEnabled));
      setMpWebhookUrl(payoutsConfig.webhookUrl || payoutsConfig.suggestedWebhookUrl || '');
    }
  }, [
    payoutsConfig?.environment,
    payoutsConfig?.realTransfersEnabled,
    payoutsConfig?.webhookUrl,
    payoutsConfig?.suggestedWebhookUrl,
  ]);

  // Referrals view filters
  const [referralPartnerFilter, setReferralPartnerFilter] = useState<string>('all');
  const [referralSearch, setReferralSearch] = useState('');

  const filteredPartners = useMemo(() => {
    const q = query.trim().toLowerCase();
    return partners.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.referralCode.toLowerCase().includes(q) ||
        (p.tiktokUsername || '').toLowerCase().includes(q)
      );
    });
  }, [partners, query, statusFilter]);

  const filteredReferrals = useMemo(() => {
    const q = referralSearch.trim().toLowerCase();
    return referrals.filter((r) => {
      if (referralPartnerFilter !== 'all' && r.partnerUserId !== referralPartnerFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (r.referredDisplayName || '').toLowerCase().includes(q) ||
        (r.referredEmail || '').toLowerCase().includes(q) ||
        (r.referredTikTokUsername || '').toLowerCase().includes(q) ||
        r.partnerDisplayName.toLowerCase().includes(q) ||
        r.partnerEmail.toLowerCase().includes(q) ||
        r.referralCodeUsed.toLowerCase().includes(q)
      );
    });
  }, [referrals, referralPartnerFilter, referralSearch]);

  const totals = useMemo(() => {
    let activeCount = 0;
    let totalAvailableCents = 0;
    let totalPendingCents = 0;
    let totalEarnedCents = 0;
    const totalReferrals = referrals.length;
    for (const p of partners) {
      if (p.status === 'active') activeCount += 1;
      totalAvailableCents += p.wallet.availableCents;
      totalPendingCents += p.wallet.pendingCents;
      totalEarnedCents += p.wallet.totalEarnedCents;
    }
    return {
      activeCount,
      totalAvailableCents,
      totalPendingCents,
      totalEarnedCents,
      totalReferrals,
    };
  }, [partners, referrals.length]);

  const pendingWithdrawalsCount = useMemo(
    () =>
      withdrawals.filter(
        (w) => w.status === 'pending' || w.status === 'approved' || w.status === 'processing',
      ).length,
    [withdrawals],
  );

  const filteredWithdrawals = useMemo(() => {
    if (withdrawalFilter === 'all') return withdrawals;
    return withdrawals.filter((w) => w.status === withdrawalFilter);
  }, [withdrawals, withdrawalFilter]);

  const handleCopyLink = async (userId: string, url: string) => {
    const copied = await copyTextToClipboard(url);
    if (copied) {
      setCopiedId(userId);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleSaveMpConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSavePayoutsConfig) return;
    await onSavePayoutsConfig({
      environment: mpEnv,
      realTransfersEnabled: mpRealEnabled,
      ...(mpTestToken.trim() ? { testAccessToken: mpTestToken.trim() } : {}),
      ...(mpProdToken.trim() ? { prodAccessToken: mpProdToken.trim() } : {}),
      ...(mpPrivateKeyPem.trim() ? { ed25519PrivateKeyPem: mpPrivateKeyPem.trim() } : {}),
      ...(mpWebhookSecret.trim() ? { webhookSecret: mpWebhookSecret.trim() } : {}),
      webhookUrl: mpWebhookUrl.trim(),
    });
    setMpTestToken('');
    setMpProdToken('');
    setMpWebhookSecret('');
    setMpPrivateKeyPem('');
  };

  return (
    <div className="space-y-5" data-testid="admin-partners-section">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-[#121726] border border-white/10 p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span className="truncate">Parceiros Ativos</span>
            <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-emerald-400 tabular-nums truncate">
            {totals.activeCount}
            <span className="ml-1.5 text-xs font-semibold text-slate-400">
              / {partners.length} total
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-[#121726] border border-white/10 p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span className="truncate">Usuários Indicados</span>
            <Users className="w-4 h-4 text-sky-400 shrink-0" />
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-white tabular-nums truncate">
            {totals.totalReferrals}
          </div>
        </div>

        <div className="rounded-2xl bg-[#121726] border border-white/10 p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span className="truncate">Saldo Disponível Total</span>
            <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-emerald-300 tabular-nums truncate">
            {formatCentsBrl(totals.totalAvailableCents)}
          </div>
        </div>

        <div className="rounded-2xl bg-[#121726] border border-white/10 p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span className="truncate">Comissões Pendentes</span>
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-amber-300 tabular-nums truncate">
            {formatCentsBrl(totals.totalPendingCents)}
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl bg-[#121726] border border-white/10 p-4 min-w-0">
          <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span className="truncate">Comissões Acumuladas</span>
            <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-white tabular-nums truncate">
            {formatCentsBrl(totals.totalEarnedCents)}
          </div>
        </div>
      </div>

      {/* Global Commission Percentage Configuration */}
      {onUpdateGlobalRate && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void onUpdateGlobalRate({
                commissionRatePercent: globalRateInput,
                applyToExistingPartners: applyToExisting,
                adminNote: globalRateNote,
              });
            }}
            className="flex flex-col gap-3.5"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Percent className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Regra Global de Comissão (Atual:{' '}
                  <span className="text-emerald-300 tabular-nums">
                    {formatCommissionRatePercent(programSettings?.defaultCommissionRateBps ?? 1000)}
                  </span>
                  )
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Define o percentual padrão aplicado a novos parceiros (1% a 50%) e, opcionalmente, atualiza os parceiros existentes para futuras compras aprovadas.
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="global-commission-rate-input"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                >
                  Percentual (%)
                </label>
                <input
                  id="global-commission-rate-input"
                  data-testid="global-commission-rate-input"
                  type="text"
                  inputMode="decimal"
                  value={globalRateInput}
                  onChange={(e) => setGlobalRateInput(e.target.value)}
                  placeholder="10"
                  className="w-24 min-h-[44px] h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs font-bold text-white tabular-nums focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="flex-1 min-w-[180px] max-w-xs">
                <label
                  htmlFor="global-commission-note-input"
                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                >
                  Motivo (opcional)
                </label>
                <input
                  id="global-commission-note-input"
                  type="text"
                  value={globalRateNote}
                  onChange={(e) => setGlobalRateNote(e.target.value)}
                  placeholder="Campanha sazonal..."
                  className="w-full min-h-[44px] h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[36px] h-11 sm:h-10 px-3 rounded-xl border border-white/10 bg-[#090C15] text-xs text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={applyToExisting}
                  onChange={(e) => setApplyToExisting(e.target.checked)}
                  className="rounded border-white/20 bg-[#121726] text-emerald-500 focus:ring-emerald-500"
                />
                <span>Aplicar aos atuais</span>
              </label>

              <button
                type="submit"
                data-testid="save-global-commission-rate-btn"
                disabled={savingGlobalRate}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] h-11 sm:h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer shrink-0 w-full sm:w-auto"
              >
                {savingGlobalRate ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Salvar Percentual
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Database Migration Readiness Notice */}
      {!dedicatedTablesReady && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-200">
            <Database className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Persistência ativa em modo compatível no Supabase.</span>{' '}
              Para ativar as 7 tabelas SQL dedicadas (<code className="font-mono">partners</code>,{' '}
              <code className="font-mono">partner_wallets</code>, <code className="font-mono">partner_referrals</code>, etc.), execute a migração atualizada no SQL Editor do Supabase.
            </div>
          </div>
          {onCopySchemaSql && (
            <button
              type="button"
              onClick={onCopySchemaSql}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-2 text-xs font-bold text-amber-200 shrink-0 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Copiar SQL Schema
            </button>
          )}
        </div>
      )}

      {/* Sub-view Switcher */}
      <div className="relative">
        <div
          role="tablist"
          aria-label="Seções de parceiros e afiliados"
          className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap items-center gap-2 pr-8 sm:pr-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'partners'}
            data-testid="admin-partners-list-tab"
            onClick={() => setViewMode('partners')}
            className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[44px] lg:min-h-[36px] rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] touch-manipulation cursor-pointer ${
              viewMode === 'partners'
                ? 'bg-emerald-600 text-white'
                : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Parceiros ({partners.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'referrals'}
            data-testid="admin-partners-referrals-tab"
            onClick={() => setViewMode('referrals')}
            className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[44px] lg:min-h-[36px] rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] touch-manipulation cursor-pointer ${
              viewMode === 'referrals'
                ? 'bg-sky-600 text-white'
                : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Usuários Indicados ({referrals.length})</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'withdrawals'}
            data-testid="admin-partners-withdrawals-tab"
            onClick={() => setViewMode('withdrawals')}
            className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[44px] lg:min-h-[36px] rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] touch-manipulation cursor-pointer ${
              viewMode === 'withdrawals'
                ? 'bg-amber-600 text-white'
                : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Banknote className="w-3.5 h-3.5 shrink-0" />
            <span>Saques PIX &amp; Payouts ({withdrawals.length})</span>
            {pendingWithdrawalsCount > 0 && (
              <span className="rounded-md bg-white/20 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums">
                {pendingWithdrawalsCount}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'audit'}
            data-testid="admin-partners-audit-tab"
            onClick={() => setViewMode('audit')}
            className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 min-h-[44px] lg:min-h-[36px] rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] touch-manipulation cursor-pointer ${
              viewMode === 'audit'
                ? 'bg-rose-600 text-white'
                : 'bg-[#121726] border border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Auditoria ADM ({auditLogs.length})</span>
          </button>
        </div>
        <div
          aria-hidden="true"
          className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[#090C15] to-transparent"
        />
      </div>

      {/* VIEW 1: Partners Directory */}
      {viewMode === 'partners' && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Gestão de Parceiros (Afiliados)
              </h2>
              <p className="text-xs text-slate-400">
                Consulte links exclusivos (<code className="font-mono text-emerald-300">/cadastro?ref=...</code>), indicados, taxa individual, saldo em carteira e saques. Para promover um usuário comum, acesse{' '}
                <button
                  type="button"
                  onClick={onGoToAccounts}
                  className="text-emerald-400 underline hover:text-emerald-300 font-semibold cursor-pointer"
                >
                  Contas & Horas
                </button>
                .
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="inline-flex rounded-xl border border-white/10 bg-[#090C15] p-0.5 text-xs">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'active', label: 'Ativos' },
                    { id: 'inactive', label: 'Inativos' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`min-h-[44px] lg:min-h-[36px] px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                      statusFilter === opt.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar parceiro, e-mail ou código..."
                  className="w-full min-h-[44px] h-11 lg:h-10 pl-9 pr-3 rounded-xl border border-white/15 bg-[#090C15] text-base lg:text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>
          </div>

          <div>
            {filteredPartners.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-8 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-300">
                  {partners.length === 0
                    ? 'Nenhum parceiro cadastrado ainda.'
                    : 'Nenhum parceiro encontrado para o filtro aplicado.'}
                </p>
                <p className="text-xs text-slate-400">
                  Acesse a aba <strong className="text-white">Contas & Horas</strong> e clique em{' '}
                  <strong className="text-emerald-300">Tornar Parceiro</strong> na conta de um usuário existente.
                </p>
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-2.5">
                  {filteredPartners.map((p) => {
                    const busy = mutatingUserId === p.userId;
                    const confirmRemoveKey = `remove-partner:${p.userId}`;
                    const isConfirmingRemove = confirmingActionKey === confirmRemoveKey;
                    return (
                      <div
                        key={p.userId}
                        className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3.5 space-y-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-white text-sm">{p.displayName}</div>
                            <div className="text-slate-300 font-mono break-all">{p.email}</div>
                            {p.tiktokUsername && (
                              <div className="text-[11px] text-slate-400 font-mono">
                                @{p.tiktokUsername}
                              </div>
                            )}
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                p.status === 'active'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : 'bg-slate-700/60 text-slate-300 border-white/10'
                              }`}
                            >
                              {p.status === 'active' ? 'Ativo' : 'Inativo'}
                            </span>
                            <div className="text-[11px] font-mono text-emerald-300 font-bold tabular-nums">
                              {formatCommissionRatePercent(p.commissionRateBps)}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                          <div>
                            <div className="text-[10px] uppercase text-slate-400">Disponível</div>
                            <div
                              className={`font-bold tabular-nums ${
                                p.wallet.availableCents < 0 ? 'text-rose-400' : 'text-emerald-400'
                              }`}
                            >
                              {formatCentsBrl(p.wallet.availableCents)}
                            </div>
                            {p.wallet.pendingCents > 0 && (
                              <div className="text-[10px] text-amber-300 tabular-nums">
                                Pend: {formatCentsBrl(p.wallet.pendingCents)}
                              </div>
                            )}
                          </div>
                          <div className="text-right">
                            <div className="text-[10px] uppercase text-slate-400">Indicados / Ganhos</div>
                            <button
                              type="button"
                              onClick={() => {
                                setReferralPartnerFilter(p.userId);
                                setViewMode('referrals');
                              }}
                              className="text-white hover:text-sky-300 font-semibold underline decoration-white/25 cursor-pointer"
                            >
                              {p.referralsCount} indicado(s)
                            </button>
                            <div className="text-[10px] text-emerald-300 tabular-nums">
                              {p.commissionsCount} aprov. · {formatCentsBrl(p.wallet.totalEarnedCents)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                          <span className="font-mono font-bold text-amber-300 truncate">
                            {p.referralCode}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleCopyLink(p.userId, p.referralUrl)}
                            className="inline-flex items-center justify-center gap-1 min-h-[44px] rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3 text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
                          >
                            {copiedId === p.userId ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Link2 className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            {copiedId === p.userId ? 'Copiado' : 'Copiar Link'}
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => onInspectPartner(p.userId)}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border border-sky-500/35 text-sky-300 hover:bg-sky-950/40 px-3 font-semibold text-xs cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Perfil
                          </button>
                          {p.status === 'active' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                requestConfirmedAction(confirmRemoveKey, () =>
                                  onDeactivatePartner(p.userId),
                                )
                              }
                              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border px-3 font-semibold text-xs disabled:opacity-50 cursor-pointer ${
                                isConfirmingRemove
                                  ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                                  : 'border-rose-500/35 text-rose-300 hover:bg-rose-950/40'
                              }`}
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UserMinus className="w-3.5 h-3.5" />
                              )}
                              {isConfirmingRemove ? 'Confirmar?' : 'Remover'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => onActivatePartner(p.userId)}
                              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40 px-3 font-semibold text-xs disabled:opacity-50 cursor-pointer"
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <UserCheck className="w-3.5 h-3.5" />
                              )}
                              Reativar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                        <th className="py-2.5 pr-3 font-semibold">Parceiro</th>
                        <th className="py-2.5 px-3 font-semibold">Status / Taxa</th>
                        <th className="py-2.5 px-3 font-semibold">Código / Link Exclusivo</th>
                        <th className="py-2.5 px-3 font-semibold">Indicados / Comissões</th>
                        <th className="py-2.5 px-3 font-semibold">Saldo / Pendente</th>
                        <th className="py-2.5 pl-3 text-right font-semibold">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {filteredPartners.map((p) => {
                        const busy = mutatingUserId === p.userId;
                        return (
                          <tr key={p.userId} className="hover:bg-white/[0.03]">
                            <td className="py-3 pr-3">
                              <div className="font-bold text-white">{p.displayName}</div>
                              <div className="text-slate-300 font-mono">{p.email}</div>
                              {p.tiktokUsername && (
                                <div className="text-[11px] text-slate-400 font-mono">
                                  @{p.tiktokUsername}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase border ${
                                  p.status === 'active'
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                    : 'bg-slate-700/60 text-slate-300 border-white/10'
                                }`}
                              >
                                {p.status === 'active' ? 'Ativo' : 'Inativo'}
                              </span>
                              <div className="mt-1 text-[11px] font-mono text-slate-300 tabular-nums">
                                Comissão: <span className="text-emerald-300 font-bold">{formatCommissionRatePercent(p.commissionRateBps)}</span>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-amber-300">
                                  {p.referralCode}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyLink(p.userId, p.referralUrl)}
                                  className="inline-flex items-center gap-1 min-h-[36px] rounded-md border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-slate-200 cursor-pointer"
                                  title={p.referralUrl}
                                >
                                  {copiedId === p.userId ? (
                                    <Check className="w-3 h-3 text-emerald-400" />
                                  ) : (
                                    <Link2 className="w-3 h-3 text-emerald-400" />
                                  )}
                                  {copiedId === p.userId ? 'Copiado' : 'Link'}
                                </button>
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono truncate max-w-[240px] mt-0.5">
                                {p.referralUrl}
                              </div>
                            </td>
                            <td className="py-3 px-3 tabular-nums">
                              <button
                                type="button"
                                onClick={() => {
                                  setReferralPartnerFilter(p.userId);
                                  setViewMode('referrals');
                                }}
                                className="text-white hover:text-sky-300 font-semibold underline decoration-white/25 cursor-pointer"
                              >
                                {p.referralsCount} indicado(s)
                              </button>
                              <div className="text-[11px] text-emerald-300">
                                {p.commissionsCount} aprov. · {formatCentsBrl(p.wallet.totalEarnedCents)}
                              </div>
                            </td>
                            <td className="py-3 px-3 tabular-nums">
                              <div
                                className={`font-bold ${
                                  p.wallet.availableCents < 0 ? 'text-rose-400' : 'text-emerald-400'
                                }`}
                              >
                                {formatCentsBrl(p.wallet.availableCents)}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                {p.wallet.pendingCents > 0 ? (
                                  <span className="text-amber-300">
                                    Pendente {formatCentsBrl(p.wallet.pendingCents)} ·{' '}
                                  </span>
                                ) : null}
                                {p.withdrawalsCount} saque(s)
                              </div>
                            </td>
                            <td className="py-3 pl-3 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => onInspectPartner(p.userId)}
                                  className="inline-flex items-center gap-1 min-h-[36px] rounded-lg border border-sky-500/35 text-sky-300 hover:bg-sky-950/40 px-2.5 py-1.5 font-semibold text-xs cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Perfil
                                </button>
                                {p.status === 'active' ? (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onDeactivatePartner(p.userId)}
                                    className="inline-flex items-center gap-1 min-h-[36px] rounded-lg border border-rose-500/35 text-rose-300 hover:bg-rose-950/40 px-2.5 py-1.5 font-semibold text-xs disabled:opacity-50 cursor-pointer"
                                  >
                                    {busy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <UserMinus className="w-3.5 h-3.5" />
                                    )}
                                    Remover
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onActivatePartner(p.userId)}
                                    className="inline-flex items-center gap-1 min-h-[36px] rounded-lg border border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40 px-2.5 py-1.5 font-semibold text-xs disabled:opacity-50 cursor-pointer"
                                  >
                                    {busy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <UserCheck className="w-3.5 h-3.5" />
                                    )}
                                    Reativar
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
              </>
            )}
          </div>
        </section>
      )}

      {/* VIEW 2: Admin Consultation of All Referred Users by Partner */}
      {viewMode === 'referrals' && (
        <section
          data-testid="admin-referrals-section"
          className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white">
                Usuários Indicados por Parceiro ({filteredReferrals.length})
              </h2>
              <p className="text-xs text-slate-400">
                Consulte todos os vínculos permanentes criados através dos links exclusivos de indicação, filtrando por parceiro ou usuário.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              <div className="relative flex items-center w-full sm:w-auto max-w-full">
                <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <select
                  data-testid="admin-referrals-partner-filter"
                  value={referralPartnerFilter}
                  onChange={(e) => setReferralPartnerFilter(e.target.value)}
                  className="w-full truncate min-h-[44px] h-11 sm:h-10 pl-8 pr-8 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white focus:outline-none focus:border-sky-500"
                >
                  <option value="all">Todos os parceiros ({referrals.length})</option>
                  {partners.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.displayName} ({p.referralCode}) — {p.referralsCount} indicado(s)
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={referralSearch}
                  onChange={(e) => setReferralSearch(e.target.value)}
                  placeholder="Buscar indicado, e-mail ou código..."
                  className="w-full min-h-[44px] h-11 sm:h-10 pl-9 pr-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          </div>

          <div>
            {filteredReferrals.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-8 text-center text-xs text-slate-400">
                {referrals.length === 0
                  ? 'Nenhum usuário foi cadastrado por meio de link de indicação até o momento.'
                  : 'Nenhum indicado encontrado para o parceiro ou busca selecionada.'}
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-2.5">
                  {filteredReferrals.map((ref) => (
                    <div
                      key={ref.id}
                      className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3.5 space-y-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-white">
                            {ref.referredDisplayName || 'Usuário'}
                          </div>
                          <div className="text-slate-300 font-mono break-all">
                            {ref.referredEmail || ref.referredEmailMasked || '—'}
                          </div>
                          {ref.referredTikTokUsername && (
                            <div className="text-[11px] text-slate-400 font-mono">
                              @{ref.referredTikTokUsername}
                            </div>
                          )}
                        </div>
                        <span className="inline-flex rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono font-bold text-amber-300 shrink-0">
                          {ref.referralCodeUsed}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-white/10">
                        <div className="text-[10px] uppercase text-slate-500">Parceiro Vinculado</div>
                        <button
                          type="button"
                          onClick={() => onInspectPartner(ref.partnerUserId)}
                          className="text-left group cursor-pointer mt-0.5"
                        >
                          <div className="font-bold text-emerald-300 group-hover:underline">
                            {ref.partnerDisplayName}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono break-all">
                            {ref.partnerEmail}
                          </div>
                        </button>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px] text-slate-400">
                        <span>
                          {ref.signupMethod === 'tiktok_oauth' ? 'TikTok OAuth' : 'E-mail e Senha'}
                        </span>
                        <span className="font-mono">{formatDateTime(ref.createdAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                        <th className="py-2.5 pr-3 font-semibold">Usuário Indicado</th>
                        <th className="py-2.5 px-3 font-semibold">Parceiro Vinculado</th>
                        <th className="py-2.5 px-3 font-semibold">Código Usado</th>
                        <th className="py-2.5 px-3 font-semibold">Método Cadastro</th>
                        <th className="py-2.5 pl-3 text-right font-semibold">Data e Hora</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {filteredReferrals.map((ref) => (
                        <tr key={ref.id} className="hover:bg-white/[0.03]">
                          <td className="py-3 pr-3">
                            <div className="font-bold text-white">
                              {ref.referredDisplayName || 'Usuário'}
                            </div>
                            <div className="text-slate-300 font-mono">
                              {ref.referredEmail || ref.referredEmailMasked || '—'}
                            </div>
                            {ref.referredTikTokUsername && (
                              <div className="text-[11px] text-slate-400 font-mono">
                                @{ref.referredTikTokUsername}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => onInspectPartner(ref.partnerUserId)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-bold text-emerald-300 group-hover:underline">
                                {ref.partnerDisplayName}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono">
                                {ref.partnerEmail}
                              </div>
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <span className="inline-flex rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono font-bold text-amber-300">
                              {ref.referralCodeUsed}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-300">
                            {ref.signupMethod === 'tiktok_oauth' ? 'TikTok OAuth' : 'E-mail e Senha'}
                          </td>
                          <td className="py-3 pl-3 text-right text-slate-300 font-mono whitespace-nowrap">
                            {formatDateTime(ref.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* VIEW 3: Partner PIX Withdrawals & Mercado Pago Payouts Config */}
      {viewMode === 'withdrawals' && (
        <div className="space-y-5" data-testid="admin-withdrawals-view">
          {/* Mercado Pago Payouts Configuration Card */}
          <section
            className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-5"
            data-testid="admin-mp-payouts-config-card"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <KeyRound className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-base sm:text-lg font-bold text-white">
                    Mercado Pago Payouts API (<code className="font-mono text-emerald-300">POST /v1/payouts</code>)
                  </h2>
                  {payoutsConfig && (
                    <span
                      data-testid="mp-payout-connection-status"
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border ${
                        payoutsConfig.connectionStatus === 'connected_production' ||
                        payoutsConfig.connectionStatus === 'connected_sandbox'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                          : payoutsConfig.connectionStatus === 'payouts_forbidden' ||
                              payoutsConfig.connectionStatus === 'invalid_credentials' ||
                              payoutsConfig.connectionStatus === 'error'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                      }`}
                    >
                      {getMercadoPagoConnectionStatusLabelPtBr(payoutsConfig.connectionStatus)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  Integração exclusiva para pagamento das comissões dos parceiros via{' '}
                  <strong className="text-white">PIX</strong>. Credenciais e chaves privadas ficam criptografadas exclusivamente no backend.
                </p>
              </div>

              {payoutsConfig?.lastTestedAt && (
                <div className="text-[11px] text-slate-400 text-left lg:text-right shrink-0">
                  <div>Último teste: {formatDateTime(payoutsConfig.lastTestedAt)}</div>
                  {payoutsConfig.updatedByAdminEmail && (
                    <div>Alterado por {payoutsConfig.updatedByAdminEmail}</div>
                  )}
                </div>
              )}
            </div>

            {payoutsConfig?.lastTestMessage && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                  payoutsConfig.payoutsAccessVerified
                    ? 'border-emerald-500/30 bg-emerald-500/[0.07] text-emerald-200'
                    : 'border-amber-500/30 bg-amber-500/[0.07] text-amber-200'
                }`}
              >
                {payoutsConfig.payoutsAccessVerified ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                )}
                <span>{payoutsConfig.lastTestMessage}</span>
              </div>
            )}

            <form onSubmit={handleSaveMpConfigSubmit} className="space-y-4">
              {/* Environment Switcher */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="mp-payout-env-test-btn"
                  onClick={() => setMpEnv('test')}
                  className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                    mpEnv === 'test'
                      ? 'border-sky-500/60 bg-sky-500/10'
                      : 'border-white/10 bg-[#090C15]/70 hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                      <FlaskConical className="w-4 h-4 text-sky-400" />
                      Ambiente de Homologação (Teste)
                    </span>
                    <span className="text-[10px] font-bold uppercase text-sky-300">
                      {mpEnv === 'test' ? 'Selecionado' : 'Selecionar'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Envia <code className="font-mono">X-test-token: true</code> para validar acesso à API Payouts sem transferir dinheiro real.
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="mp-payout-env-prod-btn"
                  onClick={() => setMpEnv('production')}
                  className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                    mpEnv === 'production'
                      ? 'border-emerald-500/60 bg-emerald-500/10'
                      : 'border-white/10 bg-[#090C15]/70 hover:bg-white/[0.03]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                      <Lock className="w-4 h-4 text-emerald-400" />
                      Ambiente de Produção
                    </span>
                    <span className="text-[10px] font-bold uppercase text-emerald-300">
                      {mpEnv === 'production' ? 'Selecionado' : 'Selecionar'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Requer Access Token de Produção, assinatura Ed25519 (<code className="font-mono">X-signature</code>) e habilitação manual abaixo.
                  </p>
                </button>
              </div>

              {/* Access Tokens (Write-Only) */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="mp-payout-test-token"
                      className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Access Token de Teste / Homologação
                    </label>
                    {payoutsConfig?.hasTestAccessToken && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-emerald-300">
                          Salvo: {payoutsConfig.testAccessTokenMasked}
                        </span>
                        {onSavePayoutsConfig && (
                          <button
                            type="button"
                            onClick={() => void onSavePayoutsConfig({ clearTestAccessToken: true })}
                            className="inline-flex items-center gap-0.5 text-[10px] text-rose-300 hover:text-rose-200 cursor-pointer"
                            title="Remover token de teste"
                          >
                            <Trash2 className="w-3 h-3" />
                            Limpar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <input
                    id="mp-payout-test-token"
                    data-testid="mp-payout-test-token-input"
                    type="password"
                    autoComplete="new-password"
                    value={mpTestToken}
                    onChange={(e) => setMpTestToken(e.target.value)}
                    placeholder={
                      payoutsConfig?.hasTestAccessToken
                        ? 'Digite um novo token apenas para substituir...'
                        : 'TEST-... ou APP_USR-... (Homologação)'
                    }
                    className="w-full min-h-[44px] h-11 lg:h-9 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base lg:text-xs font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="mp-payout-prod-token"
                      className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Access Token de Produção
                    </label>
                    {payoutsConfig?.hasProdAccessToken && (
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-emerald-300">
                          Salvo: {payoutsConfig.prodAccessTokenMasked}
                        </span>
                        {onSavePayoutsConfig && (
                          <button
                            type="button"
                            onClick={() => void onSavePayoutsConfig({ clearProdAccessToken: true })}
                            className="inline-flex items-center gap-0.5 text-[10px] text-rose-300 hover:text-rose-200 cursor-pointer"
                            title="Remover token de produção"
                          >
                            <Trash2 className="w-3 h-3" />
                            Limpar
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <input
                    id="mp-payout-prod-token"
                    data-testid="mp-payout-prod-token-input"
                    type="password"
                    autoComplete="new-password"
                    value={mpProdToken}
                    onChange={(e) => setMpProdToken(e.target.value)}
                    placeholder={
                      payoutsConfig?.hasProdAccessToken
                        ? 'Digite um novo token apenas para substituir...'
                        : 'APP_USR-... (Produção)'
                    }
                    className="w-full min-h-[44px] h-11 lg:h-9 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base lg:text-xs font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Webhook URL + Secret */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="mp-payout-webhook-url"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                  >
                    URL do Webhook (<code className="font-mono">notification_url</code> HTTPS)
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="mp-payout-webhook-url"
                      data-testid="mp-payout-webhook-url-input"
                      type="url"
                      value={mpWebhookUrl}
                      onChange={(e) => setMpWebhookUrl(e.target.value)}
                      placeholder={payoutsConfig?.suggestedWebhookUrl || 'https://...'}
                      className="flex-1 min-w-0 min-h-[44px] h-11 lg:h-9 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base lg:text-xs font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextToClipboard(mpWebhookUrl).then((ok) => {
                          if (ok) {
                            setCopiedWebhookUrl(true);
                            window.setTimeout(() => setCopiedWebhookUrl(false), 1800);
                          }
                        });
                      }}
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] h-11 lg:h-9 px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
                    >
                      {copiedWebhookUrl ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedWebhookUrl ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="mp-payout-webhook-secret"
                      className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
                    >
                      Segredo de Assinatura do Webhook (Opcional)
                    </label>
                    {payoutsConfig?.hasWebhookSecret && (
                      <span className="text-[10px] font-mono text-emerald-300">Configurado</span>
                    )}
                  </div>
                  <input
                    id="mp-payout-webhook-secret"
                    data-testid="mp-payout-webhook-secret-input"
                    type="password"
                    autoComplete="new-password"
                    value={mpWebhookSecret}
                    onChange={(e) => setMpWebhookSecret(e.target.value)}
                    placeholder={
                      payoutsConfig?.hasWebhookSecret
                        ? 'Configurado no backend (digite para substituir)'
                        : 'Chave secreta HMAC do Webhook no painel MP'
                    }
                    className="w-full min-h-[44px] h-11 lg:h-9 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base lg:text-xs font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Ed25519 Signature Keys */}
              <div className="rounded-xl border border-white/10 bg-[#090C15]/70 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>Assinatura Criptográfica Ed25519 (Obrigatória em Produção)</span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-bold uppercase ${
                          payoutsConfig?.hasEd25519PrivateKey
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {payoutsConfig?.hasEd25519PrivateKey
                          ? 'Chave Privada Salva no Backend'
                          : 'Não Configurada'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Gere o par Ed25519 no servidor e cadastre a <strong className="text-white">Chave Pública</strong> no painel Mercado Pago para assinar <code className="font-mono">X-signature</code> e enviar <code className="font-mono">X-enforce-signature: true</code>.
                    </p>
                  </div>

                  {onSavePayoutsConfig && (
                    <button
                      type="button"
                      data-testid="mp-payout-generate-keys-btn"
                      disabled={savingPayoutsConfig}
                      onClick={() => {
                        if (payoutsConfig?.hasEd25519PrivateKey) {
                          requestConfirmedAction('rotate-ed25519', () =>
                            onSavePayoutsConfig({ generateNewEd25519Keys: true }),
                          );
                        } else {
                          void onSavePayoutsConfig({ generateNewEd25519Keys: true });
                        }
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[36px] rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0 w-full sm:w-auto ${
                        confirmingActionKey === 'rotate-ed25519'
                          ? 'border-[#FF1E56] bg-[#FF1E56] text-white'
                          : 'border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      {confirmingActionKey === 'rotate-ed25519'
                        ? 'Confirmar Rotação Ed25519?'
                        : payoutsConfig?.hasEd25519PrivateKey
                          ? 'Rotacionar Par Ed25519'
                          : 'Gerar Par Ed25519'}
                    </button>
                  )}
                </div>

                {payoutsConfig?.ed25519PublicKeyPem && (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Chave Pública Ed25519 (Para registrar no Mercado Pago)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          void copyTextToClipboard(payoutsConfig.ed25519PublicKeyPem || '').then(
                            (ok) => {
                              if (ok) {
                                setCopiedPublicKey(true);
                                window.setTimeout(() => setCopiedPublicKey(false), 1800);
                              }
                            },
                          );
                        }}
                        className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-2 text-xs lg:text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
                      >
                        {copiedPublicKey ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedPublicKey ? 'Copiada!' : 'Copiar Chave Pública'}
                      </button>
                    </div>
                    <pre
                      data-testid="mp-payout-public-key-pem"
                      className="rounded-lg border border-white/10 bg-[#0B1222] p-2.5 text-[10px] font-mono text-slate-300 overflow-x-auto"
                    >
                      {payoutsConfig.ed25519PublicKeyPem}
                    </pre>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="mp-payout-private-key"
                    className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                  >
                    Ou importe sua chave privada Ed25519 PKCS#8 PEM (opcional — nunca exibida após salva)
                  </label>
                  <textarea
                    id="mp-payout-private-key"
                    data-testid="mp-payout-private-key-input"
                    rows={2}
                    value={mpPrivateKeyPem}
                    onChange={(e) => setMpPrivateKeyPem(e.target.value)}
                    placeholder="-----BEGIN PRIVATE KEY----- ..."
                    className="w-full p-2.5 rounded-lg border border-white/15 bg-[#0B1222] text-base lg:text-[11px] font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Explicit Production Safety Switch */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="inline-flex items-start gap-2.5 text-xs text-amber-100 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    data-testid="mp-payout-real-transfers-checkbox"
                    checked={mpRealEnabled}
                    onChange={(e) => setMpRealEnabled(e.target.checked)}
                    className="mt-0.5 w-5 h-5 accent-emerald-500 rounded border-amber-400/50 bg-[#090C15] text-emerald-500 focus:ring-emerald-500 shrink-0"
                  />
                  <span>
                    <strong className="block text-white">
                      Habilitar Transferências PIX Reais em Produção
                    </strong>
                    <span className="text-[11px] text-amber-200/90">
                      Desativado por padrão. Só habilite após testar o ambiente de homologação, validar o acesso Payouts e configurar Token de Produção + chave Ed25519.
                    </span>
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="submit"
                    data-testid="mp-payout-save-config-btn"
                    disabled={savingPayoutsConfig}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] h-11 lg:h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {savingPayoutsConfig ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Salvar Configurações
                  </button>
                </div>
              </div>
            </form>

            {/* Homologation & Account Payouts Access Tester */}
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.05] p-4 flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <FlaskConical className="w-4 h-4 text-sky-400" />
                    <span>Testar Homologação e Verificar Acesso à API Payouts</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Valida as credenciais no Mercado Pago e verifica se a conta possui permissão ativa para criar Payouts PIX (<code className="font-mono">/v1/payouts</code>).
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {mpEnv === 'test' && (
                    <label className="inline-flex items-center gap-2 min-h-[44px] lg:min-h-0 text-xs lg:text-[11px] text-slate-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        data-testid="mp-payout-sandbox-dispatch-checkbox"
                        checked={runSandboxPayoutTest}
                        onChange={(e) => setRunSandboxPayoutTest(e.target.checked)}
                        className="w-5 h-5 lg:w-4 lg:h-4 accent-sky-500 rounded border-white/20 bg-[#090C15] text-sky-500"
                      />
                      <span>Simular POST /v1/payouts (R$ 1,00)</span>
                    </label>
                  )}

                  {onTestPayoutsConnection && (
                    <button
                      type="button"
                      data-testid="mp-payout-test-connection-btn"
                      disabled={testingPayoutsConnection}
                      onClick={() =>
                        void onTestPayoutsConnection({
                          environment: mpEnv,
                          runSandboxPayoutTest: mpEnv === 'test' && runSandboxPayoutTest,
                        })
                      }
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] h-11 lg:h-9 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                    >
                      {testingPayoutsConnection ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FlaskConical className="w-3.5 h-3.5" />
                      )}
                      Testar Conexão ({mpEnv === 'production' ? 'Produção' : 'Homologação'})
                    </button>
                  )}
                </div>
              </div>

              {payoutConnectionTestResult && (
                <div
                  data-testid="mp-payout-test-result"
                  className={`rounded-lg border px-3.5 py-2.5 text-xs space-y-1 ${
                    payoutConnectionTestResult.ok
                      ? 'border-emerald-500/35 bg-emerald-950/40 text-emerald-200'
                      : 'border-rose-500/35 bg-rose-950/40 text-rose-200'
                  }`}
                >
                  <div className="font-bold flex flex-wrap items-center gap-2">
                    <span>
                      {getMercadoPagoConnectionStatusLabelPtBr(
                        payoutConnectionTestResult.connectionStatus,
                      )}
                    </span>
                    <span className="font-mono text-[11px] opacity-80">
                      HTTP {payoutConnectionTestResult.httpStatus}
                    </span>
                    {payoutConnectionTestResult.accountEmail && (
                      <span className="font-mono text-[11px] opacity-90">
                        · Conta: {payoutConnectionTestResult.accountEmail}
                      </span>
                    )}
                  </div>
                  <p>{payoutConnectionTestResult.message}</p>
                  {payoutConnectionTestResult.sandboxPayoutId && (
                    <div className="font-mono text-[11px] text-emerald-300">
                      Sandbox Payout ID: {payoutConnectionTestResult.sandboxPayoutId} · Status:{' '}
                      {payoutConnectionTestResult.sandboxStatus || 'created'}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Partner PIX Withdrawals Queue */}
          <section
            className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-4"
            data-testid="admin-withdrawals-queue-card"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-white">
                  Solicitações de Saque PIX dos Parceiros ({filteredWithdrawals.length})
                </h3>
                <p className="text-xs text-slate-400">
                  Dispare pagamentos PIX de comissões via Mercado Pago Payouts (<code className="font-mono">/v1/payouts</code>), consulte o status das transações ou recuse/estorne solicitações pendentes.
                </p>
              </div>

              <div className="flex flex-nowrap overflow-x-auto no-scrollbar sm:inline-flex items-center shrink-0 rounded-xl border border-white/10 bg-[#090C15] p-0.5 text-xs self-stretch sm:self-start lg:self-auto">
                {(
                  [
                    { id: 'all', label: 'Todos' },
                    { id: 'pending', label: 'Pendentes' },
                    { id: 'processing', label: 'Processando' },
                    { id: 'paid', label: 'Pagos' },
                    { id: 'rejected', label: 'Recusados' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setWithdrawalFilter(opt.id)}
                    className={`min-h-[44px] lg:min-h-[34px] px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                      withdrawalFilter === opt.id
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              {filteredWithdrawals.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-8 text-center text-xs text-slate-400">
                  Nenhuma solicitação de saque PIX encontrada para este filtro.
                </div>
              ) : (
                <>
                  {/* Mobile stacked cards for withdrawals */}
                  <div className="md:hidden space-y-2.5">
                    {filteredWithdrawals.map((w) => {
                      const busy = mutatingWithdrawalId === w.id;
                      const badgeClass =
                        w.status === 'paid'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : w.status === 'processing' || w.status === 'approved'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            : w.status === 'rejected'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                      const confirmDispatchKey = `dispatch-payout:${w.id}`;
                      const isConfirmingDispatch = confirmingActionKey === confirmDispatchKey;

                      return (
                        <div
                          key={`mob-w-${w.id}`}
                          className="rounded-xl border border-white/10 bg-[#090C15]/75 p-3.5 space-y-2.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => onInspectPartner(w.partnerUserId)}
                              className="text-left min-w-0 cursor-pointer"
                            >
                              <div className="font-bold text-white truncate">
                                {w.partnerDisplayName || w.holderName || w.partnerUserId}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono truncate">
                                {w.partnerEmail || w.id}
                              </div>
                            </button>
                            <span
                              className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border shrink-0 ${badgeClass}`}
                            >
                              {getPartnerWithdrawalStatusLabelPtBr(w.status)}
                            </span>
                          </div>

                          <div className="flex items-baseline justify-between gap-2 pt-2 border-t border-white/10">
                            <span className="text-base font-extrabold text-white tabular-nums">
                              {formatCentsBrl(w.amountCents)}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {formatDateTime(w.createdAt)}
                            </span>
                          </div>

                          <div className="space-y-0.5 text-[11px]">
                            <div className="font-mono text-slate-200 break-all">
                              <span className="font-sans text-[10px] font-bold uppercase text-amber-300 mr-1.5">
                                {getPartnerPixKeyTypeLabelPtBr(w.pixKeyType)}
                              </span>
                              {w.pixKeyMasked || w.pixKey}
                            </div>
                            <div className="text-slate-400">
                              {w.holderName || '—'}
                              {w.holderDocumentMasked ? ` · ${w.holderDocumentMasked}` : ''}
                            </div>
                            {w.payoutId && (
                              <div className="font-mono text-slate-300 break-all pt-1">
                                MP: {w.payoutId}
                                {w.mpStatus ? ` · ${w.mpStatus}` : ''}
                              </div>
                            )}
                            {w.payoutError && (
                              <div className="text-rose-300 pt-0.5">{w.payoutError}</div>
                            )}
                          </div>

                          {rejectingWithdrawalId === w.id ? (
                            <div className="space-y-2 pt-2 border-t border-white/10">
                              <input
                                type="text"
                                value={rejectNoteInput}
                                onChange={(e) => setRejectNoteInput(e.target.value)}
                                placeholder="Motivo do estorno..."
                                className="w-full min-h-[44px] h-11 px-3 rounded-lg border border-rose-500/40 bg-[#121726] text-base text-white placeholder:text-slate-400"
                              />
                              <div className="grid grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    await onRejectWithdrawal?.(w.id, rejectNoteInput);
                                    setRejectingWithdrawalId(null);
                                    setRejectNoteInput('');
                                  }}
                                  className="min-h-[44px] px-3 rounded-lg bg-[#FF1E56] hover:bg-[#E01447] text-xs font-bold text-white cursor-pointer"
                                >
                                  Confirmar Estorno
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectingWithdrawalId(null);
                                    setRejectNoteInput('');
                                  }}
                                  className="min-h-[44px] px-3 rounded-lg bg-white/10 text-xs font-semibold text-slate-200 cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            (((w.status === 'pending' || w.status === 'approved') &&
                              (onDispatchWithdrawalPayout || onRejectWithdrawal)) ||
                              (w.status === 'processing' && onSyncWithdrawalPayout)) && (
                              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                                {(w.status === 'pending' || w.status === 'approved') &&
                                  onDispatchWithdrawalPayout && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() =>
                                        requestConfirmedAction(confirmDispatchKey, () =>
                                          onDispatchWithdrawalPayout(w.id),
                                        )
                                      }
                                      className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg px-3 text-xs font-bold text-white disabled:opacity-50 cursor-pointer ${
                                        isConfirmingDispatch
                                          ? 'bg-amber-600 hover:bg-amber-500 ring-2 ring-amber-400/50'
                                          : 'bg-emerald-600 hover:bg-emerald-500'
                                      }`}
                                    >
                                      {busy ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      ) : (
                                        <Send className="w-3.5 h-3.5" />
                                      )}
                                      {isConfirmingDispatch ? 'Confirmar Envio PIX?' : 'Enviar PIX MP'}
                                    </button>
                                  )}
                                {(w.status === 'pending' || w.status === 'approved') &&
                                  onRejectWithdrawal && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setRejectingWithdrawalId(w.id);
                                        setRejectNoteInput('');
                                      }}
                                      className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-950/40 px-3 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                                    >
                                      <XCircle className="w-3.5 h-3.5" />
                                      Recusar
                                    </button>
                                  )}
                                {w.status === 'processing' && onSyncWithdrawalPayout && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void onSyncWithdrawalPayout(w.id)}
                                    className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 text-xs font-bold text-sky-200 disabled:opacity-50 cursor-pointer"
                                  >
                                    {busy ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <RefreshCw className="w-3.5 h-3.5" />
                                    )}
                                    Consultar Status MP
                                  </button>
                                )}
                              </div>
                            )
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop table for withdrawals */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                          <th className="py-2.5 pr-3 font-semibold">Parceiro</th>
                          <th className="py-2.5 px-3 font-semibold">Valor</th>
                          <th className="py-2.5 px-3 font-semibold">Chave PIX &amp; Titular</th>
                          <th className="py-2.5 px-3 font-semibold">Payout MP</th>
                          <th className="py-2.5 px-3 font-semibold">Status</th>
                          <th className="py-2.5 pl-3 text-right font-semibold">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {filteredWithdrawals.map((w) => {
                          const busy = mutatingWithdrawalId === w.id;
                          const badgeClass =
                            w.status === 'paid'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : w.status === 'processing' || w.status === 'approved'
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                : w.status === 'rejected'
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                          const confirmDispatchKey = `dispatch-payout:${w.id}`;
                          const isConfirmingDispatch = confirmingActionKey === confirmDispatchKey;

                          return (
                            <tr key={w.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-3">
                                <button
                                  type="button"
                                  onClick={() => onInspectPartner(w.partnerUserId)}
                                  className="text-left group cursor-pointer"
                                >
                                  <div className="font-bold text-white group-hover:text-emerald-300">
                                    {w.partnerDisplayName || w.holderName || w.partnerUserId}
                                  </div>
                                  <div className="text-[11px] text-slate-400 font-mono">
                                    {w.partnerEmail || w.id}
                                  </div>
                                </button>
                                <div className="text-[10px] text-slate-500 mt-0.5">
                                  {formatDateTime(w.createdAt)}
                                </div>
                              </td>

                              <td className="py-3 px-3 font-extrabold text-white tabular-nums whitespace-nowrap">
                                {formatCentsBrl(w.amountCents)}
                              </td>

                              <td className="py-3 px-3">
                                <div className="font-mono text-slate-200">
                                  <span className="font-sans text-[10px] font-bold uppercase text-amber-300 mr-1.5">
                                    {getPartnerPixKeyTypeLabelPtBr(w.pixKeyType)}
                                  </span>
                                  {w.pixKeyMasked || w.pixKey}
                                </div>
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  {w.holderName || '—'}
                                  {w.holderDocumentMasked ? ` · ${w.holderDocumentMasked}` : ''}
                                </div>
                              </td>

                              <td className="py-3 px-3 font-mono text-[11px]">
                                {w.payoutId ? (
                                  <div>
                                    <div className="text-white">{w.payoutId}</div>
                                    <div className="text-[10px] text-slate-400">
                                      {w.mpEnvironment === 'production' ? 'Produção' : 'Homologação'}
                                      {w.mpStatus ? ` · ${w.mpStatus}` : ''}
                                      {w.mpStatusDetail ? ` (${w.mpStatusDetail})` : ''}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-500">Não enviado</span>
                                )}
                                {w.payoutError && (
                                  <div className="text-[10px] font-sans text-rose-300 mt-0.5 max-w-[220px]">
                                    {w.payoutError}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-3">
                                <span
                                  className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-bold uppercase border ${badgeClass}`}
                                >
                                  {getPartnerWithdrawalStatusLabelPtBr(w.status)}
                                </span>
                              </td>

                              <td className="py-3 pl-3 text-right">
                                {rejectingWithdrawalId === w.id ? (
                                  <div className="inline-flex flex-col items-end gap-1.5">
                                    <input
                                      type="text"
                                      value={rejectNoteInput}
                                      onChange={(e) => setRejectNoteInput(e.target.value)}
                                      placeholder="Motivo do estorno..."
                                      className="w-44 h-9 px-2.5 rounded-lg border border-rose-500/40 bg-[#090C15] text-xs text-white placeholder:text-slate-400"
                                    />
                                    <div className="flex gap-1">
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={async () => {
                                          await onRejectWithdrawal?.(w.id, rejectNoteInput);
                                          setRejectingWithdrawalId(null);
                                          setRejectNoteInput('');
                                        }}
                                        className="min-h-[34px] px-2.5 py-1 rounded bg-[#FF1E56] hover:bg-[#E01447] text-[11px] font-bold text-white cursor-pointer"
                                      >
                                        Confirmar Estorno
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRejectingWithdrawalId(null);
                                          setRejectNoteInput('');
                                        }}
                                        className="min-h-[34px] px-2.5 py-1 rounded bg-white/10 text-[11px] text-slate-300 cursor-pointer"
                                      >
                                        Cancelar
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                    {(w.status === 'pending' || w.status === 'approved') && (
                                      <>
                                        {onDispatchWithdrawalPayout && (
                                          <button
                                            type="button"
                                            data-testid={`admin-dispatch-payout-btn-${w.id}`}
                                            disabled={busy}
                                            onClick={() =>
                                              requestConfirmedAction(confirmDispatchKey, () =>
                                                onDispatchWithdrawalPayout(w.id),
                                              )
                                            }
                                            className={`inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-white disabled:opacity-50 cursor-pointer ${
                                              isConfirmingDispatch
                                                ? 'bg-amber-600 hover:bg-amber-500'
                                                : 'bg-emerald-600 hover:bg-emerald-500'
                                            }`}
                                          >
                                            {busy ? (
                                              <Loader2 className="w-3 h-3 animate-spin" />
                                            ) : (
                                              <Send className="w-3 h-3" />
                                            )}
                                            {isConfirmingDispatch ? 'Confirmar PIX?' : 'Enviar PIX MP'}
                                          </button>
                                        )}
                                        {onRejectWithdrawal && (
                                          <button
                                            type="button"
                                            data-testid={`admin-reject-withdrawal-btn-${w.id}`}
                                            disabled={busy}
                                            onClick={() => {
                                              setRejectingWithdrawalId(w.id);
                                              setRejectNoteInput('');
                                            }}
                                            className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] rounded-lg border border-rose-500/40 text-rose-300 hover:bg-rose-950/40 px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                                          >
                                            <XCircle className="w-3 h-3" />
                                            Recusar
                                          </button>
                                        )}
                                      </>
                                    )}

                                    {w.status === 'processing' && onSyncWithdrawalPayout && (
                                      <button
                                        type="button"
                                        data-testid={`admin-sync-payout-btn-${w.id}`}
                                        disabled={busy}
                                        onClick={() => void onSyncWithdrawalPayout(w.id)}
                                        className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-[34px] rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1.5 text-[11px] font-bold text-sky-200 disabled:opacity-50 cursor-pointer"
                                      >
                                        {busy ? (
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                        ) : (
                                          <RefreshCw className="w-3 h-3" />
                                        )}
                                        Consultar Status MP
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      )}

      {/* VIEW 4: Admin Audit Log */}
      {viewMode === 'audit' && (
        <section className="rounded-2xl bg-[#121726] border border-white/10 p-4 sm:p-6 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Auditoria Administrativa de Parceiros ({auditLogs.length})
              </h3>
              <p className="text-xs text-slate-400">
                Histórico imutável de ativações, criações de carteira, desativações e ações administrativas.
              </p>
            </div>
          </div>

          <div>
            {auditLogs.length === 0 ? (
              <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-6 text-center text-xs text-slate-400">
                Nenhuma ação administrativa de parceiros registrada ainda.
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-2.5">
                  {auditLogs.slice(0, 60).map((log) => (
                    <div
                      key={`mob-log-${log.id}`}
                      className="rounded-xl border border-white/10 bg-[#090C15]/75 p-3.5 space-y-1.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-emerald-300">
                          {getPartnerAuditActionLabelPtBr(log.action)}
                        </span>
                        <span className="text-[11px] font-mono text-slate-400 shrink-0">
                          {formatDateTime(log.createdAt)}
                        </span>
                      </div>
                      <div className="font-semibold text-white">
                        {log.partnerDisplayName || 'Usuário'}
                        <span className="block text-[11px] font-mono font-normal text-slate-400 break-all">
                          {log.partnerEmail || log.partnerUserId}
                        </span>
                      </div>
                      <p className="text-slate-300">{log.detail}</p>
                      <div className="text-[11px] font-mono text-slate-400 break-all pt-1 border-t border-white/5">
                        ADM: {log.adminEmail}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400 uppercase tracking-wider text-[11px]">
                        <th className="py-2 pr-3 font-semibold">Ação</th>
                        <th className="py-2 px-3 font-semibold">Parceiro</th>
                        <th className="py-2 px-3 font-semibold">Detalhes</th>
                        <th className="py-2 px-3 font-semibold">Administrador</th>
                        <th className="py-2 pl-3 text-right font-semibold">Data</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {auditLogs.slice(0, 60).map((log) => (
                        <tr key={log.id} className="hover:bg-white/[0.02]">
                          <td className="py-2.5 pr-3 font-bold text-emerald-300 whitespace-nowrap">
                            {getPartnerAuditActionLabelPtBr(log.action)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="font-semibold text-white">
                              {log.partnerDisplayName || 'Usuário'}
                            </div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              {log.partnerEmail || log.partnerUserId}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-300">{log.detail}</td>
                          <td className="py-2.5 px-3 text-slate-400 font-mono whitespace-nowrap">
                            {log.adminEmail}
                          </td>
                          <td className="py-2.5 pl-3 text-right text-slate-400 font-mono whitespace-nowrap">
                            {formatDateTime(log.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
