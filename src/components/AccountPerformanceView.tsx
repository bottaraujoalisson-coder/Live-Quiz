import { useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Radio,
  RefreshCw,
  Shield,
  Skull,
  Trash2,
  Users,
} from 'lucide-react';
import type { UserAccountPublic } from '../types/account';
import { computeAccountPerformanceSummary } from '../utils/authHelpers';
import { formatNumberPtBr } from '../utils/tiktokHelpers';

interface AccountPerformanceViewProps {
  account: UserAccountPublic;
  currentSessionActive: boolean;
  onSyncCurrentSession: () => Promise<void>;
  onResetMyMetrics: () => Promise<boolean>;
}

function formatDatePtBr(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '—';
  }
}

export function AccountPerformanceView({
  account,
  currentSessionActive,
  onSyncCurrentSession,
  onResetMyMetrics,
}: AccountPerformanceViewProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncDone, setSyncDone] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const { metrics } = account;
  const summary = computeAccountPerformanceSummary(metrics);

  const handleSaveSnapshot = async () => {
    setSyncing(true);
    try {
      await onSyncCurrentSession();
      setSyncDone(true);
      window.setTimeout(() => setSyncDone(false), 2000);
    } finally {
      setSyncing(false);
    }
  };

  const handleConfirmReset = async () => {
    const ok = await onResetMyMetrics();
    if (ok) {
      setConfirmReset(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-950">
            Desempenho de {account.displayName}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {account.email} · Métricas exclusivas salvas automaticamente nesta conta
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSaveSnapshot()}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-slate-900 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            {syncDone ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                Sessão salva
              </>
            ) : (
              <>
                <RefreshCw
                  className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {currentSessionActive ? 'Salvar live atual agora' : 'Registrar resumo atual'}
              </>
            )}
          </button>

          {!confirmReset ? (
            <button
              type="button"
              disabled={metrics.totalSessions === 0 && metrics.totalRoundsPlayed === 0}
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              Zerar métricas
            </button>
          ) : (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleConfirmReset()}
                className="h-10 px-3.5 rounded-lg bg-rose-600 text-xs sm:text-sm font-semibold text-white hover:bg-rose-700 cursor-pointer"
              >
                Confirmar exclusão
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 4 KPI cards */}
      <section
        aria-label="Indicadores acumulados da conta"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Lives registradas</span>
            <Radio className="w-4 h-4 text-rose-500" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {formatNumberPtBr(metrics.totalSessions)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatNumberPtBr(metrics.totalRoundsPlayed)} rodadas concluídas
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Tempo total ao vivo</span>
            <Clock className="w-4 h-4 text-sky-600" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {summary.totalHoursLabel}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Média de {formatNumberPtBr(summary.avgRoundsPerSession)} rodadas por live
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Presentes e diamantes</span>
            <Coins className="w-4 h-4 text-amber-500" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {formatNumberPtBr(metrics.totalGiftsReceived)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatNumberPtBr(metrics.totalDiamondsEarned)} diamantes · média {summary.avgGiftsPerSession}/live
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Pico de audiência</span>
            <Users className="w-4 h-4 text-emerald-600" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums mt-2">
            {formatNumberPtBr(metrics.peakViewers)}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {formatNumberPtBr(metrics.totalLikesReceived)} curtidas ·{' '}
            {formatNumberPtBr(metrics.totalNewFollowers)} seguidores
          </p>
        </div>
      </section>

      {/* Heroes vs Villain Historical Balance */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900">
            Equilíbrio Histórico — Heróis (Chat) × Vilão
          </h3>
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {formatNumberPtBr(metrics.totalHeroesWins + metrics.totalVillainWins)} disputas decididas
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex items-center justify-between p-3.5 rounded-lg bg-emerald-50/70 border border-emerald-200">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span className="text-sm font-semibold text-emerald-950">Vitórias dos Heróis</span>
            </div>
            <span className="font-mono text-base font-bold text-emerald-800 tabular-nums">
              {formatNumberPtBr(metrics.totalHeroesWins)} ({summary.heroesWinRatePct}%)
            </span>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-lg bg-purple-50/70 border border-purple-200">
            <div className="flex items-center gap-2.5">
              <Skull className="w-4 h-4 text-purple-700" aria-hidden="true" />
              <span className="text-sm font-semibold text-purple-950">Vitórias do Vilão</span>
            </div>
            <span className="font-mono text-base font-bold text-purple-800 tabular-nums">
              {formatNumberPtBr(metrics.totalVillainWins)} ({summary.villainWinRatePct}%)
            </span>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="h-3 w-full rounded-full overflow-hidden bg-slate-200 flex"
        >
          <div
            className="h-full bg-emerald-500 transition-[width] duration-500"
            style={{
              width: `${
                metrics.totalHeroesWins + metrics.totalVillainWins > 0
                  ? summary.heroesWinRatePct
                  : 50
              }%`,
            }}
          />
          <div className="h-full flex-1 bg-purple-600" />
        </div>
      </section>

      {/* Session History Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Histórico de transmissões</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Últimas {metrics.sessionHistory.length} lives salvas nesta conta
            </p>
          </div>
          {metrics.lastLiveAt && (
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              Último registro: {formatDatePtBr(metrics.lastLiveAt)}
            </span>
          )}
        </div>

        {metrics.sessionHistory.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              Nenhuma transmissão registrada ainda nesta conta
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Conecte sua live do TikTok na aba Quiz e Ranking — seus presentes, diamantes,
              curtidas, pico de espectadores e placares serão salvos automaticamente aqui.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                  <th className="py-2.5 px-4">Data</th>
                  <th className="py-2.5 px-4">Perfil</th>
                  <th className="py-2.5 px-4 text-right">Duração</th>
                  <th className="py-2.5 px-4 text-right">Pico online</th>
                  <th className="py-2.5 px-4 text-right">Placar H×V</th>
                  <th className="py-2.5 px-4 text-right">Presentes</th>
                  <th className="py-2.5 px-4 text-right">Diamantes</th>
                  <th className="py-2.5 px-4 text-right">Curtidas</th>
                  <th className="py-2.5 px-4 text-right">Seguidores</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {metrics.sessionHistory.map((session) => (
                  <tr key={session.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDatePtBr(session.startedAt)}
                    </td>
                    <td className="py-2.5 px-4 font-medium text-slate-900 whitespace-nowrap">
                      @{session.tiktokUsername}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {session.durationMinutes} min
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-900 font-semibold tabular-nums">
                      {formatNumberPtBr(session.peakViewers)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      <span className="text-emerald-700 font-semibold">{session.heroesWins}</span>
                      <span className="text-slate-400"> × </span>
                      <span className="text-purple-700 font-semibold">{session.villainWins}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatNumberPtBr(session.giftsReceived)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-amber-700 font-semibold tabular-nums">
                      {formatNumberPtBr(session.diamondsEarned)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatNumberPtBr(session.likesReceived)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                      {formatNumberPtBr(session.newFollowers)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
