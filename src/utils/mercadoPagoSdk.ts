import { detectCardBrandFromBin } from './mercadoPagoCardHelpers';

interface MercadoPagoPaymentMethodItem {
  id: string;
  name?: string;
  issuer?: { id?: string | number; name?: string };
}

interface MercadoPagoInstallmentPayerCost {
  installments: number;
  recommended_message?: string;
  installment_amount?: number;
  total_amount?: number;
}

interface MercadoPagoInstallmentsResponseItem {
  payment_method_id?: string;
  issuer?: { id?: string | number; name?: string };
  payer_costs?: MercadoPagoInstallmentPayerCost[];
}

interface MercadoPagoSdkInstance {
  createCardToken(params: {
    cardNumber: string;
    cardholderName: string;
    cardExpirationMonth: string;
    cardExpirationYear: string;
    securityCode: string;
    identificationType: string;
    identificationNumber: string;
  }): Promise<{ id?: string; first_six_digits?: string; last_four_digits?: string }>;
  getPaymentMethods(params: { bin: string }): Promise<{
    results?: MercadoPagoPaymentMethodItem[];
  }>;
  getInstallments(params: {
    amount: string;
    bin: string;
    paymentTypeId?: string;
  }): Promise<MercadoPagoInstallmentsResponseItem[]>;
}

declare global {
  interface Window {
    MercadoPago?: new (publicKey: string, options?: { locale?: string }) => MercadoPagoSdkInstance;
    MP_DEVICE_SESSION_ID?: string;
  }
}

const MP_SDK_SCRIPT_URL = 'https://sdk.mercadopago.com/js/v2';
const MP_SECURITY_SCRIPT_URL = 'https://www.mercadopago.com/v2/security.js';

let sdkScriptPromise: Promise<void> | null = null;
let securityScriptPromise: Promise<string | null> | null = null;
const instanceByPublicKey = new Map<string, MercadoPagoSdkInstance>();

export function getMercadoPagoDeviceSessionId(): string | null {
  if (typeof window === 'undefined') return null;
  const raw = window.MP_DEVICE_SESSION_ID;
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim();
  return cleaned.length >= 4 ? cleaned : null;
}

export function loadMercadoPagoSecurityScript(view: string = 'checkout'): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  const existingId = getMercadoPagoDeviceSessionId();
  if (existingId) {
    return Promise.resolve(existingId);
  }
  if (securityScriptPromise) {
    return securityScriptPromise;
  }

  securityScriptPromise = new Promise<string | null>((resolve) => {
    const finishWithPoll = () => {
      const immediate = getMercadoPagoDeviceSessionId();
      if (immediate) {
        resolve(immediate);
        return;
      }
      let attempts = 0;
      const timer = window.setInterval(() => {
        attempts += 1;
        const found = getMercadoPagoDeviceSessionId();
        if (found || attempts >= 15) {
          window.clearInterval(timer);
          resolve(found);
        }
      }, 100);
    };

    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${MP_SECURITY_SCRIPT_URL}"]`,
    );
    if (existing) {
      if (existing.getAttribute('view') !== view) {
        existing.setAttribute('view', view);
      }
      finishWithPoll();
      return;
    }

    const script = document.createElement('script');
    script.src = MP_SECURITY_SCRIPT_URL;
    script.setAttribute('view', view);
    script.async = true;
    script.onload = finishWithPoll;
    script.onerror = () => {
      securityScriptPromise = null;
      resolve(null);
    };
    document.head.appendChild(script);
  });

  return securityScriptPromise;
}

export function loadMercadoPagoSdkScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('SDK do Mercado Pago disponível apenas no navegador.'));
  }
  if (window.MercadoPago) {
    return Promise.resolve();
  }
  if (sdkScriptPromise) {
    return sdkScriptPromise;
  }

  sdkScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${MP_SDK_SCRIPT_URL}"]`,
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          sdkScriptPromise = null;
          reject(new Error('Não foi possível carregar o SDK do Mercado Pago.'));
        },
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = MP_SDK_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      sdkScriptPromise = null;
      reject(new Error('Não foi possível carregar o SDK do Mercado Pago.'));
    };
    document.head.appendChild(script);
  });

  return sdkScriptPromise;
}

