import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  Edit3,
  History,
  KeyRound,
  Link2,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { UserAccountPublic } from '../types/account';
import type {
  PartnerPixKeyType,
  PartnerSelfOverviewPayload,
  PartnerWithdrawalConfirmationPreview,
} from '../types/partner';
import {
  fetchPartnerSelfOverview,
  previewPartnerWithdrawal,
  requestPartnerWithdrawal,
  savePartnerPixKey,
} from '../utils/partnerApi';
import {
  computeWithdrawalDailyQuota,
  formatCentsBrl,
  formatCommissionRatePercent,
  getPartnerCommissionStatusLabelPtBr,
  getPartnerLedgerEntryLabelPtBr,
  getPartnerPixKeyTypeLabelPtBr,
  getPartnerWithdrawalStatusLabelPtBr,
  parseBrlCurrencyInputToCents,
  validatePartnerPixRegistration,
} from '../utils/partnerHelpers';

import { toast } from 'sonner';
import { copyTextToClipboard } from '../utils/clipboard';
import { StudioPageHeader } from './ui/PageShell';

interface PartnerDashboardViewProps {
  authToken: string;
  account: UserAccountPublic;
  onPartnerAccessRevoked?: () => void;
  onOpenTutorial?: () => void;
}

type PartnerSectionTab = 'referrals' | 'commissions' | 'withdrawals' | 'ledger';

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

