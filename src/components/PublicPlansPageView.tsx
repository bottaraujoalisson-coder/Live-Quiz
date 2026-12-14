import { type MouseEvent, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Gamepad2,
  Layers,
  Play,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import { applyPublicRouteSeo } from '../seo/applySeoHead';
import {
  getPublicSeoRouteConfig,
  type PublicSeoRoutePath,
} from '../seo/publicRoutes';
import {
  BASE_HOURLY_RATE_CENTS,
  CREDIT_PACKAGES,
  centsToBrl,
  formatCurrencyBrl,
} from '../utils/paymentsHelpers';
import { BrandMark } from './BrandMark';

interface PublicPlansPageViewProps {
  onNavigate: (path: PublicSeoRoutePath) => void;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
}

const PLAN_IDEAL_FOR: Record<string, string> = {
  plan_1h: 'Primeira live ou sessão rápida',
  plan_3h: 'Lives de fim de semana',
  plan_6h: 'Rotina semanal de transmissões',
  plan_12h: 'Criadores com lives frequentes',
  plan_24h: 'Estúdios e maratonas ao vivo',
  plan_48h: 'Máxima economia por hora ao vivo',
};

const PLATFORM_BENEFITS = [
  {
    icon: Gamepad2,
    title: 'Acesso completo aos jogos',
    description:
      'Use o mesmo saldo de horas na Torre da Comunidade e na Torre Espiral.',
  },
  {
    icon: Clock,
    title: 'Consumo somente ao vivo',
    description:
      'Seu saldo só é descontado enquanto a live estiver conectada e ativa, com pausa automática em quedas de internet.',
  },
  {
    icon: Zap,
    title: 'Liberação imediata via PIX',
    description:
      'Pagamento sem mensalidade ou renovação automática. Assim que o PIX confirma, suas horas entram automaticamente na conta.',
  },
  {
    icon: Layers,
    title: 'Level Up Studio incluso',
    description:
      'Personalize câmera, formato 16:9 ou 9:16 e widget LivePix com liberdade total de posicionamento e redimensionamento.',
  },
  {
    icon: Smartphone,
    title: 'Celular, OBS e TikTok LIVE Studio',
    description:
      'Transmita direto pelo celular em tela cheia ou capture facilmente no computador sem instalar plugins pesados.',
  },
  {
    icon: Radio,
    title: 'Eventos reais do TikTok LIVE',
    description:
      'Integração em tempo real com presentes, curtidas, comentários, compartilhamentos, novos seguidores e rankings ao vivo.',
  },
];

export function PublicPlansPageView({
  onNavigate,
  onOpenLogin,
  onOpenRegister,
}: PublicPlansPageViewProps) {
  const config = getPublicSeoRouteConfig('/planos');

  useEffect(() => {
    applyPublicRouteSeo('/planos');
  }, [config.title, config.description]);

  const handleLinkClick = (e: MouseEvent<HTMLAnchorElement>, path: PublicSeoRoutePath) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(path);
  };

  return (
    <div
      data-testid="public-plans-page"
      className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col selection:bg-rose-500/30 selection:text-rose-100"
    >
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-rose-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>
      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-[#070B14]/95 border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-xl"
          >
            <BrandMark size="md" tone="dark" compactTextOnMobile />
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Início
            </a>
            <a
              href="/planos"
              onClick={(e) => handleLinkClick(e, '/planos')}
              className="text-white font-semibold whitespace-nowrap shrink-0"
              aria-current="page"
            >
              Planos e Vantagens
            </a>
            <a
              href="/torre-espiral-3d"
              onClick={(e) => handleLinkClick(e, '/torre-espiral-3d')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Torre Espiral
            </a>
            <a
              href="/como-usar-na-live"
              onClick={(e) => handleLinkClick(e, '/como-usar-na-live')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Como Usar
            </a>
          </nav>

          <button
            type="button"
            onClick={onOpenLogin}
            data-testid="plans-header-login-btn"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] h-11 sm:h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
          >
            <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            Entrar e Jogar
          </button>
        </div>

        {/* Mobile Quick Nav Strip */}
        <nav
          aria-label="Atalhos rápidos mobile"
          data-testid="plans-mobile-quick-nav"
          className="md:hidden border-t border-white/10 bg-[#070B14]/95 px-3 py-2 flex items-center gap-2 overflow-x-auto"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="inline-flex items-center min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/[0.03] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
          >
            Início
          </a>
          <a
            href="/planos"
            onClick={(e) => handleLinkClick(e, '/planos')}
            aria-current="page"
            className="inline-flex items-center min-h-[36px] px-3 rounded-lg border border-emerald-400/40 bg-emerald-500/15 text-xs font-bold text-emerald-200 whitespace-nowrap shrink-0"
          >
            Planos
          </a>
          <a
            href="/torre-espiral-3d"
            onClick={(e) => handleLinkClick(e, '/torre-espiral-3d')}
            className="inline-flex items-center min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/[0.03] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
          >
            Torre Espiral
          </a>
          <a
            href="/como-usar-na-live"
            onClick={(e) => handleLinkClick(e, '/como-usar-na-live')}
            className="inline-flex items-center min-h-[36px] px-3 rounded-lg border border-white/10 bg-white/[0.03] text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0"
          >
            Como Usar
          </a>
        </nav>
      </header>

      <main id="conteudo-principal" className="flex-1">
        {/* Plans Hero */}
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 65% 55% at 75% 20%, rgba(16, 185, 129, 0.16), transparent 65%), radial-gradient(ellipse 50% 45% at 20% 25%, rgba(225, 29, 72, 0.16), transparent 60%)',
            }}
          />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-12 sm:pb-14">
            <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 text-xs text-slate-400">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Voltar ao Início
              </a>
              <span aria-hidden="true">/</span>
              <span className="text-slate-200 font-medium">Planos e Vantagens</span>
            </nav>

            <div className="max-w-3xl space-y-4">
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-400">
                Sem mensalidade · Descontos progressivos · PIX instantâneo
              </p>
              <h1 className="font-display text-[clamp(2rem,4.2vw,3.4rem)] font-black tracking-tight leading-[1.04] text-white">
                Planos sob demanda com{' '}
                <span className="bg-gradient-to-r from-emerald-400 via-sky-300 to-amber-300 bg-clip-text text-transparent">
                  descontos progressivos até 25% OFF
                </span>
              </h1>
              <p className="text-base sm:text-lg text-slate-300 leading-relaxed">
                Escolha apenas a quantidade de horas que precisa para suas lives no TikTok a partir de{' '}
                <strong className="text-white">R$ 0,99/h</strong>. Todos os pacotes liberam acesso
                completo aos jogos interativos, ao Level Up Studio e só consomem saldo quando você
                está transmitindo ao vivo.
              </p>

              <button
                type="button"
                onClick={onOpenRegister}
                data-testid="plans-signup-bonus-banner"
                className="w-full sm:w-auto text-left rounded-2xl border border-emerald-400/50 bg-gradient-to-r from-emerald-950/85 via-emerald-900/45 to-amber-950/55 px-4 py-3 flex flex-wrap items-center justify-between gap-3 hover:border-emerald-300 transition-colors cursor-pointer"
              >
                <span className="text-xs sm:text-sm font-extrabold tracking-wide text-emerald-200">
                  🎁 PRIMEIRO CADASTRO? GANHE 1 HORA DE LIVE GRÁTIS!
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-black text-amber-300">
                  Criar conta grátis
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Plans Grid */}
        <section
          aria-label="Lista de planos disponíveis"
          className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16 border-b border-white/10"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {CREDIT_PACKAGES.map((pkg) => {
              const referenceTotalCents =
                pkg.originalPriceCents || BASE_HOURLY_RATE_CENTS * pkg.hours;
              const savingsCents = Math.max(0, referenceTotalCents - pkg.priceCents);
              const isFeatured = Boolean(pkg.featured);

              return (
                <article
                  key={pkg.id}
                  data-testid={`public-plan-card-${pkg.id}`}
                  className={`relative rounded-2xl p-6 flex flex-col justify-between gap-6 transition-all ${
                    isFeatured
                      ? 'bg-gradient-to-b from-[#132238] to-[#0F172A] border-2 border-emerald-400/75 shadow-2xl shadow-emerald-950/40'
                      : 'bg-[#0F172A] border border-white/10 hover:border-white/25 shadow-lg'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Pacote de Transmissão
                        </p>
                        <h2 className="font-display text-2xl font-black text-white mt-0.5">
                          {pkg.name}
                        </h2>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {pkg.discountPercent > 0 ? (
                          <span className="inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold border bg-emerald-500/15 border-emerald-400/40 text-emerald-300">
                            {pkg.discountLabel} OFF
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-lg px-2.5 py-0.5 text-[11px] font-bold border bg-white/5 border-white/15 text-slate-300">
                            Sem desconto
                          </span>
                        )}
                        {pkg.badge && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wide ${
                              isFeatured
                                ? 'bg-emerald-500 text-slate-950'
                                : 'bg-amber-400/15 border border-amber-400/40 text-amber-300'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" aria-hidden="true" />
                            {pkg.badge}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-1 border-t border-white/10">
                      {pkg.discountPercent > 0 && (
                        <p className="font-mono text-xs text-slate-400 line-through tabular-nums">
                          De {formatCurrencyBrl(centsToBrl(referenceTotalCents))}
                        </p>
                      )}
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-3xl sm:text-4xl font-black text-white tabular-nums">
                          {formatCurrencyBrl(pkg.priceBrl)}
                        </span>
                        <span className="text-xs font-semibold text-slate-400">preço final</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                        <span className="font-mono font-bold text-emerald-300 tabular-nums">
                          {formatCurrencyBrl(pkg.hourlyRateBrl)}/hora
                        </span>
                        {pkg.discountPercent > 0 ? (
                          <span className="font-mono font-bold text-amber-300 tabular-nums">
                            {pkg.discountLabel} OFF · economize {formatCurrencyBrl(centsToBrl(savingsCents))}
                          </span>
                        ) : (
                          <span className="text-slate-400">Preço base por hora</span>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-slate-300 leading-relaxed">{pkg.subtitle}</p>

                    <ul className="space-y-2 pt-2 border-t border-white/10 text-xs text-slate-200">
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>Torre da Comunidade e Torre Espiral</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>Horas descontam apenas durante a live ativa</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                        <span>Level Up Studio (câmera e LivePix livre) incluso</span>
                      </li>
                    </ul>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenRegister}
                    data-testid={`public-plan-cta-${pkg.id}`}
                    className={`inline-flex items-center justify-center gap-2 w-full min-h-[46px] px-5 rounded-xl text-sm font-extrabold transition-colors cursor-pointer ${
                      isFeatured
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                        : 'bg-rose-600 hover:bg-rose-500 text-white'
                    }`}
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                    Escolher {pkg.name}
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* Comparison Table */}
        <section
          aria-label="Comparativo dos planos"
          className="bg-[#0B1120] border-b border-white/10 py-12 sm:py-16"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-amber-300 mb-2">
                Comparativo Progressivo Transparente
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
                Compare todos os pacotes com descontos progressivos
              </h2>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-[#0F172A]">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-[#070B14]/60">
                    <th className="py-3.5 px-4">Pacote</th>
                    <th className="py-3.5 px-4">Preço Original</th>
                    <th className="py-3.5 px-4">Desconto</th>
                    <th className="py-3.5 px-4">Preço Final</th>
                    <th className="py-3.5 px-4">Valor por Hora</th>
                    <th className="py-3.5 px-4">Recomendado para</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-sm">
                  {CREDIT_PACKAGES.map((pkg) => (
                    <tr
                      key={`cmp-${pkg.id}`}
                      className={pkg.featured ? 'bg-emerald-500/[0.06]' : 'hover:bg-white/[0.02]'}
                    >
                      <td className="py-3.5 px-4 font-bold text-white whitespace-nowrap">
                        {pkg.name}
                        {pkg.badge ? (
                          <span className="ml-2 text-[11px] font-bold text-emerald-300">
                            · {pkg.badge}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-400 tabular-nums">
                        {formatCurrencyBrl(pkg.originalPriceBrl)}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-amber-300 tabular-nums">
                        {pkg.discountPercent > 0 ? `${pkg.discountLabel} OFF` : '0%'}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-white tabular-nums">
                        {formatCurrencyBrl(pkg.priceBrl)}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-300 tabular-nums">
                        {formatCurrencyBrl(pkg.hourlyRateBrl)}/h
                      </td>
                      <td className="py-3.5 px-4 text-slate-300">
                        {PLAN_IDEAL_FOR[pkg.id] ?? pkg.subtitle}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Platform Advantages */}
        <section
          aria-label="Vantagens incluídas em todos os planos"
          className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-16"
        >
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-widest text-rose-400 mb-2">
              Vantagens Exclusivas
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Tudo o que está incluído em qualquer plano escolhido
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {PLATFORM_BENEFITS.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <div
                  key={benefit.title}
                  className="rounded-2xl bg-[#0F172A] border border-white/10 p-6 space-y-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">{benefit.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{benefit.description}</p>
                </div>
              );
            })}
          </div>

          {/* Bottom Conversion Strip */}
          <div className="mt-12 rounded-2xl bg-gradient-to-r from-[#0F172A] via-[#131F38] to-[#1A1025] border border-white/15 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="space-y-1.5 max-w-xl">
              <h3 className="font-display text-xl sm:text-2xl font-black text-white">
                Pronto para ativar suas horas e entrar ao vivo?
              </h3>
              <p className="text-sm text-slate-300">
                Crie sua conta gratuita agora, escolha o pacote ideal via PIX e conecte seu canal do
                TikTok LIVE em menos de 2 minutos.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto shrink-0">
              <button
                type="button"
                onClick={onOpenRegister}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition-colors cursor-pointer"
              >
                Criar Conta e Contratar
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-100 text-sm font-bold transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                Já tenho conta
              </button>
            </div>
          </div>
        </section>

        {/* Footer */}
        <div className="border-t border-white/10 bg-[#05080F] pt-6 pb-32 sm:pb-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <BrandMark size="sm" tone="dark" />
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
              >
                Início
              </a>
              <a
                href="/torre-espiral-3d"
                onClick={(e) => handleLinkClick(e, '/torre-espiral-3d')}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
              >
                Torre Espiral
              </a>
              <a
                href="/como-usar-na-live"
                onClick={(e) => handleLinkClick(e, '/como-usar-na-live')}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
              >
                Como Usar
              </a>
              <a href="/terms" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
                Termos de Serviço
              </a>
              <a href="/privacy" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
                Política de Privacidade
              </a>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
