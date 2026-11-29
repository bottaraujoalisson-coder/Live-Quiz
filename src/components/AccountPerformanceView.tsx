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
import {
  Button,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/primitives';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';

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
      <SpotlightCard
        as="section"
        className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <SubtleTopBeam />
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 w-full">
          <div>
            <h2 className="text-lg font-bold text-slate-950">
              Desempenho de {account.displayName}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {account.email.endsWith('@oauth.tiktok.local')
                ? 'Conta conectada via TikTok'
                : account.email}{' '}
              · Métricas exclusivas salvas automaticamente nesta conta
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="default"
              disabled={syncing}
              onClick={() => void handleSaveSnapshot()}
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
            </Button>

            {!confirmReset ? (
              <Button
                type="button"
                variant="outline"
                disabled={metrics.totalSessions === 0 && metrics.totalRoundsPlayed === 0}
                onClick={() => setConfirmReset(true)}
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Zerar métricas
              </Button>
            ) : (
              <div className="inline-flex items-center gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void handleConfirmReset()}
                >
                  Confirmar exclusão
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmReset(false)}
                >
                  Cancelar
                </Button>
              </div>
            )}
          </div>
        </div>
      </SpotlightCard>

      {/* 4 KPI cards */}
      <section
        aria-label="Indicadores acumulados da conta"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <SpotlightCard className="p-5">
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
        </SpotlightCard>

        <SpotlightCard className="p-5">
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
        </SpotlightCard>

        <SpotlightCard className="p-5">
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
        </SpotlightCard>

        <SpotlightCard className="p-5">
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
        </SpotlightCard>
      </section>

      {/* Heroes vs Villain Historical Balance */}
      <SpotlightCard as="section" className="p-5 sm:p-6 space-y-4">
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
      </SpotlightCard>

      {/* Session History Table using shadcn/ui Table primitives */}
      <SpotlightCard as="section" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200/90 flex items-center justify-between gap-4">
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
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Perfil</TableHead>
                <TableHead className="text-right">Duração</TableHead>
                <TableHead className="text-right">Pico online</TableHead>
                <TableHead className="text-right">Placar H×V</TableHead>
                <TableHead className="text-right">Presentes</TableHead>
                <TableHead className="text-right">Diamantes</TableHead>
                <TableHead className="text-right">Curtidas</TableHead>
                <TableHead className="text-right">Seguidores</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {metrics.sessionHistory.map((session) => (
                <TableRow key={session.id}>
                  <TableCell className="font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                    {formatDatePtBr(session.startedAt)}
                  </TableCell>
                  <TableCell className="font-medium text-slate-900 whitespace-nowrap">
                    @{session.tiktokUsername}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-700 tabular-nums">
                    {session.durationMinutes} min
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-900 font-semibold tabular-nums">
                    {formatNumberPtBr(session.peakViewers)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    <span className="text-emerald-700 font-semibold">{session.heroesWins}</span>
                    <span className="text-slate-400"> × </span>
                    <span className="text-purple-700 font-semibold">{session.villainWins}</span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-700 tabular-nums">
                    {formatNumberPtBr(session.giftsReceived)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-amber-700 font-semibold tabular-nums">
                    {formatNumberPtBr(session.diamondsEarned)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-700 tabular-nums">
                    {formatNumberPtBr(session.likesReceived)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-700 tabular-nums">
                    {formatNumberPtBr(session.newFollowers)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </SpotlightCard>
    </div>
  );
}
