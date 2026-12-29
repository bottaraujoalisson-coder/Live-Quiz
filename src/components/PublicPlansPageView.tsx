import { type MouseEvent, useEffect } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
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
  DEDICATED_GUIDE_PATHS,
  LANDING_FAQS,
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
    title: 'Acesso completo aos 4 jogos',
    description:
      'Use o mesmo saldo de horas no Batle Tik Tok, Fúria na Granja 3D, Torre da Comunidade e Torre Espiral 3D.',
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
      className="min-h-screen bg-[#090C15] text-slate-100 flex flex-col selection:bg-[#FF1E56]/30 selection:text-white"
    >
      <a
        href="#conteudo-principal"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-[#FF1E56] focus:px-4 focus:py-2.5 focus:text-sm focus:font-bold focus:text-white focus:shadow-lg"
      >
        Pular para o conteúdo principal
      </a>
      {/* Top Bar (Logo top-left + familiar nav labels — Jakob's Law) */}
      <header
        className="sticky top-0 z-20 bg-[#090C15]/95 backdrop-blur-md border-b border-white/10"
        style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
      >
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="min-w-0 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D8FF] rounded-xl"
          >
            <BrandMark size="md" tone="dark" compactTextOnMobile />
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden lg:flex items-center gap-6 text-sm font-semibold text-slate-300"
          >
            <a
              href="/"
              onClick={(e) => handleLinkClick(e, '/')}
              className="inline-flex items-center min-h-[40px] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Início
            </a>
            <a
              href="/planos"
              onClick={(e) => handleLinkClick(e, '/planos')}
              className="inline-flex items-center min-h-[40px] text-[#00D8FF] font-bold whitespace-nowrap shrink-0"
              aria-current="page"
            >
              Planos e Vantagens
            </a>
            <a
              href="/torre-espiral-3d"
              onClick={(e) => handleLinkClick(e, '/torre-espiral-3d')}
              className="inline-flex items-center min-h-[40px] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Torre Espiral
            </a>
            <a
              href="/como-usar-na-live"
              onClick={(e) => handleLinkClick(e, '/como-usar-na-live')}
              className="inline-flex items-center min-h-[40px] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Como Usar
            </a>
          </nav>

          <button
            type="button"
            onClick={onOpenLogin}
            data-testid="plans-header-login-btn"
            className="inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] h-11 sm:h-10 px-3 sm:px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs sm:text-sm font-bold shadow-md shadow-[#FF1E56]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
          >
            <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Entrar e Jogar</span>
          </button>
        </div>

        {/* Mobile & Tablet Quick Nav Strip (< lg) */}
        <nav
          aria-label="Atalhos rápidos mobile"
          data-testid="plans-mobile-quick-nav"
          className="lg:hidden border-t border-white/10 bg-[#121726]/95 px-3 sm:px-6 py-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="snap-start inline-flex items-center min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-white/[0.04] text-xs font-bold text-slate-200 whitespace-nowrap shrink-0"
          >
            Início
          </a>
          <a
            href="/planos"
            onClick={(e) => handleLinkClick(e, '/planos')}
            aria-current="page"
            className="snap-start inline-flex items-center min-h-[44px] px-3.5 rounded-xl bg-[#00D8FF]/15 border border-[#00D8FF]/40 text-xs font-bold text-[#00D8FF] whitespace-nowrap shrink-0"
          >
            Planos
          </a>
          <a
            href="/torre-espiral-3d"
            onClick={(e) => handleLinkClick(e, '/torre-espiral-3d')}
            className="snap-start inline-flex items-center min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-white/[0.04] text-xs font-bold text-slate-200 whitespace-nowrap shrink-0"
          >
            Torre Espiral
          </a>
          <a
            href="/como-usar-na-live"
            onClick={(e) => handleLinkClick(e, '/como-usar-na-live')}
            className="snap-start inline-flex items-center min-h-[44px] px-3.5 rounded-xl border border-white/10 bg-white/[0.04] text-xs font-bold text-slate-200 whitespace-nowrap shrink-0"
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
                'radial-gradient(ellipse 65% 55% at 75% 20%, rgba(0, 216, 255, 0.14), transparent 65%), radial-gradient(ellipse 50% 45% at 20% 25%, rgba(255, 30, 86, 0.14), transparent 60%)',
            }}
          />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-12 pb-10 sm:pb-14">
            <nav aria-label="Breadcrumb" className="mb-4 sm:mb-6 flex flex-wrap items-center gap-2 text-xs text-slate-400 font-semibold">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 px-2.5 sm:px-0 -ml-2.5 sm:ml-0 rounded-lg hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Voltar ao Início
              </a>
              <span aria-hidden="true">/</span>
              <span className="text-white font-bold">Planos e Vantagens</span>
            </nav>

            <div className="max-w-3xl space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider sm:tracking-widest text-[#00D8FF]">
                Sem mensalidade · Descontos progressivos · PIX instantâneo
              </p>
              <h1 className="font-display text-[clamp(1.75rem,5vw,3.4rem)] font-black tracking-tight leading-[1.06] text-white">
                Planos sob demanda com{' '}
                <span className="bg-gradient-to-r from-[#00E5FF] via-[#8B5CF6] to-[#FF1E56] bg-clip-text text-transparent">
                  descontos progressivos até 25% OFF
                </span>
              </h1>
              <p className="text-sm sm:text-lg text-slate-300 leading-relaxed">
                Escolha apenas a quantidade de horas que precisa para suas lives no TikTok a partir de{' '}
                <strong className="text-white">R$ 0,99/h</strong>. Todos os pacotes liberam acesso
                completo aos jogos interativos, ao Level Up Studio e só consomem saldo quando você
                está transmitindo ao vivo.
              </p>

              <button
                type="button"
                onClick={onOpenRegister}
                data-testid="plans-signup-bonus-banner"
                className="w-full sm:w-auto text-left rounded-2xl sm:rounded-full bg-[#121726] border border-[#00D8FF]/35 text-slate-100 px-4 py-2.5 min-h-[44px] inline-flex flex-wrap items-center justify-between gap-2.5 hover:border-[#00D8FF]/70 transition-colors cursor-pointer"
              >
                <span className="text-xs sm:text-sm font-bold tracking-wide leading-snug">
                  1 HORA DE LIVE GRÁTIS NO PRIMEIRO CADASTRO
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FF1E56] text-white px-3 py-1 text-xs font-extrabold shrink-0">
                  Criar conta grátis
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Plans Grid — Dark Native 60% #090C15 · 30% #121726 · 10% #FF1E56 CTAs */}
        <section
          aria-label="Lista de planos disponíveis"
          className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-16 border-b border-white/10"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {CREDIT_PACKAGES.map((pkg) => {
              const referenceTotalCents =
                pkg.originalPriceCents || BASE_HOURLY_RATE_CENTS * pkg.hours;
              const savingsCents = Math.max(0, referenceTotalCents - pkg.priceCents);
              const isFeatured = Boolean(pkg.featured);

              return (
                <article
                  key={pkg.id}
                  data-testid={`public-plan-card-${pkg.id}`}
                  className={`relative rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5 sm:gap-6 transition-all ${
                    isFeatured
                      ? 'bg-gradient-to-b from-[#17203A] to-[#121726] border-2 border-[#00D8FF]/65 shadow-2xl shadow-[#00D8FF]/15'
                      : 'bg-[#121726] border border-white/10 hover:border-white/25 shadow-lg'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                          Pacote de Transmissão
                        </p>
                        <h2 className="font-display text-xl sm:text-2xl font-black text-white mt-0.5">
                          {pkg.name}
                        </h2>
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                        {pkg.discountPercent > 0 ? (
                          <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold bg-[#00D8FF]/15 border border-[#00D8FF]/35 text-[#00D8FF]">
                            {pkg.discountLabel} OFF
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold bg-white/5 border border-white/15 text-slate-300">
                            Base
                          </span>
                        )}
                        {pkg.badge && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide ${
                              isFeatured
                                ? 'bg-[#FF1E56] text-white'
                                : 'bg-[#8B5CF6]/20 border border-[#8B5CF6]/40 text-[#C4B5FD]'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" aria-hidden="true" />
                            {pkg.badge}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/10">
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
                        <span className="font-mono font-bold text-[#00D8FF] tabular-nums">
                          {formatCurrencyBrl(pkg.hourlyRateBrl)}/hora
                        </span>
                        {pkg.discountPercent > 0 ? (
                          <span className="font-mono font-semibold text-slate-300 tabular-nums">
                            economize {formatCurrencyBrl(centsToBrl(savingsCents))}
                          </span>
                        ) : (
                          <span className="text-slate-400">Preço base por hora</span>
                        )}
                      </div>
                    </div>

                    <p className="text-sm text-slate-300 leading-relaxed">{pkg.subtitle}</p>

                    <ul className="space-y-2 pt-3 border-t border-white/10 text-xs text-slate-200">
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                        <span>Todos os jogos interativos liberados</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                        <span>Horas descontam apenas durante a live ativa</span>
                      </li>
                      <li className="flex items-center gap-2">
                        <Check className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                        <span>Level Up Studio (câmera e LivePix livre) incluso</span>
                      </li>
                    </ul>
                  </div>

                  {/* 10% Impact Color EXCLUSIVELY on CTAs (#FF1E56) */}
                  <button
                    type="button"
                    onClick={onOpenRegister}
                    data-testid={`public-plan-cta-${pkg.id}`}
                    className="inline-flex items-center justify-center gap-2 w-full min-h-[46px] px-5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-extrabold shadow-md shadow-[#FF1E56]/25 transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                    Escolher {pkg.name}
                  </button>
                </article>
              );
            })}
          </div>
        </section>

        {/* Comparison Section: Cards on Mobile, Table on Desktop */}
        <section
          aria-label="Comparativo dos planos"
          className="bg-[#121726]/65 border-b border-white/10 py-10 sm:py-16"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5 sm:space-y-6">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-[#00D8FF] mb-2">
                Comparativo Progressivo Transparente
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
                Compare todos os pacotes com descontos progressivos
              </h2>
            </div>

            {/* Mobile & Tablet Scannable Comparison Cards (< lg) */}
            <div className="lg:hidden grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              {CREDIT_PACKAGES.map((pkg) => (
                <div
                  key={`cmp-mob-${pkg.id}`}
                  className={`rounded-2xl border p-4 space-y-2.5 ${
                    pkg.featured
                      ? 'border-[#00D8FF]/50 bg-[#121C34]'
                      : 'border-white/10 bg-[#090C15]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-display text-base font-black text-white">
                        {pkg.name}
                      </span>
                      {pkg.badge ? (
                        <span className="ml-2 text-[11px] font-extrabold text-[#FF1E56]">
                          · {pkg.badge}
                        </span>
                      ) : null}
                    </div>
                    <span className="rounded-full bg-[#00D8FF]/15 border border-[#00D8FF]/30 px-2.5 py-0.5 font-mono text-xs font-bold text-[#00D8FF] shrink-0">
                      {pkg.discountPercent > 0 ? `${pkg.discountLabel} OFF` : '0%'}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#121726]/80 border border-white/10 p-2.5 text-center">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Original</p>
                      <p className="font-mono text-xs text-slate-300 tabular-nums mt-0.5">
                        {formatCurrencyBrl(pkg.originalPriceBrl)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Final</p>
                      <p className="font-mono text-sm font-black text-white tabular-nums mt-0.5">
                        {formatCurrencyBrl(pkg.priceBrl)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] font-bold uppercase text-slate-400">Por hora</p>
                      <p className="font-mono text-xs font-bold text-[#00D8FF] tabular-nums mt-0.5">
                        {formatCurrencyBrl(pkg.hourlyRateBrl)}/h
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300">
                    <span className="text-slate-400 font-semibold">Ideal para: </span>
                    {PLAN_IDEAL_FOR[pkg.id] ?? pkg.subtitle}
                  </p>
                </div>
              ))}
            </div>

            {/* Desktop Comparison Table (lg+) */}
            <div className="hidden lg:block overflow-x-auto rounded-2xl border border-white/10 bg-[#090C15]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] font-bold uppercase tracking-wider text-slate-400 bg-[#121726]">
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
                      className={pkg.featured ? 'bg-[#00D8FF]/[0.06]' : 'hover:bg-white/[0.02]'}
                    >
                      <td className="py-3.5 px-4 font-bold text-white whitespace-nowrap">
                        {pkg.name}
                        {pkg.badge ? (
                          <span className="ml-2 text-[11px] font-extrabold text-[#FF1E56]">
                            · {pkg.badge}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-slate-400 tabular-nums">
                        {formatCurrencyBrl(pkg.originalPriceBrl)}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-[#00D8FF] tabular-nums">
                        {pkg.discountPercent > 0 ? `${pkg.discountLabel} OFF` : '0%'}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-black text-white tabular-nums">
                        {formatCurrencyBrl(pkg.priceBrl)}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-[#00D8FF] tabular-nums">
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
          className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-16"
        >
          <div className="max-w-2xl mb-8 sm:mb-10">
            <p className="text-xs font-bold uppercase tracking-widest text-[#00D8FF] mb-2">
              Vantagens Exclusivas
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
              Tudo o que está incluído em qualquer plano escolhido
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {PLATFORM_BENEFITS.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <div
                  key={benefit.title}
                  className="rounded-2xl bg-[#121726] border border-white/10 p-5 sm:p-6 space-y-3"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#00D8FF]/12 border border-[#00D8FF]/30 text-[#00D8FF] flex items-center justify-center">
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="font-display text-lg font-bold text-white">{benefit.title}</h3>
                  <p className="text-sm text-slate-300 leading-relaxed">{benefit.description}</p>
                </div>
              );
            })}
          </div>

          {/* Bottom Conversion Strip */}
          <div className="mt-10 sm:mt-12 rounded-2xl bg-gradient-to-r from-[#121726] via-[#17203A] to-[#1D1229] border border-white/12 p-5 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 sm:gap-6 shadow-xl">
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
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-bold shadow-md shadow-[#FF1E56]/25 transition-colors cursor-pointer"
              >
                Criar Conta e Contratar
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-[#090C15] hover:bg-[#1A2136] border border-white/15 text-slate-100 text-sm font-bold transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#00D8FF]" aria-hidden="true" />
                Já tenho conta
              </button>
            </div>
          </div>
        </section>

        {/* Visible FAQ Section matching FAQPage structured data */}
        <section
          id="faq-planos"
          aria-label="Perguntas frequentes sobre planos e horas"
          className="border-t border-white/10 bg-[#090C15] py-10 sm:py-16"
        >
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <div className="mb-8">
              <p className="text-xs font-bold uppercase tracking-widest text-[#00D8FF] mb-2">
                Dúvidas Frequentes
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
                Perguntas sobre planos, bônus e transmissão ao vivo
              </h2>
            </div>

            <div className="space-y-3">
              {LANDING_FAQS.map((faq) => (
                <details
                  key={faq.question}
                  className="group rounded-2xl bg-[#121726] border border-white/10 overflow-hidden"
                >
                  <summary className="flex items-center justify-between gap-4 min-h-[48px] px-4 sm:px-5 py-3.5 sm:py-4 font-bold text-sm sm:text-base text-white cursor-pointer list-none select-none">
                    <span>{faq.question}</span>
                    <ChevronDown
                      className="w-4 h-4 text-[#00D8FF] shrink-0 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="px-4 sm:px-5 pb-4 text-sm text-slate-300 leading-relaxed">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer
          className="border-t border-white/10 bg-[#06080F] text-slate-400 pt-6 sm:pb-24"
          style={{ paddingBottom: 'calc(7.5rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
            <BrandMark size="sm" tone="dark" />
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
              <a
                href="/"
                onClick={(e) => handleLinkClick(e, '/')}
                className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
              >
                Início
              </a>
              {DEDICATED_GUIDE_PATHS.map((guidePath) => {
                const guideCfg = getPublicSeoRouteConfig(guidePath);
                return (
                  <a
                    key={`plans-footer-${guidePath}`}
                    href={guidePath}
                    onClick={(e) => handleLinkClick(e, guidePath)}
                    className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
                  >
                    {guideCfg.navLabel}
                  </a>
                );
              })}
              <a href="/terms" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
                Termos de Serviço
              </a>
              <a href="/privacy" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
                Política de Privacidade
              </a>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}
