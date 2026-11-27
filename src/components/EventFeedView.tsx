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
  chat: { text: 'Chat', className: 'text-slate-900 font-semibold' },
  gift: { text: 'Presente', className: 'text-rose-700 font-semibold' },
  like: { text: 'Curtida', className: 'text-amber-700 font-medium' },
  member: { text: 'Entrada', className: 'text-slate-500 font-medium' },
  social: { text: 'Social', className: 'text-emerald-700 font-medium' },
  roomUser: { text: 'Audiência', className: 'text-slate-600 font-medium' },
  system: { text: 'Live', className: 'text-slate-500 font-medium' },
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
      <section
        aria-label="Atividade da live em tempo real"
        className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Atividade da Live em Tempo Real
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Exibindo {formatNumberPtBr(filteredEvents.length)} de {formatNumberPtBr(visibleEvents.length)} interações
              </p>
            </div>
            <button
              type="button"
              onClick={onClearEvents}
              disabled={visibleEvents.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              Limpar lista
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filtrar interações por tipo"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full"
            >
              {FILTER_OPTIONS.map((opt) => {
                const active = filter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilter(opt.id)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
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
              <input
                id="event-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filtrar usuário ou texto..."
                className="w-full h-9 pl-8 pr-3 text-xs rounded-lg border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500"
              />
            </div>
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm font-semibold text-slate-900">
              {visibleEvents.length === 0
                ? 'Nenhuma interação recebida ainda'
                : 'Nenhuma interação corresponde ao filtro aplicado'}
            </p>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              {visibleEvents.length === 0
                ? 'Conecte-se a uma live ativa no TikTok para acompanhar mensagens de chat, presentes, curtidas e entradas de espectadores em tempo real.'
                : 'Tente limpar a busca ou selecionar "Todos" para visualizar todas as interações.'}
            </p>
            {visibleEvents.length === 0 && status !== 'connected' && status !== 'connecting' && (
              <button
                type="button"
                onClick={onQuickConnect}
                className="mt-5 inline-flex items-center justify-center px-4 py-2 rounded-lg bg-rose-600 text-xs sm:text-sm font-semibold text-white hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Conectar a @{activeUsername}
              </button>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">
            {filteredEvents.map((ev) => {
              const cat = CATEGORY_LABEL[ev.type];
              return (
                <li
                  key={ev.id}
                  className="px-4 sm:px-5 py-3 flex items-start gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0 pt-0.5">
                    {formatTimePtBr(ev.timestamp)}
                  </span>

                  <span className={`text-xs w-20 shrink-0 pt-0.5 ${cat.className}`}>
                    {cat.text}
                  </span>

                  <div className="min-w-0 flex-1">
                    {ev.user && (
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900 truncate max-w-[200px]">
                          {ev.user.nickname}
                        </span>
                        <span className="font-mono text-slate-500 truncate max-w-[180px]">
                          @{ev.user.uniqueId}
                        </span>
                        {ev.user.isModerator && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-600">Moderador</span>
                          </>
                        )}
                      </div>
                    )}
                    <p className="text-sm text-slate-800 break-words leading-snug mt-0.5">
                      {ev.message}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Right Column: Top Gifters (4 columns) */}
      <aside className="lg:col-span-4 space-y-6">
        <section
          aria-label="Ranking de apoiadores da live"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Top Apoiadores da Live
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Atualizado automaticamente durante a transmissão
            </p>
          </div>

          {topGifters.length === 0 ? (
            <div className="px-5 py-8 text-center text-xs text-slate-500">
              Nenhum apoiador registrado nesta transmissão até o momento.
            </div>
          ) : (
            <ol className="divide-y divide-slate-100">
              {topGifters.map((gifter) => (
                <li
                  key={`${gifter.rank}-${gifter.uniqueId}`}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs tabular-nums text-slate-400 w-5 shrink-0">
                      {gifter.rank}.
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {gifter.nickname}
                      </p>
                      <p className="text-xs font-mono text-slate-500 truncate">
                        @{gifter.uniqueId}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold tabular-nums text-slate-800 shrink-0">
                    {formatNumberPtBr(gifter.coinCount)} moedas
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </aside>
    </div>
  );
}
