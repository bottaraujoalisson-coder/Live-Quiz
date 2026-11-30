import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { CreditPaymentOrder, UserAccountPublic, UserCreditWallet } from '../types/account';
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
  initialReturnOrderId?: string | null;
  initialReturnPaymentId?: string | null;
  onAccountUpdated: (account: UserAccountPublic) => void;
}

function formatDateTimePtBr(ts: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '-';
  }
}

export function CreditsPaymentsView({
  authToken,
  account,
  initialReturnOrderId,
  initialReturnPaymentId,
  onAccountUpdated,
}: CreditsPaymentsViewProps) {
  const [packages, setPackages] = useState<readonly CreditPackage[]>(CREDIT_PACKAGES);
  const [wallet, setWallet] = useState<UserCreditWallet>(account.wallet);
  const [gatewayReady, setGatewayReady] = useState<boolean>(true);
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [selectedPackageId, setSelectedPackageId] = useState<string>('pack_streamer');
  const [creatingMethod, setCreatingMethod] = useState<'pix' | 'checkout_pro' | null>(null);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [activePixOrder, setActivePixOrder] = useState<CreditPaymentOrder | null>(null);
  const [activeCheckoutOrder, setActiveCheckoutOrder] = useState<CreditPaymentOrder | null>(null);
  const [copiedPixCode, setCopiedPixCode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setWallet(account.wallet);
  }, [account.wallet]);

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
          toast.success(
            `Pagamento aprovado! +${data.order.credits.toLocaleString('pt-BR')} créditos adicionados à sua conta.`,
          );
        } else if (!silent && data.order) {
          if (data.order.status === 'approved') {
            toast.success('Pagamento já aprovado e creditado na conta.');
          } else if (data.order.status === 'pending') {
            toast.info('Pagamento ainda pendente. Assim que o Mercado Pago confirmar, o saldo será creditado.');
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

  // Auto-sync when returning from Mercado Pago Checkout Pro
  useEffect(() => {
    if (!initialReturnOrderId) return;
    void handleSyncOrder(initialReturnOrderId, initialReturnPaymentId || undefined, false);
  }, [initialReturnOrderId, initialReturnPaymentId, handleSyncOrder]);

  // Poll pending PIX order every 6 seconds while open on screen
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

  return (
    <section
      aria-label="Créditos e Pagamentos"
      data-testid="credits-payments-view"
      className="space-y-6"
    >
      {/* Hero Wallet Summary Card */}
      <div className="relative overflow-hidden rounded-2xl bg-[#070B14] text-white border border-slate-800 p-6 sm:p-8 shadow-lg">
        <SubtleTopBeam />
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-amber-300">
              <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
              Carteira da Conta · Mercado Pago
            </div>
            <div className="flex items-baseline gap-3">
              <h1
                data-testid="wallet-credit-balance"
                className="font-display text-4xl sm:text-5xl font-black tracking-tight tabular-nums text-white"
              >
                {wallet.balance.toLocaleString('pt-BR')}
              </h1>
              <span className="text-base sm:text-lg font-bold text-amber-300">créditos</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
              Adicione créditos com PIX instantâneo ou Checkout Pro do Mercado Pago. Seu saldo e
              histórico ficam vinculados exclusivamente à sua conta.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 border-t lg:border-t-0 lg:border-l border-white/10 pt-4 lg:pt-0 lg:pl-8 shrink-0">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Comprado
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-emerald-400 tabular-nums mt-0.5">
                {wallet.totalPurchasedCredits.toLocaleString('pt-BR')}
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
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingWallet ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Atualizar saldo
          </button>
        </div>
      </div>

      {/* Package Selection Grid */}
      <SpotlightCard as="section" aria-label="Pacotes de Créditos" className="p-5 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-rose-600">
              Recarga de Créditos
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-black tracking-tight text-slate-950 mt-0.5">
              Escolha um pacote de créditos
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500">
            PIX instantâneo · Cartão de crédito · Saldo Mercado Pago
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {packages.map((pkg) => {
            const isSelected = selectedPackage.id === pkg.id;
            const unitPrice = pkg.priceBrl / Math.max(1, pkg.credits);
            return (
              <button
                key={pkg.id}
                type="button"
                data-testid={`credit-pack-${pkg.id}`}
                onClick={() => setSelectedPackageId(pkg.id)}
                aria-pressed={isSelected}
                className={`text-left rounded-2xl p-5 border transition-all flex flex-col justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                  isSelected
                    ? 'border-rose-600 bg-rose-50/40 ring-1 ring-rose-600/20 shadow-sm'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      {pkg.name}
                    </span>
                    {pkg.featured && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600">
                        <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                        Popular
                      </span>
                    )}
                  </div>

                  <div className="flex items-baseline gap-1.5">
                    <Coins className="w-5 h-5 text-amber-500 shrink-0 self-center" aria-hidden="true" />
                    <span className="font-display text-3xl font-black text-slate-950 tabular-nums">
                      {pkg.credits.toLocaleString('pt-BR')}
                    </span>
                    <span className="text-xs font-bold text-slate-500">créditos</span>
                  </div>

                  {pkg.bonusCredits > 0 ? (
                    <p className="text-xs font-semibold text-emerald-700">
                      Inclui +{pkg.bonusCredits.toLocaleString('pt-BR')} créditos de bônus
                    </p>
                  ) : (
                    <p className="text-xs font-medium text-slate-500">Recarga avulsa sem assinatura</p>
                  )}

                  <p className="text-xs text-slate-600 leading-relaxed">{pkg.subtitle}</p>
                </div>

                <div className="pt-3 border-t border-slate-200/80 flex items-baseline justify-between gap-2">
                  <span className="font-mono text-lg font-extrabold text-slate-950 tabular-nums">
                    {formatCurrencyBrl(pkg.priceBrl)}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                    {formatCurrencyBrl(unitPrice)}/créd.
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Package Checkout Bar */}
        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500">Pacote selecionado</p>
            <p className="text-base sm:text-lg font-black text-slate-950">
              {selectedPackage.name} —{' '}
              <span className="text-rose-600 tabular-nums">
                {selectedPackage.credits.toLocaleString('pt-BR')} créditos
              </span>{' '}
              por{' '}
              <span className="font-mono tabular-nums">
                {formatCurrencyBrl(selectedPackage.priceBrl)}
              </span>
            </p>
            {!gatewayReady && (
              <p className="text-xs font-medium text-amber-700">
                Pagamentos online estão temporariamente indisponíveis no momento.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Button
              type="button"
              variant="primary"
              size="lg"
              data-testid="pay-pix-btn"
              disabled={!gatewayReady || creatingMethod !== null}
              onClick={() => void handlePayWithPix()}
              className="cursor-pointer"
            >
              <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
              {creatingMethod === 'pix' ? 'Gerando PIX...' : 'Pagar com PIX'}
            </Button>

            <Button
              type="button"
              variant="default"
              size="lg"
              data-testid="pay-checkout-pro-btn"
              disabled={!gatewayReady || creatingMethod !== null}
              onClick={() => void handlePayWithCheckoutPro()}
              className="cursor-pointer"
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
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-medium text-rose-700"
          >
            {errorMessage}
          </div>
        )}

        {/* Active PIX Payment Box */}
        {activePixOrder && (
          <div
            data-testid="active-pix-panel"
            className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  PIX Mercado Pago · Pedido {activePixOrder.id.slice(-8)}
                </p>
                <h3 className="text-base sm:text-lg font-bold text-slate-950 mt-0.5">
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
                className="cursor-pointer"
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
              <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                +{activePixOrder.credits.toLocaleString('pt-BR')} créditos já disponíveis na sua
                carteira.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                {activePixOrder.qrCodeBase64 &&
                  /^[A-Za-z0-9+/=\s]+$/.test(activePixOrder.qrCodeBase64) && (
                  <div className="md:col-span-4 flex justify-center">
                    <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs">
                      <img
                        src={`data:image/png;base64,${activePixOrder.qrCodeBase64.replace(/\s+/g, '')}`}
                        alt="QR Code PIX Mercado Pago"
                        className="w-48 h-48 object-contain"
                      />
                    </div>
                  </div>
                )}

                <div className={activePixOrder.qrCodeBase64 ? 'md:col-span-8 space-y-3' : 'md:col-span-12 space-y-3'}>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    Abra o app do seu banco, escolha <strong>PIX → Pagar com QR Code</strong> ou
                    copie o código <strong>PIX Copia e Cola</strong> abaixo. A confirmação acontece
                    automaticamente em poucos segundos.
                  </p>

                  {activePixOrder.qrCode && (
                    <div className="space-y-2">
                      <label
                        htmlFor="pix-copy-paste-input"
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                      >
                        PIX Copia e Cola
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          id="pix-copy-paste-input"
                          type="text"
                          readOnly
                          value={activePixOrder.qrCode}
                          className="flex-1 h-10 px-3 rounded-xl border border-slate-300 bg-white font-mono text-xs text-slate-800"
                        />
                        <Button
                          type="button"
                          variant="primary"
                          onClick={() => void handleCopyPixCode(activePixOrder.qrCode!)}
                          className="cursor-pointer shrink-0"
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
            className="rounded-2xl border border-sky-200 bg-sky-50/50 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
          >
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-sky-700">
                Checkout Pro · Mercado Pago
              </p>
              <p className="text-sm font-bold text-slate-950">
                {activeCheckoutOrder.packageName} ({activeCheckoutOrder.credits.toLocaleString('pt-BR')} créditos —{' '}
                {formatCurrencyBrl(activeCheckoutOrder.amountBrl)})
              </p>
              <p className="text-xs text-slate-600">
                Conclua com cartão de crédito, débito ou saldo Mercado Pago e depois clique em
                verificar status.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href={activeCheckoutOrder.checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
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
                className="cursor-pointer h-10"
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

      {/* Payment History Table */}
      <SpotlightCard as="section" aria-label="Histórico de Pagamentos" className="p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-950">Histórico de Pagamentos</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Todas as recargas e pagamentos vinculados à sua conta
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-500 tabular-nums">
            {wallet.orders.length} {wallet.orders.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {wallet.orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
            <Coins className="w-8 h-8 text-slate-400 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-700">Nenhum pagamento registrado ainda</p>
            <p className="text-xs text-slate-500 mt-1">
              Selecione um pacote acima e escolha PIX ou Checkout Pro do Mercado Pago para adicionar
              créditos.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 pr-4">Data</th>
                  <th className="py-2.5 pr-4">Pacote</th>
                  <th className="py-2.5 pr-4">Método</th>
                  <th className="py-2.5 pr-4">Valor</th>
                  <th className="py-2.5 pr-4">Créditos</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {wallet.orders.map((order) => (
                  <tr key={order.id} className="hover:bg-slate-50/80">
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDateTimePtBr(order.createdAt)}
                    </td>
                    <td className="py-3 pr-4 font-semibold text-slate-900 whitespace-nowrap">
                      {order.packageName}
                    </td>
                    <td className="py-3 pr-4 text-slate-600 whitespace-nowrap">
                      {order.method === 'pix' ? 'PIX' : 'Checkout Pro'}
                    </td>
                    <td className="py-3 pr-4 font-mono font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                      {formatCurrencyBrl(order.amountBrl)}
                    </td>
                    <td className="py-3 pr-4 font-mono font-bold text-amber-700 whitespace-nowrap tabular-nums">
                      +{order.credits.toLocaleString('pt-BR')}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold text-xs ${
                          order.status === 'approved'
                            ? 'text-emerald-700'
                            : order.status === 'pending'
                              ? 'text-amber-700'
                              : 'text-rose-700'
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
                        <div className="inline-flex items-center gap-2">
                          {order.method === 'pix' && order.qrCode && (
                            <button
                              type="button"
                              onClick={() => setActivePixOrder(order)}
                              className="text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                            >
                              Ver QR PIX
                            </button>
                          )}
                          {order.method === 'checkout_pro' && order.checkoutUrl && (
                            <a
                              href={order.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold text-sky-600 hover:text-sky-700"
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
                            className="text-xs font-semibold text-slate-700 hover:text-slate-950 cursor-pointer disabled:opacity-50"
                          >
                            {syncingOrderId === order.id ? 'Verificando...' : 'Verificar'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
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
