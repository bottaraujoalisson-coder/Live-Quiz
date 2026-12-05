import { useEffect } from 'react';
import { ArrowRight, Boxes, Crown, Hammer, Trophy } from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import { GAME_COVERS } from '../utils/gameCovers';
import { Button } from './ui/primitives';

export type GameRouteId = 'community-tower' | 'ranking-arena' | 'ranking' | 'tower';

interface GamesHubViewProps {
  status: LiveConnectionStatus;
  activeUsername: string;
  onSelectGame: (gameId: GameRouteId) => void;
  isAdmin?: boolean;
}

interface GameCatalogItem {
  id: GameRouteId;
  title: string;
  subtitle: string;
  description: string;
  formatNote: string;
  interactionNote: string;
  accentText: string;
  testId: string;
  launchTestId: string;
}

const STUDIO_GAMES: GameCatalogItem[] = [
  {
    id: 'community-tower',
    title: 'Torre da Comunidade',
    subtitle: 'Parede Interativa 30 × 10 · 300 Blocos',
    description:
      'Construa uma única parede até a linha 30 com progressão visual de blocos a cada 5 linhas e contagem regressiva de 10 segundos no topo. Construtores e Destruidores disputam com presentes, curtidas, compartilhamentos e novos seguidores.',
    formatNote: 'Horizontal 16:9 e Vertical 9:16',
    interactionNote: 'Presentes, Curtidas, Compartilhamentos e Seguidores',
    accentText: 'text-amber-400',
    testId: 'game-list-item-community-tower',
    launchTestId: 'launch-game-community-tower',
  },
  {
    id: 'ranking-arena',
    title: 'Arena dos Rankings — Top 10',
    subtitle: 'Curtidas · Compartilhamentos · Moedas (10 Posições)',
    description:
      'Competição 100% focada em 3 rankings ao vivo de 10 posições (#1 a #10): Curtidas, Compartilhamentos e Moedas. Inclui ultrapassagens dramáticas no #1, Turbo 2×/3× por presente, !rank no chat, Voz do Pódio e rodadas com coroa de campeão.',
    formatNote: 'Horizontal 16:9 e Vertical 9:16',
    interactionNote: 'Curtidas, Compartilhamentos, Presentes e Chat (!rank)',
    accentText: 'text-amber-300',
    testId: 'game-list-item-ranking-arena',
    launchTestId: 'launch-game-ranking-arena',
  },
  {
    id: 'tower',
    title: 'Torre Espiral 3D — 2.000 Degraus',
    subtitle: 'Escalada 3D Reativa aos Presentes da Live',
    description:
      'Suba 2.000 plataformas suspensas saindo do chão até as nuvens. Novos seguidores, compartilhamentos e presentes impulsionam o Herói para cima ou o Vilão para baixo até o desafio de 10 segundos no topo.',
    formatNote: 'Horizontal 16:9 e Vertical 9:16',
    interactionNote: 'Curtidas, Compartilhar e 6 Presentes por lado',
    accentText: 'text-emerald-400',
    testId: 'game-list-item-tower',
    launchTestId: 'launch-game-tower',
  },
  {
    id: 'ranking',
    title: 'Quiz Interativo — Heróis vs. Vilão',
    subtitle: 'Batalha de Perguntas pelo Chat ao Vivo',
    description:
      'Enfrente o Vilão em rodadas cronometradas onde o chat vota A, B ou C em tempo real, com narração por voz, placar interativo e pódios ao vivo.',
    formatNote: 'Arena interativa com suporte a Chroma Key',
    interactionNote: 'Votos via Chat + Ranking de Curtidas e Moedas',
    accentText: 'text-rose-400',
    testId: 'game-list-item-quiz',
    launchTestId: 'launch-game-quiz',
  },
];

