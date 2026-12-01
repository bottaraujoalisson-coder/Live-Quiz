import { useState } from 'react';
import {
  ArrowRight,
  Boxes,
  Clock,
  Gamepad2,
  Play,
  ShieldCheck,
  Smartphone,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import heroArenaBanner from '../assets/images/hero_gaming_arena_banner_1796067778503.jpg';
import quizArenaCover from '../assets/images/game_cover_quiz_arena_1795868098300.jpg';
import spiralTowerCover from '../assets/images/game_cover_spiral_tower_1795868098508.jpg';
import mobileAppShowcase from '../assets/images/mobile_games_app_showcase_1796067779514.jpg';
import { BrandMark, BRAND_LOGO_SRC } from './BrandMark';
import { PartnershipSection } from './PartnershipSection';
import { PWAInstallButton } from './PWAInstallButton';
import { FadeSlideIn } from './ui/effects';

interface ServiceLandingViewProps {
  onOpenLogin: () => void;
  onOpenRegister: () => void;
}

export function ServiceLandingView({
  onOpenLogin,
  onOpenRegister,
}: ServiceLandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [towerImgFailed, setTowerImgFailed] = useState(false);
  const [quizImgFailed, setQuizImgFailed] = useState(false);
  const [mobileImgFailed, setMobileImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col selection:bg-rose-500/30 selection:text-rose-100">
      {/* Top Bar Contract: clean single-line header */}
      <header className="sticky top-0 z-20 bg-[#070B14]/90 backdrop-blur-md border-b border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="#inicio"
            aria-label="Level Up Live — Arena de Jogos"
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-xl"
          >
            <BrandMark size="md" tone="dark" compactTextOnMobile />
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300"
          >
            <a
              href="#jogos"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Jogos
            </a>
            <a
              href="#como-jogar"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Como Jogar
            </a>
            <a
              href="#app-mobile"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              App Mobile
            </a>
            <a
              href="#parceiros"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Parcerias
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              data-testid="header-login-btn"
              className="inline-flex items-center justify-center gap-2 min-h-[44px] h-11 sm:h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
            >
              <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              Entrar e Jogar
            </button>
          </div>
        </div>
      </header>

      <main id="inicio" className="flex-1">
        {/* Gaming Hero Section */}
        <section className="relative overflow-hidden border-b border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              backgroundImage:
                'radial-gradient(ellipse 65% 55% at 72% 28%, rgba(225, 29, 72, 0.2), transparent 65%), radial-gradient(ellipse 50% 45% at 20% 20%, rgba(16, 185, 129, 0.14), transparent 60%)',
            }}
          />

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12 sm:pb-14">
            <FadeSlideIn>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
                {/* Left Column */}
                <div className="lg:col-span-6 space-y-6">
                  <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300">
                    <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>6 Horas Grátis no Cadastro · Jogos ao Vivo no TikTok Live</span>
                  </div>

                  <h1 className="font-display text-[clamp(2.25rem,4.4vw,3.75rem)] font-black tracking-tight leading-[1.03] text-white [text-wrap:balance]">
                    Jogos interativos onde o{' '}
                    <span className="bg-gradient-to-r from-rose-400 via-amber-300 to-emerald-400 bg-clip-text text-transparent">
                      chat decide quem vence
                    </span>
                  </h1>

                  <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                    Escale a <strong className="text-white">Torre Espiral 3D</strong> de 2.000
                    degraus ou enfrente o Vilão no{' '}
                    <strong className="text-white">Quiz Heróis vs. Vilão</strong> com 500
                    perguntas. Cada comentário, curtida e presente movimenta a partida ao vivo.
                  </p>

                  <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onOpenRegister}
                      data-testid="hero-play-now-btn"
                      className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold shadow-lg shadow-rose-950/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                    >
                      <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                      Criar Conta e Ganhar 6h Grátis
                    </button>

                    <button
                      type="button"
                      onClick={onOpenLogin}
                      data-testid="hero-login-btn"
                      className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-slate-100 text-sm font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                      Já tenho conta
                    </button>

                    <PWAInstallButton
                      variant="dark-floating"
                      label="Instalar App"
                      className="w-full sm:w-auto min-h-[48px] h-12 px-5 text-sm"
                    />
                  </div>
                </div>

                {/* Right Column: Key Art */}
                <div className="lg:col-span-6">
                  <div className="relative rounded-2xl overflow-hidden border border-white/15 bg-[#0F172A] shadow-2xl shadow-black/60 aspect-[16/10]">
                    {!heroImgFailed ? (
                      <img
                        src={heroArenaBanner}
                        alt="Arena de jogos Level Up Live com Torre Espiral 3D iluminada e palco de duelo Quiz Heróis contra Vilão"
                        referrerPolicy="no-referrer"
                        fetchPriority="high"
                        decoding="async"
                        onError={() => setHeroImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#0F172A] to-[#070B14]">
                        <img
                          src={BRAND_LOGO_SRC}
                          alt="Level Up Live"
                          className="w-20 h-20 rounded-2xl mb-4 ring-1 ring-white/15 shadow-lg object-cover"
                        />
                        <p className="font-display text-lg font-bold text-white">
                          Level Up Live — Jogos ao Vivo
                        </p>
                      </div>
                    )}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#070B14] via-[#070B14]/65 to-transparent"
                    />
                    <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                          Em Destaque na Arena
                        </p>
                        <p className="font-display text-base sm:text-lg font-extrabold text-white leading-tight">
                          Torre Espiral 3D · Quiz Heróis vs. Vilão
                        </p>
                      </div>
                      <a
                        href="#jogos"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-white hover:text-rose-300 transition-colors whitespace-nowrap"
                      >
                        Ver jogos
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            </FadeSlideIn>

            {/* 4-Column Gaming Stats Strip */}
            <div className="mt-10 sm:mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-white/10 pt-8">
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-emerald-400 tabular-nums">
                  06:00h
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Horas gratuitas liberadas automaticamente para toda nova conta
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-white tabular-nums">
                  2.000
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Degraus 3D em espiral com presentes ajudando o herói ou o vilão
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-rose-400 tabular-nums">
                  500
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Perguntas no Quiz com voto A, B ou C direto pelo chat da live
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-amber-300 tabular-nums">
                  100%
                </p>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Sincronização validada com seu TikTok Live e reconexão inteligente
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Official Game Catalog Section */}
        <section id="jogos" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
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
                    src={spiralTowerCover}
                    alt="Capa do jogo Torre Espiral 3D com 2.000 degraus flutuantes até as nuvens"
                    referrerPolicy="no-referrer"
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
                    src={quizArenaCover}
                    alt="Capa do jogo Quiz Interativo Heróis contra Vilão com arena de duelo ao vivo"
                    referrerPolicy="no-referrer"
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
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* How to Play Section */}
        <section
          id="como-jogar"
          className="bg-[#0B1120] border-t border-b border-white/10"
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
          </div>
        </section>

        {/* Mobile App Install Section */}
        <section id="app-mobile" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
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
                    src={mobileAppShowcase}
                    alt="Celular exibindo o jogo Torre Espiral 3D do aplicativo Level Up Live"
                    referrerPolicy="no-referrer"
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

        {/* Official Partnership Application Form */}
        <PartnershipSection />

        {/* Legal & Quick Links Strip (padded above the global fixed footer + WhatsApp button) */}
        <div className="border-t border-white/10 bg-[#05080F] pt-6 pb-32 sm:pb-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
            <BrandMark size="sm" tone="dark" />
            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
              <a href="#jogos" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
                Jogos
              </a>
              <a href="#como-jogar" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
                Como Jogar
              </a>
              <a href="#app-mobile" className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors">
                App Mobile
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
      </main>
    </div>
  );
}
