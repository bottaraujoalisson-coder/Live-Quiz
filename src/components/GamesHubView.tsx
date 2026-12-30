import { useMemo, useState } from 'react';
import { ArrowRight, Boxes, Flame, Hammer, Search, Trophy, X } from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import { GAME_COVERS } from '../utils/gameCovers';
import { FirstAccessOnboardingCard } from './tutorial/FirstAccessOnboardingCard';
import type { TutorialTopicId } from './tutorial/tutorialData';
import { StatusPill, StudioPageHeader } from './ui/PageShell';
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
  hasHoursAvailable?: boolean;
  boundTikTokUsername?: string | null;
  hasPlayedOrConfigured?: boolean;
  onOpenTutorial?: (topic?: TutorialTopicId) => void;
  onOpenStudioConfig?: () => void;
  onOpenCredits?: () => void;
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
  hasHoursAvailable = true,
  boundTikTokUsername = null,
  hasPlayedOrConfigured = false,
  onOpenTutorial,
  onOpenStudioConfig,
  onOpenCredits,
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
      className="space-y-5 sm:space-y-6 text-slate-100"
    >
      <StudioPageHeader
        eyebrow="Início · Catálogo Oficial"
        title="Jogos para sua Live"
        description="Escolha um jogo para abrir no estúdio e conectar à sua transmissão ao vivo."
        statusBadge={
          <StatusPill tone={isLive ? 'live' : 'info'} showDot>
            <span className="font-mono truncate max-w-[140px]">
              @{activeUsername || 'conta'}
            </span>
            <span>· {isLive ? 'Ao vivo' : isAdmin ? 'Admin' : 'Pronto'}</span>
          </StatusPill>
        }
        onOpenTutorial={onOpenTutorial ? () => onOpenTutorial('primeiro-acesso') : undefined}
        tutorialLabel="Tutorial"
        actions={
          <label className="relative block w-full sm:w-64">
            <span className="sr-only">Buscar jogos</span>
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              enterKeyHint="search"
              data-testid="games-hub-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur();
              }}
              placeholder="Buscar jogos..."
              className="w-full min-h-[44px] lg:min-h-[38px] h-11 lg:h-[38px] rounded-xl bg-[#121726] border border-white/15 pl-10 pr-11 text-base lg:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#00D8FF]/60 focus:border-[#00D8FF]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearchQuery('')}
                className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 lg:w-9 lg:h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </label>
        }
      />

      {onOpenTutorial && onOpenStudioConfig && onOpenCredits && (
        <FirstAccessOnboardingCard
          hasHoursAvailable={hasHoursAvailable || isAdmin}
          boundTikTokUsername={boundTikTokUsername}
          isLiveConnected={isLive}
          hasPlayedOrConfigured={hasPlayedOrConfigured}
          onOpenTutorial={onOpenTutorial}
          onOpenFirstGame={() => onSelectGame('battle-tiktok')}
          onOpenStudioConfig={onOpenStudioConfig}
          onOpenCredits={onOpenCredits}
        />
      )}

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
                className="group rounded-2xl overflow-hidden border border-white/10 bg-[#121726] hover:border-[#00D8FF]/45 transition-all shadow-lg shadow-black/30 flex flex-col"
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
                  <span className="absolute top-2.5 left-2.5 rounded-full bg-[#090C15]/85 border border-[#00D8FF]/35 text-[#7CEBFF] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider backdrop-blur-xs">
                    {game.category}
                  </span>
                </div>

                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      {game.id === 'community-tower' ? (
                        <Hammer className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                      ) : game.id === 'farm-fury' ? (
                        <Flame className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
                      ) : game.id === 'tower' ? (
                        <Boxes className="w-4 h-4 text-[#00D8FF] shrink-0" aria-hidden="true" />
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
