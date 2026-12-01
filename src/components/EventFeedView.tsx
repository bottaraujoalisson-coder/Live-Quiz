import { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import type {
  EventFilterType,
  LiveConnectionStatus,
  LiveEventCategory,
  LiveEventItem,
  TopGifter,
} from '../types/tiktok';
import {
  filterLiveEvents,
  formatNumberPtBr,
  formatTimePtBr,
} from '../utils/tiktokHelpers';
import { Button, Input } from './ui/primitives';
import { SpotlightCard } from './ui/effects';

interface EventFeedViewProps {
  events: LiveEventItem[];
  topGifters: TopGifter[];
  status: LiveConnectionStatus;
  activeUsername: string;
  onClearEvents: () => void;
  onQuickConnect: () => void;
}

const FILTER_OPTIONS: { id: EventFilterType; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'chat', label: 'Chat' },
  { id: 'gift', label: 'Presentes' },
  { id: 'like', label: 'Curtidas' },
  { id: 'member', label: 'Entradas' },
  { id: 'social', label: 'Social' },
];

const CATEGORY_LABEL: Record<LiveEventCategory, { text: string; className: string }> = {
  chat: { text: 'Chat', className: 'text-white font-semibold' },
  gift: { text: 'Presente', className: 'text-rose-400 font-semibold' },
  like: { text: 'Curtida', className: 'text-amber-300 font-medium' },
  member: { text: 'Entrada', className: 'text-slate-400 font-medium' },
  social: { text: 'Social', className: 'text-emerald-400 font-medium' },
  roomUser: { text: 'Audiência', className: 'text-slate-300 font-medium' },
  system: { text: 'Live', className: 'text-slate-400 font-medium' },
};

export function EventFeedView({
  events,
  topGifters,
  status,
  activeUsername,
  onClearEvents,
  onQuickConnect,
}: EventFeedViewProps) {
  const [filter, setFilter] = useState<EventFilterType>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Show only viewer interactions — keep technical system/connector logs exclusively on the backend
  const visibleEvents = useMemo(
    () => events.filter((e) => e.type !== 'system'),
    [events],
  );

  const filteredEvents = useMemo(
    () => filterLiveEvents(visibleEvents, filter, searchQuery),
    [visibleEvents, filter, searchQuery],
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Activity Stream (8 columns) */}
      <SpotlightCard
        as="section"
        aria-label="Atividade da live em tempo real"
        className="lg:col-span-8 overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-white/10 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Atividade da Live em Tempo Real
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                Exibindo {formatNumberPtBr(filteredEvents.length)} de {formatNumberPtBr(visibleEvents.length)} interações
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClearEvents}
              disabled={visibleEvents.length === 0}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Limpar lista
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filtrar interações por tipo"
              className="inline-flex items-center gap-1 p-1 bg-[#070B14] rounded-xl border border-white/10 overflow-x-auto max-w-full"
            >
              {FILTER_OPTIONS.map((opt) => {
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilter(opt.id)}
                    aria-pressed={active}
                    className={`min-h-[44px] sm:min-h-0 px-3.5 sm:px-3 py-2 sm:py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-slate-800 text-white shadow-sm font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="relative sm:w-64">
              <Search
                aria-hidden="true"
                className="pointer-events-none w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              />
              <label htmlFor="event-search" className="sr-only">
                Buscar nas interações
              </label>
              <Input
                id="event-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar usuário ou texto..."
                className="h-11 sm:h-9 pl-8 pr-3 text-base sm:text-xs"
              />
            </div>
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-semibold text-white">
              {visibleEvents.length === 0
                ? 'Nenhuma interação recebida ainda'
                : 'Nenhuma interação corresponde ao filtro aplicado'}
            </p>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-400 max-w-md mx-auto leading-relaxed">
              {visibleEvents.length === 0
                ? 'Conecte-se a uma live ativa no TikTok para acompanhar mensagens de chat, presentes, curtidas e entradas de espectadores em tempo real.'
                : 'Tente limpar a busca ou selecionar "Todos" para visualizar todas as interações.'}
            </p>
            {visibleEvents.length === 0 && status !== 'connected' && status !== 'connecting' && (
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={onQuickConnect}
                className="mt-5"
              >
                Conectar a @{activeUsername}
              </Button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-white/5 max-h-[560px] overflow-y-auto">
            {filteredEvents.map((ev) => {
              const cat = CATEGORY_LABEL[ev.type];
              return (
                <li
                  key={ev.id}
                  className="px-4 sm:px-5 py-3 flex items-start gap-3 hover:bg-white/[0.03] transition-colors"
                >
                  <span className="font-mono text-xs tabular-nums text-slate-500 shrink-0 pt-0.5">
                    {formatTimePtBr(ev.timestamp)}
                  </span>

                  <span className={`text-xs w-20 shrink-0 pt-0.5 ${cat.className}`}>
                    {cat.text}
                  </span>

                  <div className="min-w-0 flex-1">
                    {ev.user && (
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                        <span className="font-semibold text-white truncate max-w-[200px]">
                          {ev.user.nickname}
                        </span>
                        <span className="font-mono text-slate-400 truncate max-w-[180px]">
                          @{ev.user.uniqueId}
                        </span>
                        {ev.user.isModerator && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-300 font-medium">Moderador</span>
                          </>
                        )}
                      </div>
                    )}
                    <p className="text-sm text-slate-200 break-words leading-snug mt-0.5">
                      {ev.message}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SpotlightCard>

      {/* Right Column: Top Gifters (4 columns) */}
      <aside className="lg:col-span-4 space-y-6">
        <SpotlightCard
          as="section"
          aria-label="Ranking de apoiadores da live"
          className="overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-white/10">
            <h2 className="font-display text-sm font-bold text-white">
              Top Apoiadores da Live
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Atualizado automaticamente durante a transmissão
            </p>
          </div>

          {topGifters.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-400">
              Nenhum apoiador registrado nesta transmissão até o momento.
            </div>
          ) : (
            <ol className="divide-y divide-white/5">
              {topGifters.map((gifter) => (
                <li
                  key={`${gifter.rank}-${gifter.uniqueId}`}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs tabular-nums text-slate-500 w-5 shrink-0">
                      {gifter.rank}.
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {gifter.nickname}
                      </p>
                      <p className="text-xs font-mono text-slate-400 truncate">
                        @{gifter.uniqueId}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-amber-300 shrink-0">
                    {formatNumberPtBr(gifter.coinCount)} moedas
                  </span>
                </li>
              ))}
            </ol>
          )}
        </SpotlightCard>
      </aside>
    </div>
  );
}
