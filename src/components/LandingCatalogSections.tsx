import { useEffect, useState, type MouseEvent } from 'react';
import {
  ArrowRight,
  Boxes,
  ChevronDown,
  Flame,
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
  const [battleTikTokImgFailed, setBattleTikTokImgFailed] = useState(false);
  const [farmFuryImgFailed, setFarmFuryImgFailed] = useState(false);
  const [communityTowerImgFailed, setCommunityTowerImgFailed] = useState(false);
  const [towerImgFailed, setTowerImgFailed] = useState(false);
  const [mobileImgFailed, setMobileImgFailed] = useState(false);

  const battleTikTokCover = GAME_COVERS['battle-tiktok'];
  const farmFuryCover = GAME_COVERS['farm-fury'];
  const communityCover = GAME_COVERS['community-tower'];
  const towerCover = GAME_COVERS.tower;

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
      {/* Official Game Catalog Section — Dark Native 60% #090C15 · 30% #121726 · 10% #FF1E56 CTAs */}
      <section
        id="jogos"
        className="scroll-mt-32 lg:scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-20 [content-visibility:auto] [contain-intrinsic-size:auto_760px]"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-8 sm:mb-10">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-widest text-[#00D8FF] mb-2">
              Catálogo Oficial
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white [text-wrap:balance]">
              Escolha o jogo ideal para a sua live
            </h2>
          </div>
          <p className="text-sm text-slate-400 max-w-md">
            Quatro experiências interativas onde seus espectadores controlam a partida em tempo real.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
          {/* Game Card 1: Batle Tik Tok */}
          <article
            data-testid="landing-game-card-battle-tiktok"
            className="group rounded-2xl overflow-hidden bg-[#121726] border border-white/10 hover:border-[#00D8FF]/40 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#090C15] overflow-hidden">
              {!battleTikTokImgFailed ? (
                <img
                  src={battleTikTokCover.src}
                  srcSet={battleTikTokCover.srcSet}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 580px"
                  width={battleTikTokCover.width}
                  height={battleTikTokCover.height}
                  alt={battleTikTokCover.alt}
                  loading="lazy"
                  decoding="async"
                  onError={() => setBattleTikTokImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Trophy className="w-12 h-12 text-[#00D8FF]" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#121726] via-[#121726]/60 to-transparent"
              />
            </div>

            <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-4 sm:gap-5">
              <div className="space-y-2">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Batle Tik Tok
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Disputas ao vivo de moedas e curtidas entre seus espectadores, com ranking semanal e diário para destacar os maiores campeões da live.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch lg:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-battle-tiktok-btn"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] h-11 px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-extrabold shadow-md shadow-[#FF1E56]/25 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <a
                  href="/batle-tik-tok"
                  onClick={(e) => handlePublicLinkClick(e, '/batle-tik-tok')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-[#00D8FF] transition-colors whitespace-nowrap"
                >
                  Saiba mais
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>

          {/* Game Card 2: Fúria na Granja */}
          <article
            data-testid="landing-game-card-farm-fury"
            className="group rounded-2xl overflow-hidden bg-[#121726] border border-white/10 hover:border-[#00D8FF]/40 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#090C15] overflow-hidden">
              {!farmFuryImgFailed ? (
                <img
                  src={farmFuryCover.src}
                  srcSet={farmFuryCover.srcSet}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 580px"
                  width={farmFuryCover.width}
                  height={farmFuryCover.height}
                  alt={farmFuryCover.alt}
                  loading="lazy"
                  decoding="async"
                  onError={() => setFarmFuryImgFailed(true)}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Flame className="w-12 h-12 text-[#FF1E56]" aria-hidden="true" />
                </div>
              )}
              <span className="absolute top-3 left-3 rounded-full bg-[#090C15]/90 border border-[#00D8FF]/40 text-[#00D8FF] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider backdrop-blur-xs">
                Novo · 3D 9:16
              </span>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#121726] via-[#121726]/60 to-transparent"
              />
            </div>

            <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-4 sm:gap-5">
              <div className="space-y-2">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Fúria na Granja
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Arena 3D em primeira pessoa no celeiro: galinhas vilãs lotam o chão de ovos enquanto fazendeiros heróis e o público lutam para limpar tudo ao vivo.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch lg:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-farm-fury-btn"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] h-11 px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-extrabold shadow-md shadow-[#FF1E56]/25 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <a
                  href="/furia-na-granja"
                  onClick={(e) => handlePublicLinkClick(e, '/furia-na-granja')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-[#00D8FF] transition-colors whitespace-nowrap"
                >
                  Saiba mais
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>

          {/* Game Card 3: Torre da Comunidade */}
          <article
            data-testid="landing-game-card-community-tower"
            className="group rounded-2xl overflow-hidden bg-[#121726] border border-white/10 hover:border-[#00D8FF]/40 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#090C15] overflow-hidden">
              {!communityTowerImgFailed ? (
                <img
                  src={communityCover.src}
                  srcSet={communityCover.srcSet}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 580px"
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
                  <Hammer className="w-12 h-12 text-[#00D8FF]" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#121726] via-[#121726]/60 to-transparent"
              />
            </div>

            <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-4 sm:gap-5">
              <div className="space-y-2">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Torre da Comunidade
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Sua audiência trabalha junta para construir uma torre gigante até o espaço enquanto os rivais tentam derrubar os blocos ao vivo.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch lg:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-community-tower-btn"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] h-11 px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-extrabold shadow-md shadow-[#FF1E56]/25 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <a
                  href="/torre-da-comunidade"
                  onClick={(e) => handlePublicLinkClick(e, '/torre-da-comunidade')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-[#00D8FF] transition-colors whitespace-nowrap"
                >
                  Saiba mais
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>

          {/* Game Card 4: Torre Espiral */}
          <article
            data-testid="landing-game-card-tower"
            className="group rounded-2xl overflow-hidden bg-[#121726] border border-white/10 hover:border-[#00D8FF]/40 transition-all shadow-xl shadow-black/40 flex flex-col"
          >
            <div className="relative aspect-[16/10] w-full bg-[#090C15] overflow-hidden">
              {!towerImgFailed ? (
                <img
                  src={towerCover.src}
                  srcSet={towerCover.srcSet}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 580px"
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
                  <Boxes className="w-12 h-12 text-[#00D8FF]" aria-hidden="true" />
                </div>
              )}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#121726] via-[#121726]/60 to-transparent"
              />
            </div>

            <div className="p-4 sm:p-6 flex-1 flex flex-col justify-between gap-4 sm:gap-5">
              <div className="space-y-2">
                <h3 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white">
                  Torre Espiral
                </h3>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Ajude o herói a escalar até o topo das nuvens enquanto curtidas, compartilhamentos e presentes aceleram ou desafiam a subida.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row items-stretch lg:items-center gap-2.5 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  data-testid="landing-open-tower-btn"
                  className="flex-1 inline-flex items-center justify-center gap-2 min-h-[44px] h-11 px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-sm font-extrabold shadow-md shadow-[#FF1E56]/25 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56]"
                >
                  <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                  Entrar e Jogar
                </button>

                <a
                  href="/torre-espiral-3d"
                  onClick={(e) => handlePublicLinkClick(e, '/torre-espiral-3d')}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs sm:text-sm font-bold text-[#00D8FF] transition-colors whitespace-nowrap"
                >
                  Saiba mais
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>
          </article>
        </div>
      </section>

      {/* How to Play Section — 30% Secondary Surface (#121726) */}
      <section
        id="como-jogar"
        className="scroll-mt-32 lg:scroll-mt-20 bg-[#121726]/70 border-t border-b border-white/10 [content-visibility:auto] [contain-intrinsic-size:auto_500px]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-20">
          <div className="max-w-2xl mb-8 sm:mb-10">
            <p className="text-xs font-bold uppercase tracking-widest text-[#00D8FF] mb-2">
              Como Jogar
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white [text-wrap:balance]">
              Comece em menos de dois minutos
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
            <div className="rounded-2xl bg-[#090C15] border border-white/10 p-5 sm:p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#00D8FF]/12 border border-[#00D8FF]/30 text-[#00D8FF] flex items-center justify-center">
                <Gamepad2 className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                1. Crie sua conta
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Cadastre-se em segundos para ganhar 1 hora grátis e contrate pacotes a partir de R$ 0,99 com descontos progressivos.
              </p>
            </div>

            <div className="rounded-2xl bg-[#090C15] border border-white/10 p-5 sm:p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#8B5CF6]/15 border border-[#8B5CF6]/35 text-[#A78BFA] flex items-center justify-center">
                <Zap className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                2. Conecte sua live
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Abra sua transmissão no TikTok, informe seu @ e sincronize com um clique.
              </p>
            </div>

            <div className="rounded-2xl bg-[#090C15] border border-white/10 p-5 sm:p-6 space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#FF1E56]/15 border border-[#FF1E56]/35 text-[#FF4D7D] flex items-center justify-center">
                <Users className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="font-display text-lg font-bold text-white">
                3. Divirta-se com o público
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                Curtidas, seguidores e presentes movimentam o jogo em tempo real na tela da sua live.
              </p>
            </div>
          </div>

          <div className="mt-8 flex justify-start">
            <a
              href="/como-usar-na-live"
              onClick={(e) => handlePublicLinkClick(e, '/como-usar-na-live')}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl border border-white/15 bg-[#121726] hover:bg-[#1A2136] text-xs sm:text-sm font-bold text-white transition-colors"
            >
              Ver guia passo a passo
              <ArrowRight className="w-4 h-4 text-[#00D8FF]" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Mobile App Install Section */}
      <section
        id="app-mobile"
        className="scroll-mt-32 lg:scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-20 [content-visibility:auto] [contain-intrinsic-size:auto_480px]"
      >
        <div className="rounded-3xl overflow-hidden bg-gradient-to-br from-[#121726] via-[#13192D] to-[#1D1229] border border-white/12 shadow-2xl shadow-black/50">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 p-5 sm:p-12 space-y-4 sm:space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#00D8FF]">
                <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                Aplicativo Mobile
              </div>

              <h2 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white [text-wrap:balance]">
                Instale o Level Up direto no seu celular
              </h2>

              <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                Adicione o ícone do Level Up na tela inicial do seu Android ou iPhone para abrir os
                jogos em tela cheia com um toque.
              </p>

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 pt-1">
                <PWAInstallButton
                  variant="solid"
                  label="Instalar App no Celular"
                  className="w-full sm:w-auto min-h-[48px] h-12 px-5 sm:px-6 text-sm font-bold"
                />

                <a
                  href="/planos"
                  onClick={(e) => handlePublicLinkClick(e, '/planos')}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[48px] py-2.5 px-4 sm:px-5 rounded-xl border border-[#00D8FF]/35 bg-[#090C15]/80 hover:bg-[#1A2136] text-[#00D8FF] text-sm font-bold transition-colors text-center whitespace-normal sm:whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Ver planos e vantagens</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>

            <div className="lg:col-span-5 aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[380px] bg-[#090C15]">
              {!mobileImgFailed ? (
                <img
                  src={mobileShowcase960}
                  srcSet={`${mobileShowcase540} 540w, ${mobileShowcase720} 720w, ${mobileShowcase960} 960w`}
                  sizes="(max-width: 1023px) calc(100vw - 32px), 520px"
                  width={960}
                  height={716}
                  alt="Celular exibindo o aplicativo Level Up Live"
                  loading="lazy"
                  decoding="async"
                  onError={() => setMobileImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center p-8 text-slate-300">
                  <Smartphone className="w-12 h-12 text-[#FF1E56]" aria-hidden="true" />
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Frequently Asked Questions Section */}
      <section
        id="faq"
        className="scroll-mt-32 lg:scroll-mt-20 border-t border-white/10 bg-[#090C15] py-12 sm:py-20 [content-visibility:auto] [contain-intrinsic-size:auto_520px]"
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="mb-8">
            <p className="text-xs font-bold uppercase tracking-widest text-[#00D8FF] mb-2">
              Perguntas Frequentes
            </p>
            <h2 className="font-display text-2xl sm:text-4xl font-black tracking-tight text-white">
              Dúvidas frequentes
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

      {/* Official Partnership Application Form */}
      <PartnershipSection />

      {/* Legal & Quick Links Strip */}
      <footer
        className="border-t border-white/10 bg-[#06080F] text-slate-400 pt-6 sm:pb-24"
        style={{ paddingBottom: 'calc(7.5rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <BrandMark size="sm" tone="dark" />
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            <a
              href="/planos"
              onClick={(e) => handlePublicLinkClick(e, '/planos')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center text-[#00D8FF] hover:text-white transition-colors font-bold"
            >
              Planos
            </a>
            <a
              href="/batle-tik-tok"
              onClick={(e) => handlePublicLinkClick(e, '/batle-tik-tok')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
            >
              Batle Tik Tok
            </a>
            <a
              href="/furia-na-granja"
              onClick={(e) => handlePublicLinkClick(e, '/furia-na-granja')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
            >
              Fúria na Granja 3D
            </a>
            <a
              href="/torre-da-comunidade"
              onClick={(e) => handlePublicLinkClick(e, '/torre-da-comunidade')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
            >
              Torre da Comunidade
            </a>
            <a
              href="/torre-espiral-3d"
              onClick={(e) => handlePublicLinkClick(e, '/torre-espiral-3d')}
              className="min-h-[44px] sm:min-h-0 inline-flex items-center hover:text-white transition-colors"
            >
              Torre Espiral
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
      </footer>
    </>
  );
}
