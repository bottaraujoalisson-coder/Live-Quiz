import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  History,
  Info,
  Lock,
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
  PaymentMethodType,
  UserAccountPublic,
  UserCreditWallet,
} from '../types/account';
import type { LiveConnectionStatus } from '../types/tiktok';
import { createEmptyTimeWallet, formatSecondsHMS } from '../utils/hoursHelpers';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  CREDIT_PACKAGES,
  formatCurrencyBrl,
  getPaymentMethodLabelPtBr,
  getPaymentStatusLabelPtBr,
  type CreditPackage,
} from '../utils/paymentsHelpers';
import {
  detectCardBrandFromBin,
  formatCardNumberDisplay,
  formatCpfDisplay,
  formatExpiryDisplay,
  formatPhoneBrDisplay,
  splitDisplayNameToBuyerParts,
  validateCardFormInputs,
  validateCheckoutPayerInputs,
} from '../utils/mercadoPagoCardHelpers';
import {
  type InstallmentOptionItem,
  getMercadoPagoDeviceSessionId,
  loadMercadoPagoSdkScript,
  loadMercadoPagoSecurityScript,
  resolveCardMetadataAndInstallments,
  tokenizeCardWithMercadoPago,
} from '../utils/mercadoPagoSdk';
import { MercadoPagoBrandStrip } from './MercadoPagoBrandStrip';
import { StudioPageHeader } from './ui/PageShell';
import { Button } from './ui/primitives';
import { SpotlightCard } from './ui/effects';

interface CreditsPaymentsViewProps {
  authToken: string | null;
  account: UserAccountPublic;
  liveStatus?: LiveConnectionStatus;
  initialReturnOrderId?: string | null;
  initialReturnPaymentId?: string | null;
  onAccountUpdated: (account: UserAccountPublic) => void;
  onOpenTutorial?: () => void;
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
  signup_bonus: { label: 'Bônus de Primeiro Cadastro', colorClass: 'text-emerald-300' },
  session_start: { label: 'Início de Live', colorClass: 'text-sky-300' },
  session_pause: { label: 'Pausa (Reconexão)', colorClass: 'text-amber-300' },
  session_resume: { label: 'Sessão Recuperada', colorClass: 'text-emerald-300' },
  session_end: { label: 'Live Encerrada', colorClass: 'text-slate-300' },
  session_exhausted: { label: 'Saldo Zerado', colorClass: 'text-rose-400' },
  admin_adjustment: { label: 'Ajuste Administrativo', colorClass: 'text-amber-300' },
  admin_zero: { label: 'Zeramento Administrativo', colorClass: 'text-rose-400' },
  credit_purchase: { label: 'Plano Aprovado', colorClass: 'text-emerald-300' },
};

