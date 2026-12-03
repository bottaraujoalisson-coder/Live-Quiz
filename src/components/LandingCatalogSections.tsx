import { useEffect, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  Boxes,
  ChevronDown,
  Gamepad2,
  Play,
  Smartphone,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import mobileShowcase540 from '../assets/images/mobile-showcase-540.webp';
import mobileShowcase720 from '../assets/images/mobile-showcase-720.webp';
import mobileShowcase960 from '../assets/images/mobile-showcase-960.webp';
import quizCover760 from '../assets/images/quiz-cover-760.webp';
import quizCover1000 from '../assets/images/quiz-cover-1000.webp';
import towerCover760 from '../assets/images/tower-cover-760.webp';
import towerCover1000 from '../assets/images/tower-cover-1000.webp';
import { LANDING_FAQS, type PublicSeoRoutePath } from '../seo/publicRoutes';
import { BrandMark } from './BrandMark';
import { PartnershipSection } from './PartnershipSection';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingCatalogSectionsProps {
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onNavigatePublicPath?: (path: PublicSeoRoutePath) => void;
}

export function LandingCatalogSections({
  onOpenLogin,
  onOpenRegister,
  onNavigatePublicPath,
}: LandingCatalogSectionsProps) {
  const [towerImgFailed, setTowerImgFailed] = useState(false);
  const [quizImgFailed, setQuizImgFailed] = useState(false);
  const [mobileImgFailed, setMobileImgFailed] = useState(false);

  const handlePublicLinkClick = (e: MouseEvent<HTMLAnchorElement>, path: PublicSeoRoutePath) => {
    if (!onNavigatePublicPath || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigatePublicPath(path);
  };

  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || hash === '#inicio') return;
    const id = hash.slice(1);
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return (
    <>
      {/* Official Game Catalog Section */}
      <section
        id="jogos"
        className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 [content-visibility:auto] [contain-intrinsic-size:auto_760px]"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-rose-400 mb-2">
              Catálogo de Jogos
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white [text-wrap:balance]">
              Escolha seu jogo e entre na partida
            </h2>
          </div>
          <p className="text-sm text-slate-400 max-w-md">
            Faça login ou crie sua conta para sincronizar sua transmissão ao vivo no TikTok e
            jogar com seu público em tempo real.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-7">
          {/* Game Card 1: Torre Espiral 3D */}
          <article
            data-testid="landing-game-card-tower"
            className="group rounded-2xl overflow-hidden bg-[#0F172A] border border-white/10 hover:border-emerald-400/50 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#070B14] overflow-hidden">
              {!towerImgFailed ? (
                <img
                  src={towerCover1000}
                  srcSet={`${towerCover760} 760w, ${towerCover1000} 1000w`}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 600px"
                  width={1000}
                  height={558}
                  alt="Capa do jogo Torre Espiral 3D com 2.000 degraus flutuantes até as nuvens"
                  loading="lazy"
                  decoding="async"
                  onError={() => setTowerImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Boxes className="w-12 h-12 text-emerald-400" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0F172A] via-[#0F172A]/60 to-transparent"
              />
              <div className="absolute bottom-3.5 left-5 right-5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                  Aventura 3D · 2.000 Degraus · Herói vs. Vilão
                </span>
              </div>
            </div>

            <div className="p-5 sm:p-7 flex-1 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <h3 className="font-display text-2xl font-black tracking-tight text-white">
                  Torre Espiral 3D — 2.000 Degraus
                </h3>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  Escale 2.000 plataformas suspensas saindo do chão até o topo nas nuvens. Novos
                  seguidores, compartilhamentos e presentes impulsionam o personagem para cima ou
                  jogam degraus para baixo até o desafio final de 10 segundos.
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/10 text-xs">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Controles
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Teclado, Joystick na tela e eventos da live
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Objetivo
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Sobreviver 10 segundos no topo para vencer
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-tower-btn"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] h-11 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar Torre 3D
                </button>

                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Criar conta (6h grátis)
                </button>

                <a
                  href="/torre-espiral-3d"
                  onClick={(e) => handlePublicLinkClick(e, '/torre-espiral-3d')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors whitespace-nowrap"
                >
                  Como funciona a Torre 3D
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>

          {/* Game Card 2: Quiz Heróis vs. Vilão */}
          <article
            data-testid="landing-game-card-quiz"
            className="group rounded-2xl overflow-hidden bg-[#0F172A] border border-white/10 hover:border-rose-400/50 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#070B14] overflow-hidden">
              {!quizImgFailed ? (
                <img
                  src={quizCover1000}
                  srcSet={`${quizCover760} 760w, ${quizCover1000} 1000w`}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 600px"
                  width={1000}
                  height={558}
                  alt="Capa do jogo Quiz Interativo Heróis contra Vilão com arena de duelo ao vivo"
                  loading="lazy"
                  decoding="async"
                  onError={() => setQuizImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Trophy className="w-12 h-12 text-rose-400" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0F172A] via-[#0F172A]/60 to-transparent"
              />
              <div className="absolute bottom-3.5 left-5 right-5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-rose-300">
                  Quiz Arcade · 500 Perguntas · Votação pelo Chat
                </span>
              </div>
            </div>

            <div className="p-5 sm:p-7 flex-1 flex flex-col justify-between gap-6">
              <div className="space-y-3">
                <h3 className="font-display text-2xl font-black tracking-tight text-white">
                  Quiz Interativo — Heróis vs. Vilão
                </h3>
                <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                  Batalha de perguntas ao vivo em baterias de 10 rodadas de 20 segundos. O chat
                  vota enviando A, B ou C com narração por voz, música contínua de game show,
                  placar dos Heróis contra o Vilão e pódios Top 3 ao vivo.
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/10 text-xs">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Interação
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Voto único A, B ou C no chat + Pódio de Curtidas
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Ritmo
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      500 perguntas sorteadas com narração e áudio ativo
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-quiz-btn"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] h-11 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar Quiz
                </button>

                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Criar conta (6h grátis)
                </button>

                <a
                  href="/quiz-tiktok-live"
                  onClick={(e) => handlePublicLinkClick(e, '/quiz-tiktok-live')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-rose-300 hover:text-rose-200 transition-colors whitespace-nowrap"
                >
                  Ver regras do Quiz
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* How to Play Section */}
      <section
        id="como-jogar"
        className="bg-[#0B1120] border-t border-b border-white/10 [content-visibility:auto] [contain-intrinsic-size:auto_520px]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300 mb-2">
              Como Jogar
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white [text-wrap:balance]">
              Sua arena no ar em menos de dois minutos
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="rounded-2xl bg-[#0F172A] border border-white/10 p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center">
                <Gamepad2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                1. Crie sua conta e ganhe 6h grátis
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Cadastre-se em segundos para desbloquear todos os jogos, receber 6 horas iniciais
                e manter seu saldo e histórico sempre salvos.
              </p>
            </div>

            <div className="rounded-2xl bg-[#0F172A] border border-white/10 p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center">
                <Zap className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                2. Sincronize e valide seu TikTok
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Abra sua live no TikTok, informe seu @ e clique em{' '}
                <strong className="text-white">SINCRONIZAR TIKTOK</strong> para validar ao vivo e
                liberar o início da transmissão.
              </p>
            </div>

            <div className="rounded-2xl bg-[#0F172A] border border-white/10 p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center">
                <Users className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                3. Jogue com todo o chat ao vivo
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Seus espectadores participam em tempo real com votos A, B ou C, curtidas e
                presentes com reconexão automática se a internet oscilar.
              </p>
            </div>
          </div>

          <div className="mt-8 flex justify-start">
            <a
              href="/como-usar-na-live"
              onClick={(e) => handlePublicLinkClick(e, '/como-usar-na-live')}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-semibold text-slate-100 transition-colors"
            >
              Ver guia completo para celular, OBS e TikTok LIVE Studio
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Mobile App Install Section */}
      <section
        id="app-mobile"
        className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20 [content-visibility:auto] [contain-intrinsic-size:auto_480px]"
      >
        <div className="rounded-3xl overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#111827] to-[#1A1025] border border-white/15 shadow-2xl shadow-black/50">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 p-5 sm:p-12 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-rose-400">
                <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                Aplicativo Mobile
              </div>

              <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white [text-wrap:balance]">
                Instale o Level Up direto no seu celular
              </h2>

              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                Toque em instalar para adicionar o ícone do Level Up na tela inicial do seu
                Android ou iPhone. O app abre em tela cheia sem barra de navegador para você
                acompanhar e operar os jogos em um toque.
              </p>

              <p className="text-xs font-medium text-slate-400">
                Android Chrome · Edge · iPhone Safari · Instalação instantânea sem loja
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-2">
                <PWAInstallButton
                  variant="solid"
                  label="Instalar App no Celular"
                  className="w-full sm:w-auto min-h-[48px] h-12 px-6 text-sm font-bold"
                />

                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Criar conta gratuita (6h grátis)
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 h-full min-h-[260px] lg:min-h-[380px] bg-[#070B14]">
              {!mobileImgFailed ? (
                <img
                  src={mobileShowcase960}
                  srcSet={`${mobileShowcase540} 540w, ${mobileShowcase720} 720w, ${mobileShowcase960} 960w`}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 520px"
                  width={960}
                  height={716}
                  alt="Celular exibindo o jogo Torre Espiral 3D do aplicativo Level Up Live"
                  loading="lazy"
                  decoding="async"
                  onError={() => setMobileImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-slate-300">
                  <Smartphone className="w-12 h-12 text-rose-400" aria-hidden="true" />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions Section (SEO + User Clarity) */}
      <section
        id="faq"
        className="border-t border-white/10 bg-[#070B14] py-14 sm:py-20 [content-visibility:auto] [contain-intrinsic-size:auto_560px]"
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-300 mb-2">
              Perguntas Frequentes
            </p>
            <h2 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white">
              Dúvidas sobre jogos interativos no TikTok Live
            </h2>
          </div>

          <div className="space-y-3">
            {LANDING_FAQS.map((faq) => (
              <details
                key={faq.question}
                className="group rounded-2xl bg-[#0F172A] border border-white/10 px-5 py-4"
              >
                <summary className="flex items-center justify-between gap-4 font-semibold text-sm sm:text-base text-white cursor-pointer list-none">
                  <span>{faq.question}</span>
                  <ChevronDown
                    className="w-4 h-4 text-slate-400 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-3 text-sm text-slate-300 leading-relaxed">{faq.answer}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Official Partnership Application Form */}
      <PartnershipSection />

      {/* Legal & Quick Links Strip (padded above the global fixed footer + WhatsApp button) */}
      <div className="border-t border-white/10 bg-[#05080F] pt-6 pb-32 sm:pb-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <BrandMark size="sm" tone="dark" />
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            <a
              href="/torre-espiral-3d"
              onClick={(e) => handlePublicLinkClick(e, '/torre-espiral-3d')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
            >
              Torre Espiral 3D
            </a>
            <a
              href="/quiz-tiktok-live"
              onClick={(e) => handlePublicLinkClick(e, '/quiz-tiktok-live')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
            >
              Quiz ao Vivo
            </a>
            <a
              href="/como-usar-na-live"
              onClick={(e) => handlePublicLinkClick(e, '/como-usar-na-live')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
            >
              Guia da Live
            </a>
            <a href="#faq" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
              FAQ
            </a>
            <a href="#parceiros" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
              Parcerias
            </a>
            <a href="/terms" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
              Termos de Serviço
            </a>
            <a href="/privacy" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
              Política de Privacidade
            </a>
            <button
              type="button"
              onClick={onOpenLogin}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors cursor-pointer"
            >
              Entrar na conta
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