export const PartnerDashboardView: React.FC<PartnerDashboardViewProps> = ({
  authToken,
  account,
  onPartnerAccessRevoked,
  onOpenTutorial,
}) => {
  const [data, setData] = useState<PartnerSelfOverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revoked, setRevoked] = useState(false);
  const [activeTab, setActiveTab] = useState<PartnerSectionTab>('referrals');
  const [copiedKey, setCopiedKey] = useState<'link' | 'code' | 'message' | null>(null);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);

  // PIX key registration state
  const [editingPix, setEditingPix] = useState(false);
  const [pixKeyType, setPixKeyType] = useState<PartnerPixKeyType>('cpf');
  const [pixKeyInput, setPixKeyInput] = useState('');
  const [pixHolderName, setPixHolderName] = useState('');
  const [pixHolderDoc, setPixHolderDoc] = useState('');
  const [savingPix, setSavingPix] = useState(false);
  const [pixFeedback, setPixFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // PIX withdrawal request + confirmation state
  const [withdrawAmountInput, setWithdrawAmountInput] = useState('');
  const [preparingWithdrawal, setPreparingWithdrawal] = useState(false);
  const [submittingWithdrawal, setSubmittingWithdrawal] = useState(false);
  const [withdrawalConfirmPreview, setWithdrawalConfirmPreview] =
    useState<PartnerWithdrawalConfirmationPreview | null>(null);
  const [withdrawalFeedback, setWithdrawalFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const overview = await fetchPartnerSelfOverview(authToken);
      setData(overview);
      setRevoked(false);
      if (!overview.pixConfig.configured) {
        setEditingPix(true);
      }
      if (overview.pixConfig.pixKeyType) {
        setPixKeyType(overview.pixConfig.pixKeyType);
      }
      if (overview.pixConfig.holderName && !pixHolderName) {
        setPixHolderName(overview.pixConfig.holderName);
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'PARTNER_FORBIDDEN') {
        setRevoked(true);
        setData(null);
        onPartnerAccessRevoked?.();
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o Painel de Parceiro.',
        );
      }
    } finally {
      setLoading(false);
    }
  }, [authToken, onPartnerAccessRevoked]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!withdrawalConfirmPreview) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingWithdrawal) {
        setWithdrawalConfirmPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [withdrawalConfirmPreview, submittingWithdrawal]);

  const handleSavePixKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setPixFeedback(null);
    const check = validatePartnerPixRegistration({
      pixKeyType,
      pixKey: pixKeyInput,
      holderName: pixHolderName,
      holderDocument: pixHolderDoc,
    });
    if (!check.ok) {
      setPixFeedback({ type: 'err', text: check.error });
      return;
    }

    setSavingPix(true);
    try {
      await savePartnerPixKey(authToken, {
        pixKeyType,
        pixKey: pixKeyInput,
        holderName: pixHolderName,
        holderDocument: pixHolderDoc,
      });
      setPixKeyInput('');
      setPixHolderDoc('');
      setEditingPix(false);
      setPixFeedback({
        type: 'ok',
        text: 'Chave PIX cadastrada e mascarada com segurança para seus saques de comissão.',
      });
      await loadOverview();
    } catch (err) {
      setPixFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível salvar sua chave PIX.',
      });
    } finally {
      setSavingPix(false);
    }
  };

  const handleRequestWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    setWithdrawalFeedback(null);
    const parsedAmount = parseBrlCurrencyInputToCents(withdrawAmountInput);
    if (!parsedAmount.ok || parsedAmount.cents < 100) {
      setWithdrawalFeedback({
        type: 'err',
        text: parsedAmount.ok
          ? 'O valor mínimo para saque via PIX é de R$ 1,00.'
          : parsedAmount.error,
      });
      return;
    }

    setPreparingWithdrawal(true);
    try {
      const preview = await previewPartnerWithdrawal(authToken, {
        amountCents: parsedAmount.cents,
      });
      setWithdrawalConfirmPreview(preview);
    } catch (err) {
      setWithdrawalFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível validar o saque PIX.',
      });
    } finally {
      setPreparingWithdrawal(false);
    }
  };

  const handleConfirmWithdrawal = async () => {
    if (!withdrawalConfirmPreview || submittingWithdrawal) return;
    setWithdrawalFeedback(null);
    setSubmittingWithdrawal(true);
    try {
      const res = await requestPartnerWithdrawal(authToken, {
        amountCents: withdrawalConfirmPreview.amountCents,
        confirmed: true,
        idempotencyKey: withdrawalConfirmPreview.idempotencyKey,
      });
      setWithdrawalConfirmPreview(null);
      if (res.refundedOnProviderRejection || res.withdrawal.status === 'rejected') {
        setWithdrawalFeedback({
          type: 'err',
          text: `Transferência recusada pelo Mercado Pago (${res.withdrawal.payoutError || 'chave PIX inválida'}). O valor de ${formatCentsBrl(res.withdrawal.amountCents)} foi devolvido integralmente ao seu saldo disponível e sua cota diária foi liberada.`,
        });
      } else {
        setWithdrawAmountInput('');
        setWithdrawalFeedback({
          type: 'ok',
          text:
            res.withdrawal.status === 'paid'
              ? `Saque PIX de ${formatCentsBrl(res.withdrawal.amountCents)} pago via Mercado Pago!`
              : `Saque PIX de ${formatCentsBrl(res.withdrawal.amountCents)} confirmado e reservado com segurança!`,
        });
      }
      await loadOverview();
    } catch (err) {
      setWithdrawalConfirmPreview(null);
      setWithdrawalFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Não foi possível concluir o saque PIX.',
      });
      await loadOverview();
    } finally {
      setSubmittingWithdrawal(false);
    }
  };

  const handleCopy = async (value: string, key: 'link' | 'code' | 'message') => {
    const copied = await copyTextToClipboard(value);
    if (copied) {
      setCopiedKey(key);
      toast.success(
        key === 'code'
          ? 'Código de parceiro copiado.'
          : key === 'message'
            ? 'Mensagem de convite copiada.'
            : 'Link exclusivo copiado.',
      );
      window.setTimeout(() => setCopiedKey(null), 2000);
    } else {
      toast.error('Não foi possível copiar automaticamente. Selecione e copie o texto.');
    }
  };

  const buildShareText = (url: string) =>
    `Transforme suas lives no TikTok com jogos interativos da Level Up Live! Cadastre-se pelo meu link exclusivo: ${url}`;

  const handleShareLink = async (url: string) => {
    const text = buildShareText(url);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Level Up Live — Convite de Parceiro',
          text,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    setShareMenuOpen((prev) => !prev);
  };

  if (revoked) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="rounded-2xl border border-rose-500/30 bg-[#121726] p-8 text-center space-y-3">
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-extrabold text-white">
            Acesso de Parceiro Indisponível
          </h2>
          <p className="text-sm text-slate-400 max-w-md mx-auto">
            Sua conta não possui condição ativa de parceiro no momento. Caso acredite ser um engano, entre em contato com o administrador da plataforma.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="space-y-5 sm:space-y-6"
      data-testid="partner-dashboard-view"
    >
      <StudioPageHeader
        eyebrow="Programa de Parceiros"
        title="Painel de Parceiro"
        description={`Acompanhe seu link exclusivo, indicados, comissões de ${data ? formatCommissionRatePercent(data.partner.commissionRateBps) : '10%'} e carteira financeira.`}
        onOpenTutorial={onOpenTutorial}
        tutorialLabel="Ajuda"
        actions={
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 min-h-[44px] sm:min-h-[38px] rounded-xl border border-white/15 bg-[#121726] hover:bg-[#1A2136] px-4 py-2 text-xs font-bold text-slate-200 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar Dados</span>
          </button>
        }
      />

      {error && (
        <div className="rounded-xl border border-[#FF1E56]/40 bg-[#FF1E56]/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="rounded-2xl border border-white/10 bg-[#121726] py-16 flex flex-col items-center justify-center gap-3 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-[#00D8FF]" />
          <span className="text-sm">Carregando sua carteira de parceiro...</span>
        </div>
      ) : data ? (
        <>
          {/* Exclusive Referral Link Banner */}
          <section className="rounded-2xl border border-[#00D8FF]/25 bg-[#121726] p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
                <Link2 className="w-3.5 h-3.5 shrink-0" />
                Seu Link Exclusivo de Parceiro · {formatCommissionRatePercent(data.partner.commissionRateBps)} de Comissão
              </div>
              <div
                className="font-mono text-sm sm:text-base font-bold text-white break-all"
                data-testid="partner-referral-url"
              >
                {data.partner.referralUrl}
              </div>
              <div className="text-xs text-slate-400">
                Conta: <span className="text-slate-200 font-semibold">{account.displayName}</span>
                {' · '}
                Código:{' '}
                <span
                  className="font-mono font-bold text-amber-300"
                  data-testid="partner-referral-code"
                >
                  {data.partner.referralCode}
                </span>
                {' · '}
                Parceiro ativo desde {formatDateTime(data.partner.activatedAt)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy(data.partner.referralCode, 'code')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-bold text-slate-200 cursor-pointer"
              >
                {copiedKey === 'code' ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedKey === 'code' ? 'Código Copiado' : 'Copiar Código'}
              </button>
              <button
                type="button"
                data-testid="partner-copy-link-btn"
                onClick={() => void handleCopy(data.partner.referralUrl, 'link')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-xl bg-emerald-500 hover:bg-emerald-400 px-4 py-2 text-xs font-extrabold text-slate-950 transition cursor-pointer"
              >
                {copiedKey === 'link' ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                {copiedKey === 'link' ? 'Link Copiado!' : 'Copiar Link'}
              </button>
              <button
                type="button"
                data-testid="partner-share-link-btn"
                onClick={() => void handleShareLink(data.partner.referralUrl)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2 text-xs font-extrabold text-emerald-200 transition cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                Compartilhar
              </button>
            </div>
          </section>

          {shareMenuOpen && (
            <section
              data-testid="partner-share-panel"
              className="rounded-2xl border border-emerald-500/25 bg-[#121726] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="text-xs text-slate-300">
                <span className="font-bold text-white">Compartilhe seu link exclusivo:</span> escolha o canal ou copie a mensagem pronta de convite.
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(buildShareText(data.partner.referralUrl))}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-200"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <a
                  href={`https://t.me/share/url?url=${encodeURIComponent(data.partner.referralUrl)}&text=${encodeURIComponent('Faça lives interativas no TikTok com a Level Up Live!')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-sky-500/35 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-2 text-xs font-bold text-sky-200"
                >
                  <Send className="w-3.5 h-3.5" />
                  Telegram
                </a>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(buildShareText(data.partner.referralUrl), 'message')
                  }
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-bold text-slate-200 cursor-pointer"
                >
                  {copiedKey === 'message' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedKey === 'message' ? 'Mensagem Copiada!' : 'Copiar Mensagem'}
                </button>
              </div>
            </section>
          )}

          {/* Financial Wallet KPIs */}
          <section className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
            <div className="col-span-2 lg:col-span-1 rounded-2xl border border-emerald-500/25 bg-[#121726] p-4 sm:p-5">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span>Saldo Disponível</span>
                <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              <div
                className={`mt-2 text-2xl font-extrabold tabular-nums truncate ${
                  data.partner.wallet.availableCents < 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
                data-testid="partner-available-balance"
              >
                {formatCentsBrl(data.partner.wallet.availableCents)}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Liberado exclusivamente de comissões
              </p>
            </div>

            <div className="rounded-2xl border border-amber-500/20 bg-[#121726] p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Saldo Pendente</span>
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
              </div>
              <div
                className="mt-2 text-lg sm:text-2xl font-extrabold text-amber-300 tabular-nums truncate"
                data-testid="partner-pending-balance"
              >
                {formatCentsBrl(data.partner.wallet.pendingCents)}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {data.partner.pendingCommissionsCount} pagamento(s) aguardando PIX
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#121726] p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Em Análise / Saque</span>
                <Banknote className="w-4 h-4 text-sky-400 shrink-0" />
              </div>
              <div className="mt-2 text-lg sm:text-2xl font-extrabold text-sky-300 tabular-nums truncate">
                {formatCentsBrl(data.partner.wallet.reservedCents)}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Mínimo R$ 1,00 · 1 saque PIX/dia
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#121726] p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Total em Comissões</span>
                <Coins className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              <div
                className="mt-2 text-lg sm:text-2xl font-extrabold text-white tabular-nums truncate"
                data-testid="partner-total-earned"
              >
                {formatCentsBrl(data.partner.wallet.totalEarnedCents)}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {data.partner.commissionsCount} comissão(ões) creditada(s)
              </p>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#121726] p-4 sm:p-5 min-w-0">
              <div className="flex items-center justify-between gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span className="truncate">Total Sacado</span>
                <ArrowUpRight className="w-4 h-4 text-rose-400 shrink-0" />
              </div>
              <div
                className="mt-2 text-lg sm:text-2xl font-extrabold text-slate-200 tabular-nums truncate"
                data-testid="partner-total-withdrawn"
              >
                {formatCentsBrl(data.partner.wallet.totalWithdrawnCents)}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                {data.partner.referralsCount} indicado(s) cadastrado(s)
              </p>
            </div>
          </section>

          {/* Sub-Tabs */}
          <section className="rounded-2xl border border-white/10 bg-[#121726] p-4 sm:p-6 space-y-4">
            <div className="relative border-b border-white/10 pb-3">
              <div
                role="tablist"
                aria-label="Seções do painel de parceiro"
                className="flex flex-nowrap overflow-x-auto no-scrollbar sm:flex-wrap gap-2 pr-8 sm:pr-0"
              >
                {(
                  [
                    { id: 'referrals', label: `Indicados (${data.referrals.length})`, icon: Users },
                    { id: 'commissions', label: `Comissões (${data.commissions.length})`, icon: Coins },
                    { id: 'withdrawals', label: `Saques PIX (${data.withdrawals.length})`, icon: Banknote },
                    { id: 'ledger', label: `Movimentações (${data.ledger.length})`, icon: History },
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
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 min-h-[44px] lg:min-h-[36px] rounded-xl px-3.5 py-2 text-xs font-bold transition active:scale-[0.98] touch-manipulation cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-[#090C15] border border-white/10 text-slate-300 hover:bg-white/10'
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
                className="sm:hidden pointer-events-none absolute right-0 top-0 bottom-3 w-8 bg-gradient-to-l from-[#121726] to-transparent"
              />
            </div>

            {activeTab === 'referrals' && (
              <div>
                {data.referrals.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-8 text-center text-sm text-slate-400">
                    Compartilhe seu link exclusivo acima. Assim que novos usuários se cadastrarem por ele, eles aparecerão aqui.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden space-y-2.5">
                      {data.referrals.map((ref) => (
                        <div
                          key={ref.id}
                          className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3.5 space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-white">
                              {ref.referredDisplayName || 'Usuário'}
                            </span>
                            <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-slate-300 shrink-0">
                              {ref.signupMethod === 'tiktok_oauth' ? 'TikTok' : 'E-mail'}
                            </span>
                          </div>
                          <div className="font-mono text-slate-400 break-all">
                            {ref.referredEmailMasked || '—'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-500">
                            Indicado em {formatDateTime(ref.createdAt)}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="py-2.5 pr-3">Usuário Indicado</th>
                            <th className="py-2.5 px-3">E-mail</th>
                            <th className="py-2.5 px-3">Cadastro via</th>
                            <th className="py-2.5 pl-3 text-right">Data da Indicação</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {data.referrals.map((ref) => (
                            <tr key={ref.id} className="hover:bg-white/[0.02]">
                              <td className="py-3 pr-3 font-semibold text-white">
                                {ref.referredDisplayName || 'Usuário'}
                              </td>
                              <td className="py-3 px-3 text-slate-400 font-mono">
                                {ref.referredEmailMasked || '—'}
                              </td>
                              <td className="py-3 px-3 text-slate-300">
                                {ref.signupMethod === 'tiktok_oauth' ? 'TikTok' : 'E-mail'}
                              </td>
                              <td className="py-3 pl-3 text-right text-slate-400 font-mono">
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
            )}

            {activeTab === 'commissions' && (
              <div>
                {data.commissions.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-8 text-center text-sm text-slate-400">
                    Nenhuma comissão recebida ainda. Cada compra elegível aprovada de um indicado gera{' '}
                    {formatCommissionRatePercent(data.partner.commissionRateBps)} automaticamente na sua carteira.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden space-y-2.5">
                      {data.commissions.map((c) => {
                        const statusColor =
                          c.status === 'credited'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : c.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              : c.status === 'reversed'
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                : 'bg-slate-700/60 text-slate-300 border-white/10';
                        const amountClass =
                          c.status === 'credited'
                            ? 'text-emerald-400'
                            : c.status === 'pending'
                              ? 'text-amber-300'
                              : c.status === 'reversed'
                                ? 'text-rose-400'
                                : 'text-slate-500 line-through';
                        const amountText =
                          c.status === 'reversed'
                            ? `-${formatCentsBrl(c.commissionAmountCents)}`
                            : c.status === 'credited' || c.status === 'pending'
                              ? `+${formatCentsBrl(c.commissionAmountCents)}`
                              : formatCentsBrl(c.commissionAmountCents);
                        return (
                          <div
                            key={c.id}
                            className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3.5 space-y-2.5 text-xs"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-bold text-white">{c.packageName}</div>
                                <div className="text-slate-400 mt-0.5">
                                  Indicado: <span className="text-slate-200">{c.referredDisplayName || 'Indicado'}</span>
                                </div>
                              </div>
                              <span
                                className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase border shrink-0 ${statusColor}`}
                              >
                                {getPartnerCommissionStatusLabelPtBr(c.status)}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
                              <div>
                                <div className="text-[10px] uppercase text-slate-500">Compra</div>
                                <div className="font-mono text-slate-300 tabular-nums">
                                  {formatCentsBrl(c.orderAmountCents)}
                                </div>
                              </div>
                              <div>
                                <div className="text-[10px] uppercase text-slate-500">Taxa</div>
                                <div className="font-mono text-slate-300 tabular-nums">
                                  {formatCommissionRatePercent(c.commissionRateBps)}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[10px] uppercase text-slate-500">Comissão</div>
                                <div className={`font-bold tabular-nums ${amountClass}`}>
                                  {amountText}
                                </div>
                              </div>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500">
                              {formatDateTime(c.createdAt)}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="py-2.5 pr-3">Pacote</th>
                            <th className="py-2.5 px-3">Indicado</th>
                            <th className="py-2.5 px-3">Valor da Compra</th>
                            <th className="py-2.5 px-3">Taxa</th>
                            <th className="py-2.5 px-3">Comissão</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 pl-3 text-right">Data</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {data.commissions.map((c) => {
                            const statusColor =
                              c.status === 'credited'
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : c.status === 'pending'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : c.status === 'reversed'
                                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                    : 'bg-slate-700/60 text-slate-300 border-white/10';
                            const amountClass =
                              c.status === 'credited'
                                ? 'text-emerald-400'
                                : c.status === 'pending'
                                  ? 'text-amber-300'
                                  : c.status === 'reversed'
                                    ? 'text-rose-400'
                                    : 'text-slate-500 line-through';
                            const amountText =
                              c.status === 'reversed'
                                ? `-${formatCentsBrl(c.commissionAmountCents)}`
                                : c.status === 'credited' || c.status === 'pending'
                                  ? `+${formatCentsBrl(c.commissionAmountCents)}`
                                  : formatCentsBrl(c.commissionAmountCents);
                            return (
                              <tr key={c.id} className="hover:bg-white/[0.02]">
                                <td className="py-3 pr-3 font-semibold text-white">{c.packageName}</td>
                                <td className="py-3 px-3 text-slate-300">
                                  {c.referredDisplayName || 'Indicado'}
                                </td>
                                <td className="py-3 px-3 text-slate-300 tabular-nums">
                                  {formatCentsBrl(c.orderAmountCents)}
                                </td>
                                <td className="py-3 px-3 text-slate-300 font-mono tabular-nums">
                                  {formatCommissionRatePercent(c.commissionRateBps)}
                                </td>
                                <td className={`py-3 px-3 font-bold tabular-nums ${amountClass}`}>
                                  {amountText}
                                </td>
                                <td className="py-3 px-3">
                                  <span
                                    className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase border ${statusColor}`}
                                  >
                                    {getPartnerCommissionStatusLabelPtBr(c.status)}
                                  </span>
                                </td>
                                <td className="py-3 pl-3 text-right text-slate-400 font-mono">
                                  {formatDateTime(c.createdAt)}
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

            {activeTab === 'withdrawals' && (
              <div className="space-y-5" data-testid="partner-withdrawals-panel">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* PIX Key Registration Card */}
                  <div
                    className="rounded-xl border border-white/10 bg-[#090C15]/70 p-4 sm:p-5 space-y-4"
                    data-testid="partner-pix-card"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-sm font-bold text-white">
                          <KeyRound className="w-4 h-4 text-emerald-400" />
                          <span>Cadastro de Chave PIX</span>
                        </div>
                        <p className="text-xs text-slate-400">
                          Utilizada exclusivamente para o recebimento das suas comissões via PIX.
                        </p>
                      </div>
                      {data.pixConfig.configured && !editingPix && (
                        <button
                          type="button"
                          data-testid="partner-edit-pix-btn"
                          onClick={() => {
                            setEditingPix(true);
                            setPixKeyType(data.pixConfig.pixKeyType || 'cpf');
                            setPixHolderName(data.pixConfig.holderName || '');
                            setPixKeyInput('');
                            setPixHolderDoc('');
                            setPixFeedback(null);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer shrink-0"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Alterar Chave
                        </button>
                      )}
                    </div>

                    {pixFeedback && (
                      <div
                        data-testid="partner-pix-feedback"
                        className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                          pixFeedback.type === 'ok'
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                            : 'border-rose-500/35 bg-rose-950/50 text-rose-200'
                        }`}
                      >
                        {pixFeedback.type === 'ok' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : (
                          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        )}
                        <span>{pixFeedback.text}</span>
                      </div>
                    )}

                    {data.pixConfig.configured && !editingPix ? (
                      <div
                        className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4 space-y-3"
                        data-testid="partner-pix-masked-summary"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            Chave PIX Ativa (Mascarada)
                          </span>
                          <span className="rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-200">
                            {getPartnerPixKeyTypeLabelPtBr(data.pixConfig.pixKeyType)}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div>
                            <div className="text-[11px] text-slate-400">Chave PIX</div>
                            <div
                              className="font-mono font-bold text-white mt-0.5 break-all"
                              data-testid="partner-pix-masked-key"
                            >
                              {data.pixConfig.pixKeyMasked}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Titular da Conta</div>
                            <div className="font-semibold text-white mt-0.5">
                              {data.pixConfig.holderName || '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">CPF / CNPJ do Titular</div>
                            <div
                              className="font-mono text-slate-200 mt-0.5"
                              data-testid="partner-pix-masked-doc"
                            >
                              {data.pixConfig.holderDocumentMasked || '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-400">Última atualização</div>
                            <div className="text-slate-300 mt-0.5">
                              {formatDateTime(data.pixConfig.updatedAt)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSavePixKey}
                        className="space-y-3"
                        data-testid="partner-pix-form"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="partner-pix-type"
                              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                            >
                              Tipo da chave
                            </label>
                            <select
                              id="partner-pix-type"
                              data-testid="partner-pix-type-select"
                              value={pixKeyType}
                              onChange={(e) => {
                                setPixKeyType(e.target.value as PartnerPixKeyType);
                                setPixFeedback(null);
                              }}
                              className="w-full min-h-[44px] h-11 px-3 rounded-lg border border-white/15 bg-[#121726] text-base sm:text-sm font-semibold text-white focus:outline-none focus:border-emerald-500"
                            >
                              <option value="cpf">CPF</option>
                              <option value="cnpj">CNPJ</option>
                              <option value="email">E-mail</option>
                              <option value="phone">Telefone</option>
                              <option value="random">Chave aleatória</option>
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor="partner-pix-key"
                              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                            >
                              Chave PIX
                            </label>
                            <input
                              id="partner-pix-key"
                              data-testid="partner-pix-key-input"
                              type={
                                pixKeyType === 'email'
                                  ? 'email'
                                  : pixKeyType === 'phone'
                                    ? 'tel'
                                    : 'text'
                              }
                              inputMode={
                                pixKeyType === 'cpf' || pixKeyType === 'cnpj'
                                  ? 'numeric'
                                  : pixKeyType === 'phone'
                                    ? 'tel'
                                    : pixKeyType === 'email'
                                      ? 'email'
                                      : 'text'
                              }
                              autoComplete={
                                pixKeyType === 'email'
                                  ? 'email'
                                  : pixKeyType === 'phone'
                                    ? 'tel'
                                    : 'off'
                              }
                              autoCapitalize="none"
                              autoCorrect="off"
                              spellCheck={false}
                              value={pixKeyInput}
                              onChange={(e) => setPixKeyInput(e.target.value)}
                              placeholder={
                                pixKeyType === 'cpf'
                                  ? '000.000.000-00'
                                  : pixKeyType === 'cnpj'
                                    ? '00.000.000/0000-00'
                                    : pixKeyType === 'email'
                                      ? 'financeiro@dominio.com'
                                      : pixKeyType === 'phone'
                                        ? '+55 (11) 99999-9999'
                                        : '00000000-0000-4000-8000-000000000000'
                              }
                              className="w-full min-h-[44px] h-11 px-3 rounded-lg border border-white/15 bg-[#121726] text-base sm:text-sm font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                              required
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="partner-pix-holder-name"
                              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                            >
                              Nome do titular
                            </label>
                            <input
                              id="partner-pix-holder-name"
                              data-testid="partner-pix-holder-name-input"
                              type="text"
                              autoComplete="name"
                              value={pixHolderName}
                              onChange={(e) => setPixHolderName(e.target.value)}
                              placeholder="Nome completo ou Razão Social"
                              className="w-full min-h-[44px] h-11 px-3 rounded-lg border border-white/15 bg-[#121726] text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                              required
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="partner-pix-holder-doc"
                              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                            >
                              CPF ou CNPJ do titular{' '}
                              {pixKeyType === 'email' ||
                              pixKeyType === 'phone' ||
                              pixKeyType === 'random' ? (
                                <span className="text-amber-300">*</span>
                              ) : (
                                <span className="text-slate-400">(opcional)</span>
                              )}
                            </label>
                            <input
                              id="partner-pix-holder-doc"
                              data-testid="partner-pix-holder-doc-input"
                              type="text"
                              inputMode="numeric"
                              value={pixHolderDoc}
                              onChange={(e) => setPixHolderDoc(e.target.value)}
                              placeholder={
                                pixKeyType === 'cpf' || pixKeyType === 'cnpj'
                                  ? 'Opcional (usa a chave informada)'
                                  : 'CPF (11 dígitos) ou CNPJ (14 dígitos)'
                              }
                              required={
                                pixKeyType === 'email' ||
                                pixKeyType === 'phone' ||
                                pixKeyType === 'random'
                              }
                              className="w-full min-h-[44px] h-11 px-3 rounded-lg border border-white/15 bg-[#121726] text-base sm:text-sm font-mono text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                          {data.pixConfig.configured && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingPix(false);
                                setPixFeedback(null);
                              }}
                              className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-300 cursor-pointer"
                            >
                              Cancelar
                            </button>
                          )}
                          <button
                            type="submit"
                            data-testid="partner-save-pix-btn"
                            disabled={savingPix}
                            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white disabled:opacity-50 cursor-pointer w-full sm:w-auto"
                          >
                            {savingPix ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            Salvar Chave PIX
                          </button>
                        </div>
                      </form>
                    )}
                  </div>

                  {/* Request PIX Withdrawal Card */}
                  {(() => {
                    const dailyQuota =
                      data.dailyQuota ??
                      computeWithdrawalDailyQuota({ withdrawals: data.withdrawals });
                    return (
                      <div
                        className="rounded-xl border border-white/10 bg-[#090C15]/70 p-4 sm:p-5 space-y-4"
                        data-testid="partner-withdrawal-request-card"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-sm font-bold text-white">
                              <Banknote className="w-4 h-4 text-emerald-400" />
                              <span>Solicitar Saque PIX</span>
                            </div>
                            <p className="text-xs text-slate-400">
                              Mínimo R$ 1,00 · sem limite máximo · 1 saque/dia (Brasília) · apenas PIX.
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Disponível
                            </div>
                            <div
                              className="text-base font-extrabold text-emerald-400 tabular-nums"
                              data-testid="partner-withdrawal-card-available"
                            >
                              {formatCentsBrl(data.partner.wallet.availableCents)}
                            </div>
                          </div>
                        </div>

                        <div
                          data-testid="partner-daily-quota-status"
                          className={`rounded-lg border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
                            dailyQuota.usedToday
                              ? 'border-amber-500/30 bg-amber-500/[0.07] text-amber-200'
                              : 'border-white/10 bg-[#121726] text-slate-300'
                          }`}
                        >
                          <span>
                            {dailyQuota.usedToday
                              ? `Cota diária (${dailyQuota.requestDayBrt} BRT): 1/1 utilizada hoje — novo saque liberado amanhã.`
                              : dailyQuota.releasedRejectedCountToday > 0
                                ? `Cota diária (${dailyQuota.requestDayBrt} BRT): 0/1 disponível (cota liberada após estorno hoje).`
                                : `Cota diária (${dailyQuota.requestDayBrt} BRT): 0/1 disponível hoje.`}
                          </span>
                          {data.partner.wallet.pendingCents > 0 && (
                            <span className="text-amber-300/90 tabular-nums">
                              Pendente (bloqueado p/ saque):{' '}
                              {formatCentsBrl(data.partner.wallet.pendingCents)}
                            </span>
                          )}
                        </div>

                        {withdrawalFeedback && (
                          <div
                            data-testid="partner-withdrawal-feedback"
                            className={`rounded-lg border px-3 py-2 text-xs flex items-start gap-2 ${
                              withdrawalFeedback.type === 'ok'
                                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                                : 'border-rose-500/35 bg-rose-950/50 text-rose-200'
                            }`}
                          >
                            {withdrawalFeedback.type === 'ok' ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                            ) : (
                              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                            )}
                            <span>{withdrawalFeedback.text}</span>
                          </div>
                        )}

                        {!data.pixConfig.configured ? (
                          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 text-xs text-amber-200">
                            Sua chave PIX precisa estar cadastrada e salva para liberar a solicitação de saque das suas comissões.
                          </div>
                        ) : (
                          <form
                            onSubmit={handleRequestWithdrawal}
                            className="space-y-3"
                            data-testid="partner-withdrawal-form"
                          >
                            <div className="rounded-lg border border-white/10 bg-[#121726] px-3 py-2 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
                              <span className="break-all">
                                Destino:{' '}
                                <strong className="text-white">
                                  {getPartnerPixKeyTypeLabelPtBr(data.pixConfig.pixKeyType)}
                                </strong>{' '}
                                · <span className="font-mono">{data.pixConfig.pixKeyMasked}</span>
                              </span>
                              <span className="text-slate-400">{data.pixConfig.holderName}</span>
                            </div>

                            <div className="flex flex-wrap items-end gap-2.5">
                              <div className="flex-1 min-w-[160px]">
                                <label
                                  htmlFor="partner-withdrawal-amount"
                                  className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1"
                                >
                                  Valor do Saque (R$)
                                </label>
                                <input
                                  id="partner-withdrawal-amount"
                                  data-testid="partner-withdrawal-amount-input"
                                  type="text"
                                  inputMode="decimal"
                                  value={withdrawAmountInput}
                                  onChange={(e) => setWithdrawAmountInput(e.target.value)}
                                  placeholder="Ex: 25,00"
                                  disabled={dailyQuota.usedToday || submittingWithdrawal}
                                  className="w-full min-h-[44px] h-11 px-3 rounded-lg border border-white/15 bg-[#121726] text-base sm:text-sm font-bold text-white tabular-nums placeholder:text-slate-500 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
                                  required
                                />
                              </div>

                              <button
                                type="button"
                                data-testid="partner-withdraw-all-btn"
                                disabled={
                                  dailyQuota.usedToday ||
                                  data.partner.wallet.availableCents < 100 ||
                                  submittingWithdrawal
                                }
                                onClick={() =>
                                  setWithdrawAmountInput(
                                    (data.partner.wallet.availableCents / 100)
                                      .toFixed(2)
                                      .replace('.', ','),
                                  )
                                }
                                className="min-h-[44px] sm:min-h-[36px] h-11 sm:h-10 px-3 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                              >
                                Sacar tudo
                              </button>

                              <button
                                type="submit"
                                data-testid="partner-request-withdrawal-btn"
                                disabled={
                                  dailyQuota.usedToday ||
                                  preparingWithdrawal ||
                                  submittingWithdrawal
                                }
                                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] h-11 sm:h-10 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-extrabold text-slate-950 disabled:opacity-40 cursor-pointer whitespace-nowrap w-full sm:w-auto"
                              >
                                {preparingWithdrawal ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Banknote className="w-3.5 h-3.5" />
                                )}
                                Solicitar Saque PIX
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Explicit Confirmation Modal Before Submitting Withdrawal */}
                {withdrawalConfirmPreview && (
                  <div
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="partner-withdrawal-confirm-title"
                    data-testid="partner-withdrawal-confirm-modal"
                    className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-0 sm:p-4 backdrop-blur-sm"
                    onClick={(e) => {
                      if (e.target === e.currentTarget && !submittingWithdrawal) {
                        setWithdrawalConfirmPreview(null);
                      }
                    }}
                  >
                    <div className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-white/15 bg-[#121726] shadow-2xl overflow-hidden">
                      <div className="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-6 pt-5 pb-3 border-b border-white/10">
                        <div className="space-y-1 min-w-0">
                          <h3
                            id="partner-withdrawal-confirm-title"
                            className="text-base font-extrabold text-white"
                          >
                            Confirmar Solicitação de Saque PIX
                          </h3>
                          <p className="text-xs text-slate-400">
                            Revise atentamente os dados abaixo antes de confirmar a reserva do valor.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => !submittingWithdrawal && setWithdrawalConfirmPreview(null)}
                          disabled={submittingWithdrawal}
                          aria-label="Fechar confirmação de saque"
                          className="min-w-[44px] min-h-[44px] -mr-2 -mt-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
                        <div className="rounded-xl border border-white/10 bg-[#090C15] divide-y divide-white/10 text-xs">
                          <div className="flex items-center justify-between px-4 py-3 gap-3">
                            <span className="text-slate-400 shrink-0">Valor do Saque</span>
                            <span
                              className="text-base font-extrabold text-emerald-400 tabular-nums"
                              data-testid="partner-confirm-amount"
                            >
                              {withdrawalConfirmPreview.amountFormatted}
                            </span>
                          </div>
                          <div className="flex items-center justify-between px-4 py-2.5 gap-3">
                            <span className="text-slate-400 shrink-0">Modalidade</span>
                            <span className="font-semibold text-white">Exclusivamente PIX</span>
                          </div>
                          <div className="flex items-start justify-between px-4 py-2.5 gap-3">
                            <span className="text-slate-400 shrink-0">Chave PIX</span>
                            <span
                              className="font-mono text-slate-200 text-right break-all"
                              data-testid="partner-confirm-pix-key"
                            >
                              {getPartnerPixKeyTypeLabelPtBr(withdrawalConfirmPreview.pixKeyType)} ·{' '}
                              {withdrawalConfirmPreview.pixKeyMasked}
                            </span>
                          </div>
                          <div className="flex items-start justify-between px-4 py-2.5 gap-3">
                            <span className="text-slate-400 shrink-0">Titular</span>
                            <span className="text-right text-slate-200 break-words">
                              {withdrawalConfirmPreview.holderName}
                              {withdrawalConfirmPreview.holderDocumentMasked
                                ? ` · ${withdrawalConfirmPreview.holderDocumentMasked}`
                                : ''}
                            </span>
                          </div>
                          <div className="flex items-center justify-between px-4 py-2.5 gap-3">
                            <span className="text-slate-400 shrink-0">Saldo Disponível Atual</span>
                            <span className="font-semibold text-slate-200 tabular-nums">
                              {formatCentsBrl(withdrawalConfirmPreview.availableBeforeCents)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between px-4 py-2.5 gap-3">
                            <span className="text-slate-400 shrink-0">Saldo Após Reserva</span>
                            <span
                              className="font-bold text-white tabular-nums"
                              data-testid="partner-confirm-remaining"
                            >
                              {formatCentsBrl(withdrawalConfirmPreview.availableAfterCents)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between px-4 py-2.5 gap-3">
                            <span className="text-slate-400 shrink-0">Cota Diária (Brasília)</span>
                            <span className="font-mono text-slate-300 text-right">
                              {withdrawalConfirmPreview.requestDayBrt} · 1/1 do dia
                            </span>
                          </div>
                        </div>

                        <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.06] px-3 py-2 text-[11px] text-slate-300">
                          O valor será reservado imediatamente durante o processamento. Caso ocorra falha definitiva na transferência, o valor volta automaticamente para seu saldo disponível e a cota diária é liberada.
                        </div>
                      </div>

                      <div className="shrink-0 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-4 sm:px-6 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 border-t border-white/10 bg-[#090C15]/80">
                        <button
                          type="button"
                          data-testid="partner-cancel-withdrawal-btn"
                          disabled={submittingWithdrawal}
                          onClick={() => setWithdrawalConfirmPreview(null)}
                          className="w-full sm:w-auto min-h-[44px] sm:min-h-[36px] h-11 sm:h-10 px-4 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-slate-200 disabled:opacity-40 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          data-testid="partner-confirm-withdrawal-btn"
                          disabled={submittingWithdrawal}
                          onClick={() => void handleConfirmWithdrawal()}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] h-11 sm:h-10 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-xs font-extrabold text-slate-950 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          {submittingWithdrawal ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5" />
                          )}
                          Confirmar Saque PIX
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Withdrawal History Table */}
                <div>
                  {data.withdrawals.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-8 text-center text-sm text-slate-400">
                      Nenhum saque PIX solicitado ainda.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden space-y-2.5">
                        {data.withdrawals.map((w) => {
                          const badgeClass =
                            w.status === 'paid'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : w.status === 'processing' || w.status === 'approved'
                                ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                : w.status === 'rejected'
                                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                          return (
                            <div
                              key={w.id}
                              className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3.5 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-base font-extrabold text-white tabular-nums">
                                  {formatCentsBrl(w.amountCents)}
                                </span>
                                <span
                                  className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase border shrink-0 ${badgeClass}`}
                                >
                                  {getPartnerWithdrawalStatusLabelPtBr(w.status)}
                                </span>
                              </div>
                              <div className="text-slate-200 font-mono break-all">
                                <span className="text-[10px] font-sans font-bold uppercase text-slate-400 mr-1.5">
                                  {getPartnerPixKeyTypeLabelPtBr(w.pixKeyType)}
                                </span>
                                {w.pixKeyMasked || w.pixKey}
                              </div>
                              {(w.holderName || w.holderDocumentMasked) && (
                                <div className="text-[11px] text-slate-400">
                                  {w.holderName || 'Titular'}
                                  {w.holderDocumentMasked ? ` · ${w.holderDocumentMasked}` : ''}
                                </div>
                              )}
                              <div className="text-[11px] font-mono text-slate-400 break-all">
                                {w.payoutId ? (
                                  <>
                                    Payout: <span className="text-slate-200">{w.payoutId}</span>
                                    {w.mpStatus ? ` (${w.mpStatus}${w.mpStatusDetail ? ` · ${w.mpStatusDetail}` : ''})` : ''}
                                  </>
                                ) : w.status === 'rejected' ? (
                                  <span className="font-sans">Estornado / Não enviado</span>
                                ) : (
                                  <span className="font-sans">Aguardando envio</span>
                                )}
                              </div>
                              {w.payoutError && (
                                <div className="text-[11px] text-rose-300">{w.payoutError}</div>
                              )}
                              {w.status === 'rejected' && w.quotaReleasedAt && (
                                <div className="text-[11px] text-slate-400">
                                  Cota diária liberada ({w.requestDayBrt})
                                </div>
                              )}
                              <div className="text-[11px] font-mono text-slate-500 pt-1 border-t border-white/10">
                                Solicitado em {formatDateTime(w.createdAt)}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden md:block overflow-x-auto">
                        <table
                          className="w-full text-left text-xs"
                          data-testid="partner-withdrawals-table"
                        >
                          <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                            <tr>
                              <th className="py-2.5 pr-3">Valor</th>
                              <th className="py-2.5 px-3">Chave PIX & Titular</th>
                              <th className="py-2.5 px-3">Payout ID</th>
                              <th className="py-2.5 px-3">Status</th>
                              <th className="py-2.5 pl-3 text-right">Solicitado em</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/5">
                            {data.withdrawals.map((w) => {
                              const badgeClass =
                                w.status === 'paid'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                  : w.status === 'processing' || w.status === 'approved'
                                    ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                    : w.status === 'rejected'
                                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                      : 'bg-amber-500/15 text-amber-300 border-amber-500/30';
                              return (
                                <tr key={w.id} className="hover:bg-white/[0.02]">
                                  <td className="py-3 pr-3 font-bold text-white tabular-nums whitespace-nowrap">
                                    {formatCentsBrl(w.amountCents)}
                                  </td>
                                  <td className="py-3 px-3">
                                    <div className="text-slate-200 font-mono">
                                      <span className="text-[10px] font-sans font-bold uppercase text-slate-400 mr-1.5">
                                        {getPartnerPixKeyTypeLabelPtBr(w.pixKeyType)}
                                      </span>
                                      {w.pixKeyMasked || w.pixKey}
                                    </div>
                                    {(w.holderName || w.holderDocumentMasked) && (
                                      <div className="text-[11px] text-slate-400 mt-0.5">
                                        {w.holderName || 'Titular'}
                                        {w.holderDocumentMasked ? ` · ${w.holderDocumentMasked}` : ''}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3 px-3 font-mono text-[11px] text-slate-400">
                                    {w.payoutId ? (
                                      <div>
                                        <span className="text-slate-200">{w.payoutId}</span>
                                        {w.mpStatus && (
                                          <div className="text-[10px] text-slate-400">
                                            {w.mpStatus}
                                            {w.mpStatusDetail ? ` (${w.mpStatusDetail})` : ''}
                                          </div>
                                        )}
                                      </div>
                                    ) : w.status === 'rejected' ? (
                                      <span className="font-sans text-slate-400">Estornado / Não enviado</span>
                                    ) : (
                                      'Aguardando envio'
                                    )}
                                    {w.payoutError && (
                                      <div className="text-[10px] font-sans text-rose-300 mt-0.5">
                                        {w.payoutError}
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3 px-3">
                                    <span
                                      className={`inline-flex rounded px-2 py-0.5 text-[10px] font-bold uppercase border ${badgeClass}`}
                                    >
                                      {getPartnerWithdrawalStatusLabelPtBr(w.status)}
                                    </span>
                                    {w.status === 'rejected' && w.quotaReleasedAt && (
                                      <div className="text-[10px] text-slate-400 mt-1">
                                        Cota diária liberada ({w.requestDayBrt})
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3 pl-3 text-right text-slate-400 font-mono whitespace-nowrap">
                                    {formatDateTime(w.createdAt)}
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
              </div>
            )}

            {activeTab === 'ledger' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#090C15]/70 px-3.5 py-2.5 text-xs">
                  <span className="text-slate-300 font-semibold">
                    Livro-razão financeiro imutável ({data.ledger.length} lançamento(s))
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      data.ledgerIntegrity.valid ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    {data.ledgerIntegrity.valid
                      ? 'Saldo 100% conciliado com o livro-razão'
                      : 'Divergência detectada na conciliação'}
                  </span>
                </div>
                {data.ledger.length === 0 ? (
                  <div className="rounded-xl border border-white/10 bg-[#090C15]/60 p-8 text-center text-sm text-slate-400">
                    Nenhuma movimentação financeira registrada até o momento.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden space-y-2.5">
                      {data.ledger.map((item) => {
                        const isPendingOnly = item.deltaCents === 0 && item.pendingDeltaCents !== 0;
                        return (
                          <div
                            key={item.id}
                            className="rounded-xl border border-white/10 bg-[#090C15]/70 p-3.5 space-y-2 text-xs"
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
                                  <span
                                    className={
                                      item.pendingDeltaCents > 0 ? 'text-amber-300' : 'text-slate-400'
                                    }
                                  >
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
                            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px] font-mono">
                              <span className="text-slate-400">
                                Saldo:{' '}
                                <strong className="text-white">
                                  {formatCentsBrl(item.balanceAfterCents)}
                                </strong>
                                {(item.pendingAfterCents > 0 || item.pendingDeltaCents !== 0) && (
                                  <span className="text-amber-300/90 ml-1.5">
                                    (Pend: {formatCentsBrl(item.pendingAfterCents)})
                                  </span>
                                )}
                              </span>
                              <span className="text-slate-500">
                                {formatDateTime(item.createdAt)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                          <tr>
                            <th className="py-2.5 pr-3">Movimentação</th>
                            <th className="py-2.5 px-3">Descrição</th>
                            <th className="py-2.5 px-3">Variação</th>
                            <th className="py-2.5 px-3">Saldo Após</th>
                            <th className="py-2.5 pl-3 text-right">Data</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {data.ledger.map((item) => {
                            const isPendingOnly = item.deltaCents === 0 && item.pendingDeltaCents !== 0;
                            return (
                              <tr key={item.id} className="hover:bg-white/[0.02]">
                                <td className="py-3 pr-3 font-semibold text-slate-200 whitespace-nowrap">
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
                                <td className="py-3 px-3 text-slate-300">{item.description}</td>
                                <td className="py-3 px-3 font-bold tabular-nums">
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
                                <td className="py-3 px-3 font-semibold text-white tabular-nums">
                                  <div>{formatCentsBrl(item.balanceAfterCents)}</div>
                                  {(item.pendingAfterCents > 0 || item.pendingDeltaCents !== 0) && (
                                    <div className="text-[10px] font-normal text-amber-300/90">
                                      Pend: {formatCentsBrl(item.pendingAfterCents)}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 pl-3 text-right text-slate-400 font-mono whitespace-nowrap">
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
          </section>
        </>
      ) : null}
    </div>
  );
};
