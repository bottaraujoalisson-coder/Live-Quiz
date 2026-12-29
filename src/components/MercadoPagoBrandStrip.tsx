import { ShieldCheck } from 'lucide-react';

/**
 * Displays official Mercado Pago trust branding and accepted Brazilian payment method marks
 * (PIX, Visa, Mastercard, Elo, Amex, Hipercard) inside the Transparent Checkout panel.
 */
export function MercadoPagoBrandStrip() {
  return (
    <div
      data-testid="mp-brand-strip"
      className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-sky-400/20 bg-[#090C15] px-3.5 py-2.5"
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        {/* Mercado Pago emblem */}
        <span
          className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#009EE3]/15 border border-[#009EE3]/40 px-2.5 py-1 text-xs font-extrabold tracking-tight text-[#38BDF8]"
          aria-label="Processado por Mercado Pago"
        >
          <svg
            viewBox="0 0 28 20"
            className="w-5 h-3.5 shrink-0"
            aria-hidden="true"
            fill="none"
          >
            <ellipse cx="14" cy="10" rx="13" ry="9" fill="#009EE3" />
            <path
              d="M6.5 10.6c1.9-2.2 4.5-3.2 7.5-3.2 3 0 5.6 1 7.5 3.2-.9 1.6-2.4 2.7-4.4 3.1-.8-.6-1.9-1-3.1-1s-2.3.4-3.1 1c-2-.4-3.5-1.5-4.4-3.1Z"
              fill="#FFFFFF"
            />
          </svg>
          <span>mercado pago</span>
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-300">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
          Ambiente seguro SSL &amp; Antifraude
        </span>
      </div>

      <div
        className="flex flex-wrap items-center gap-1.5"
        aria-label="Meios de pagamento aceitos: PIX, Visa, Mastercard, Elo, American Express e Hipercard"
      >
        {/* PIX */}
        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-emerald-300">
          <svg viewBox="0 0 16 16" className="w-3 h-3 shrink-0" aria-hidden="true" fill="currentColor">
            <path d="M8 1.2 14.8 8 8 14.8 1.2 8 8 1.2Zm0 2.1L3.3 8 8 12.7 12.7 8 8 3.3Z" />
          </svg>
          PIX
        </span>

        {/* VISA */}
        <span className="inline-flex items-center rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 font-sans text-[10px] font-black italic tracking-wider text-sky-200">
          VISA
        </span>

        {/* Mastercard */}
        <span className="inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-slate-200">
          <svg viewBox="0 0 20 12" className="w-4 h-2.5 shrink-0" aria-hidden="true">
            <circle cx="7" cy="6" r="5" fill="#EB001B" />
            <circle cx="13" cy="6" r="5" fill="#F79E1B" fillOpacity="0.9" />
          </svg>
          Mastercard
        </span>

        {/* Elo */}
        <span className="inline-flex items-center rounded-md border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-amber-300">
          elo
        </span>

        {/* Amex */}
        <span className="inline-flex items-center rounded-md border border-white/15 bg-sky-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-sky-300">
          AMEX
        </span>

        {/* Hipercard */}
        <span className="inline-flex items-center rounded-md border border-white/15 bg-rose-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-rose-200">
          Hipercard
        </span>
      </div>
    </div>
  );
}
