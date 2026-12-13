import { useState, type FormEvent } from 'react';
import { CheckCircle2, Handshake, Send, Sparkles } from 'lucide-react';
import {
  ALLOWED_PARTNERSHIP_TYPES,
  validatePartnershipSubmission,
} from '../utils/partnershipHelpers';

const INPUT_CLASS =
  'flex min-h-[44px] sm:min-h-0 h-11 w-full rounded-xl border border-white/15 bg-[#070B14]/90 px-3.5 py-2 text-base sm:text-sm text-white shadow-2xs transition-colors placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80 focus-visible:border-rose-500 disabled:cursor-not-allowed disabled:bg-slate-900/60 disabled:text-slate-500';

const SELECT_CLASS =
  'flex min-h-[44px] sm:min-h-0 h-11 w-full rounded-xl border border-white/15 bg-[#070B14]/95 px-3 py-1.5 text-base sm:text-sm font-medium text-white shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80 focus-visible:border-rose-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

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
      className={compact ? 'space-y-6' : 'py-20 sm:py-24 border-t border-white/10 bg-[#0A0F1C]/60'}
    >
      <div className={compact ? 'max-w-4xl mx-auto' : 'max-w-7xl mx-auto px-4 sm:px-6 lg:px-8'}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left column: Value proposition */}
          <div className="lg:col-span-5 space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <Handshake className="w-3.5 h-3.5" aria-hidden="true" />
              Programa Oficial de Parceiros
            </span>
            <h2
              className="text-2xl sm:text-3xl font-black tracking-tight text-white uppercase"
              style={{ fontFamily: 'Outfit, sans-serif' }}
            >
              SEJA UM PARCEIRO LEVEL UP LIVE
            </h2>
            <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
              Quer crescer com a plataforma, divulgar os jogos interativos nas suas lives ou fechar uma parceria comercial? Envie sua proposta para nossa equipe de avaliação.
            </p>

            <div className="rounded-2xl border border-white/10 bg-[#0F172A]/85 p-4 space-y-2.5 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Benefícios de horas bônus em transmissões para criadores e streamers fixos.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Acompanhamento direto com a equipe Level Up Live e prioridade em novos jogos.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>Todas as solicitações ficam registradas com segurança para análise administrativa.</span>
              </div>
            </div>
          </div>

          {/* Right column: 7-field form */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-white/10 bg-[#0F172A] p-5 sm:p-7 shadow-2xl">
              {successMsg ? (
                <div
                  data-testid="partnership-success-banner"
                  className="py-8 text-center space-y-4"
                >
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h3 className="text-lg font-bold text-white">Proposta Enviada com Sucesso!</h3>
                    <p className="text-sm text-slate-300 max-w-md mx-auto">{successMsg}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSuccessMsg(null)}
                    className="mt-2 inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl border border-white/15 bg-[#0F172A]/90 text-slate-200 shadow-2xs hover:bg-slate-800 hover:text-white hover:border-white/25 min-h-[44px] sm:min-h-0 h-11 sm:h-10 px-4 py-2 text-sm font-semibold transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80"
                  >
                    Enviar outra solicitação
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                  {error && (
                    <div
                      role="alert"
                      data-testid="partnership-error-banner"
                      className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-rose-200"
                    >
                      {error}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                        autoComplete="username"
                        maxLength={41}
                        value={tiktokUsername}
                        onChange={(e) => setTikTokUsername(e.target.value)}
                        placeholder="@seuperfil"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label htmlFor="partner-email" className="text-xs font-semibold text-slate-300">
                        E-mail *
                      </label>
                      <input
                        id="partner-email"
                        type="email"
                        autoComplete="email"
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
                        autoComplete="tel"
                        maxLength={32}
                        data-testid="partner-whatsapp-input"
                        value={whatsapp}
                        onChange={(e) => setWhatsapp(e.target.value)}
                        placeholder="(18) 99999-9999"
                        required
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                          <option key={typeOption} value={typeOption} className="bg-[#0F172A] text-white">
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
                      <span className="text-[11px] font-mono tabular-nums text-slate-400">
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
                      className="flex w-full rounded-xl border border-white/15 bg-[#070B14]/90 px-3.5 py-2.5 text-base sm:text-sm text-white shadow-2xs transition-colors placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80 focus-visible:border-rose-500 resize-y min-h-[104px]"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    data-testid="partner-submit-btn"
                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 rounded-xl bg-rose-600 text-white hover:bg-rose-500 active:scale-[0.99] transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/80 disabled:pointer-events-none disabled:opacity-45 select-none w-full min-h-[48px] h-12 px-5 text-sm font-bold shadow-lg shadow-rose-950/40"
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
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
