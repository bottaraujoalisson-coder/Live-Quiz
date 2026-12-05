import { useEffect, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  Boxes,
  ChevronDown,
  Crown,
  Gamepad2,
  Hammer,
  Play,
  Smartphone,
  Sparkles,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import mobileShowcase540 from '../assets/images/mobile-showcase-540.webp';
import mobileShowcase720 from '../assets/images/mobile-showcase-720.webp';
import mobileShowcase960 from '../assets/images/mobile-showcase-960.webp';
import { LANDING_FAQS, type PublicSeoRoutePath } from '../seo/publicRoutes';
import { GAME_COVERS } from '../utils/gameCovers';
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
  const [communityTowerImgFailed, setCommunityTowerImgFailed] = useState(false);
  const [rankingArenaImgFailed, setRankingArenaImgFailed] = useState(false);
  const [towerImgFailed, setTowerImgFailed] = useState(false);
  const [quizImgFailed, setQuizImgFailed] = useState(false);
  const [mobileImgFailed, setMobileImgFailed] = useState(false);

  const communityCover = GAME_COVERS['community-tower'];
  const rankingArenaCover = GAME_COVERS['ranking-arena'];
  const towerCover = GAME_COVERS.tower;
  const quizCover = GAME_COVERS.ranking;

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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Game Card 1: Torre da Comunidade */}
          <article
            data-testid="landing-game-card-community-tower"
            className="group rounded-2xl overflow-hidden bg-[#0F172A] border border-white/10 hover:border-amber-400/50 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#070B14] overflow-hidden">
              {!communityTowerImgFailed ? (
                <img
                  src={communityCover.src}
                  srcSet={communityCover.srcSet}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 420px"
                  width={communityCover.width}
                  height={communityCover.height}
                  alt={communityCover.alt}
                  loading="lazy"
                  decoding="async"
                  onError={() => setCommunityTowerImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Hammer className="w-12 h-12 text-amber-400" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0F172A] via-[#0F172A]/60 to-transparent"
              />
              <div className="absolute bottom-3.5 left-5 right-5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Parede 30×10 · 300 Blocos · Construtores vs. Destruidores
                </span>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Torre da Comunidade
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Construa uma parede única de 30 linhas por 10 colunas com evolução de blocos a
                  cada 5 níveis. Alcance o topo e resista à contagem regressiva de 10 segundos com
                  Ranking de Moedas e Ranking de Curtidas ao vivo.
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Progressão
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      6 materiais (muda a cada 5 linhas)
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Vitória
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Segurar 10s no topo sem demolir
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-community-tower-btn"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Criar conta
                </button>
              </div>
            </div>
          </article>

          {/* Game Card 2: Arena dos Rankings — Top 10 */}
          <article
            data-testid="landing-game-card-ranking-arena"
            className="group rounded-2xl overflow-hidden bg-[#0F172A] border border-white/10 hover:border-cyan-400/50 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#070B14] overflow-hidden">
              {!rankingArenaImgFailed ? (
                <img
                  src={rankingArenaCover.src}
                  sizes="(max-width: 767px) calc(100vw - 32px), 580px"
                  width={rankingArenaCover.width}
                  height={rankingArenaCover.height}
                  alt={rankingArenaCover.alt}
                  loading="lazy"
                  decoding="async"
                  onError={() => setRankingArenaImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Crown className="w-12 h-12 text-amber-300" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#0F172A] via-[#0F172A]/60 to-transparent"
              />
              <div className="absolute bottom-3.5 left-5 right-5 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Top 10 ao Vivo · Curtidas · Compartilhamentos · Moedas
                </span>
              </div>
            </div>

            <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Arena dos Rankings — Top 10
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Disputa 100% focada nos 3 pódios de 10 posições (#1 a #10): Curtidas,
                  Compartilhamentos e Moedas. Ultrapassagens dramáticas no #1, Turbo por presente,
                  comando !rank e destaque do Top 10 no chat mantêm o público competindo sem parar.
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Rankings
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      3 tabelas Top 10 simultâneas
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Engajamento
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Presentes, Curtidas, Shares e !rank
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-ranking-arena-btn"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <button
                  type="button"
                  onClick={onOpenRegister}
                  className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Criar conta
                </button>
              </div>
            </div>
          </article>

          {/* Game Card 2: Torre Espiral 3D */}
          <article
            data-testid="landing-game-card-tower"
            className="group rounded-2xl overflow-hidden bg-[#0F172A] border border-white/10 hover:border-emerald-400/50 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#070B14] overflow-hidden">
              {!towerImgFailed ? (
                <img
                  src={towerCover.src}
                  srcSet={towerCover.srcSet}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 420px"
                  width={towerCover.width}
                  height={towerCover.height}
                  alt={towerCover.alt}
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

            <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Torre Espiral 3D
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Escale 2.000 plataformas suspensas saindo do chão até o topo nas nuvens. Novos
                  seguidores, compartilhamentos e presentes impulsionam o personagem para cima ou
                  jogam degraus para baixo até o desafio final de 10 segundos.
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Controles
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Teclado, Joystick e eventos da live
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Objetivo
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Sobreviver 10 segundos no topo
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-tower-btn"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <a
                  href="/torre-espiral-3d"
                  onClick={(e) => handlePublicLinkClick(e, '/torre-espiral-3d')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-emerald-300 hover:text-emerald-200 transition-colors whitespace-nowrap"
                >
                  Como funciona
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>

          {/* Game Card 3: Quiz Heróis vs. Vilão */}
          <article
            data-testid="landing-game-card-quiz"
            className="group rounded-2xl overflow-hidden bg-[#0F172A] border border-white/10 hover:border-rose-400/50 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#070B14] overflow-hidden">
              {!quizImgFailed ? (
                <img
                  src={quizCover.src}
                  srcSet={quizCover.srcSet}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 420px"
                  width={quizCover.width}
                  height={quizCover.height}
                  alt={quizCover.alt}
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

            <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Quiz Heróis vs. Vilão
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Batalha de perguntas ao vivo em baterias de 10 rodadas de 20 segundos. O chat
                  vota enviando A, B ou C com narração por voz, música contínua de game show,
                  placar dos Heróis contra o Vilão e pódios Top 3 ao vivo.
                </p>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/10 text-xs">
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Interação
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      Voto A, B ou C no chat + Curtidas
                    </dd>
                  </div>
                  <div>
                    <dt className="font-bold uppercase tracking-wider text-slate-400">
                      Ritmo
                    </dt>
                    <dd className="text-slate-200 font-semibold mt-1">
                      500 perguntas com narração ao vivo
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-quiz-btn"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] h-11 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-extrabold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <a
                  href="/quiz-tiktok-live"
                  onClick={(e) => handlePublicLinkClick(e, '/quiz-tiktok-live')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-2 text-xs font-semibold text-rose-300 hover:text-rose-200 transition-colors whitespace-nowrap"
                >
                  Ver regras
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
                1. Crie sua conta e contrate horas
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Cadastre-se em segundos, escolha um plano de 1h a 48h (a partir de R$ 2,99) via PIX
                e mantenha seu saldo sempre pronto para transmitir.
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

                <a
                  href="/planos"
                  onClick={(e) => handlePublicLinkClick(e, '/planos')}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] h-12 px-5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-200 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                  Ver planos e vantagens
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </a>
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
              href="/planos"
              onClick={(e) => handlePublicLinkClick(e, '/planos')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center text-emerald-300 hover:text-white transition-colors font-semibold"
            >
              Planos e Vantagens
            </a>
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