export async function getMercadoPagoClient(publicKey: string): Promise<MercadoPagoSdkInstance> {
  const cleanKey = String(publicKey || '').trim();
  if (!cleanKey) {
    throw new Error('Public Key do Mercado Pago não configurada.');
  }
  await loadMercadoPagoSdkScript();
  if (!window.MercadoPago) {
    throw new Error('Biblioteca do Mercado Pago não inicializou corretamente.');
  }
  let instance = instanceByPublicKey.get(cleanKey);
  if (!instance) {
    instance = new window.MercadoPago(cleanKey, { locale: 'pt-BR' });
    instanceByPublicKey.set(cleanKey, instance);
  }
  return instance;
}

export interface InstallmentOptionItem {
  installments: number;
  label: string;
}

export async function resolveCardMetadataAndInstallments(params: {
  publicKey: string;
  bin: string;
  amountBrl: number;
}): Promise<{
  paymentMethodId: string | null;
  issuerId: string | null;
  installmentOptions: InstallmentOptionItem[];
}> {
  const cleanBin = String(params.bin || '').replace(/\D/g, '').slice(0, 8);
  const fallbackBrand = detectCardBrandFromBin(cleanBin);
  const defaultOptions: InstallmentOptionItem[] = [
    {
      installments: 1,
      label: `1x de R$ ${params.amountBrl.toFixed(2).replace('.', ',')} (à vista)`,
    },
  ];

  if (cleanBin.length < 6) {
    return {
      paymentMethodId: fallbackBrand?.id ?? null,
      issuerId: null,
      installmentOptions: defaultOptions,
    };
  }

  try {
    const mp = await getMercadoPagoClient(params.publicKey);
    const [methodsRes, installmentsRes] = await Promise.all([
      mp.getPaymentMethods({ bin: cleanBin }).catch(() => null),
      mp
        .getInstallments({
          amount: params.amountBrl.toFixed(2),
          bin: cleanBin,
          paymentTypeId: 'credit_card',
        })
        .catch(() => null),
    ]);

    const firstMethod = methodsRes?.results?.[0];
    const firstInstallmentGroup = Array.isArray(installmentsRes) ? installmentsRes[0] : undefined;

    const paymentMethodId =
      firstInstallmentGroup?.payment_method_id ||
      firstMethod?.id ||
      fallbackBrand?.id ||
      null;
    const rawIssuerId = firstInstallmentGroup?.issuer?.id ?? firstMethod?.issuer?.id;
    const issuerId = rawIssuerId !== undefined && rawIssuerId !== null ? String(rawIssuerId) : null;

    const payerCosts = firstInstallmentGroup?.payer_costs;
    const installmentOptions =
      Array.isArray(payerCosts) && payerCosts.length > 0
        ? payerCosts
            .filter((c) => Number.isInteger(c.installments) && c.installments >= 1 && c.installments <= 12)
            .map((c) => ({
              installments: c.installments,
              label:
                c.recommended_message ||
                `${c.installments}x de R$ ${(Number(c.installment_amount) || params.amountBrl / c.installments).toFixed(2).replace('.', ',')}`,
            }))
        : defaultOptions;

    return {
      paymentMethodId,
      issuerId,
      installmentOptions: installmentOptions.length > 0 ? installmentOptions : defaultOptions,
    };
  } catch {
    return {
      paymentMethodId: fallbackBrand?.id ?? null,
      issuerId: null,
      installmentOptions: defaultOptions,
    };
  }
}

function extractMercadoPagoSdkErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }
  if (Array.isArray(err) && err.length > 0) {
    const first = err[0] as { message?: unknown; description?: unknown } | undefined;
    const msg =
      (typeof first?.message === 'string' && first.message.trim()) ||
      (typeof first?.description === 'string' && first.description.trim());
    if (msg) return msg;
  }
  if (err && typeof err === 'object') {
    const obj = err as { message?: unknown; cause?: Array<{ description?: unknown }> };
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message.trim();
    if (Array.isArray(obj.cause) && typeof obj.cause[0]?.description === 'string') {
      return obj.cause[0].description.trim();
    }
  }
  return '';
}

async function tokenizeCardDirectlyOverHttps(params: {
  publicKey: string;
  cardNumber: string;
  cardholderName: string;
  expirationMonth: string;
  expirationYear: string;
  securityCode: string;
  cpf: string;
}): Promise<{ token: string; lastFour: string }> {
  const res = await fetch(
    `https://api.mercadopago.com/v1/card_tokens?public_key=${encodeURIComponent(params.publicKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        card_number: params.cardNumber,
        cardholder: {
          name: params.cardholderName,
          identification: {
            type: 'CPF',
            number: params.cpf,
          },
        },
        expiration_month: Number.parseInt(params.expirationMonth, 10),
        expiration_year: Number.parseInt(params.expirationYear, 10),
        security_code: params.securityCode,
      }),
    },
  );

  const data = (await res.json().catch(() => null)) as
    | {
        id?: string;
        last_four_digits?: string;
        message?: string;
        cause?: Array<{ description?: string; code?: string | number }>;
      }
    | null;

  if (!res.ok || !data || typeof data.id !== 'string' || !data.id.trim()) {
    const detail =
      data?.cause?.[0]?.description ||
      data?.message ||
      'Não foi possível validar os dados do cartão no Mercado Pago.';
    throw new Error(detail);
  }

  return {
    token: data.id.trim(),
    lastFour:
      typeof data.last_four_digits === 'string' && /^\d{4}$/.test(data.last_four_digits)
        ? data.last_four_digits
        : params.cardNumber.slice(-4),
  };
}

export async function tokenizeCardWithMercadoPago(params: {
  publicKey: string;
  cardNumber: string;
  cardholderName: string;
  expirationMonth: string;
  expirationYear: string;
  securityCode: string;
  cpf: string;
}): Promise<{ token: string; lastFour: string }> {
  const cleanKey = String(params.publicKey || '').trim();
  if (!cleanKey) {
    throw new Error('Public Key do Mercado Pago não configurada.');
  }

  const isSecureOrigin =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' || window.isSecureContext === true);

  if (isSecureOrigin && typeof window !== 'undefined' && window.location.protocol === 'https:') {
    try {
      const mp = await getMercadoPagoClient(cleanKey);
      const result = await mp.createCardToken({
        cardNumber: params.cardNumber,
        cardholderName: params.cardholderName,
        cardExpirationMonth: params.expirationMonth,
        cardExpirationYear: params.expirationYear,
        securityCode: params.securityCode,
        identificationType: 'CPF',
        identificationNumber: params.cpf,
      });

      if (result && typeof result.id === 'string' && result.id.trim()) {
        return {
          token: result.id.trim(),
          lastFour:
            typeof result.last_four_digits === 'string' && /^\d{4}$/.test(result.last_four_digits)
              ? result.last_four_digits
              : params.cardNumber.slice(-4),
        };
      }
    } catch (err) {
      const sdkMsg = extractMercadoPagoSdkErrorMessage(err);
      if (!sdkMsg.toLowerCase().includes('ssl')) {
        throw new Error(
          sdkMsg || 'Não foi possível tokenizar os dados do cartão no Mercado Pago.',
        );
      }
    }
  }

  // Fallback for HTTP localhost development (MercadoPago.js requires HTTPS) or SSL-restricted contexts
  return tokenizeCardDirectlyOverHttps({
    ...params,
    publicKey: cleanKey,
  });
}
