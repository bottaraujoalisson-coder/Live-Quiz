import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  Clock,
  Coins,
  Copy,
  History,
  KeyRound,
  Link2,
  Loader2,
  Percent,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  UserCheck,
  UserMinus,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type { AdminPartnerProfileDetail } from '../../types/partner';
import {
  formatCentsBrl,
  formatCommissionRatePercent,
  getPartnerAuditActionLabelPtBr,
  getPartnerCommissionStatusLabelPtBr,
  getPartnerLedgerEntryLabelPtBr,
  getPartnerPixKeyTypeLabelPtBr,
  getPartnerWithdrawalStatusLabelPtBr,
} from '../../utils/partnerHelpers';
import { copyTextToClipboard } from '../../utils/clipboard';

interface AdminPartnerProfileModalProps {
  detail: AdminPartnerProfileDetail | null;
  loading?: boolean;
  mutating?: boolean;
  savingRate?: boolean;
  mutatingWithdrawalId?: string | null;
  onClose: () => void;
  onRefresh: (userId: string) => void;
  onActivate: (userId: string) => void;
  onDeactivate: (userId: string) => void;
  onUpdateCommissionRate?: (
    userId: string,
    payload: { commissionRatePercent: string; adminNote?: string },
  ) => Promise<void> | void;
  onDispatchWithdrawalPayout?: (withdrawalId: string) => Promise<void> | void;
  onSyncWithdrawalPayout?: (withdrawalId: string) => Promise<void> | void;
  onRejectWithdrawal?: (withdrawalId: string, adminNote?: string) => Promise<void> | void;
}

type ModalTab = 'referrals' | 'commissions' | 'withdrawals' | 'ledger' | 'audit';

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

