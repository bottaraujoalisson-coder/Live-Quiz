import { useEffect } from 'react';
import { ArrowRight, Boxes, Crown, Hammer, Trophy } from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import { GAME_COVERS } from '../utils/gameCovers';
import { Button } from './ui/primitives';

export type GameRouteId =
  | 'battle-tiktok'
  | 'community-tower'
  | 'ranking-arena'
  | 'ranking'
  | 'tower';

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
    id: 'battle-tiktok',
    title: 'Batle Tik Tok',
    subtitle: 'Arena 3A (Moedas) · Arena 3B (Curtidas) · Rankings Top 10 com X1 Unificado',
    description:
      'Batalhas X1 simultâneas e independentes na Arena 3A (Moedas) e Arena 3B (Curtidas) com barra de força da disputa em tempo real, temporizador regressivo de 05:00 e Rankings Gerais Top 10 Moedas e Top 10 Likes compartilhando a mesma estatística X1 de vitórias por participante.',
    formatNote: 'Vertical 9:16 (Layout 5% / 10% / 20% / 15% / 45% / 5%)',
    interactionNote: 'Moedas e Presentes (Arena 3A), Curtidas (Arena 3B) e Vitórias X1',
    accentText: 'text-amber-400',
    testId: 'game-list-item-battle-tiktok',
    launchTestId: 'launch-game-battle-tiktok',
  },
  {
    id: 'community-tower',
    title: 'Torre da Comunidade',
    subtitle: 'Torre Pixel-Art 300 × 10 · 3.000 Blocos · Terra ao Espaço',
    description:
      'Construa uma torre 2D de até 3.000 blocos (10 por fileira) saindo da Terra rumo ao espaço sideral. Curtidas individuais aumentam a velocidade (+50% por 5s e +5 blocos) e 5 Compartilhamentos ativam lentidão (-50% por 5s e -5 blocos), enquanto drones e bombas agem juntos ao mesmo tempo!',
    formatNote: 'Horizontal 16:9 e Vertical 9:16',
    interactionNote:
      'Drones (+12 a +3.000) × Bombas (-12 a -3.000), Curtidas (+50% e +5) e 5 Compartilhamentos (-50% e -5)',
    accentText: 'text-amber-400',
    testId: 'game-list-item-community-tower',
    launchTestId: 'launch-game-community-tower',
  },
  {
    id: 'tower',
    title: 'Torre Espiral',
    subtitle: 'Escalada 3D Reativa aos Presentes da Live · 2.000 Degraus',
    description:
      'Suba 2.000 plataformas suspensas saindo do chão até as nuvens. Novos seguidores, compartilhamentos, curtidas e presentes impulsionam o Herói para cima ou o Vilão para baixo até o desafio de 10 segundos no topo.',
    formatNote: 'Horizontal 16:9 e Vertical 9:16',
    interactionNote: 'Curtidas, Compartilhar e Presentes por lado',
    accentText: 'text-emerald-400',
    testId: 'game-list-item-tower',
    launchTestId: 'launch-game-tower',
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
      void import('./BattleTikTokGameView');
      void import('./CommunityTowerGameView');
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
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-3 sm:pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-rose-400">
            Level Up Live · Catálogo Interativo
          </p>
          <h1 className="font-display text-xl sm:text-3xl font-black tracking-tight text-white mt-0.5">
            Jogos para TikTok LIVE
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
            Toque em um jogo abaixo para abrir a arena conectada em tempo real à sua live.
          </p>
        </div>

        <div className="flex items-center gap-4 text-xs text-slate-400">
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
                · {isLive ? 'Ao vivo' : isAdmin ? 'Modo Admin Livre' : 'Pronto para conectar'}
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
              className="group p-3.5 sm:p-5 hover:bg-white/[0.03] transition-colors flex flex-col md:flex-row md:items-center gap-3.5 md:gap-5"
            >
              {/* Mobile Compact Row: Thumbnail + Title side-by-side on mobile, standard on md+ */}
              <div className="flex items-start gap-3 md:contents">
                <div className="relative w-28 sm:w-40 md:w-[220px] lg:w-[248px] aspect-video rounded-xl overflow-hidden bg-[#070B14] border border-white/10 shrink-0">
                  <img
                    src={cover.src}
                    srcSet={cover.srcSet}
                    sizes="(max-width: 767px) 160px, 248px"
                    width={cover.width}
                    height={cover.height}
                    alt={cover.alt}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>

                {/* Game Information */}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    {game.id === 'community-tower' ? (
                      <Hammer className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : game.id === 'ranking-arena' ? (
                      <Crown className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : game.id === 'tower' ? (
                      <Boxes className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : (
                      <Trophy className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    )}
                    <h2 className="font-display text-base sm:text-lg font-black tracking-tight text-white leading-snug">
                      {game.title}
                    </h2>
                  </div>

                  <p className="text-[11px] sm:text-xs font-semibold text-slate-400">
                    {game.subtitle}
                  </p>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed line-clamp-2 pt-0.5">
                    {game.description}
                  </p>

                  <div className="hidden sm:flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-slate-400">
                    <span>
                      <strong className="text-slate-200">Formato:</strong> {game.formatNote}
                    </span>
                    <span>
                      <strong className="text-slate-200">Interações:</strong> {game.interactionNote}
                    </span>
                  </div>
                </div>
              </div>

              {/* Right / Bottom Action Row */}
              <div className="flex items-center md:flex-col md:items-end justify-between gap-2.5 md:w-[172px] shrink-0 pt-2.5 md:pt-0 border-t md:border-t-0 border-white/10">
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
                  className="min-h-[44px] px-4 md:w-full cursor-pointer"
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