export function GamesHubView({
  status,
  activeUsername,
  onSelectGame,
  isAdmin = false,
}: GamesHubViewProps) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./CommunityTowerGameView');
      void import('./RankingArenaGameView');
      void import('./SpiralTowerGameView');
    }, 150);
    return () => window.clearTimeout(timer);
  }, []);

  const isLive = status === 'connected';

  return (
    <section
      aria-label="Catálogo de Jogos Interativos para TikTok LIVE"
      data-testid="games-hub-view"
      className="space-y-5"
    >
      {/* Editorial Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-rose-400">
            Level Up Live · Todos os Jogos
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white mt-0.5">
            Jogos para TikTok LIVE
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Escolha um jogo na lista abaixo para abrir a arena conectada em tempo real à sua transmissão.
          </p>
        </div>

        <div className="flex items-center gap-6 text-xs text-slate-400">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Canal Ativo
            </p>
            <p className="font-mono font-bold text-white">
              @{activeUsername}{' '}
              <span
                className={
                  isLive || isAdmin
                    ? 'text-emerald-400 font-sans'
                    : 'text-slate-400 font-sans'
                }
              >
                · {isLive ? 'Ao vivo' : isAdmin ? 'Modo Admin Livre' : 'Desconectado'}
              </span>
            </p>
          </div>
          <div className="hidden sm:block border-l border-white/10 pl-6">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Catálogo
            </p>
            <p className="font-mono font-bold text-white tabular-nums">
              {STUDIO_GAMES.length} jogos
            </p>
          </div>
        </div>
      </div>

      {/* Compact Vertical List Layout */}
      <div
        role="list"
        data-testid="games-hub-list"
        className="rounded-2xl border border-white/10 bg-[#0F172A]/90 divide-y divide-white/10 overflow-hidden shadow-lg"
      >
        {STUDIO_GAMES.map((game) => {
          const cover = GAME_COVERS[game.id];

          return (
            <article
              key={game.id}
              role="listitem"
              data-testid={game.testId}
              className="group p-4 sm:p-5 hover:bg-white/[0.03] transition-colors flex flex-col md:flex-row md:items-center gap-4 md:gap-5"
            >
              {/* Compact 16:9 Cover Thumbnail */}
              <div className="relative w-full md:w-[220px] lg:w-[248px] aspect-video rounded-xl overflow-hidden bg-[#070B14] border border-white/10 shrink-0">
                <img
                  src={cover.src}
                  srcSet={cover.srcSet}
                  sizes="(max-width: 767px) calc(100vw - 64px), 248px"
                  width={cover.width}
                  height={cover.height}
                  alt={cover.alt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>

              {/* Game Information */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  {game.id === 'community-tower' ? (
                    <Hammer className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                  ) : game.id === 'ranking-arena' ? (
                    <Crown className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                  ) : game.id === 'tower' ? (
                    <Boxes className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                  ) : (
                    <Trophy className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                  )}
                  <h2 className="font-display text-lg font-black tracking-tight text-white">
                    {game.title}
                  </h2>
                  <span className="text-xs font-semibold text-slate-400">
                    · {game.subtitle}
                  </span>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed line-clamp-2">
                  {game.description}
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-400">
                  <span>
                    <strong className="text-slate-200">Formato:</strong> {game.formatNote}
                  </span>
                  <span>
                    <strong className="text-slate-200">Interações:</strong> {game.interactionNote}
                  </span>
                </div>
              </div>

              {/* Right Action Column */}
              <div className="flex sm:flex-row md:flex-col items-stretch sm:items-center md:items-end justify-between gap-2.5 md:w-[172px] shrink-0 pt-3 md:pt-0 border-t md:border-t-0 border-white/10">
                <span
                  className={`font-mono text-[11px] font-bold ${
                    isLive || isAdmin ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {isLive
                    ? 'Live conectada'
                    : isAdmin
                      ? 'Liberado (Modo Admin)'
                      : 'Requer Live Ativa'}
                </span>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  data-testid={game.launchTestId}
                  onMouseEnter={() => {
                    if (game.id === 'tower') void import('./SpiralTowerGameView');
                    if (game.id === 'community-tower') void import('./CommunityTowerGameView');
                    if (game.id === 'ranking-arena') void import('./RankingArenaGameView');
                  }}
                  onClick={() => onSelectGame(game.id)}
                  className="w-full sm:w-auto md:w-full cursor-pointer"
                >
                  Abrir Jogo
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
