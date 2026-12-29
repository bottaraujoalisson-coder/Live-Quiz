import { useMemo, useState } from 'react';
import { ArrowRight, Boxes, Flame, Hammer, Search, Trophy, X } from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import { GAME_COVERS } from '../utils/gameCovers';
import { Button } from './ui/primitives';

export type GameRouteId =
  | 'battle-tiktok'
  | 'community-tower'
  | 'farm-fury'
  | 'ranking-arena'
  | 'ranking'
  | 'tower';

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
  category: string;
  description: string;
  testId: string;
  launchTestId: string;
}

const STUDIO_GAMES: GameCatalogItem[] = [
  {
    id: 'battle-tiktok',
    title: 'Batle Tik Tok',
    category: 'Disputa X1',
    description:
      'Disputas ao vivo de moedas e curtidas entre seus espectadores, com ranking semanal e diário.',
    testId: 'game-list-item-battle-tiktok',
    launchTestId: 'launch-game-battle-tiktok',
  },
  {
    id: 'community-tower',
    title: 'Torre da Comunidade',
    category: 'Cooperativo',
    description:
      'Sua audiência trabalha junta para erguer uma torre gigante enquanto rivais tentam derrubá-la.',
    testId: 'game-list-item-community-tower',
    launchTestId: 'launch-game-community-tower',
  },
  {
    id: 'farm-fury',
    title: 'Fúria na Granja',
    category: 'Arena 3D 9:16',
    description:
      'Herói vs. Vilão em 3D 9:16: 10.000 ovos no galinheiro com presentes simétricos, coleta um a um e avatares ao vivo.',
    testId: 'game-list-item-farm-fury',
    launchTestId: 'launch-game-farm-fury',
  },
  {
    id: 'tower',
    title: 'Torre Espiral',
    category: 'Escalada 3D',
    description:
      'Ajude o herói a escalar até o topo das nuvens enquanto curtidas e presentes mudam a subida.',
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
  const [searchQuery, setSearchQuery] = useState('');
  const isLive = status === 'connected';

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return STUDIO_GAMES;
    return STUDIO_GAMES.filter(
      (game) =>
        game.title.toLowerCase().includes(q) ||
        game.category.toLowerCase().includes(q) ||
        game.description.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const prefetchGameChunk = (gameId: GameRouteId) => {
    if (gameId === 'battle-tiktok') void import('./BattleTikTokGameView');
    if (gameId === 'tower') void import('./SpiralTowerGameView');
    if (gameId === 'community-tower') void import('./CommunityTowerGameView');
    if (gameId === 'farm-fury') void import('./FarmFuryGameView');
  };

  return (
    <section
      aria-label="Catálogo de Jogos para TikTok LIVE"
      data-testid="games-hub-view"
      className="space-y-6 text-slate-100"
    >
      {/* Clean Header + Standard Search Input with Magnifier (Jakob's Law) */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 border-b border-white/10 pb-4 sm:pb-5">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-widest text-[#00D8FF]">
            Início · Catálogo Oficial
          </p>
          <h1 className="font-display text-xl sm:text-3xl font-black tracking-tight text-white mt-0.5">
            Jogos para sua Live
          </h1>
          <p className="hidden sm:block text-sm text-slate-400 mt-1">
            Escolha um jogo para abrir no estúdio e conectar à sua transmissão.
          </p>
        </div>

        <div className="flex flex-col sm:items-end gap-2 sm:gap-2.5 w-full sm:w-auto min-w-0">
          <div className="inline-flex items-center gap-2 self-start sm:self-end max-w-full rounded-full bg-[#121726] border border-[#00D8FF]/30 text-slate-100 px-3 py-1.5 text-xs font-semibold">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${isLive ? 'bg-emerald-400' : 'bg-slate-500'}`}
              aria-hidden="true"
            />
            <span className="font-mono font-bold text-white truncate max-w-[160px] sm:max-w-[200px]">
              @{activeUsername || 'conta'}
            </span>
            <span className="text-[#00D8FF] shrink-0">
              · {isLive ? 'Ao vivo' : isAdmin ? 'Admin' : 'Pronto'}
            </span>
          </div>

          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Buscar jogos</span>
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="games-hub-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar jogos..."
              className="w-full min-h-[44px] h-11 rounded-xl bg-[#121726] border border-white/15 pl-10 pr-11 text-base sm:text-sm text-white placeholder:text-slate-500 shadow-2xs focus:outline-none focus:ring-2 focus:ring-[#00D8FF]/60 focus:border-[#00D8FF]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearchQuery('')}
                className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </label>
        </div>
      </div>

      {/* Clean Responsive Grid — Dark Native 60% #090C15 · 30% #121726 · 10% #FF1E56 CTA */}
      {filteredGames.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#121726] p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-white">
            Nenhum jogo encontrado para "{searchQuery}".
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => setSearchQuery('')}>
            Mostrar todos os jogos
          </Button>
        </div>
      ) : (
        <div
          role="list"
          data-testid="games-hub-list"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5"
        >
          {filteredGames.map((game) => {
            const cover = GAME_COVERS[game.id];

            return (
              <article
                key={game.id}
                role="listitem"
                data-testid={game.testId}
                className="group rounded-2xl overflow-hidden border border-white/10 bg-[#121726] hover:border-[#00D8FF]/45 transition-all shadow-xl shadow-black/40 flex flex-col"
              >
                <div className="relative aspect-video w-full bg-[#090C15] overflow-hidden">
                  <img
                    src={cover.src}
                    srcSet={cover.srcSet}
                    sizes="(max-width: 639px) 100vw, (max-width: 1279px) 50vw, 360px"
                    width={cover.width}
                    height={cover.height}
                    alt={cover.alt}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <span className="absolute top-2.5 left-2.5 rounded-full bg-[#090C15]/85 border border-[#00D8FF]/35 text-[#00D8FF] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider backdrop-blur-xs">
                    {game.category}
                  </span>
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      {game.id === 'community-tower' ? (
                        <Hammer className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                      ) : game.id === 'farm-fury' ? (
                        <Flame className="w-4 h-4 text-[#FF1E56] shrink-0" aria-hidden="true" />
                      ) : game.id === 'tower' ? (
                        <Boxes className="w-4 h-4 text-[#8B5CF6] shrink-0" aria-hidden="true" />
                      ) : (
                        <Trophy className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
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
                    onMouseEnter={() => prefetchGameChunk(game.id)}
                    onFocus={() => prefetchGameChunk(game.id)}
                    onTouchStart={() => prefetchGameChunk(game.id)}
                    onClick={() => onSelectGame(game.id)}
                    className="min-h-[44px] px-4 w-full cursor-pointer font-bold"
                  >
                    Abrir Jogo
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
