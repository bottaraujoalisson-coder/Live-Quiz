import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, Handshake, Loader2, Send, Sparkles } from 'lucide-react';
import {
  ALLOWED_PARTNERSHIP_TYPES,
  validatePartnershipSubmission,
} from '../utils/partnershipHelpers';
import { formatPhoneBrDisplay } from '../utils/mercadoPagoCardHelpers';

const INPUT_CLASS =
  'flex min-h-[44px] lg:min-h-0 h-11 w-full rounded-xl border border-white/15 bg-[#090C15]/95 px-3.5 py-2 text-base sm:text-sm text-white shadow-2xs transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]/70 focus-visible:border-[#00D8FF] disabled:cursor-not-allowed disabled:opacity-50';

const SELECT_CLASS =
  'flex min-h-[44px] lg:min-h-0 h-11 w-full rounded-xl border border-white/15 bg-[#090C15]/95 px-3 py-1.5 text-base sm:text-sm font-medium text-white shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]/70 focus-visible:border-[#00D8FF] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

interface PartnershipSectionProps {
  defaultEmail?: string;
  defaultDisplayName?: string;
  defaultTikTokUsername?: string;
  compact?: boolean;
}

export function PartnershipSection({
  defaultEmail = '',
  defaultDisplayName = '',
  defaultTikTokUsername = '',
  compact = false,
}: PartnershipSectionProps) {
  const [fullName, setFullName] = useState(defaultDisplayName);
  const [tiktokUsername, setTikTokUsername] = useState(defaultTikTokUsername);
  const [email, setEmail] = useState(defaultEmail);
  const [whatsapp, setWhatsapp] = useState('');
  const [followersCount, setFollowersCount] = useState('');
  const [partnershipType, setPartnershipType] = useState<string>(ALLOWED_PARTNERSHIP_TYPES[0]);
  const [proposal, setProposal] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const errorBannerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (error) {
      errorBannerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [error]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const validated = validatePartnershipSubmission({
      fullName,
      tiktokUsername,
      email,
      whatsapp,
      followersCount,
      partnershipType,
      proposal,
    });
    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    setSubmitting(true);

    try {
      const resp = await fetch('/api/partnerships', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(validated.data),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
      };
      if (!resp.ok || !data.ok) {
        setError(data.error || 'Não foi possível enviar sua proposta no momento.');
        return;
      }
      setSuccessMsg(
        data.message ||
          'Solicitação enviada com sucesso! Nossa equipe analisará sua proposta em breve.',
      );
      setWhatsapp('');
      setFollowersCount('');
      setProposal('');
    } catch {
      setError('Falha de comunicação com o servidor. Verifique sua conexão e tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="parceiros"
      data-testid="partnership-section"
      className={
        compact
          ? 'scroll-mt-[calc(8.5rem+env(safe-area-inset-top,0px))] lg:scroll-mt-20 space-y-6'
          : 'scroll-mt-[calc(8.5rem+env(safe-area-inset-top,0px))] lg:scroll-mt-20 py-12 sm:py-16 border-t border-white/10 bg-[#121726]/40 text-slate-100'
      }
    >
      <div className={compact ? 'max-w-5xl mx-auto' : 'max-w-7xl mx-auto px-4 sm:px-6'}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* Left column: Value proposition */}
          <div className="lg:col-span-5 space-y-4">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
              <Handshake className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Programa Oficial de Parceiros</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Seja um parceiro Level Up Live
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Quer crescer com a plataforma, divulgar os jogos interativos nas suas lives ou fechar
              uma parceria comercial? Envie sua proposta para nossa equipe de avaliação.
            </p>

            <div className="rounded-2xl border border-white/10 bg-[#121726] text-slate-300 p-4 space-y-2.5 text-xs">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#00D8FF] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Benefícios de horas bônus em transmissões para criadores e streamers fixos.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#00D8FF] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Acompanhamento direto com a equipe Level Up Live e prioridade em novos jogos.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-[#00D8FF] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Todas as solicitações ficam registradas com segurança para análise administrativa.</span>
              </div>
            </div>
          </div>

          {/* Right column: 7-field form */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-white/10 bg-[#121726] p-4 sm:p-6 shadow-lg">
              {successMsg ? (
                <div
                  data-testid="partnership-success-banner"
                  className="py-8 text-center space-y-4 ui-fade-up"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#00D8FF]/15 border border-[#00D8FF]/40 text-[#00D8FF] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-white">Proposta Enviada com Sucesso!</h3>
                    <p className="text-sm text-slate-300 max-w-md mx-auto">{successMsg}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSuccessMsg(null)}
                    className="mt-2 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/15 bg-[#090C15] text-slate-200 hover:bg-[#1A2136] active:scale-[0.98] touch-manipulation min-h-[44px] lg:min-h-0 h-11 lg:h-10 px-4 py-2 text-sm font-bold transition-all duration-150 cursor-pointer"
                  >
                    Enviar outra solicitação
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {error && (
                    <div
                      ref={errorBannerRef}
                      role="alert"
                      data-testid="partnership-error-banner"
                      className="rounded-xl border border-[#FF1E56]/40 bg-[#FF1E56]/15 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-rose-100"
                    >
                      {error}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div className="space-y-1.5">
                      <label htmlFor="partner-fullname" className="text-xs font-semibold text-slate-300">
                        Nome completo *
                      </label>
                      <input
                        id="partner-fullname"
                        data-testid="partner-fullname-input"
                        autoComplete="name"
                        maxLength={100}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Seu nome completo"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="partner-tiktok" className="text-xs font-semibold text-slate-300">
                        Usuário do TikTok *
                      </label>
                      <input
                        id="partner-tiktok"
                        data-testid="partner-tiktok-input"
                        autoComplete="off"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        maxLength={41}
                        value={tiktokUsername}
                        onChange={(e) => setTikTokUsername(e.target.value)}
                        placeholder="@seuperfil"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div className="space-y-1.5">
                      <label htmlFor="partner-email" className="text-xs font-semibold text-slate-300">
                        E-mail *
                      </label>
                      <input
                        id="partner-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        maxLength={120}
                        data-testid="partner-email-input"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="voce@email.com"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="partner-whatsapp" className="text-xs font-semibold text-slate-300">
                        WhatsApp *
                      </label>
                      <input
                        id="partner-whatsapp"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        maxLength={15}
                        data-testid="partner-whatsapp-input"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(formatPhoneBrDisplay(e.target.value))}
                        placeholder="(18) 99999-9999"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div className="space-y-1.5">
                      <label htmlFor="partner-followers" className="text-xs font-semibold text-slate-300">
                        Quantidade aproximada de seguidores *
                      </label>
                      <input
                        id="partner-followers"
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        data-testid="partner-followers-input"
                        value={followersCount}
                        onChange={(e) => setFollowersCount(e.target.value)}
                        placeholder="Ex: 15000"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label htmlFor="partner-type" className="text-xs font-semibold text-slate-300">
                        Tipo de parceria desejada *
                      </label>
                      <select
                        id="partner-type"
                        data-testid="partner-type-select"
                        value={partnershipType}
                        onChange={(e) => setPartnershipType(e.target.value)}
                        className={SELECT_CLASS}
                      >
                        {ALLOWED_PARTNERSHIP_TYPES.map((typeOption) => (
                          <option key={typeOption} value={typeOption} className="bg-[#121726] text-white">
                            {typeOption}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="partner-proposal" className="text-xs font-semibold text-slate-300">
                        Apresentação da proposta *
                      </label>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap shrink-0">
                        {proposal.trim().length}/2000
                      </span>
                    </div>
                    <textarea
                      id="partner-proposal"
                      data-testid="partner-proposal-input"
                      rows={4}
                      maxLength={2000}
                      value={proposal}
                      onChange={(e) => setProposal(e.target.value)}
                      placeholder="Conte sobre o formato das suas lives, horários, frequência e como pretende atuar como parceiro..."
                      required
                      className="flex w-full rounded-xl border border-white/15 bg-[#090C15]/95 px-3.5 py-2.5 text-base sm:text-sm text-white shadow-2xs transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF]/70 focus-visible:border-[#00D8FF] resize-y min-h-[104px]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="partner-submit-btn"
                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-[#FF1E56] text-white hover:bg-[#E01447] active:scale-[0.98] touch-manipulation transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56] disabled:pointer-events-none disabled:opacity-45 select-none w-full min-h-[48px] h-12 px-5 text-sm font-bold shadow-lg shadow-[#FF1E56]/25"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Send className="w-4 h-4" aria-hidden="true" />
                    )}
                    {submitting ? 'Enviando proposta...' : 'Enviar Proposta de Parceria'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
