import { useEffect } from 'react';
import { ArrowRight, Boxes, Gamepad2, Trophy } from 'lucide-react';
import quizCoverImg from '../assets/images/game_cover_quiz_arena_1795868098300.jpg';
import towerCoverImg from '../assets/images/game_cover_spiral_tower_1795868098508.jpg';
import { Button } from './ui/primitives';
import type { LiveConnectionStatus } from '../types/tiktok';

export type GameRouteId = 'ranking' | 'tower';

interface GamesHubViewProps {
  status: LiveConnectionStatus;
  activeUsername: string;
  totalTowerVictories?: number;
  totalQuizRounds?: number;
  onSelectGame: (gameId: GameRouteId) => void;
}

interface GameCatalogItem {
  id: GameRouteId;
  title: string;
  subtitle: string;
  description: string;
  coverUrl: string;
  coverAlt: string;
  formatNote: string;
  interactionNote: string;
  accentBorder: string;
  accentText: string;
  testId: string;
  launchTestId: string;
}

const STUDIO_GAMES: GameCatalogItem[] = [
  {
    id: 'ranking',
    title: 'Quiz Interativo — Heróis vs. Vilão',
    subtitle: 'Batalha de Perguntas pelo Chat ao Vivo',
    description:
      'Enfrente o Vilão em rodadas cronometradas onde o chat vota nas respostas corretas em tempo real, com narração por voz, placar interativo e pódios ao vivo direto no painel.',
    coverUrl: quizCoverImg,
    coverAlt: 'Capa do jogo Quiz Interativo Heróis contra Vilão para TikTok LIVE',
    formatNote: 'Arena interativa integrada no app',
    interactionNote: 'Votos via Chat + Ranking de Curtidas e Presentes',
    accentBorder: 'hover:border-rose-500/45',
    accentText: 'text-rose-400',
    testId: 'game-card-quiz',
    launchTestId: 'launch-game-quiz',
  },
  {
    id: 'tower',
    title: 'Torre Espiral 3D — 2.000 Degraus',
    subtitle: 'Escalada 3D Reativa aos Presentes da Live',
    description:
      'Suba 2.000 plataformas suspensas saindo do chão até as nuvens. Novos seguidores, compartilhamentos e presentes empurram o personagem para cima (Herói) ou para baixo (Vilão) até o desafio de 10 segundos no topo.',
    coverUrl: towerCoverImg,
    coverAlt: 'Capa do jogo Torre Espiral 3D de 2.000 degraus nas nuvens',
    formatNote: 'Telas 16:9 e 9:16 · Teclado ou Joystick',
    interactionNote: 'Seguir / Compartilhar + 6 Presentes cada lado',
    accentBorder: 'hover:border-emerald-500/45',
    accentText: 'text-emerald-400',
    testId: 'game-card-tower',
    launchTestId: 'launch-game-tower',
  },
];

export function GamesHubView({
  status,
  activeUsername,
  totalTowerVictories = 0,
  totalQuizRounds = 0,
  onSelectGame,
}: GamesHubViewProps) {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void import('./SpiralTowerGameView');
    }, 150);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <section
      aria-label="Catálogo de Jogos Interativos para TikTok LIVE"
      data-testid="games-hub-view"
      className="space-y-6"
    >
      {/* Editorial Section Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-rose-400">
            Level Up Live · Estúdio Interativo
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-black tracking-tight text-white mt-0.5">
            Jogos para TikTok LIVE
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Selecione um dos jogos abaixo para abrir a arena interativa conectada aos eventos reais da sua transmissão.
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
                  status === 'connected' ? 'text-emerald-400 font-sans' : 'text-slate-500 font-sans'
                }
              >
                · {status === 'connected' ? 'Ao vivo' : 'Desconectado'}
              </span>
            </p>
          </div>
          <div className="hidden sm:block border-l border-white/10 pl-6">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              Jogos Disponíveis
            </p>
            <p className="font-mono font-bold text-white tabular-nums">
              {STUDIO_GAMES.length} jogos
            </p>
          </div>
        </div>
      </div>

      {/* 2-Column Editorial Game Showcase Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {STUDIO_GAMES.map((game) => {
          const statText =
            game.id === 'tower'
              ? `${totalTowerVictories.toLocaleString('pt-BR')} vitórias na conta`
              : `${totalQuizRounds.toLocaleString('pt-BR')} rodadas registradas`;

          return (
            <article
              key={game.id}
              data-testid={game.testId}
              className={`group bg-[#0F172A]/90 border border-white/10 ${game.accentBorder} rounded-2xl overflow-hidden shadow-lg hover:shadow-xl transition-all flex flex-col`}
            >
              {/* 16:9 Bespoke Cover Image */}
              <div className="relative aspect-video w-full bg-[#070B14] overflow-hidden">
                <img
                  src={game.coverUrl}
                  alt={game.coverAlt}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#070B14]/90 to-transparent" />
                <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between gap-2 text-white">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
                    {game.subtitle}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-amber-300 tabular-nums">
                    {statText}
                  </span>
                </div>
              </div>

              {/* Card Body & Launch Action */}
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    {game.id === 'tower' ? (
                      <Boxes className={`w-5 h-5 ${game.accentText} shrink-0`} aria-hidden="true" />
                    ) : (
                      <Trophy className={`w-5 h-5 ${game.accentText} shrink-0`} aria-hidden="true" />
                    )}
                    <h2 className="font-display text-lg sm:text-xl font-black tracking-tight text-white">
                      {game.title}
                    </h2>
                  </div>

                  <p className="text-sm text-slate-300 leading-relaxed">{game.description}</p>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10 text-xs">
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Formato
                      </dt>
                      <dd className="font-semibold text-slate-200 mt-0.5">{game.formatNote}</dd>
                    </div>
                    <div>
                      <dt className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Interatividade
                      </dt>
                      <dd className="font-semibold text-slate-200 mt-0.5">
                        {game.interactionNote}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-white/10">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
                    <Gamepad2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    Pronto para transmissão
                  </span>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    data-testid={game.launchTestId}
                    onMouseEnter={() => {
                      if (game.id === 'tower') void import('./SpiralTowerGameView');
                    }}
                    onTouchStart={() => {
                      if (game.id === 'tower') void import('./SpiralTowerGameView');
                    }}
                    onClick={() => onSelectGame(game.id)}
                    className="w-full sm:w-auto cursor-pointer"
                  >
                    Abrir Jogo
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
