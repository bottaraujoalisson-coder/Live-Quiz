import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  ShieldCheck,
  Smartphone,
  Volume2,
} from 'lucide-react';
import { BrandMark, BRAND_LOGO_SRC } from './BrandMark';
import { PWAInstallButton } from './PWAInstallButton';
import { Button } from './ui/primitives';
import {
  FadeSlideIn,
  GradientText,
  GridPatternBackground,
  SpotlightCard,
  SubtleTopBeam,
} from './ui/effects';

interface ServiceLandingViewProps {
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  onOpenStandalone916: () => void;
  onOpenTower3D?: () => void;
}

const HERO_IMAGE = '/src/assets/images/hero_live_quiz_studio_1795759381009.jpg';
const ARENA_IMAGE = '/src/assets/images/service_interactive_arena_1795759382995.jpg';
const METRICS_IMAGE = '/src/assets/images/service_metrics_growth_1795759383594.jpg';

export function ServiceLandingView({
  onOpenLogin,
  onOpenRegister,
  onOpenStandalone916,
  onOpenTower3D,
}: ServiceLandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [arenaImgFailed, setArenaImgFailed] = useState(false);
  const [metricsImgFailed, setMetricsImgFailed] = useState(false);

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-slate-900 flex flex-col selection:bg-rose-100 selection:text-rose-900">
      {/* Top Bar Contract: 3 zones separated by gap-8, single-line controls */}
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/90">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#inicio"
            aria-label="Level Up Live — Início"
            className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-xl"
          >
            <BrandMark size="md" />
          </a>

          <nav
            aria-label="Navegação principal"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <a
              href="#servicos"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Serviços
            </a>
            <a
              href="#como-funciona"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Como Funciona
            </a>
            <a
              href="#resultados"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Resultados
            </a>
            <a
              href="#instalar"
              className="hover:text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Instalar App
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <Button type="button" variant="default" size="md" onClick={onOpenLogin}>
              Entrar
            </Button>
          </div>
        </div>
      </header>

      <main id="inicio" className="flex-1">
        {/* Hero Split Section with Magic UI / Aceternity Grid Pattern */}
        <section className="relative overflow-hidden border-b border-slate-200/80 bg-white">
          <GridPatternBackground />
          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-12 sm:pt-16 pb-12">
            <FadeSlideIn>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <span>Level Up Live · Estúdio Interativo</span>
                    <span aria-hidden="true">·</span>
                    <span>Tela 9:16 Instalável</span>
                    <span aria-hidden="true">·</span>
                    <span>Proteção Anti-Ociosidade</span>
                  </div>

                  <h1 className="text-[clamp(2.25rem,4vw,3.55rem)] font-bold tracking-tight leading-[1.07] text-slate-950 [text-wrap:balance]">
                    Transforme sua live no TikTok em um{' '}
                    <GradientText>quiz ao vivo sem tempo ocioso</GradientText>
                  </h1>

                  <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                    Seus espectadores respondem enviando a letra A, B ou C no chat em 500 perguntas
                    sorteadas com narração masculina gratuita, música contínua de game show, placar
                    Heróis contra o Vilão, pódios ao vivo e presença ativa sem tempo ocioso.
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      size="lg"
                      onClick={onOpenRegister}
                    >
                      Criar conta gratuita
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={onOpenLogin}
                    >
                      Já tenho conta
                    </Button>

                    <PWAInstallButton variant="outline" label="Instalar no navegador" />
                  </div>
                </div>

                <div className="lg:col-span-6">
                  <div className="relative h-full min-h-[300px] lg:min-h-[430px] rounded-2xl overflow-hidden border border-slate-200/90 bg-slate-950 shadow-sm">
                    <SubtleTopBeam />
                    {!heroImgFailed ? (
                      <img
                        src={HERO_IMAGE}
                        alt="Estúdio moderno de transmissão ao vivo com smartphone na vertical exibindo quiz interativo"
                        referrerPolicy="no-referrer"
                        fetchPriority="high"
                        decoding="async"
                        onError={() => setHeroImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-slate-300 bg-gradient-to-br from-slate-950 to-slate-900">
                        <img
                          src={BRAND_LOGO_SRC}
                          alt="Level Up Live"
                          className="w-20 h-20 rounded-2xl mb-4 ring-1 ring-white/15 shadow-lg object-cover"
                        />
                        <p className="text-base font-semibold text-white">Estúdio Level Up Live</p>
                        <p className="text-sm text-slate-400 mt-1">
                          Quiz 9:16 com narração, placar dinâmico e pódios em tempo real.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </FadeSlideIn>

            {/* 4-Column Proof Strip directly below hero split */}
            <div
              id="resultados"
              className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-6 border-t border-slate-200/90 pt-8"
            >
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums">
                  500
                </p>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Perguntas prontas em 10 categorias com sorteio aleatório
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums">
                  20s
                </p>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Rodadas ágeis com voto único no chat, voz masculina e trilha de game show
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums">
                  0s
                </p>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  De tela parada: movimento visual e áudio ambiente contínuos
                </p>
              </div>
              <div>
                <p className="font-mono text-2xl sm:text-3xl font-bold text-slate-950 tabular-nums">
                  9:16
                </p>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Atalho instalável que abre somente a tela da live em janela limpa
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Services Asymmetric Bento Section with Aceternity SpotlightCards */}
        <section id="servicos" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
          <div className="max-w-2xl mb-10">
            <p className="text-xs font-semibold text-rose-600 mb-2">Serviços da plataforma</p>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              Tudo o que sua transmissão precisa para engajar, reter audiência e medir resultados
            </h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* 01 - Wide Marquee Card */}
            <SpotlightCard
              as="article"
              className="lg:col-span-2 rounded-2xl"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 h-full">
                <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-950">
                      01. Quiz ao vivo por letras no chat com voto único
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed mt-3">
                      Conecte seu perfil do TikTok Live e deixe o motor conduzir baterias de 10
                      perguntas de 20 segundos. O público responde enviando A, B ou C no chat
                      (maiúscula ou minúscula) — contabilizando somente o 1º voto por pessoa —
                      seguido por 1m30s anunciando cada pódio nome por nome.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500 pt-3 border-t border-slate-100">
                    <span>Início automático com 1+ espectador</span>
                    <span aria-hidden="true">·</span>
                    <span>Pódios Top 3 ao vivo</span>
                  </div>
                </div>
                <div className="md:col-span-5 min-h-[220px] bg-slate-950">
                  {!arenaImgFailed ? (
                    <img
                      src={ARENA_IMAGE}
                      alt="Bancada de transmissão ao vivo com suporte vertical para celular e mesa de som"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      onError={() => setArenaImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-slate-300">
                      <Volume2 className="w-8 h-8 text-rose-400" aria-hidden="true" />
                    </div>
                  )}
                </div>
              </div>
            </SpotlightCard>

            {/* 02 - Anti-Idle Protection Card */}
            <SpotlightCard
              as="article"
              className="rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-5"
            >
              <div className="flex flex-col justify-between h-full gap-5">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center mb-4">
                    <Activity className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-950">
                    02. Presença ativa contra ociosidade do TikTok
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mt-3">
                    Quando não houver participantes na live, a tela entra automaticamente no modo de
                    presença ativa: equalizador visual em movimento contínuo, relógio ao vivo,
                    chamadas rotativas e pulsos sonoros com convites de voz periódicos para evitar
                    restrições por transmissão estática.
                  </p>
                </div>
                <p className="text-xs font-medium text-slate-500 pt-3 border-t border-slate-100">
                  Movimento na tela + áudio ambiente contínuo
                </p>
              </div>
            </SpotlightCard>

            {/* 03 - Installable Standalone 9:16 App */}
            <SpotlightCard
              as="article"
              className="rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-5"
            >
              <div className="flex flex-col justify-between h-full gap-5">
                <div>
                  <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 text-slate-800 flex items-center justify-center mb-4">
                    <Smartphone className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <h3 className="text-lg font-bold text-slate-950">
                    03. Aplicativo instalável e tela 9:16 independente
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mt-3">
                    Instale direto do navegador como aplicativo ou crie um atalho dedicado para o link
                    da tela limpa 9:16. Ele abre em janela própria, sem barra de endereço ou botões
                    extras, pronto para capturar no OBS ou transmitir pelo celular.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onOpenStandalone916}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-rose-600 hover:text-rose-700 cursor-pointer w-fit"
                  >
                    Abrir tela 9:16 limpa
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  {onOpenTower3D && (
                    <button
                      type="button"
                      onClick={onOpenTower3D}
                      data-testid="landing-open-tower-3d-btn"
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-rose-600 cursor-pointer w-fit"
                    >
                      Abrir Torre 3D (2.000 degraus)
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </SpotlightCard>

            {/* 04 - Per-Account Performance Metrics */}
            <SpotlightCard
              as="article"
              className="lg:col-span-2 rounded-2xl"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 h-full">
                <div className="md:col-span-5 min-h-[220px] bg-slate-950">
                  {!metricsImgFailed ? (
                    <img
                      src={METRICS_IMAGE}
                      alt="Notebook e tablet exibindo gráficos de desempenho e histórico de lives"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      onError={() => setMetricsImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center p-6 text-slate-300">
                      <BarChart3 className="w-8 h-8 text-emerald-400" aria-hidden="true" />
                    </div>
                  )}
                </div>
                <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-950">
                      04. Conta individual com histórico e métricas de desempenho
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed mt-3">
                      Cada login e senha guarda de forma isolada o seu perfil do TikTok, estilo da
                      tela 9:16, voz preferida e o painel completo de desempenho: lives realizadas,
                      pico de espectadores, presentes, diamantes, curtidas, novos seguidores e taxa de
                      vitórias dos Heróis contra o Vilão.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500 pt-3 border-t border-slate-100">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Dados, preferências e métricas isolados por conta</span>
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </div>
        </section>

        {/* How It Works */}
        <section id="como-funciona" className="bg-white border-t border-b border-slate-200/90">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
            <div className="max-w-2xl mb-10">
              <p className="text-xs font-semibold text-rose-600 mb-2">Como funciona</p>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
                No ar em menos de dois minutos
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-2.5">
                <p className="font-mono text-sm font-bold text-rose-600 tabular-nums">01.</p>
                <h3 className="text-base font-bold text-slate-950">Crie seu acesso individual</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Cadastre seu e-mail e senha para salvar suas configurações de transmissão e
                  registrar todas as métricas de desempenho de cada live.
                </p>
              </div>
              <div className="space-y-2.5">
                <p className="font-mono text-sm font-bold text-rose-600 tabular-nums">02.</p>
                <h3 className="text-base font-bold text-slate-950">Conecte seu perfil do TikTok</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Informe seu @ ao vivo. Assim que entrar o primeiro espectador, o quiz inicia
                  sozinho; se a sala esvaziar, entra no modo ativo anti-ociosidade.
                </p>
              </div>
              <div className="space-y-2.5">
                <p className="font-mono text-sm font-bold text-rose-600 tabular-nums">03.</p>
                <h3 className="text-base font-bold text-slate-950">
                  Instale a tela 9:16 como atalho
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Baixe pelo navegador na opção de instalar ou criar atalho para abrir somente a
                  tela vertical do jogo e acompanhe seus resultados na aba Desempenho.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Install & Conversion Section */}
        <section id="instalar" className="max-w-7xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
          <div className="relative overflow-hidden rounded-2xl bg-slate-950 text-white p-8 sm:p-12 border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <SubtleTopBeam />
            <div className="max-w-2xl space-y-3">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight [text-wrap:balance]">
                Pronto para colocar sua live no piloto automático?
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Crie sua conta agora para acessar o estúdio completo, acompanhar seu desempenho por
                transmissão e instalar o aplicativo ou o atalho da tela 9:16 diretamente pelo
                navegador.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={onOpenRegister}
              >
                Acessar painel agora
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Button>
              <PWAInstallButton
                variant="dark-floating"
                label="Instalar App / Atalho"
                className="py-3 px-4"
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200/90 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <BrandMark size="sm" />
          <div className="flex flex-wrap items-center justify-center gap-5">
            <a href="#servicos" className="hover:text-slate-900 transition-colors">
              Serviços
            </a>
            <a href="#como-funciona" className="hover:text-slate-900 transition-colors">
              Como Funciona
            </a>
            <a href="/terms" className="hover:text-slate-900 transition-colors">
              Termos de Serviço
            </a>
            <a href="/privacy" className="hover:text-slate-900 transition-colors">
              Política de Privacidade
            </a>
            <a
              href="/tiktok-developers"
              className="font-semibold text-rose-600 hover:text-rose-700 transition-colors"
            >
              Guia TikTok Developers (Ícone 1024px &amp; Links)
            </a>
            <button
              type="button"
              onClick={onOpenLogin}
              className="hover:text-slate-900 transition-colors cursor-pointer"
            >
              Entrar na conta
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
