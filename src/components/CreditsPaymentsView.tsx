import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  History,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Timer,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type {
  CreditPaymentOrder,
  HourAuditAction,
  UserAccountPublic,
  UserCreditWallet,
} from '../types/account';
import type { LiveConnectionStatus } from '../types/tiktok';
import { createEmptyTimeWallet, formatSecondsHMS } from '../utils/hoursHelpers';
import {
  CREDIT_PACKAGES,
  formatCurrencyBrl,
  getPaymentStatusLabelPtBr,
  type CreditPackage,
} from '../utils/paymentsHelpers';
import { Button } from './ui/primitives';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';

interface CreditsPaymentsViewProps {
  authToken: string | null;
  account: UserAccountPublic;
  liveStatus?: LiveConnectionStatus;
  initialReturnOrderId?: string | null;
  initialReturnPaymentId?: string | null;
  onAccountUpdated: (account: UserAccountPublic) => void;
}

function formatDateTimePtBr(ts: number): string {
  if (!ts || !Number.isFinite(ts)) return '—';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '—';
  }
}

const AUDIT_ACTION_META: Record<HourAuditAction, { label: string; colorClass: string }> = {
  session_start: { label: 'Início de Live', colorClass: 'text-sky-300' },
  session_pause: { label: 'Pausa (Reconexão)', colorClass: 'text-amber-300' },
  session_resume: { label: 'Sessão Recuperada', colorClass: 'text-emerald-300' },
  session_end: { label: 'Live Encerrada', colorClass: 'text-slate-300' },
  session_exhausted: { label: 'Saldo Zerado', colorClass: 'text-rose-400' },
  admin_adjustment: { label: 'Ajuste Administrativo', colorClass: 'text-amber-300' },
  credit_purchase: { label: 'Plano Aprovado', colorClass: 'text-emerald-300' },
};