export const AdminPartnerProfileModal: React.FC<AdminPartnerProfileModalProps> = ({
  detail,
  loading = false,
  mutating = false,
  savingRate = false,
  mutatingWithdrawalId = null,
  onClose,
  onRefresh,
  onActivate,
  onDeactivate,
  onUpdateCommissionRate,
  onDispatchWithdrawalPayout,
  onSyncWithdrawalPayout,
  onRejectWithdrawal,
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>('referrals');
  const [copiedKey, setCopiedKey] = useState<'link' | 'code' | null>(null);
  const [rateInput, setRateInput] = useState('10');
  const [rateNote, setRateNote] = useState('');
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

  useEffect(() => {
    if (detail?.partner) {
      setRateInput(
        String((detail.partner.commissionRateBps / 100).toString().replace('.', ',')),
      );
      setRateNote('');
    }
  }, [detail?.partner]);

  useEffect(() => {
    if (!detail && !loading) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [detail, loading, onClose]);

  const handleCopy = async (value: string, key: 'link' | 'code') => {
    const copied = await copyTextToClipboard(value);
    if (copied) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    }
  };

  if (!detail && !loading) return null;

  const partner = detail?.partner;
  const wallet = partner?.wallet;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-6 ui-backdrop-fade"
      role="dialog"
      aria-modal="true"
      aria-label="Perfil do Parceiro"
      data-testid="admin-partner-profile-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] flex flex-col rounded-none sm:rounded-2xl border-0 sm:border border-white/10 bg-[#0B1222] text-white shadow-2xl overflow-hidden ui-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 pt-[max(0.875rem,env(safe-area-inset-top,0px))] pb-3.5 sm:py-4 border-b border-white/10 bg-[#121726]/90">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
                <UserCheck className="w-4 h-4" />
              </span>
              <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                {partner ? partner.displayName : 'Carregando parceiro...'}
              </h3>
              {partner && (
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider border ${
                    partner.status === 'active'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      : 'bg-slate-700/60 text-slate-300 border-white/10'
                  }`}
                >
                  {partner.status === 'active' ? 'Parceiro Ativo' : 'Parceiro Inativo'}
                </span>
              )}
            </div>
            {partner && (
              <p className="text-xs text-slate-400 mt-1 truncate">
                {partner.email}
                {partner.tiktokUsername ? ` · @${partner.tiktokUsername}` : ''}
                {' · '}
                Comissão:{' '}
                <span className="text-emerald-300 font-semibold">
                  {formatCommissionRatePercent(partner.commissionRateBps)}
                </span>
                {' · '}
                Ativado em {formatDateTime(partner.activatedAt)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {partner && (
              <button
                type="button"
                onClick={() => onRefresh(partner.userId)}
                disabled={loading || mutating}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[36px] rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Atualizar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-5">
          {loading && !detail ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              <span className="text-sm">Carregando dados do parceiro...</span>
            </div>
          ) : detail && partner && wallet ? (
            <>
              {/* Exclusive Link & Code */}
              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05] p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    Link Exclusivo de Indicação
                  </div>
                  <div className="mt-1 font-mono text-xs sm:text-sm text-white break-all">
                    {partner.referralUrl}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">
                    Código exclusivo:{' '}
                    <span className="font-mono font-bold text-amber-300">{partner.referralCode}</span>
                    {partner.activatedByAdminEmail && (
                      <> · Ativado por {partner.activatedByAdminEmail}</>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleCopy(partner.referralCode, 'code')}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    {copiedKey === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'code' ? 'Código copiado' : 'Copiar Código'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy(partner.referralUrl, 'link')}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition cursor-pointer"
                  >
                    {copiedKey === 'link' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === 'link' ? 'Link copiado' : 'Copiar Link'}
                  </button>
                </div>
              </div>

              {/* Partner Masked PIX Key Summary */}
              <div className="rounded-xl border border-white/10 bg-[#121726] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-slate-300 min-w-0">
                  <KeyRound className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-bold text-white">Chave PIX Cadastrada:</span>
                  {partner.pixConfig?.configured ? (
                    <span className="font-mono text-emerald-300 break-all">
                      {getPartnerPixKeyTypeLabelPtBr(partner.pixConfig.pixKeyType)} ·{' '}
                      {partner.pixConfig.pixKeyMasked}
                    </span>
                  ) : (
                    <span className="text-slate-400">Nenhuma chave PIX cadastrada pelo parceiro</span>
                  )}
                </div>
                {partner.pixConfig?.configured && (
                  <div className="text-[11px] text-slate-400">
                    Titular: <span className="text-slate-200">{partner.pixConfig.holderName || '—'}</span>
                    {partner.pixConfig.holderDocumentMasked
                      ? ` · ${partner.pixConfig.holderDocumentMasked}`
                      : ''}
                  </div>
                )}
              </div>

              {/* Individual Partner Commission Rate Control */}
              {onUpdateCommissionRate && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void onUpdateCommissionRate(partner.userId, {
                      commissionRatePercent: rateInput,
                      adminNote: rateNote,
                    });
                  }}
                  className="rounded-xl border border-white/10 bg-[#121726] p-4 flex flex-col gap-3"
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Percent className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      Percentual de Comissão Individual
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Válido para futuras compras elegíveis (1% a 50%). Comissões já geradas preservam o percentual da data da compra.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-end gap-2.5">
                    <div>
                      <label
                        htmlFor="partner-modal-rate-input"
                        className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                      >
                        Taxa (%)
                      </label>
                      <input
                        id="partner-modal-rate-input"
                        data-testid="partner-modal-rate-input"
                        type="text"
                        inputMode="decimal"
                        value={rateInput}
                        onChange={(e) => setRateInput(e.target.value)}
                        className="w-24 min-h-[44px] h-11 sm:h-10 px-2.5 rounded-lg border border-white/15 bg-[#090C15] text-base sm:text-xs font-bold text-white tabular-nums focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div className="flex-1 min-w-[180px] max-w-xs">
                      <label
                        htmlFor="partner-modal-rate-note"
                        className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                      >
                        Observação (opcional)
                      </label>
                      <input
                        id="partner-modal-rate-note"
                        type="text"
                        value={rateNote}
                        onChange={(e) => setRateNote(e.target.value)}
                        placeholder="Acordo comercial..."
                        className="w-full min-h-[44px] h-11 sm:h-10 px-2.5 rounded-lg border border-white/15 bg-[#090C15] text-base sm:text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <button
                      type="submit"
                      data-testid="save-partner-commission-rate-btn"
                      disabled={savingRate || mutating}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] h-11 sm:h-10 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer shrink-0 w-full sm:w-auto"
                    >
                      {savingRate ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Atualizar Comissão
                    </button>
                  </div>
                </form>
              )}

              {/* Wallet KPIs */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="rounded-xl border border-white/10 bg-[#121726] p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="truncate">Saldo Disponível</span>
                    <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
                  </div>
                  <div
                    className={`mt-1.5 text-lg sm:text-2xl font-extrabold tabular-nums truncate ${
                      wallet.availableCents < 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {formatCentsBrl(wallet.availableCents)}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#121726] p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="truncate">Saldo Pendente</span>
                    <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                  </div>
                  <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-amber-300 tabular-nums truncate">
                    {formatCentsBrl(wallet.pendingCents)}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#121726] p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="truncate">Reservado p/ Saque</span>
                    <Banknote className="w-4 h-4 text-sky-400 shrink-0" />
                  </div>
                  <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-sky-300 tabular-nums truncate">
                    {formatCentsBrl(wallet.reservedCents)}
                  </div>
                </div>
                <div className="rounded-xl border border-white/10 bg-[#121726] p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="truncate">Total em Comissões</span>
                    <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
                  </div>
                  <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-white tabular-nums truncate">
                    {formatCentsBrl(wallet.totalEarnedCents)}
                  </div>
                </div>
                <div className="col-span-2 lg:col-span-1 rounded-xl border border-white/10 bg-[#121726] p-3.5 min-w-0">
                  <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <span className="truncate">Total Sacado</span>
                    <ArrowUpRight className="w-4 h-4 text-rose-400 shrink-0" />
                  </div>
                  <div className="mt-1.5 text-lg sm:text-2xl font-extrabold text-slate-200 tabular-nums truncate">
                    {formatCentsBrl(wallet.totalWithdrawnCents)}
                  </div>
                </div>
              </div>

              {/* Sub-navigation Tabs */}
              <div className="relative border-b border-white/10 pb-2">
                <div
                  role="tablist"
                  aria-label="Seções do perfil do parceiro"
                  className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-1.5 pr-8 sm:pr-0"
                >
                  {(
                    [
                      { id: 'referrals', label: `Indicados (${detail.referrals.length})`, icon: Users },
                      { id: 'commissions', label: `Comissões (${detail.commissions.length})`, icon: Coins },
                      { id: 'withdrawals', label: `Saques (${detail.withdrawals.length})`, icon: Banknote },
                      { id: 'ledger', label: `Movimentações (${detail.ledger.length})`, icon: History },
                      { id: 'audit', label: `Auditoria ADM (${detail.auditLogs.length})`, icon: ShieldCheck },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    const active = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 min-h-[44px] lg:min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold transition active:scale-[0.98] touch-manipulation cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/35'
                            : 'bg-white/[0.03] text-slate-400 border border-white/10 hover:text-white hover:bg-white/[0.07]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
                <div
                  aria-hidden="true"
                  className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-2 w-8 bg-gradient-to-l from-[#0B1222] to-transparent"
                />
              </div>

              {/* Tab Content */}
              {activeTab === 'referrals' && (
                <div>
                  {detail.referrals.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#121726]/70 p-8 text-center text-sm text-slate-400">
                      Nenhum usuário cadastrado através deste link exclusivo ainda.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden space-y-2.5">
                        {detail.referrals.map((ref) => (
                          <div
                            key={ref.id}
                            className="rounded-xl border border-white/10 bg-[#121726] p-3.5 space-y-2 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-bold text-white">
                                  {ref.referredDisplayName || 'Usuário'}
                                </div>
                                {ref.referredTikTokUsername && (
                                  <div className="text-[11px] font-mono text-slate-400">
                                    @{ref.referredTikTokUsername}
                                  </div>
                                )}
                              </div>
                              <span className="font-mono font-bold text-amber-300 shrink-0">
                                {ref.referralCodeUsed}
                              </span>
                            </div>
                            <div className="text-slate-300 font-mono break-all">
                              {ref.referredEmail || ref.referredEmailMasked || '—'}
                            </div>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400 pt-1.5 border-t border-white/10">
                              <span>
                                {ref.signupMethod === 'tiktok_oauth' ? 'TikTok OAuth' : 'E-mail/Senha'}
                              </span>
                              <span className="font-mono">{formatDateTime(ref.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="hidden md:block rounded-xl border border-white/10 bg-[#121726]/70 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="px-4 py-3">Usuário Indicado</th>
                              <th className="px-4 py-3">E-mail</th>
                              <th className="px-4 py-3">Origem</th>
                              <th className="px-4 py-3">Código Usado</th>
                              <th className="px-4 py-3">Data da Indicação</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {detail.referrals.map((ref) => (
                              <tr key={ref.id} className="hover:bg-white/[0.02]">
                                <td className="px-4 py-3 font-semibold text-white">
                                  {ref.referredDisplayName || 'Usuário'}
                                  {ref.referredTikTokUsername && (
                                    <span className="ml-1.5 text-[11px] text-slate-400">
                                      @{ref.referredTikTokUsername}
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-slate-300">{ref.referredEmail || ref.referredEmailMasked || '—'}</td>
                                <td className="px-4 py-3 text-slate-400">
                                  {ref.signupMethod === 'tiktok_oauth' ? 'TikTok OAuth' : 'E-mail/Senha'}
                                </td>
                                <td className="px-4 py-3 font-mono text-amber-300">{ref.referralCodeUsed}</td>
                                <td className="px-4 py-3 text-slate-400">{formatDateTime(ref.createdAt)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeTab === 'commissions' && (
                <div>
                  {detail.commissions.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#121726]/70 p-8 text-center text-sm text-slate-400">
                      Nenhuma comissão registrada para este parceiro até o momento.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden space-y-2.5">
                        {detail.commissions.map((comm) => {
                          const statusBadge =
                            comm.status === 'credited'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : comm.status === 'pending'
                                ? 'bg-amber-500/15 text-amber-300'
                                : comm.status === 'reversed'
                                  ? 'bg-rose-500/15 text-rose-300'
                                  : 'bg-slate-700/60 text-slate-300';
                          const amountStyle =
                            comm.status === 'credited'
                              ? 'text-emerald-400'
                              : comm.status === 'pending'
                                ? 'text-amber-300'
                                : comm.status === 'reversed'
                                  ? 'text-rose-400'
                                  : 'text-slate-500 line-through';
                          const amountLabel =
                            comm.status === 'reversed'
                              ? `-${formatCentsBrl(comm.commissionAmountCents)}`
                              : comm.status === 'credited' || comm.status === 'pending'
                                ? `+${formatCentsBrl(comm.commissionAmountCents)}`
                                : formatCentsBrl(comm.commissionAmountCents);
                          return (
                            <div
                              key={comm.id}
                              className="rounded-xl border border-white/10 bg-[#121726] p-3.5 space-y-2.5 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="font-bold text-white">{comm.packageName}</div>
                                  <div className="font-mono text-[10px] text-slate-400 break-all">
                                    {comm.orderId}
                                  </div>
                                </div>
                                <span
                                  className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase shrink-0 ${statusBadge}`}
                                >
                                  {getPartnerCommissionStatusLabelPtBr(comm.status)}
                                </span>
                              </div>
                              <div className="text-slate-300">
                                Indicado:{' '}
                                <span className="text-white font-medium">
                                  {comm.referredDisplayName || comm.referredUserId}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
                                <div>
                                  <div className="text-[10px] uppercase text-slate-500">Compra</div>
                                  <div className="font-mono text-slate-200 tabular-nums">
                                    {formatCentsBrl(comm.orderAmountCents)}
                                  </div>
                                </div>
                                <div>
                                  <div className="text-[10px] uppercase text-slate-500">Taxa</div>
                                  <div className="font-mono text-slate-300 tabular-nums">
                                    {formatCommissionRatePercent(comm.commissionRateBps)}
                                  </div>
                                </div>
                                <div className="text-right">
                                  <div className="text-[10px] uppercase text-slate-500">Comissão</div>
                                  <div className={`font-bold tabular-nums ${amountStyle}`}>
                                    {amountLabel}
                                  </div>
                                </div>
                              </div>
                              <div className="text-[11px] font-mono text-slate-400">
                                {formatDateTime(comm.createdAt)}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden md:block rounded-xl border border-white/10 bg-[#121726]/70 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="px-4 py-3">Pedido / Pacote</th>
                              <th className="px-4 py-3">Indicado</th>
                              <th className="px-4 py-3">Valor Compra</th>
                              <th className="px-4 py-3">Taxa</th>
                              <th className="px-4 py-3">Comissão</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Data</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {detail.commissions.map((comm) => {
                              const statusBadge =
                                comm.status === 'credited'
                                  ? 'bg-emerald-500/15 text-emerald-300'
                                  : comm.status === 'pending'
                                    ? 'bg-amber-500/15 text-amber-300'
                                    : comm.status === 'reversed'
                                      ? 'bg-rose-500/15 text-rose-300'
                                      : 'bg-slate-700/60 text-slate-300';
                              const amountStyle =
                                comm.status === 'credited'
                                  ? 'text-emerald-400'
                                  : comm.status === 'pending'
                                    ? 'text-amber-300'
                                    : comm.status === 'reversed'
                                      ? 'text-rose-400'
                                      : 'text-slate-500 line-through';
                              const amountLabel =
                                comm.status === 'reversed'
                                  ? `-${formatCentsBrl(comm.commissionAmountCents)}`
                                  : comm.status === 'credited' || comm.status === 'pending'
                                    ? `+${formatCentsBrl(comm.commissionAmountCents)}`
                                    : formatCentsBrl(comm.commissionAmountCents);
                              return (
                                <tr key={comm.id} className="hover:bg-white/[0.02]">
                                  <td className="px-4 py-3">
                                    <div className="font-semibold text-white">{comm.packageName}</div>
                                    <div className="font-mono text-[10px] text-slate-400">{comm.orderId}</div>
                                  </td>
                                  <td className="px-4 py-3 text-slate-300">
                                    {comm.referredDisplayName || comm.referredUserId}
                                  </td>
                                  <td className="px-4 py-3 text-slate-200 tabular-nums">
                                    {formatCentsBrl(comm.orderAmountCents)}
                                  </td>
                                  <td className="px-4 py-3 text-slate-300 font-mono tabular-nums">
                                    {formatCommissionRatePercent(comm.commissionRateBps)}
                                  </td>
                                  <td className={`px-4 py-3 font-bold tabular-nums ${amountStyle}`}>
                                    {amountLabel}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span
                                      className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase ${statusBadge}`}
                                    >
                                      {getPartnerCommissionStatusLabelPtBr(comm.status)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-slate-400">{formatDateTime(comm.createdAt)}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}

              {activeTab === 'withdrawals' && (
                <div>
                  {detail.withdrawals.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#121726]/70 p-8 text-center text-sm text-slate-400">
                      Nenhuma solicitação de saque PIX registrada por este parceiro.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden space-y-2.5">
                        {detail.withdrawals.map((w) => {
                          const wBusy = mutatingWithdrawalId === w.id;
                          return (
                            <div
                              key={w.id}
                              className="rounded-xl border border-white/10 bg-[#121726] p-3.5 space-y-2.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-base font-extrabold text-white tabular-nums">
                                  {formatCentsBrl(w.amountCents)}
                                </span>
                                <span className="inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase bg-white/10 text-slate-200">
                                  {getPartnerWithdrawalStatusLabelPtBr(w.status)}
                                </span>
                              </div>
                              <div className="space-y-0.5">
                                <div className="font-mono text-slate-200 break-all">
                                  <span className="uppercase text-[10px] font-sans text-amber-300 font-bold mr-1.5">
                                    {getPartnerPixKeyTypeLabelPtBr(w.pixKeyType)}
                                  </span>
                                  {w.pixKeyMasked || w.pixKey}
                                </div>
                                {(w.holderName || w.holderDocumentMasked) && (
                                  <div className="text-[11px] text-slate-400">
                                    {w.holderName || '—'}
                                    {w.holderDocumentMasked ? ` · ${w.holderDocumentMasked}` : ''}
                                  </div>
                                )}
                              </div>
                              {w.payoutId && (
                                <div className="font-mono text-[11px] text-slate-300 break-all">
                                  Payout: {w.payoutId}
                                  {w.mpStatus ? ` (${w.mpStatus}${w.mpStatusDetail ? ` · ${w.mpStatusDetail}` : ''})` : ''}
                                </div>
                              )}
                              {w.payoutError && (
                                <div className="text-[11px] text-rose-300">{w.payoutError}</div>
                              )}
                              <div className="text-[11px] font-mono text-slate-400">
                                Solicitado em {formatDateTime(w.createdAt)}
                              </div>
                              {(((w.status === 'pending' || w.status === 'approved') &&
                                (onDispatchWithdrawalPayout || onRejectWithdrawal)) ||
                                (w.status === 'processing' && onSyncWithdrawalPayout)) && (
                                <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                                  {(w.status === 'pending' || w.status === 'approved') &&
                                    onDispatchWithdrawalPayout && (
                                      <button
                                        type="button"
                                        disabled={wBusy}
                                        onClick={() =>
                                          requestConfirmedAction(`dispatch:${w.id}`, () =>
                                            onDispatchWithdrawalPayout(w.id),
                                          )
                                        }
                                        className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg px-3 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50 ${
                                          confirmingActionKey === `dispatch:${w.id}`
                                            ? 'bg-amber-600 hover:bg-amber-500 ring-2 ring-amber-400/50'
                                            : 'bg-emerald-600 hover:bg-emerald-500'
                                        }`}
                                      >
                                        <Send className="w-3.5 h-3.5" />
                                        {confirmingActionKey === `dispatch:${w.id}`
                                          ? 'Confirmar Envio?'
                                          : 'Enviar PIX'}
                                      </button>
                                    )}
                                  {(w.status === 'pending' || w.status === 'approved') &&
                                    onRejectWithdrawal && (
                                      <button
                                        type="button"
                                        disabled={wBusy}
                                        onClick={() =>
                                          requestConfirmedAction(`reject:${w.id}`, () =>
                                            onRejectWithdrawal(w.id, 'Recusado no perfil do parceiro'),
                                          )
                                        }
                                        className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50 ${
                                          confirmingActionKey === `reject:${w.id}`
                                            ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                                            : 'border-rose-500/40 text-rose-300 hover:bg-rose-950/40'
                                        }`}
                                      >
                                        <XCircle className="w-3.5 h-3.5" />
                                        {confirmingActionKey === `reject:${w.id}`
                                          ? 'Confirmar Estorno?'
                                          : 'Estornar'}
                                      </button>
                                    )}
                                  {w.status === 'processing' && onSyncWithdrawalPayout && (
                                    <button
                                      type="button"
                                      disabled={wBusy}
                                      onClick={() => void onSyncWithdrawalPayout(w.id)}
                                      className="w-full inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 cursor-pointer disabled:opacity-50"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5" />
                                      Consultar MP
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden md:block rounded-xl border border-white/10 bg-[#121726]/70 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="px-4 py-3">Valor</th>
                              <th className="px-4 py-3">Chave PIX &amp; Titular</th>
                              <th className="px-4 py-3">Payout MP</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Solicitado em</th>
                              <th className="px-4 py-3 text-right">Ações</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {detail.withdrawals.map((w) => {
                              const wBusy = mutatingWithdrawalId === w.id;
                              return (
                                <tr key={w.id} className="hover:bg-white/[0.02]">
                                  <td className="px-4 py-3 font-bold text-white tabular-nums">
                                    {formatCentsBrl(w.amountCents)}
                                  </td>
                                  <td className="px-4 py-3">
                                    <div>
                                      <span className="uppercase text-[10px] text-amber-300 font-bold mr-1.5">
                                        {getPartnerPixKeyTypeLabelPtBr(w.pixKeyType)}
                                      </span>
                                      <span className="font-mono text-slate-200">
                                        {w.pixKeyMasked || w.pixKey}
                                      </span>
                                    </div>
                                    {(w.holderName || w.holderDocumentMasked) && (
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        {w.holderName || '—'}
                                        {w.holderDocumentMasked ? ` · ${w.holderDocumentMasked}` : ''}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-mono text-[11px] text-slate-300">
                                    {w.payoutId ? (
                                      <div>
                                        <div>{w.payoutId}</div>
                                        {w.mpStatus && (
                                          <div className="text-[10px] text-slate-400">
                                            {w.mpStatus}
                                            {w.mpStatusDetail ? ` (${w.mpStatusDetail})` : ''}
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-500">—</span>
                                    )}
                                    {w.payoutError && (
                                      <div className="text-[10px] font-sans text-rose-300 mt-0.5">
                                        {w.payoutError}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    <span className="inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase bg-white/10 text-slate-200">
                                      {getPartnerWithdrawalStatusLabelPtBr(w.status)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-slate-400">
                                    {formatDateTime(w.createdAt)}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="inline-flex items-center gap-1.5">
                                      {(w.status === 'pending' || w.status === 'approved') &&
                                        onDispatchWithdrawalPayout && (
                                          <button
                                            type="button"
                                            disabled={wBusy}
                                            onClick={() =>
                                              requestConfirmedAction(`dispatch:${w.id}`, () =>
                                                onDispatchWithdrawalPayout(w.id),
                                              )
                                            }
                                            className={`inline-flex items-center gap-1 min-h-[44px] lg:min-h-[36px] rounded px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer disabled:opacity-50 ${
                                              confirmingActionKey === `dispatch:${w.id}`
                                                ? 'bg-amber-600 hover:bg-amber-500'
                                                : 'bg-emerald-600 hover:bg-emerald-500'
                                            }`}
                                          >
                                            <Send className="w-3 h-3" />
                                            {confirmingActionKey === `dispatch:${w.id}`
                                              ? 'Confirmar Envio?'
                                              : 'Enviar PIX'}
                                          </button>
                                        )}
                                      {(w.status === 'pending' || w.status === 'approved') &&
                                        onRejectWithdrawal && (
                                          <button
                                            type="button"
                                            disabled={wBusy}
                                            onClick={() =>
                                              requestConfirmedAction(`reject:${w.id}`, () =>
                                                onRejectWithdrawal(w.id, 'Recusado no perfil do parceiro'),
                                              )
                                            }
                                            className={`inline-flex items-center gap-1 min-h-[44px] lg:min-h-[36px] rounded border px-2.5 py-1 text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                                              confirmingActionKey === `reject:${w.id}`
                                                ? 'border-[#FF1E56] bg-[#FF1E56] text-white font-bold'
                                                : 'border-rose-500/40 text-rose-300 hover:bg-rose-950/40'
                                            }`}
                                          >
                                            <XCircle className="w-3 h-3" />
                                            {confirmingActionKey === `reject:${w.id}`
                                              ? 'Confirmar?'
                                              : 'Estornar'}
                                          </button>
                                        )}
                                      {w.status === 'processing' && onSyncWithdrawalPayout && (
                                        <button
                                          type="button"
                                          disabled={wBusy}
                                          onClick={() => void onSyncWithdrawalPayout(w.id)}
                                          className="inline-flex items-center gap-1 min-h-[44px] lg:min-h-[36px] rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 cursor-pointer disabled:opacity-50"
                                        >
                                          <RefreshCw className="w-3 h-3" />
                                          Consultar MP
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
              )}

              {activeTab === 'ledger' && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121726] px-4 py-2.5 text-xs">
                    <span className="text-slate-300 font-semibold">
                      Livro-razão financeiro ({detail.ledger.length} lançamento(s))
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 font-semibold ${
                        detail.ledgerIntegrity.valid ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                      {detail.ledgerIntegrity.valid
                        ? 'Livro-razão conciliado com o saldo'
                        : 'Divergência no livro-razão'}
                    </span>
                  </div>

                  {detail.ledger.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#121726]/70 p-8 text-center text-sm text-slate-400">
                      Nenhuma movimentação financeira registrada.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden space-y-2.5">
                        {detail.ledger.map((item) => {
                          const isPendingOnly = item.deltaCents === 0 && item.pendingDeltaCents !== 0;
                          return (
                            <div
                              key={item.id}
                              className="rounded-xl border border-white/10 bg-[#121726] p-3.5 space-y-2 text-xs"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="inline-flex items-center gap-1 font-semibold text-slate-200">
                                  {item.entryType === 'wallet_created' ? (
                                    <Wallet className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  ) : item.deltaCents > 0 ? (
                                    <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                  ) : item.deltaCents < 0 ? (
                                    <ArrowUpRight className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                  ) : (
                                    <Clock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                                  )}
                                  {getPartnerLedgerEntryLabelPtBr(item.entryType)}
                                </span>
                                <span className="font-bold tabular-nums shrink-0">
                                  {isPendingOnly ? (
                                    <span className={item.pendingDeltaCents > 0 ? 'text-amber-300' : 'text-slate-400'}>
                                      Pend {item.pendingDeltaCents > 0 ? '+' : ''}
                                      {formatCentsBrl(item.pendingDeltaCents)}
                                    </span>
                                  ) : (
                                    <span
                                      className={
                                        item.deltaCents > 0
                                          ? 'text-emerald-400'
                                          : item.deltaCents < 0
                                            ? 'text-rose-400'
                                            : 'text-slate-400'
                                      }
                                    >
                                      {item.deltaCents > 0 ? '+' : ''}
                                      {formatCentsBrl(item.deltaCents)}
                                    </span>
                                  )}
                                </span>
                              </div>
                              <p className="text-slate-300">{item.description}</p>
                              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px]">
                                <span className="text-slate-400 font-mono">
                                  Saldo: <strong className="text-white">{formatCentsBrl(item.balanceAfterCents)}</strong>
                                  {(item.pendingAfterCents > 0 || item.pendingDeltaCents !== 0) && (
                                    <span className="text-amber-300/90 ml-1.5">
                                      (Pend: {formatCentsBrl(item.pendingAfterCents)})
                                    </span>
                                  )}
                                </span>
                                <span className="text-slate-500 font-mono">
                                  {formatDateTime(item.createdAt)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden md:block rounded-xl border border-white/10 bg-[#121726]/70 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="px-4 py-3">Tipo</th>
                              <th className="px-4 py-3">Descrição</th>
                              <th className="px-4 py-3">Variação</th>
                              <th className="px-4 py-3">Saldo Após</th>
                              <th className="px-4 py-3">Data</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {detail.ledger.map((item) => {
                              const isPendingOnly = item.deltaCents === 0 && item.pendingDeltaCents !== 0;
                              return (
                                <tr key={item.id} className="hover:bg-white/[0.02]">
                                  <td className="px-4 py-3 font-semibold text-slate-200 whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1">
                                      {item.entryType === 'wallet_created' ? (
                                        <Wallet className="w-3.5 h-3.5 text-slate-400" />
                                      ) : item.deltaCents > 0 ? (
                                        <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-400" />
                                      ) : item.deltaCents < 0 ? (
                                        <ArrowUpRight className="w-3.5 h-3.5 text-rose-400" />
                                      ) : (
                                        <Clock className="w-3.5 h-3.5 text-amber-300" />
                                      )}
                                      {getPartnerLedgerEntryLabelPtBr(item.entryType)}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-slate-300">{item.description}</td>
                                  <td className="px-4 py-3 font-bold tabular-nums">
                                    {isPendingOnly ? (
                                      <span
                                        className={
                                          item.pendingDeltaCents > 0 ? 'text-amber-300' : 'text-slate-400'
                                        }
                                      >
                                        Pendente {item.pendingDeltaCents > 0 ? '+' : ''}
                                        {formatCentsBrl(item.pendingDeltaCents)}
                                      </span>
                                    ) : (
                                      <div className="space-y-0.5">
                                        <div
                                          className={
                                            item.deltaCents > 0
                                              ? 'text-emerald-400'
                                              : item.deltaCents < 0
                                                ? 'text-rose-400'
                                                : 'text-slate-400'
                                          }
                                        >
                                          {item.deltaCents > 0 ? '+' : ''}
                                          {formatCentsBrl(item.deltaCents)}
                                        </div>
                                        {item.pendingDeltaCents !== 0 && (
                                          <div className="text-[10px] font-medium text-slate-400">
                                            Pendente {item.pendingDeltaCents > 0 ? '+' : ''}
                                            {formatCentsBrl(item.pendingDeltaCents)}
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-white font-semibold tabular-nums">
                                    <div>{formatCentsBrl(item.balanceAfterCents)}</div>
                                    {(item.pendingAfterCents > 0 || item.pendingDeltaCents !== 0) && (
                                      <div className="text-[10px] font-normal text-amber-300/90">
                                        Pend: {formatCentsBrl(item.pendingAfterCents)}
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
                                    {formatDateTime(item.createdAt)}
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
              )}

              {activeTab === 'audit' && (
                <div>
                  {detail.auditLogs.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#121726]/70 p-8 text-center text-sm text-slate-400">
                      Nenhum registro de auditoria administrativa encontrado.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden space-y-2.5">
                        {detail.auditLogs.map((log) => (
                          <div
                            key={log.id}
                            className="rounded-xl border border-white/10 bg-[#121726] p-3.5 space-y-1.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-bold text-emerald-300">
                                {getPartnerAuditActionLabelPtBr(log.action)}
                              </span>
                              <span className="text-[11px] font-mono text-slate-500 shrink-0">
                                {formatDateTime(log.createdAt)}
                              </span>
                            </div>
                            <p className="text-slate-200">{log.detail}</p>
                            <div className="text-[11px] font-mono text-slate-400 break-all">
                              ADM: {log.adminEmail}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="hidden md:block rounded-xl border border-white/10 bg-[#121726]/70 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="px-4 py-3">Ação</th>
                              <th className="px-4 py-3">Detalhes</th>
                              <th className="px-4 py-3">Administrador</th>
                              <th className="px-4 py-3">Data</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {detail.auditLogs.map((log) => (
                              <tr key={log.id} className="hover:bg-white/[0.02]">
                                <td className="px-4 py-3 font-bold text-emerald-300 whitespace-nowrap">
                                  {getPartnerAuditActionLabelPtBr(log.action)}
                                </td>
                                <td className="px-4 py-3 text-slate-200">{log.detail}</td>
                                <td className="px-4 py-3 text-slate-400">{log.adminEmail}</td>
                                <td className="px-4 py-3 text-slate-400 whitespace-nowrap">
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
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        {partner && (
          <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 sm:px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:py-3.5 border-t border-white/10 bg-[#121726]/95">
            <span className="text-[11px] sm:text-xs text-slate-400 leading-snug">
              {partner.status === 'active'
                ? 'Ao remover a condição de parceiro, o acesso ao painel é revogado imediatamente e a carteira/histórico são preservados.'
                : 'Este parceiro está inativo. Você pode reativar o acesso preservando o código e o saldo existente.'}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {partner.status === 'active' ? (
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() =>
                    requestConfirmedAction('deactivate-partner', () =>
                      onDeactivate(partner.userId),
                    )
                  }
                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[36px] rounded-lg border px-3.5 py-2 text-xs font-bold disabled:opacity-50 active:scale-[0.98] touch-manipulation cursor-pointer ${
                    confirmingActionKey === 'deactivate-partner'
                      ? 'border-[#FF1E56] bg-[#FF1E56] text-white'
                      : 'border-rose-500/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-200'
                  }`}
                >
                  {mutating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserMinus className="w-3.5 h-3.5" />}
                  {confirmingActionKey === 'deactivate-partner'
                    ? 'Toque novamente para remover'
                    : 'Remover Condição de Parceiro'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={mutating}
                  onClick={() => onActivate(partner.userId)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[36px] rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 disabled:opacity-50 active:scale-[0.98] touch-manipulation cursor-pointer"
                >
                  {mutating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
                  Reativar Parceiro
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
