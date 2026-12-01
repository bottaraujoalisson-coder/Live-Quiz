import { useMemo } from 'react';
import type { LiveConnectionStatus, LiveEventItem } from '../types/tiktok';
import { formatNumberPtBr, formatTimePtBr, isSafeImageUrl } from '../utils/tiktokHelpers';
import { SpotlightCard } from './ui/effects';

interface ChatAndGiftsViewProps {
  events: LiveEventItem[];
  activeUsername?: string;
  connectionStatus?: LiveConnectionStatus;
}

export function ChatAndGiftsView({ events }: ChatAndGiftsViewProps) {
  const chatEvents = useMemo(
    () => events.filter((e) => e.type === 'chat'),
    [events],
  );
  const giftEvents = useMemo(() => {
    const coalesced: LiveEventItem[] = [];
    const seenComboKeys = new Set<string>();
    // events is ordered newest-first, so the first entry for a comboKey holds the highest cumulative count
    for (const ev of events) {
      if (ev.type !== 'gift' || ev.eventName !== 'gift') continue;
      const comboKey = ev.meta?.comboKey;
      if (comboKey) {
        if (seenComboKeys.has(comboKey)) continue;
        seenComboKeys.add(comboKey);
      }
      coalesced.push(ev);
    }
    return coalesced;
  }, [events]);

  const giftTotals = useMemo(() => {
    let totalUnits = 0;
    let totalDiamonds = 0;
    for (const ev of giftEvents) {
      totalUnits += Math.max(1, Number(ev.meta?.repeatCount) || 1);
      totalDiamonds += Math.max(0, Number(ev.meta?.diamondCount) || 0);
    }
    return { totalUnits, totalDiamonds };
  }, [giftEvents]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
      <SpotlightCard
        as="section"
        aria-label="Mensagens do chat ao vivo"
        className="overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-bold text-white">Chat ao Vivo</h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {formatNumberPtBr(chatEvents.length)} mensagens
          </span>
        </div>

        {chatEvents.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-400">
            Nenhuma mensagem de chat capturada ainda.
          </div>
        ) : (
          <ul className="divide-y divide-white/5 max-h-[580px] overflow-y-auto">
            {chatEvents.map((ev) => {
              const avatar = isSafeImageUrl(ev.user?.avatarUrl);
              const initial = (ev.user?.nickname || ev.user?.uniqueId || '?')
                .charAt(0)
                .toUpperCase();
              return (
                <li
                  key={ev.id}
                  className="px-5 py-3.5 flex items-start gap-3 hover:bg-white/[0.03] transition-colors"
                >
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={`Avatar de ${ev.user?.nickname ?? 'usuário'}`}
                      referrerPolicy="no-referrer"
                      className="w-8 h-8 rounded-full object-cover bg-slate-800 border border-white/10 shrink-0"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="w-8 h-8 rounded-full bg-slate-800 border border-white/10 text-slate-200 font-semibold text-xs flex items-center justify-center shrink-0"
                    >
                      {initial}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-400">
                      <span className="font-semibold text-white">
                        {ev.user?.nickname ?? 'Usuário'}
                      </span>
                      {ev.user?.uniqueId && (
                        <span className="font-mono text-slate-400">
                          @{ev.user.uniqueId}
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {formatTimePtBr(ev.timestamp)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-200 break-words leading-relaxed">
                      {ev.message}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SpotlightCard>

      <SpotlightCard
        as="section"
        aria-label="Presentes recebidos na live"
        className="overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-bold text-white">Presentes e Diamantes</h2>
          <span className="text-xs font-mono tabular-nums text-slate-400">
            {formatNumberPtBr(giftTotals.totalUnits)} un. · {formatNumberPtBr(giftTotals.totalDiamonds)} diam.
          </span>
        </div>

        {giftEvents.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-400">
            Nenhum presente registrado nesta sessão ainda.
          </div>
        ) : (
          <ul className="divide-y divide-white/5 max-h-[580px] overflow-y-auto">
            {giftEvents.map((ev) => {
              const giftImg = isSafeImageUrl(ev.meta?.giftImageUrl);
              return (
                <li
                  key={ev.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {giftImg ? (
                      <img
                        src={giftImg}
                        alt={ev.meta?.giftName ?? 'Ícone do presente'}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-lg object-contain bg-[#070B14] border border-white/10 p-1 shrink-0"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 font-mono text-xs font-semibold flex items-center justify-center shrink-0"
                      >
                        G
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {ev.meta?.giftName ?? 'Presente'} ×{ev.meta?.repeatCount ?? 1}
                      </p>
                      <p className="text-xs text-slate-400 truncate">
                        {ev.user?.nickname ?? 'Espectador'}
                        {ev.user?.uniqueId ? ` (@${ev.user.uniqueId})` : ''} ·{' '}
                        <span className="font-mono tabular-nums">
                          {formatTimePtBr(ev.timestamp)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono text-sm font-semibold tabular-nums text-rose-400">
                      {formatNumberPtBr(ev.meta?.diamondCount ?? 0)} diam.
                    </p>
                    <p className="text-xs text-slate-400">
                      {ev.meta?.repeatEnd === false ? 'Combo ativo' : 'Confirmado'}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SpotlightCard>
    </div>
  );
}