export function CreditsPaymentsView({
  authToken,
  account,
  liveStatus = 'idle',
  initialReturnOrderId,
  initialReturnPaymentId,
  onAccountUpdated,
  onOpenTutorial,
}: CreditsPaymentsViewProps) {
  const [packages, setPackages] = useState<readonly CreditPackage[]>(CREDIT_PACKAGES);
  const [wallet, setWallet] = useState<UserCreditWallet>(account.wallet);
  const [gatewayReady, setGatewayReady] = useState<boolean>(true);
  const [mpPublicKey, setMpPublicKey] = useState<string | null>(null);
  const [sandboxMode, setSandboxMode] = useState<boolean>(false);
  const [loadingWallet, setLoadingWallet] = useState(false);
  const [selectedPackageId, setSelectedPackageId] = useState<string>('plan_6h');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>('pix');
  const [creatingPix, setCreatingPix] = useState<boolean>(false);
  const [processingCard, setProcessingCard] = useState<boolean>(false);
  const [syncingOrderId, setSyncingOrderId] = useState<string | null>(null);
  const [activePixOrder, setActivePixOrder] = useState<CreditPaymentOrder | null>(null);
  const [activeCardResult, setActiveCardResult] = useState<{
    order: CreditPaymentOrder;
    message: string;
  } | null>(null);
  const [copiedPixCode, setCopiedPixCode] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const checkoutBoxRef = useRef<HTMLDivElement | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);
  const activePixPanelRef = useRef<HTMLDivElement | null>(null);
  const activeCardResultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (errorMessage) {
      errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [errorMessage]);

  useEffect(() => {
    if (activePixOrder) {
      activePixPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activePixOrder?.id]);

  useEffect(() => {
    if (activeCardResult) {
      activeCardResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [activeCardResult?.order.id]);

  // Complete Buyer / Payer Data (required for Mercado Pago Quality & Anti-Fraud)
  const initialBuyerName = splitDisplayNameToBuyerParts(account.displayName);
  const [buyerFirstName, setBuyerFirstName] = useState(initialBuyerName.firstName);
  const [buyerLastName, setBuyerLastName] = useState(initialBuyerName.lastName);
  const [buyerEmail, setBuyerEmail] = useState(account.email || '');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerCpf, setBuyerCpf] = useState('');

  // Transparent Checkout Card Form State
  const [cardNumber, setCardNumber] = useState('');
  const [cardholderName, setCardholderName] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [installments, setInstallments] = useState<number>(1);
  const [installmentOptions, setInstallmentOptions] = useState<InstallmentOptionItem[]>([]);
  const [resolvedCardMethodId, setResolvedCardMethodId] = useState<string | null>(null);
  const [resolvedIssuerId, setResolvedIssuerId] = useState<string | null>(null);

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
            sandboxMode?: boolean;
            publicKey?: string;
            packages?: CreditPackage[];
            wallet?: UserCreditWallet;
            account?: UserAccountPublic;
          }
        | null;
      if (res.ok && data?.ok) {
        setGatewayReady(Boolean(data.configured));
        setSandboxMode(Boolean(data.sandboxMode));
        setMpPublicKey(typeof data.publicKey === 'string' && data.publicKey.trim() ? data.publicKey.trim() : null);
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
        if (data.order) {
          const updatedOrder = data.order;
          setActivePixOrder((prev) => (prev && prev.id === updatedOrder.id ? updatedOrder : prev));
          setActiveCardResult((prev) =>
            prev && prev.order.id === updatedOrder.id
              ? {
                  order: updatedOrder,
                  message:
                    updatedOrder.status === 'approved'
                      ? 'Pagamento aprovado! Suas horas já foram liberadas na conta.'
                      : `Status atualizado: ${getPaymentStatusLabelPtBr(updatedOrder.status)}.`,
                }
              : prev,
          );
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
    [buildHeaders, onAccountUpdated],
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

  // Always load official Mercado Pago SDK v2 and Anti-Fraud security.js (view="checkout")
  // so MP_DEVICE_SESSION_ID is captured for every PIX and Card checkout attempt.
  useEffect(() => {
    void loadMercadoPagoSecurityScript('checkout').catch(() => {});
    void loadMercadoPagoSdkScript().catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedPackage) return;
    const digits = cardNumber.replace(/\D/g, '');
    const defaultOpt: InstallmentOptionItem[] = [
      {
        installments: 1,
        label: `1x de ${formatCurrencyBrl(selectedPackage.priceBrl)} (à vista)`,
      },
    ];
    if (!mpPublicKey || digits.length < 6) {
      const brand = detectCardBrandFromBin(digits);
      setResolvedCardMethodId(brand?.id ?? null);
      setResolvedIssuerId(null);
      setInstallmentOptions(defaultOpt);
      setInstallments(1);
      return;
    }

    let cancelled = false;
    void resolveCardMetadataAndInstallments({
      publicKey: mpPublicKey,
      bin: digits.slice(0, 8),
      amountBrl: selectedPackage.priceBrl,
    }).then((meta) => {
      if (cancelled) return;
      setResolvedCardMethodId(meta.paymentMethodId);
      setResolvedIssuerId(meta.issuerId);
      setInstallmentOptions(meta.installmentOptions);
      if (!meta.installmentOptions.some((o) => o.installments === installments)) {
        setInstallments(meta.installmentOptions[0]?.installments ?? 1);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [cardNumber, installments, mpPublicKey, selectedPackage]);

  const createClientIdempotencyUuid = (): string | undefined => {
    try {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
      }
    } catch {
      // Server will generate a fresh UUID v4 fallback
    }
    return undefined;
  };

  const handlePayWithPix = async () => {
    if (!selectedPackage) return;
    setErrorMessage(null);
    setActiveCardResult(null);

    const payerValidation = validateCheckoutPayerInputs({
      firstName: buyerFirstName,
      lastName: buyerLastName,
      email: buyerEmail,
      phone: buyerPhone,
      cpf: buyerCpf,
    });
    if (!payerValidation.valid) {
      setErrorMessage(payerValidation.error || 'Preencha todos os dados do comprador para continuar.');
      return;
    }

    setCreatingPix(true);
    try {
      const deviceId =
        getMercadoPagoDeviceSessionId() ||
        (await loadMercadoPagoSecurityScript('checkout').catch(() => null));
      const idempotencyKey = createClientIdempotencyUuid();

      const res = await fetch('/api/payments/pix', {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...buildHeaders(true),
          ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
          ...(deviceId ? { 'X-meli-session-id': deviceId } : {}),
        },
        body: JSON.stringify({
          packageId: selectedPackage.id,
          ...(deviceId ? { deviceId } : {}),
          ...(idempotencyKey ? { idempotencyKey } : {}),
          payer: {
            first_name: payerValidation.firstName,
            last_name: payerValidation.lastName,
            email: payerValidation.email,
            phone: {
              area_code: payerValidation.phoneAreaCode,
              number: payerValidation.phoneNumber,
            },
            identification: {
              type: 'CPF',
              number: payerValidation.cleanCpf,
            },
          },
        }),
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
      setActivePixOrder(data.order);
      toast.success('QR Code PIX gerado pelo Mercado Pago. Escaneie ou copie o código para pagar.');
    } catch {
      setErrorMessage('Falha de conexão ao gerar PIX. Tente novamente.');
    } finally {
      setCreatingPix(false);
    }
  };

  const handlePayWithCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPackage) return;
    setErrorMessage(null);
    setActivePixOrder(null);

    if (!mpPublicKey) {
      setErrorMessage('Chave pública do Mercado Pago não configurada para pagamentos com cartão.');
      return;
    }

    const payerValidation = validateCheckoutPayerInputs({
      firstName: buyerFirstName,
      lastName: buyerLastName,
      email: buyerEmail,
      phone: buyerPhone,
      cpf: buyerCpf,
    });
    if (!payerValidation.valid) {
      setErrorMessage(payerValidation.error || 'Preencha todos os dados do comprador para continuar.');
      return;
    }

    const validation = validateCardFormInputs({
      cardNumber,
      cardholderName,
      expiry: cardExpiry,
      securityCode: cardCvv,
      payerCpf: payerValidation.cleanCpf,
    });
    if (!validation.valid) {
      setErrorMessage(validation.error || 'Revise os dados do cartão.');
      return;
    }

    setProcessingCard(true);
    try {
      const deviceId =
        getMercadoPagoDeviceSessionId() ||
        (await loadMercadoPagoSecurityScript('checkout').catch(() => null));
      const idempotencyKey = createClientIdempotencyUuid();

      const tokenized = await tokenizeCardWithMercadoPago({
        publicKey: mpPublicKey,
        cardNumber: validation.cleanCardNumber,
        cardholderName: validation.cleanCardholderName,
        expirationMonth: validation.expirationMonth,
        expirationYear: validation.expirationYear,
        securityCode: validation.cleanSecurityCode,
        cpf: validation.cleanCpf,
      });

      let methodId = resolvedCardMethodId || detectCardBrandFromBin(validation.cleanCardNumber)?.id || '';
      let issuerId = resolvedIssuerId || '';
      if (!methodId) {
        const meta = await resolveCardMetadataAndInstallments({
          publicKey: mpPublicKey,
          bin: validation.cleanCardNumber.slice(0, 8),
          amountBrl: selectedPackage.priceBrl,
        });
        methodId = meta.paymentMethodId || '';
        issuerId = meta.issuerId || '';
      }

      const res = await fetch('/api/payments/card', {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...buildHeaders(true),
          ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
          ...(deviceId ? { 'X-meli-session-id': deviceId } : {}),
        },
        body: JSON.stringify({
          packageId: selectedPackage.id,
          token: tokenized.token,
          paymentMethodId: methodId || undefined,
          issuerId: issuerId || undefined,
          installments,
          payerCpf: validation.cleanCpf,
          cardLastFour: tokenized.lastFour,
          ...(deviceId ? { deviceId } : {}),
          ...(idempotencyKey ? { idempotencyKey } : {}),
          payer: {
            first_name: payerValidation.firstName,
            last_name: payerValidation.lastName,
            email: payerValidation.email,
            phone: {
              area_code: payerValidation.phoneAreaCode,
              number: payerValidation.phoneNumber,
            },
            identification: {
              type: 'CPF',
              number: payerValidation.cleanCpf,
            },
          },
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | {
            ok?: boolean;
            order?: CreditPaymentOrder;
            wallet?: UserCreditWallet;
            account?: UserAccountPublic;
            newlyCredited?: boolean;
            statusMessage?: string;
            error?: string;
          }
        | null;

      if (!res.ok || !data?.ok || !data.order) {
        setErrorMessage(data?.error || 'Não foi possível processar o pagamento com cartão.');
        return;
      }

      if (data.wallet) setWallet(data.wallet);
      if (data.account) onAccountUpdated(data.account);
      const message =
        data.statusMessage ||
        (data.order.status === 'approved'
          ? 'Pagamento aprovado! Suas horas já foram liberadas na conta.'
          : `Status do pagamento: ${getPaymentStatusLabelPtBr(data.order.status)}.`);
      setActiveCardResult({ order: data.order, message });

      if (data.order.status === 'approved') {
        const addedHours = data.order.hours || data.order.credits;
        toast.success(
          `Cartão aprovado! +${addedHours} ${addedHours === 1 ? 'hora liberada' : 'horas liberadas'} na conta.`,
        );
        setCardCvv('');
      } else if (data.order.status === 'pending') {
        toast.info(message);
      } else {
        toast.error(message);
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Falha ao processar cartão com o Mercado Pago. Verifique os dados e tente novamente.',
      );
    } finally {
      setProcessingCard(false);
    }
  };

  const handleCopyPixCode = async (code: string) => {
    const copied = await copyTextToClipboard(code);
    if (copied) {
      setCopiedPixCode(true);
      toast.success('Código PIX Copia e Cola copiado.');
      window.setTimeout(() => setCopiedPixCode(false), 2000);
    } else {
      toast.error('Não foi possível copiar automaticamente. Toque no campo abaixo para selecionar e copiar.');
    }
  };

  const approvedCount = wallet.orders.filter((o) => o.status === 'approved').length;
  const activeSession = timeWallet.activeSession;
  const isAdmin = Boolean(account.isAdmin || account.unlimitedAccess);

  return (
    <section
      aria-label="Gerenciamento de Horas, Créditos e Pagamentos"
      data-testid="credits-payments-view"
      className="space-y-5 sm:space-y-6"
    >
      <StudioPageHeader
        eyebrow="Carteira · Horas de Transmissão"
        title="Horas e Créditos"
        description="Acompanhe seu saldo em tempo real, recarregue via PIX ou Cartão sem mensalidade e consulte seu histórico."
        onOpenTutorial={onOpenTutorial}
        tutorialLabel="Como funcionam as horas?"
        actions={
          <button
            type="button"
            onClick={() => void loadWallet()}
            disabled={loadingWallet}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border border-white/15 bg-[#121726] hover:bg-[#1A2136] text-xs font-bold text-slate-200 hover:text-white transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loadingWallet ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Atualizar</span>
          </button>
        }
      />

      {/* 1. Live Hours Management Hero Card */}
      <div className="rounded-2xl bg-[#121726] text-white border border-white/10 p-4 sm:p-6 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
              <Timer className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Saldo de Horas para Lives</span>
              {isAdmin && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-[#00D8FF]/15 border border-[#00D8FF]/35 text-[10px] font-extrabold text-[#7CEBFF]">
                  Acesso Total Admin · Sem Limite
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <p
                data-testid="wallet-hours-balance"
                className={`font-mono text-3xl sm:text-5xl font-black tracking-tight tabular-nums ${
                  !isAdmin && timeWallet.availableSeconds <= 0
                    ? 'text-rose-400'
                    : 'text-emerald-300'
                }`}
              >
                {isAdmin ? '∞ Ilimitado' : formatSecondsHMS(timeWallet.availableSeconds)}
              </p>
              <span className="text-sm sm:text-base font-semibold text-slate-300">
                {isAdmin ? 'acesso total administrativo' : 'horas disponíveis'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
              {isAdmin
                ? 'Conta administradora possui acesso total a todas as ferramentas, jogos e transmissões ao vivo sem limite de horas.'
                : 'Novos usuários recebem 1 hora de LIVE gratuita no primeiro cadastro. A contagem é controlada pelo servidor e pausas por oscilação de internet não descontam seu saldo.'}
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
              <p className="font-mono text-lg sm:text-xl font-bold text-[#00D8FF] tabular-nums mt-0.5">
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
          <div className="mt-5 rounded-xl bg-[#090C15]/85 border border-emerald-500/30 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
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
                <strong className="text-[#00D8FF]">{formatSecondsHMS(activeSession.billedSeconds)}</strong>
              </span>
              <span className="text-slate-400">
                Reconexões: <strong className="text-white">{activeSession.reconnectCount}</strong>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 2. Mercado Pago Credits Summary */}
      <div className="rounded-2xl bg-[#121726] text-white border border-white/10 p-4 sm:p-6 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
              <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Resumo de Compras · Mercado Pago</span>
            </div>
            <div className="flex items-baseline gap-3">
              <h2
                data-testid="wallet-credit-balance"
                className={`font-display text-3xl sm:text-4xl font-black tracking-tight tabular-nums ${
                  isAdmin ? 'text-emerald-300' : 'text-white'
                }`}
              >
                {isAdmin ? '∞' : wallet.totalPurchasedCredits.toLocaleString('pt-BR')}
              </h2>
              <span className="text-sm sm:text-base font-bold text-slate-300">
                {isAdmin
                  ? 'horas ilimitadas (Admin)'
                  : wallet.totalPurchasedCredits === 1
                    ? 'hora contratada'
                    : 'horas contratadas'}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-xl">
              {isAdmin
                ? 'Como administrador, você não possui limite de horas. Os planos abaixo continuam disponíveis caso deseje testar fluxos do Mercado Pago.'
                : 'Contrate horas de transmissão via PIX instantâneo ou Cartão de Crédito com Checkout Transparente do Mercado Pago.'}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-6 border-t lg:border-t-0 lg:border-l border-white/10 pt-4 lg:pt-0 lg:pl-8 shrink-0">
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
            <div className="col-span-2 sm:col-span-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Aprovados
              </p>
              <p className="font-mono text-lg sm:text-xl font-bold text-[#00D8FF] tabular-nums mt-0.5">
                {approvedCount}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
            Pagamento processado em ambiente criptografado pelo Mercado Pago
            {sandboxMode && (
              <span
                data-testid="mp-sandbox-badge"
                className="ml-2 inline-flex items-center px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-400/35 text-[10px] font-bold uppercase tracking-wider text-amber-300"
              >
                Ambiente de Teste
              </span>
            )}
          </span>
        </div>
      </div>

      {/* 3. Paid Live Duration Plans Grid */}
      <SpotlightCard as="section" aria-label="Planos de Horas de Live" className="p-4 sm:p-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
              Tabela Oficial de Planos Pagos · Descontos Progressivos
            </p>
            <h2 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white mt-0.5">
              Escolha seu plano de horas para transmitir
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-300">
            Referência: R$ 0,99/hora · Descontos progressivos de 5% OFF a 25% OFF · PIX ou Cartão
          </span>
        </div>

        <div
          data-testid="progressive-discount-notice"
          className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 px-4 py-2.5 text-xs sm:text-sm text-emerald-200 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            <strong className="text-white">Descontos progressivos automáticos:</strong> quanto maior o pacote de horas, menor o valor por hora (até <strong className="text-emerald-300">25% OFF</strong> no plano de 48 horas).
          </span>
          <span className="text-[11px] font-semibold text-amber-300">
            48 horas = Maior Economia
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {packages.map((pkg) => {
            const isSelected = selectedPackage.id === pkg.id;
            const hasDiscount = pkg.discountPercent > 0;
            const isFeatured = Boolean(pkg.featured);
            const originalBrl =
              typeof pkg.originalPriceBrl === 'number' && pkg.originalPriceBrl > pkg.priceBrl
                ? pkg.originalPriceBrl
                : null;

            return (
              <button
                key={pkg.id}
                type="button"
                data-testid={`credit-pack-${pkg.id}`}
                onClick={() => setSelectedPackageId(pkg.id)}
                aria-pressed={isSelected}
                className={`text-left rounded-2xl p-4 sm:p-5 border transition-all flex flex-col justify-between gap-4 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF] ${
                  isSelected
                    ? isFeatured
                      ? 'border-emerald-400 bg-gradient-to-b from-emerald-950/45 to-[#161D31] ring-2 ring-emerald-400/40 shadow-xl'
                      : 'border-rose-500 bg-rose-950/30 ring-1 ring-rose-500/30 shadow-lg'
                    : isFeatured
                      ? 'border-emerald-400/60 bg-gradient-to-b from-emerald-950/25 to-[#161D31] hover:border-emerald-400 shadow-lg'
                      : 'border-white/10 bg-[#161D31] hover:border-white/25'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 min-h-[24px]">
                    <span
                      data-testid={`plan-discount-${pkg.id}`}
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-extrabold border ${
                        hasDiscount
                          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                          : 'bg-white/5 border-white/15 text-slate-300'
                      }`}
                    >
                      {hasDiscount ? `${pkg.discountLabel} OFF` : 'Sem desconto'}
                    </span>
                    {isFeatured ? (
                      <span
                        data-testid={`plan-featured-badge-${pkg.id}`}
                        className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-slate-950"
                      >
                        <Sparkles className="w-3 h-3" aria-hidden="true" />
                        {pkg.badge || 'Maior Economia'}
                      </span>
                    ) : pkg.badge ? (
                      <span className="inline-flex items-center text-[11px] font-bold text-emerald-400">
                        {pkg.badge}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <Clock className="w-5 h-5 text-amber-400 shrink-0 self-center" aria-hidden="true" />
                      <span className="font-display text-2xl sm:text-3xl font-black text-white tabular-nums">
                        {pkg.name}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{pkg.subtitle}</p>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      Valor final
                    </span>
                    <div className="text-right">
                      {originalBrl !== null && (
                        <span
                          data-testid={`plan-original-${pkg.id}`}
                          className="mr-2 font-mono text-xs text-slate-400 line-through tabular-nums"
                        >
                          {formatCurrencyBrl(originalBrl)}
                        </span>
                      )}
                      <span
                        data-testid={`plan-total-${pkg.id}`}
                        className={`font-mono text-xl sm:text-2xl font-black tabular-nums ${
                          isFeatured ? 'text-emerald-300' : 'text-white'
                        }`}
                      >
                        {formatCurrencyBrl(pkg.priceBrl)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-400">Valor por hora</span>
                    <span
                      data-testid={`plan-hourly-${pkg.id}`}
                      className="font-mono text-sm font-bold text-emerald-300 tabular-nums"
                    >
                      {formatCurrencyBrl(pkg.hourlyRateBrl)}/h
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Mobile quick jump bar to checkout */}
        <div className="sm:hidden rounded-xl border border-[#FF1E56]/30 bg-[#161D31] p-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-slate-400">Selecionado</p>
            <p className="text-sm font-black text-white truncate">
              {selectedPackage.name} ·{' '}
              <span className="font-mono text-emerald-300">
                {formatCurrencyBrl(selectedPackage.priceBrl)}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              checkoutBoxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 rounded-xl bg-[#FF1E56] text-white text-xs font-bold shrink-0 active:scale-[0.98] touch-manipulation cursor-pointer"
          >
            <span>Pagar</span>
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Recipient Identification & Transparency Notice */}
        <div
          data-testid="payment-recipient-notice"
          className="rounded-2xl border border-sky-400/35 bg-sky-950/25 p-4 sm:p-5 flex items-start gap-3.5"
        >
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0 mt-0.5">
            <Info className="w-5 h-5 text-sky-300" aria-hidden="true" />
          </div>
          <div className="space-y-1.5 text-xs sm:text-sm leading-relaxed">
            <h3 className="font-bold text-white text-sm sm:text-base">
              Informação importante sobre o pagamento
            </h3>
            <p className="text-slate-200">
              Para sua segurança e transparência, informamos que o pagamento será realizado em nome
              de <strong className="text-white font-bold">Alisson Araújo Bott</strong>, responsável
              pelo desenvolvimento e pela criação da plataforma Level Up Live.
            </p>
            <p className="text-slate-300">
              Essa identificação corresponde ao responsável pela plataforma. Após a confirmação do
              pagamento, seu plano será liberado conforme as condições da contratação.
            </p>
          </div>
        </div>

        {/* Selected Plan Checkout Box (Checkout Transparente: PIX + Cartão de Crédito) */}
        <div
          ref={checkoutBoxRef}
          className="scroll-mt-24 rounded-2xl bg-[#161D31] border border-white/10 p-4 sm:p-5 space-y-5"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-400">Plano selecionado para pagamento</p>
              <p className="text-base sm:text-lg font-black text-white">
                <span className="text-rose-400 tabular-nums">{selectedPackage.name}</span> por{' '}
                <span
                  data-testid="selected-plan-checkout-total"
                  className="font-mono tabular-nums text-emerald-300"
                >
                  {formatCurrencyBrl(selectedPackage.priceBrl)}
                </span>{' '}
                <span className="text-xs sm:text-sm font-semibold text-slate-300">
                  ({formatCurrencyBrl(selectedPackage.hourlyRateBrl)}/h ·{' '}
                  {selectedPackage.discountPercent > 0
                    ? `${selectedPackage.discountLabel} OFF`
                    : 'Sem desconto'}
                  )
                </span>
              </p>
              {!gatewayReady && (
                <p className="text-xs font-medium text-amber-300">
                  Pagamentos online estão temporariamente indisponíveis no momento.
                </p>
              )}
            </div>

            {/* Method Selector Tabs */}
            <div
              role="tablist"
              aria-label="Forma de pagamento Mercado Pago"
              className="grid grid-cols-2 w-full sm:inline-flex sm:w-auto rounded-xl border border-white/10 bg-[#090C15] p-1 gap-1 self-stretch sm:self-start lg:self-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={paymentMethod === 'pix'}
                data-testid="payment-method-pix-tab"
                onClick={() => {
                  setPaymentMethod('pix');
                  setActiveCardResult(null);
                  setErrorMessage(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors active:scale-[0.98] touch-manipulation cursor-pointer ${
                  paymentMethod === 'pix'
                    ? 'bg-emerald-600 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">PIX Instantâneo</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={paymentMethod === 'credit_card'}
                data-testid="payment-method-card-tab"
                disabled={!mpPublicKey}
                onClick={() => {
                  setPaymentMethod('credit_card');
                  setActivePixOrder(null);
                  setErrorMessage(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] px-2.5 sm:px-4 rounded-lg text-xs sm:text-sm font-bold transition-colors active:scale-[0.98] touch-manipulation cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  paymentMethod === 'credit_card'
                    ? 'bg-[#FF1E56] text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Cartão de Crédito</span>
              </button>
            </div>
          </div>

          {/* Official Mercado Pago & Payment Methods Brand Strip */}
          <MercadoPagoBrandStrip />

          {/* Complete Buyer Information Form (shared for PIX and Card) */}
          <div
            data-testid="checkout-buyer-fields"
            className="pt-3 border-t border-white/10 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Dados do comprador
              </h3>
              <span className="text-[11px] text-slate-400">
                Usados na validação antifraude e emissão do comprovante Mercado Pago
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3.5">
              <div className="lg:col-span-3 space-y-1.5">
                <label
                  htmlFor="buyer-first-name-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  Nome
                </label>
                <input
                  id="buyer-first-name-input"
                  data-testid="buyer-first-name-input"
                  type="text"
                  autoComplete="given-name"
                  maxLength={60}
                  value={buyerFirstName}
                  onChange={(e) => setBuyerFirstName(e.target.value)}
                  placeholder="Seu nome"
                  className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="lg:col-span-3 space-y-1.5">
                <label
                  htmlFor="buyer-last-name-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  Sobrenome
                </label>
                <input
                  id="buyer-last-name-input"
                  data-testid="buyer-last-name-input"
                  type="text"
                  autoComplete="family-name"
                  maxLength={60}
                  value={buyerLastName}
                  onChange={(e) => setBuyerLastName(e.target.value)}
                  placeholder="Seu sobrenome"
                  className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="lg:col-span-6 space-y-1.5">
                <label
                  htmlFor="buyer-email-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  E-mail
                </label>
                <input
                  id="buyer-email-input"
                  data-testid="buyer-email-input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  maxLength={160}
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="voce@email.com"
                  className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="lg:col-span-6 space-y-1.5">
                <label
                  htmlFor="buyer-phone-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  Telefone (DDD + número)
                </label>
                <input
                  id="buyer-phone-input"
                  data-testid="buyer-phone-input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  maxLength={15}
                  value={buyerPhone}
                  onChange={(e) => setBuyerPhone(formatPhoneBrDisplay(e.target.value))}
                  placeholder="(11) 99999-9999"
                  className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] font-mono text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div className="lg:col-span-6 space-y-1.5">
                <label
                  htmlFor="buyer-cpf-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                >
                  CPF do pagador
                </label>
                <input
                  id="buyer-cpf-input"
                  data-testid="buyer-cpf-input"
                  type="text"
                  inputMode="numeric"
                  enterKeyHint={paymentMethod === 'pix' ? 'done' : 'next'}
                  maxLength={14}
                  value={buyerCpf}
                  onChange={(e) => setBuyerCpf(formatCpfDisplay(e.target.value))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && paymentMethod === 'pix') {
                      e.preventDefault();
                      e.currentTarget.blur();
                      if (gatewayReady && !creatingPix) void handlePayWithPix();
                    }
                  }}
                  placeholder="000.000.000-00"
                  className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] font-mono text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
          </div>

          {paymentMethod === 'pix' ? (
            <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                Gere o código PIX Copia e Cola ou QR Code pelo Mercado Pago e pague no app do seu
                banco. A liberação das horas é automática em segundos.
              </p>
              <Button
                type="button"
                variant="primary"
                size="lg"
                data-testid="pay-pix-btn"
                disabled={!gatewayReady || creatingPix}
                onClick={() => void handlePayWithPix()}
                className="w-full sm:w-auto shrink-0"
              >
                <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                {creatingPix ? 'Gerando PIX...' : 'Pagar com PIX'}
              </Button>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handlePayWithCard(e)}
              data-testid="transparent-card-form"
              className="pt-4 border-t border-white/10 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-300">
                  <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                  Dados do cartão — tokenização criptografada direto com o Mercado Pago
                </span>
                {(() => {
                  const brand = detectCardBrandFromBin(cardNumber);
                  return brand ? (
                    <span
                      data-testid="detected-card-brand"
                      className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-bold text-white"
                    >
                      {brand.label}
                    </span>
                  ) : null;
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 space-y-1.5">
                  <label
                    htmlFor="card-number-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Número do cartão
                  </label>
                  <input
                    id="card-number-input"
                    data-testid="card-number-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    maxLength={19}
                    value={cardNumber}
                    onChange={(e) => setCardNumber(formatCardNumberDisplay(e.target.value))}
                    placeholder="0000 0000 0000 0000"
                    className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] font-mono text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="lg:col-span-6 space-y-1.5">
                  <label
                    htmlFor="card-holder-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Nome do titular (como no cartão)
                  </label>
                  <input
                    id="card-holder-input"
                    data-testid="card-holder-input"
                    type="text"
                    autoComplete="cc-name"
                    maxLength={64}
                    value={cardholderName}
                    onChange={(e) => setCardholderName(e.target.value)}
                    placeholder="Ex.: MARIA SILVA"
                    className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-6 grid grid-cols-2 gap-3 sm:gap-4">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="card-expiry-input"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                    >
                      Validade (MM/AA)
                    </label>
                    <input
                      id="card-expiry-input"
                      data-testid="card-expiry-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-exp"
                      maxLength={5}
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(formatExpiryDisplay(e.target.value))}
                      placeholder="MM/AA"
                      className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] font-mono text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="card-cvv-input"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                    >
                      CVV
                    </label>
                    <input
                      id="card-cvv-input"
                      data-testid="card-cvv-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      maxLength={4}
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="123"
                      className="w-full min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#090C15] font-mono text-base sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-rose-500"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2 lg:col-span-6 space-y-1.5">
                  <label
                    htmlFor="card-installments-select"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
                  >
                    Parcelamento
                  </label>
                  <select
                    id="card-installments-select"
                    data-testid="card-installments-select"
                    value={installments}
                    onChange={(e) => setInstallments(Number(e.target.value) || 1)}
                    className="w-full min-h-[44px] h-11 px-3 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm text-white focus:outline-none focus:border-rose-500"
                  >
                    {(installmentOptions.length > 0
                      ? installmentOptions
                      : [
                          {
                            installments: 1,
                            label: `1x de ${formatCurrencyBrl(selectedPackage.priceBrl)} (à vista)`,
                          },
                        ]
                    ).map((opt) => (
                      <option key={opt.installments} value={opt.installments}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
                <p className="text-xs text-slate-400">
                  Total:{' '}
                  <strong className="font-mono text-white">
                    {formatCurrencyBrl(selectedPackage.priceBrl)}
                  </strong>{' '}
                  em{' '}
                  <strong className="text-emerald-300">
                    {installments}x
                  </strong>{' '}
                  para liberar <strong className="text-white">{selectedPackage.name}</strong>
                </p>

                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  data-testid="pay-card-btn"
                  disabled={!gatewayReady || !mpPublicKey || processingCard}
                  className="w-full sm:w-auto shrink-0"
                >
                  <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {processingCard ? 'Processando pagamento...' : 'Pagar com Cartão'}
                </Button>
              </div>
            </form>
          )}
        </div>

        {errorMessage && (
          <div
            ref={errorBannerRef}
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-950/40 px-4 py-3 text-xs sm:text-sm font-medium text-rose-200"
          >
            {errorMessage}
          </div>
        )}

        {/* Active Card Payment Result Box */}
        {activeCardResult && (
          <div
            ref={activeCardResultRef}
            data-testid="active-card-result"
            className={`rounded-2xl border p-5 sm:p-6 space-y-3 ui-fade-up ${
              activeCardResult.order.status === 'approved'
                ? 'border-emerald-500/35 bg-emerald-950/25'
                : activeCardResult.order.status === 'pending'
                  ? 'border-amber-500/35 bg-amber-950/25'
                  : 'border-rose-500/35 bg-rose-950/25'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  Cartão Mercado Pago · Pedido {activeCardResult.order.id.slice(-8)}
                  {activeCardResult.order.cardLastFour
                    ? ` · Final ${activeCardResult.order.cardLastFour}`
                    : ''}
                </p>
                <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                  {activeCardResult.order.status === 'approved'
                    ? 'Pagamento com cartão aprovado!'
                    : activeCardResult.order.status === 'pending'
                      ? 'Pagamento em processamento'
                      : 'Pagamento não aprovado'}
                </h3>
              </div>

              {activeCardResult.order.status === 'pending' && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={syncingOrderId === activeCardResult.order.id}
                  onClick={() =>
                    void handleSyncOrder(
                      activeCardResult.order.id,
                      activeCardResult.order.mpPaymentId,
                      false,
                    )
                  }
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      syncingOrderId === activeCardResult.order.id ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  />
                  {syncingOrderId === activeCardResult.order.id
                    ? 'Verificando...'
                    : 'Verificar status'}
                </Button>
              )}
            </div>

            <div className="flex items-start gap-2.5 text-sm font-medium text-slate-100">
              {activeCardResult.order.status === 'approved' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              ) : activeCardResult.order.status === 'pending' ? (
                <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <div className="space-y-2">
                <p>{activeCardResult.message}</p>
                {activeCardResult.order.status === 'pending' && (
                  <p className="text-xs text-amber-200/85">
                    Você pode acompanhar a confirmação clicando em “Verificar status” ou aguardar a
                    notificação automática do Mercado Pago.
                  </p>
                )}
                {activeCardResult.order.status !== 'approved' &&
                  activeCardResult.order.status !== 'pending' && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setActiveCardResult(null);
                          setCardCvv('');
                        }}
                      >
                        Revisar dados e tentar novamente
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setActiveCardResult(null);
                          setPaymentMethod('pix');
                        }}
                      >
                        <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                        Pagar com PIX instantâneo
                      </Button>
                    </div>
                  )}
              </div>
            </div>
          </div>
        )}

        {/* Active PIX Payment Box */}
        {activePixOrder && (
          <div
            ref={activePixPanelRef}
            data-testid="active-pix-panel"
            className={`rounded-2xl border p-5 sm:p-6 space-y-4 ui-fade-up ${
              activePixOrder.status === 'approved'
                ? 'border-emerald-500/35 bg-emerald-950/25'
                : activePixOrder.status === 'pending'
                  ? 'border-emerald-500/35 bg-emerald-950/25'
                  : 'border-rose-500/35 bg-rose-950/25'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p
                  className={`text-xs font-bold uppercase tracking-wider ${
                    activePixOrder.status === 'approved' || activePixOrder.status === 'pending'
                      ? 'text-emerald-400'
                      : 'text-rose-300'
                  }`}
                >
                  PIX Mercado Pago · Pedido {activePixOrder.id.slice(-8)}
                </p>
                <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">
                  {activePixOrder.status === 'approved'
                    ? 'Pagamento PIX confirmado!'
                    : activePixOrder.status === 'pending'
                      ? `Pague ${formatCurrencyBrl(activePixOrder.amountBrl)} via PIX`
                      : `Pagamento PIX ${getPaymentStatusLabelPtBr(activePixOrder.status).toLowerCase()}`}
                </h3>
              </div>

              {activePixOrder.status === 'pending' && (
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
              )}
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
            ) : activePixOrder.status !== 'pending' ? (
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-sm text-rose-100">
                <div className="flex items-start gap-2.5">
                  <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>
                    Este QR Code PIX não foi concluído ({getPaymentStatusLabelPtBr(activePixOrder.status)}).
                    Você pode gerar um novo QR Code ou tentar via cartão de crédito.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setActivePixOrder(null);
                    void handlePayWithPix();
                  }}
                  className="shrink-0"
                >
                  <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                  Gerar novo PIX
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                {activePixOrder.qrCodeBase64 &&
                  /^[A-Za-z0-9+/=\s]+$/.test(activePixOrder.qrCodeBase64) && (
                    <div className="order-2 md:order-1 md:col-span-4 flex flex-col items-center gap-2">
                      <div className="bg-white p-3 rounded-2xl border border-white/20 shadow-md">
                        <img
                          src={`data:image/png;base64,${activePixOrder.qrCodeBase64.replace(/\s+/g, '')}`}
                          alt="QR Code PIX Mercado Pago"
                          className="w-44 h-44 sm:w-48 sm:h-48 object-contain"
                        />
                      </div>
                      <span className="text-[11px] text-slate-400 md:hidden">
                        Ou escaneie com outro celular
                      </span>
                    </div>
                  )}

                <div
                  className={
                    activePixOrder.qrCodeBase64
                      ? 'order-1 md:order-2 md:col-span-8 space-y-3'
                      : 'md:col-span-12 space-y-3'
                  }
                >
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    No celular, toque em <strong className="text-white">Copiar código PIX</strong> e
                    cole no app do seu banco em <strong className="text-white">PIX → Copia e Cola</strong>.
                    A confirmação acontece automaticamente em poucos segundos.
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
                          inputMode="none"
                          value={activePixOrder.qrCode}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-h-[44px] h-11 sm:h-10 px-3 rounded-xl border border-white/15 bg-[#090C15] font-mono text-base sm:text-xs text-slate-200"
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
      </SpotlightCard>

      {/* 4. Hours Usage History & Audit Trail */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <SpotlightCard
          as="section"
          aria-label="Histórico de Sessões e Horas"
          className="p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                Histórico de Consumo por Live
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Tempo efetivamente utilizado e reconexões registradas pelo servidor
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums shrink-0">
              {timeWallet.usageHistory.length} lives
            </span>
          </div>

          {timeWallet.usageHistory.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#161D31] p-6 text-center text-xs text-slate-400">
              Nenhuma transmissão contabilizada ainda. Ao iniciar e encerrar uma live, o tempo exato
              será registrado aqui.
            </div>
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {timeWallet.usageHistory.map((item) => (
                  <div
                    key={item.sessionId}
                    className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-white break-all">
                        @{item.tiktokUsername}
                      </span>
                      <span className="font-mono font-bold text-amber-300 tabular-nums shrink-0">
                        {formatSecondsHMS(item.billedSeconds)}
                      </span>
                    </div>
                    <div className="text-slate-300">
                      {item.endReason}
                      {item.reconnectCount > 0 && (
                        <span className="ml-1.5 text-[11px] font-mono text-emerald-400">
                          ({item.reconnectCount} reconex.)
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Início: {formatDateTimePtBr(item.startedAt)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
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
            </>
          )}
        </SpotlightCard>

        <SpotlightCard
          as="section"
          aria-label="Auditoria de Movimentação de Horas"
          className="p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
                Auditoria de Concessões e Ajustes
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Registro imutável do backend para bônus, pausas e encerramentos
              </p>
            </div>
            <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums shrink-0">
              {timeWallet.auditLogs.length} eventos
            </span>
          </div>

          {timeWallet.auditLogs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#161D31] p-6 text-center text-xs text-slate-400">
              Nenhum evento de auditoria registrado ainda.
            </div>
          ) : (
            <>
              <div className="md:hidden space-y-2.5">
                {timeWallet.auditLogs.map((entry) => {
                  const meta = AUDIT_ACTION_META[entry.action] ?? {
                    label: entry.action,
                    colorClass: 'text-slate-300',
                  };
                  const sign = entry.deltaSeconds > 0 ? '+' : entry.deltaSeconds < 0 ? '-' : '';
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className={`font-bold ${meta.colorClass}`}>{meta.label}</span>
                        <span className="font-mono font-bold tabular-nums text-white shrink-0">
                          {entry.deltaSeconds === 0
                            ? '—'
                            : `${sign}${formatSecondsHMS(Math.abs(entry.deltaSeconds))}`}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{entry.reason}</p>
                      <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-white/10 text-[11px] font-mono">
                        <span className="text-emerald-300 tabular-nums">
                          Saldo: {formatSecondsHMS(entry.balanceAfterSeconds)}
                        </span>
                        <span className="text-slate-400">
                          {formatDateTimePtBr(entry.timestamp)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto max-h-72 overflow-y-auto">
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
            </>
          )}
        </SpotlightCard>
      </div>

      {/* 5. Payment History Table */}
      <SpotlightCard as="section" aria-label="Histórico de Pagamentos" className="p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">Histórico de Pagamentos</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Todas as recargas e pagamentos vinculados à sua conta
            </p>
          </div>
          <span className="font-mono text-xs font-semibold text-slate-400 tabular-nums shrink-0">
            {wallet.orders.length} {wallet.orders.length === 1 ? 'registro' : 'registros'}
          </span>
        </div>

        {wallet.orders.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#161D31] p-8 text-center">
            <Coins className="w-8 h-8 text-slate-500 mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-semibold text-slate-200">Nenhum pagamento registrado ainda</p>
            <p className="text-xs text-slate-400 mt-1">
              Selecione um plano de horas acima e clique em Pagar com PIX para liberar suas
              transmissões.
            </p>
          </div>
        ) : (
          <>
            <div className="md:hidden space-y-2.5">
              {wallet.orders.map((order) => (
                <div
                  key={order.id}
                  className="rounded-xl border border-white/10 bg-[#161D31] p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-white text-sm">{order.packageName}</div>
                      <div className="text-slate-300 mt-0.5">
                        {getPaymentMethodLabelPtBr(order.method)}
                        {order.method === 'credit_card' && order.cardLastFour
                          ? ` ·••• ${order.cardLastFour}`
                          : ''}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold text-xs shrink-0 ${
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
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 font-mono">
                    <div className="flex items-center gap-2.5">
                      <span className="font-bold text-white tabular-nums">
                        {formatCurrencyBrl(order.amountBrl)}
                      </span>
                      <span className="font-bold text-amber-300 tabular-nums">
                        +{order.hours || order.credits}h
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatDateTimePtBr(order.createdAt)}
                    </span>
                  </div>

                  {order.status === 'pending' && (
                    <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                      {order.method === 'pix' && order.qrCode && (
                        <button
                          type="button"
                          onClick={() => {
                            setActivePixOrder(order);
                            window.setTimeout(() => {
                              activePixPanelRef.current?.scrollIntoView({
                                behavior: 'smooth',
                                block: 'nearest',
                              });
                            }, 50);
                          }}
                          className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-rose-500/35 bg-rose-500/15 text-xs font-bold text-rose-300 hover:bg-rose-500/25 active:scale-[0.98] touch-manipulation cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Ver QR PIX
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={syncingOrderId === order.id}
                        onClick={() =>
                          void handleSyncOrder(order.id, order.mpPaymentId, false)
                        }
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 rounded-xl border border-white/15 bg-white/5 text-xs font-bold text-slate-200 hover:bg-white/10 active:scale-[0.98] touch-manipulation cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 shrink-0 ${syncingOrderId === order.id ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {syncingOrderId === order.id ? 'Verificando...' : 'Verificar'}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden md:block overflow-x-auto">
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
                        {getPaymentMethodLabelPtBr(order.method)}
                        {order.method === 'credit_card' && order.cardLastFour
                          ? ` ·••• ${order.cardLastFour}`
                          : ''}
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
                                onClick={() => {
                                  setActivePixOrder(order);
                                  window.setTimeout(() => {
                                    activePixPanelRef.current?.scrollIntoView({
                                      behavior: 'smooth',
                                      block: 'nearest',
                                    });
                                  }, 50);
                                }}
                                className="min-h-[44px] lg:min-h-0 inline-flex items-center px-2 text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
                              >
                                Ver QR PIX
                              </button>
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
          </>
        )}
      </SpotlightCard>
    </section>
  );
}