export function CreditsPaymentsView({
  authToken,
  account,
  liveStatus = 'idle',
  initialReturnOrderId,
  initialReturnPaymentId,
  onAccountUpdated,
}: CreditsPaymentsViewProps) {
  const [packages, setPackages] = useState<readonly CreditPackage[]>(CREDIT_PACKAGES);
  const [wallet, setWallet] = useState<UserCreditWallet>(account.wallet);
  const [gatewayReady, setGatewayReady] = useState<boolean>(true);
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [selectedPackageId, setSelectedPackageId] = useState<string>('plan_4h');
  const [creatingMethod, setCreatingMethod] = useState<'pix' | 'checkout_pro' | null>(null);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [activePixOrder, setActivePixOrder] = useState<CreditPaymentOrder | null>(null);
  const [activeCheckoutOrder, setActiveCheckoutOrder] = useState<CreditPaymentOrder | null>(null);
  const [copiedPixCode, setCopiedPixCode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setWallet(account.wallet);
  }, [account.wallet]);

  const timeWallet = account.timeWallet ?? createEmptyTimeWallet();

  const buildHeaders = useCallback(
    (includeJson = true): Record<string, string> => {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      return headers;
    },
    [authToken],
  );

  const loadWallet = useCallback(async () => {
    setLoadingWallet(true);
    try {
      const res = await fetch('/api/payments/wallet', {
        credentials: 'include',
        headers: buildHeaders(false),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            configured?: boolean;
            packages?: CreditPackage[];
            wallet?: UserCreditWallet;
            account?: UserAccountPublic;
          }
        | null;
      if (res.ok && data?.ok) {
        setGatewayReady(Boolean(data.configured));
        if (Array.isArray(data.packages) && data.packages.length > 0) {
          setPackages(data.packages);
        }
        if (data.wallet) setWallet(data.wallet);
        if (data.account) onAccountUpdated(data.account);
      }
    } finally {
      setLoadingWallet(false);
    }
  }, [buildHeaders, onAccountUpdated]);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  const handleSyncOrder = useCallback(
    async (orderId: string, mpPaymentId?: string, silent = false) => {
      setSyncingOrderId(orderId);
      setErrorMessage(null);
      try {
        const res = await fetch('/api/payments/sync', {
          method: 'POST',
          credentials: 'include',
          headers: buildHeaders(true),
          body: JSON.stringify({
            orderId,
            ...(mpPaymentId ? { mpPaymentId } : {}),
          }),
        });
        const data = (await res.json().catch(() => null)) as
          | {
              ok?: boolean;
              order?: CreditPaymentOrder;
              wallet?: UserCreditWallet;
              account?: UserAccountPublic;
              newlyCredited?: boolean;
              error?: string;
            }
          | null;

        if (!res.ok || !data?.ok) {
          if (!silent) {
            setErrorMessage(data?.error || 'Não foi possível verificar o status do pagamento.');
          }
          return;
        }

        if (data.wallet) setWallet(data.wallet);
        if (data.account) onAccountUpdated(data.account);
        if (data.order && activePixOrder?.id === data.order.id) {
          setActivePixOrder(data.order);
        }
        if (data.order && activeCheckoutOrder?.id === data.order.id) {
          setActiveCheckoutOrder(data.order);
        }

        if (data.newlyCredited && data.order) {
          const addedHours = data.order.hours || data.order.credits;
          toast.success(
            `Pagamento aprovado! +${addedHours} ${addedHours === 1 ? 'hora adicionada' : 'horas adicionadas'} à sua conta.`,
          );
        } else if (!silent && data.order) {
          if (data.order.status === 'approved') {
            toast.success('Pagamento já aprovado e creditado na conta.');
          } else if (data.order.status === 'pending') {
            toast.info(
              'Pagamento ainda pendente. Assim que o Mercado Pago confirmar, o saldo será creditado.',
            );
          } else {
            toast.error(`Status atualizado: ${getPaymentStatusLabelPtBr(data.order.status)}.`);
          }
        }
      } catch {
        if (!silent) {
          setErrorMessage('Falha ao consultar pagamento. Tente novamente em instantes.');
        }
      } finally {
        setSyncingOrderId(null);
      }
    },
    [activeCheckoutOrder?.id, activePixOrder?.id, buildHeaders, onAccountUpdated],
  );

  useEffect(() => {
    if (!initialReturnOrderId) return;
    void handleSyncOrder(initialReturnOrderId, initialReturnPaymentId || undefined, false);
  }, [initialReturnOrderId, initialReturnPaymentId, handleSyncOrder]);

  useEffect(() => {
    if (!activePixOrder || activePixOrder.status !== 'pending') return;
    const id = window.setInterval(() => {
      void handleSyncOrder(activePixOrder.id, activePixOrder.mpPaymentId, true);
    }, 6000);
    return () => window.clearInterval(id);
  }, [activePixOrder, handleSyncOrder]);

  const selectedPackage =
    packages.find((pkg) => pkg.id === selectedPackageId) ?? packages[0] ?? CREDIT_PACKAGES[0];

  const handlePayWithPix = async () => {
    if (!selectedPackage) return;
    setErrorMessage(null);
    setCreatingMethod('pix');
    try {
      const res = await fetch('/api/payments/pix', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(true),
        body: JSON.stringify({ packageId: selectedPackage.id }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            order?: CreditPaymentOrder;
            wallet?: UserCreditWallet;
            account?: UserAccountPublic;
            error?: string;
          }
        | null;

      if (!res.ok || !data?.ok || !data.order) {
        setErrorMessage(data?.error || 'Não foi possível gerar o QR Code PIX agora.');
        return;
      }

      if (data.wallet) setWallet(data.wallet);
      if (data.account) onAccountUpdated(data.account);
      setActiveCheckoutOrder(null);
      setActivePixOrder(data.order);
      toast.success('QR Code PIX gerado pelo Mercado Pago. Escaneie ou copie o código para pagar.');
    } catch {
      setErrorMessage('Falha de conexão ao gerar PIX. Tente novamente.');
    } finally {
      setCreatingMethod(null);
    }
  };

  const handlePayWithCheckoutPro = async () => {
    if (!selectedPackage) return;
    setErrorMessage(null);
    setCreatingMethod('checkout_pro');
    try {
      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        credentials: 'include',
        headers: buildHeaders(true),
        body: JSON.stringify({ packageId: selectedPackage.id }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            order?: CreditPaymentOrder;
            checkoutUrl?: string;
            wallet?: UserCreditWallet;
            account?: UserAccountPublic;
            error?: string;
          }
        | null;

      if (!res.ok || !data?.ok || !data.order || !data.checkoutUrl) {
        setErrorMessage(data?.error || 'Não foi possível iniciar o Checkout do Mercado Pago.');
        return;
      }

      if (data.wallet) setWallet(data.wallet);
      if (data.account) onAccountUpdated(data.account);
      setActivePixOrder(null);
      setActiveCheckoutOrder({ ...data.order, checkoutUrl: data.checkoutUrl });
      toast.success('Checkout seguro do Mercado Pago pronto. Clique no botão abaixo para concluir.');
    } catch {
      setErrorMessage('Falha de conexão ao iniciar checkout. Tente novamente.');
    } finally {
      setCreatingMethod(null);
    }
  };

  const handleCopyPixCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedPixCode(true);
      toast.success('Código PIX Copia e Cola copiado.');
      window.setTimeout(() => setCopiedPixCode(false), 2000);
    } catch {
      toast.error('Não foi possível copiar automaticamente. Selecione e copie o código.');
    }
  };

  const approvedCount = wallet.orders.filter((o) => o.status === 'approved').length;
  const activeSession = timeWallet.activeSession;
  const isAdmin = Boolean(account.isAdmin || account.unlimitedAccess);

  return (
    <section
      aria-label="Gerenciamento de Horas, Créditos e Pagamentos"
      data-testid="credits-payments-view"
      className="space-y-6"
    >
      {/* 1. Live Hours Management Hero Card */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0F172A] text-white border border-white/10 p-4 sm:p-8 shadow-xl">
        <SubtleTopBeam />
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-400">
              <Timer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Gerenciamento de Horas de Transmissão</span>
              {isAdmin && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-amber-950/60 border border-amber-500/40 text-[10px] font-extrabold text-amber-300">
                  Acesso Total Admin · Sem Limite
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h1
                data-testid="wallet-hours-balance"
                className={`font-mono text-4xl sm:text-5xl font-black tracking-tight tabular-nums ${
                  !isAdmin && timeWallet.availableSeconds <= 0
                    ? 'text-rose-400'
                    : 'text-emerald-300'
                }`}
              >
                {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(timeWallet.availableSeconds)}
              </h1>
              <span className="text-sm sm:text-base font-semibold text-slate-300">
                {isAdmin ? 'acesso total administrativo' : 'horas disponíveis'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl leading-relaxed">
              {isAdmin
                ? 'Conta administradora possui acesso total a todas as ferramentas, jogos e transmissões ao vivo sem limite de horas.'
                : 'Toda transmissão ao vivo exige a contratação de um plano pago de horas. A contagem é controlada exclusivamente pelo servidor em tempo real e pausas por oscilação de internet não descontam seu saldo.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 border-t lg:border-t-0 lg:border-l border-white/10 pt-4 lg:pt-0 lg:pl-8 shrink-0">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Concedido
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-white tabular-nums mt-0.5">
                {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(timeWallet.totalGrantedSeconds)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Tempo Utilizado
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-amber-300 tabular-nums mt-0.5">
                {formatSecondsHMS(timeWallet.totalUsedSeconds)}
              </p>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Status da Live
              </p>
              <p className="font-mono text-sm sm:text-base font-bold text-emerald-400 mt-1">
                {activeSession
                  ? activeSession.status === 'paused_reconnect'
                    ? 'Pausada (Reconexão)'
                    : isAdmin
                      ? 'Ativa (Ilimitada)'
                      : 'Ativa (Consumindo)'
                  : liveStatus === 'connected'
                    ? 'Conectada'
                    : 'Aguardando'}
              </p>
            </div>
          </div>
        </div>

        {activeSession && (
          <div className="mt-5 rounded-xl bg-[#0B1120] border border-emerald-500/30 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                Sessão em andamento em{' '}
                <strong className="font-mono text-white">@{activeSession.tiktokUsername}</strong> ·
                Início: <strong className="font-mono">{formatDateTimePtBr(activeSession.startedAt)}</strong>
              </span>
            </div>
            <div className="flex items-center gap-4 font-mono">
              <span className="text-slate-300">
                Consumido nesta live:{' '}
                <strong className="text-amber-300">{formatSecondsHMS(activeSession.billedSeconds)}</strong>
              </span>
              <span className="text-slate-400">
                Reconexões: <strong className="text-white">{activeSession.reconnectCount}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Mercado Pago Credits Hero Summary */}
      <div className="relative overflow-hidden rounded-2xl bg-[#0F172A] text-white border border-white/10 p-4 sm:p-8 shadow-xl">
        <SubtleTopBeam />
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-300">
              <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
              Resumo de Compras · Mercado Pago
            </div>
            <div className="flex items-baseline gap-3">
              <h2
                data-testid="wallet-credit-balance"
                className={`font-display text-4xl sm:text-5xl font-black tracking-tight tabular-nums ${
                  isAdmin ? 'text-emerald-300' : 'text-white'
                }`}
              >
                {isAdmin ? '∞' : wallet.totalPurchasedCredits.toLocaleString('pt-BR')}
              </h2>
              <span className="text-base sm:text-lg font-bold text-amber-300">
                {isAdmin
                  ? 'horas ilimitadas (Admin)'
                  : wallet.totalPurchasedCredits === 1
                    ? 'hora contratada'
                    : 'horas contratadas'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
              {isAdmin
                ? 'Como administrador, você não possui limite de horas. Os planos abaixo continuam disponíveis caso deseje testar fluxos do Mercado Pago.'
                : 'Contrate horas de transmissão com PIX instantâneo ou Checkout Pro do Mercado Pago. Seu saldo é liberado automaticamente após a confirmação do pagamento.'}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 border-t lg:border-t-0 lg:border-l border-white/10 pt-4 lg:pt-0 lg:pl-8 shrink-0">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Horas Compradas
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-emerald-400 tabular-nums mt-0.5">
                {wallet.totalPurchasedCredits.toLocaleString('pt-BR')}h
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Investido
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-white tabular-nums mt-0.5">
                {formatCurrencyBrl(wallet.totalSpentBrl)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Aprovados
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-amber-300 tabular-nums mt-0.5">
                {approvedCount}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            Pagamento processado em ambiente criptografado pelo Mercado Pago
          </span>

          <button
            type="button"
            onClick={() => void loadWallet()}
            disabled={loadingWallet}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2 text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingWallet ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Atualizar carteira e horas
          </button>
        </div>
      </div>

      {/* 3. Paid Live Duration Plans Grid */}
      <SpotlightCard as="section" aria-label="Planos de Horas de Live" className="p-4 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-rose-400">
              Tabela Oficial de Planos Pagos
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white mt-0.5">
              Escolha seu plano de horas para transmitir
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-400">
            Referência: R$ 3,00/hora · PIX instantâneo · Cartão de crédito · Saldo Mercado Pago
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {packages.map((pkg) => {
            const isSelected = selectedPackage.id === pkg.id;
            const hasDiscount = pkg.discountPercent > 0;
            return (
              <button
                key={pkg.id}
                type="button"
                data-testid={`credit-pack-${pkg.id}`}
                onClick={() => setSelectedPackageId(pkg.id)}
                aria-pressed={isSelected}
                className={`text-left rounded-2xl p-4 sm:p-5 border transition-all flex flex-col justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                  isSelected
                    ? 'border-rose-500 bg-rose-950/30 ring-1 ring-rose-500/30 shadow-lg'
                    : 'border-white/10 bg-[#0B1120] hover:border-white/25'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 min-h-[20px]">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Plano Pago
                    </span>
                    {pkg.featured ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-400">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        {pkg.badge || 'Popular'}
                      </span>
                    ) : pkg.badge ? (
                      <span className="inline-flex items-center text-[11px] font-bold text-emerald-400">
                        {pkg.badge}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <Clock className="w-5 h-5 text-amber-400 shrink-0 self-center" aria-hidden="true" />
                    <span className="font-display text-2xl sm:text-3xl font-black text-white tabular-nums">
                      {pkg.name}
                    </span>
                  </div>

                  <p
                    className={`text-xs font-bold ${
                      hasDiscount ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    {hasDiscount ? `${pkg.discountLabel} de desconto` : pkg.discountLabel}
                  </p>

                  <p className="text-xs text-slate-300 leading-relaxed">{pkg.subtitle}</p>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-400">Total</span>
                    <span
                      data-testid={`plan-total-${pkg.id}`}
                      className="font-mono text-lg font-extrabold text-white tabular-nums"
                    >
                      {formatCurrencyBrl(pkg.priceBrl)}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-400">Por hora</span>
                    <span
                      data-testid={`plan-hourly-${pkg.id}`}
                      className="font-mono text-xs font-bold text-emerald-300 tabular-nums"
                    >
                      {formatCurrencyBrl(pkg.hourlyRateBrl)}/h
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Plan Checkout Bar */}
        <div className="rounded-2xl bg-[#0B1120] border border-white/10 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-400">Plano selecionado</p>
            <p className="text-base sm:text-lg font-black text-white">
              <span className="text-rose-400 tabular-nums">{selectedPackage.name}</span> por{' '}
              <span className="font-mono tabular-nums text-emerald-300">
                {formatCurrencyBrl(selectedPackage.priceBrl)}
              </span>{' '}
              <span className="text-xs sm:text-sm font-semibold text-slate-300">
                ({formatCurrencyBrl(selectedPackage.hourlyRateBrl)}/h ·{' '}
                {selectedPackage.discountPercent > 0
                  ? `${selectedPackage.discountLabel} de desconto`
                  : selectedPackage.discountLabel}
                )
              </span>
            </p>
            {!gatewayReady && (
              <p className="text-xs font-medium text-amber-300">
                Pagamentos online estão temporariamente indisponíveis no momento.
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 shrink-0">
            <Button
              type="button"
              variant="primary"
              size="lg"
              data-testid="pay-pix-btn"
              disabled={!gatewayReady || creatingMethod !== null}
              onClick={() => void handlePayWithPix()}
              className="w-full sm:w-auto"
            >
              <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
              {creatingMethod === 'pix' ? 'Gerando PIX...' : 'Pagar com PIX'}
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              data-testid="pay-checkout-pro-btn"
              disabled={!gatewayReady || creatingMethod !== null}
              onClick={() => void handlePayWithCheckoutPro()}
              className="w-full sm:w-auto"
            >
              <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
              {creatingMethod === 'checkout_pro'
                ? 'Abrindo Checkout...'
                : 'Cartão / Checkout Pro'}
            </Button>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-xs sm:text-sm font-medium text-rose-200"
          >
            {errorMessage}
          </div>
        )}

        {/* Active PIX Payment Box */}
        {activePixOrder && (
          <div
            data-testid="active-pix-panel"
            className="rounded-2xl border border-emerald-500/35 bg-emerald-950/25 p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  PIX Mercado Pago · Pedido {activePixOrder.id.slice(-8)}
                </p>
                <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                  {activePixOrder.status === 'approved'
                    ? 'Pagamento PIX confirmado!'
                    : `Escaneie o QR Code para pagar ${formatCurrencyBrl(activePixOrder.amountBrl)}`}
                </h3>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={syncingOrderId === activePixOrder.id}
                onClick={() =>
                  void handleSyncOrder(activePixOrder.id, activePixOrder.mpPaymentId, false)
                }
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingOrderId === activePixOrder.id ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {syncingOrderId === activePixOrder.id
                  ? 'Verificando...'
                  : 'Já paguei — verificar agora'}
              </Button>
            </div>

            {activePixOrder.status === 'approved' ? (
              <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" aria-hidden="true" />
                +{(activePixOrder.hours || activePixOrder.credits)}{' '}
                {(activePixOrder.hours || activePixOrder.credits) === 1
                  ? 'hora liberada'
                  : 'horas liberadas'}{' '}
                na sua conta para transmitir.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                {activePixOrder.qrCodeBase64 &&
                  /^[A-Za-z0-9+/=\s]+$/.test(activePixOrder.qrCodeBase64) && (
                    <div className="md:col-span-4 flex justify-center">
                      <div className="bg-white p-3 rounded-2xl border border-white/20 shadow-md">
                        <img
                          src={`data:image/png;base64,${activePixOrder.qrCodeBase64.replace(/\s+/g, '')}`}
                          alt="QR Code PIX Mercado Pago"
                          className="w-48 h-48 object-contain"
                        />
                      </div>
                    </div>
                  )}

                <div
                  className={
                    activePixOrder.qrCodeBase64 ? 'md:col-span-8 space-y-3' : 'md:col-span-12 space-y-3'
                  }
                >
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    Abra o app do seu banco, escolha <strong className="text-white">PIX → Pagar com QR Code</strong> ou
                    copie o código <strong className="text-white">PIX Copia e Cola</strong> abaixo. A
                    confirmação acontece automaticamente em poucos segundos.
                  </p>

                  {activePixOrder.qrCode && (
                    <div className="space-y-2">
                      <label
                        htmlFor="pix-copy-paste-input"
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                      >
                        PIX Copia e Cola
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="pix-copy-paste-input"
                          type="text"
                          readOnly
                          value={activePixOrder.qrCode}
                          className="flex-1 h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#070B14] font-mono text-base sm:text-xs text-slate-200"
                        />
                        <Button
                          type="button"
                          variant="primary"
                          onClick={() => void handleCopyPixCode(activePixOrder.qrCode!)}
                          className="shrink-0"
                        >
                          {copiedPixCode ? (
                            <>
                              <Check className="w-4 h-4" aria-hidden="true" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-4 h-4" aria-hidden="true" />
                              Copiar código PIX
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Active Checkout Pro Payment Box */}
        {activeCheckoutOrder && activeCheckoutOrder.checkoutUrl && (
          <div
            data-testid="active-checkout-pro-panel"
            className="rounded-2xl border border-sky-500/35 bg-sky-950/25 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
          >
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-sky-300">
                Checkout Pro · Mercado Pago
              </p>
              <p className="text-sm font-bold text-white">
                Plano {activeCheckoutOrder.packageName} —{' '}
                {formatCurrencyBrl(activeCheckoutOrder.amountBrl)}
              </p>
              <p className="text-xs text-slate-300">
                Conclua com cartão de crédito, débito ou saldo Mercado Pago e depois clique em
                verificar status.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 shrink-0">
              <a
                href={activeCheckoutOrder.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] h-11 sm:h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
              >
                Abrir Mercado Pago
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={syncingOrderId === activeCheckoutOrder.id}
                onClick={() =>
                  void handleSyncOrder(
                    activeCheckoutOrder.id,
                    activeCheckoutOrder.mpPaymentId,
                    false,
                  )
                }
                className="min-h-[44px] sm:h-10"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${syncingOrderId === activeCheckoutOrder.id ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Verificar pagamento
              </Button>
            </div>
          </div>
        )}
      </SpotlightCard>

      {/* 4. Hours Usage History & Audit Trail */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SpotlightCard
          as="section"
          aria-label="Histórico de Sessões e Horas"
          className="p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                Histórico de Consumo por Live
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Tempo efetivamente utilizado e reconexões registradas pelo servidor
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
              {timeWallet.usageHistory.length} lives
            </span>
          </div>

          {timeWallet.usageHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0B1120] p-6 text-center text-xs text-slate-400">
              Nenhuma transmissão contabilizada ainda. Ao iniciar e encerrar uma live, o tempo exato
              será registrado aqui.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Perfil</th>
                    <th className="py-2 px-3">Início / Fim</th>
                    <th className="py-2 px-3">Consumo</th>
                    <th className="py-2 pl-3">Motivo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {timeWallet.usageHistory.map((item) => (
                    <tr key={item.sessionId} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-white whitespace-nowrap">
                        @{item.tiktokUsername}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-400 whitespace-nowrap">
                        {formatDateTimePtBr(item.startedAt)}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-amber-300 whitespace-nowrap tabular-nums">
                        {formatSecondsHMS(item.billedSeconds)}
                      </td>
                      <td className="py-2.5 pl-3 text-slate-300">
                        {item.endReason}
                        {item.reconnectCount > 0 && (
                          <span className="ml-1.5 text-[10px] font-mono text-emerald-400">
                            ({item.reconnectCount} reconex.)
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </SpotlightCard>

        <SpotlightCard
          as="section"
          aria-label="Auditoria de Movimentação de Horas"
          className="p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400" aria-hidden="true" />
                Auditoria de Concessões e Ajustes
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Registro imutável do backend para bônus, pausas e encerramentos
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
              {timeWallet.auditLogs.length} eventos
            </span>
          </div>

          {timeWallet.auditLogs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#0B1120] p-6 text-center text-xs text-slate-400">
              Nenhum evento de auditoria registrado ainda.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-72 overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Evento</th>
                    <th className="py-2 px-3">Variação</th>
                    <th className="py-2 px-3">Saldo Pós</th>
                    <th className="py-2 pl-3">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {timeWallet.auditLogs.map((entry) => {
                    const meta = AUDIT_ACTION_META[entry.action] ?? {
                      label: entry.action,
                      colorClass: 'text-slate-300',
                    };
                    const sign = entry.deltaSeconds > 0 ? '+' : entry.deltaSeconds < 0 ? '-' : '';
                    return (
                      <tr key={entry.id} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-3">
                          <span className={`font-semibold ${meta.colorClass}`}>{meta.label}</span>
                          <p className="text-[11px] text-slate-400 mt-0.5">{entry.reason}</p>
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold whitespace-nowrap tabular-nums text-white">
                          {entry.deltaSeconds === 0
                            ? '—'
                            : `${sign}${formatSecondsHMS(Math.abs(entry.deltaSeconds))}`}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-emerald-300 whitespace-nowrap tabular-nums">
                          {formatSecondsHMS(entry.balanceAfterSeconds)}
                        </td>
                        <td className="py-2.5 pl-3 font-mono text-slate-400 whitespace-nowrap">
                          {formatDateTimePtBr(entry.timestamp)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SpotlightCard>
      </div>

      {/* 5. Payment History Table */}
      <SpotlightCard as="section" aria-label="Histórico de Pagamentos" className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Histórico de Pagamentos</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Todas as recargas e pagamentos vinculados à sua conta
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums">
            {wallet.orders.length} {wallet.orders.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {wallet.orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#0B1120] p-8 text-center">
            <Coins className="w-8 h-8 text-slate-500 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-200">Nenhum pagamento registrado ainda</p>
            <p className="text-xs text-slate-400 mt-1">
              Selecione um plano de horas acima e escolha PIX ou Checkout Pro do Mercado Pago para
              liberar suas transmissões.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-4">Data</th>
                  <th className="py-2.5 pr-4">Plano</th>
                  <th className="py-2.5 pr-4">Método</th>
                  <th className="py-2.5 pr-4">Valor</th>
                  <th className="py-2.5 pr-4">Duração</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {wallet.orders.map((order) => (
                  <tr key={order.id} className="hover:bg-white/[0.03]">
                    <td className="py-3 pr-4 font-mono text-xs text-slate-400 whitespace-nowrap tabular-nums">
                      {formatDateTimePtBr(order.createdAt)}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-white whitespace-nowrap">
                      {order.packageName}
                    </td>
                    <td className="py-3 pr-4 text-slate-300 whitespace-nowrap">
                      {order.method === 'pix' ? 'PIX' : 'Checkout Pro'}
                    </td>
                    <td className="py-3 pr-4 font-mono font-semibold text-white whitespace-nowrap tabular-nums">
                      {formatCurrencyBrl(order.amountBrl)}
                    </td>
                    <td className="py-3 pr-4 font-mono font-bold text-amber-300 whitespace-nowrap tabular-nums">
                      +{order.hours || order.credits}h
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold text-xs ${
                          order.status === 'approved'
                            ? 'text-emerald-400'
                            : order.status === 'pending'
                              ? 'text-amber-300'
                              : 'text-rose-400'
                        }`}
                      >
                        {order.status === 'approved' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : order.status === 'pending' ? (
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {getPaymentStatusLabelPtBr(order.status)}
                      </span>
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      {order.status === 'pending' ? (
                        <div className="inline-flex items-center gap-1">
                          {order.method === 'pix' && order.qrCode && (
                            <button
                              type="button"
                              onClick={() => setActivePixOrder(order)}
                              className="min-h-[44px] sm:min-h-0 inline-flex items-center px-2 text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                            >
                              Ver QR PIX
                            </button>
                          )}
                          {order.method === 'checkout_pro' && order.checkoutUrl && (
                            <a
                              href={order.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[44px] sm:min-h-0 inline-flex items-center px-2 text-xs font-semibold text-sky-400 hover:text-sky-300"
                            >
                              Abrir link
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={syncingOrderId === order.id}
                            onClick={() =>
                              void handleSyncOrder(order.id, order.mpPaymentId, false)
                            }
                            className="min-h-[44px] sm:min-h-0 inline-flex items-center px-2 text-xs font-semibold text-slate-200 hover:text-white cursor-pointer disabled:opacity-50"
                          >
                            {syncingOrderId === order.id ? 'Verificando...' : 'Verificar'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SpotlightCard>
    </section>
  );
}
