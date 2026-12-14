import { useEffect } from 'react';
import { Anchor, ArrowRight, Boxes, Hammer, Sparkles, Trophy } from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import { GAME_COVERS } from '../utils/gameCovers';
import { Button } from './ui/primitives';

export type GameRouteId =
  | 'battle-tiktok'
  | 'community-tower'
  | 'ranking-arena'
  | 'ranking'
  | 'tower'
  | 'cockroach-wedding'
  | 'abyssal-vault';

interface GamesHubViewProps {
  authToken?: string | null;
  status: LiveConnectionStatus;
  activeUsername: string;
  onSelectGame: (gameId: GameRouteId) => void;
  isAdmin?: boolean;
}

interface GameCatalogItem {
  id: GameRouteId;
  title: string;
  description: string;
  accentText: string;
  testId: string;
  launchTestId: string;
}

const STUDIO_GAMES: GameCatalogItem[] = [
  {
    id: 'battle-tiktok',
    title: 'Batle Tik Tok',
    description:
      'Disputas ao vivo de moedas e curtidas entre seus espectadores, com ranking semanal e diário.',
    accentText: 'text-amber-400',
    testId: 'game-list-item-battle-tiktok',
    launchTestId: 'launch-game-battle-tiktok',
  },
  {
    id: 'community-tower',
    title: 'Torre da Comunidade',
    description:
      'Sua audiência trabalha junta para erguer uma torre gigante enquanto rivais tentam derrubá-la.',
    accentText: 'text-amber-400',
    testId: 'game-list-item-community-tower',
    launchTestId: 'launch-game-community-tower',
  },
  {
    id: 'tower',
    title: 'Torre Espiral',
    description:
      'Ajude o herói a escalar até o topo das nuvens enquanto curtidas e presentes mudam a subida.',
    accentText: 'text-emerald-400',
    testId: 'game-list-item-tower',
    launchTestId: 'launch-game-tower',
  },
  {
    id: 'cockroach-wedding',
    title: 'Festa das Baratas',
    description:
      'Casamento 3D ao ar livre onde cada presente coloca espectadores dançando fantasiados e comentários viram balões.',
    accentText: 'text-amber-300',
    testId: 'game-list-item-cockroach-wedding',
    launchTestId: 'launch-game-cockroach-wedding',
  },
  {
    id: 'abyssal-vault',
    title: 'Abismo do Ouro',
    description:
      'Extração submarina em 9:16 até 1.000m: embarque no chat, solde o casco com curtidas e ejete antes da implosão.',
    accentText: 'text-cyan-300',
    testId: 'game-list-item-abyssal-vault',
    launchTestId: 'launch-game-abyssal-vault',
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
      void import('./CockroachWeddingGameView');
      void import('./AbyssalVaultGameView');
    }, 150);
    return () => window.clearTimeout(timer);
  }, []);

  const isLive = status === 'connected';

  return (
    <section
      aria-label="Catálogo de Jogos para TikTok LIVE"
      data-testid="games-hub-view"
      className="space-y-6"
    >
      {/* Clean Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white">
            Jogos
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Escolha um jogo para abrir no estúdio e conectar à sua live.
          </p>
        </div>

        <div className="text-xs text-slate-400 text-right">
          <p className="font-mono font-bold text-white">
            @{activeUsername}{' '}
            <span className={isLive ? 'text-emerald-400 font-sans' : 'text-slate-400 font-sans'}>
              · {isLive ? 'Ao vivo' : isAdmin ? 'Modo Admin' : 'Desconectado'}
            </span>
          </p>
        </div>
      </div>

      {/* Clean 3-Card Responsive Grid */}
      <div
        role="list"
        data-testid="games-hub-list"
        className="grid grid-cols-1 md:grid-cols-3 gap-5"
      >
        {STUDIO_GAMES.map((game) => {
          const cover = GAME_COVERS[game.id];

          return (
            <article
              key={game.id}
              role="listitem"
              data-testid={game.testId}
              className="group rounded-2xl overflow-hidden border border-white/10 bg-[#0F172A]/95 hover:border-white/25 transition-all shadow-lg flex flex-col"
            >
              <div className="relative aspect-video w-full bg-[#070B14] overflow-hidden">
                <img
                  src={cover.src}
                  srcSet={cover.srcSet}
                  sizes="(max-width: 767px) 100vw, 400px"
                  width={cover.width}
                  height={cover.height}
                  alt={cover.alt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              </div>

              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    {game.id === 'community-tower' ? (
                      <Hammer className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : game.id === 'tower' ? (
                      <Boxes className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : game.id === 'cockroach-wedding' ? (
                      <Sparkles className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : game.id === 'abyssal-vault' ? (
                      <Anchor className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : (
                      <Trophy className={`w-4 h-4 ${game.accentText} shrink-0`} aria-hidden="true" />
                    )}
                    <h2 className="font-display text-lg font-black tracking-tight text-white">
                      {game.title}
                    </h2>
                  </div>

                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {game.description}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  data-testid={game.launchTestId}
                  onMouseEnter={() => {
                    if (game.id === 'tower') void import('./SpiralTowerGameView');
                    if (game.id === 'community-tower') void import('./CommunityTowerGameView');
                    if (game.id === 'cockroach-wedding') void import('./CockroachWeddingGameView');
                    if (game.id === 'abyssal-vault') void import('./AbyssalVaultGameView');
                  }}
                  onClick={() => onSelectGame(game.id)}
                  className="min-h-[42px] px-4 w-full cursor-pointer"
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
