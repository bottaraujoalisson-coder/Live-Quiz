import { useState } from 'react';
import {
  Check,
  Clock,
  Coins,
  Pencil,
  Radio,
  RefreshCw,
  Shield,
  Skull,
  Trash2,
  UserX,
  Users,
} from 'lucide-react';
import type { UserAccountPublic } from '../types/account';
import { computeAccountPerformanceSummary } from '../utils/authHelpers';
import { formatNumberPtBr } from '../utils/tiktokHelpers';
import {
  Button,
  Input,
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
  onUpdateProfile?: (
    displayName: string,
  ) => Promise<{ ok: boolean; account?: UserAccountPublic; error?: string }>;
  onDeleteAccount?: () => Promise<boolean>;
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
  onUpdateProfile,
  onDeleteAccount,
}: AccountPerformanceViewProps) {
  const [syncing, setSyncing] = useState(false);
  const [syncDone, setSyncDone] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileNameDraft, setProfileNameDraft] = useState(account.displayName);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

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

  const handleSaveProfileName = async () => {
    if (!onUpdateProfile) return;
    setProfileError(null);
    const res = await onUpdateProfile(profileNameDraft);
    if (!res.ok) {
      setProfileError(res.error || 'Não foi possível atualizar o nome.');
      return;
    }
    setEditingProfile(false);
  };

  return (
    <div className="space-y-6">
      {/* Header strip */}
      <SpotlightCard
        as="section"
        className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <SubtleTopBeam />
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 w-full">
          <div className="space-y-1.5">
            {!editingProfile ? (
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold text-white">
                  Desempenho de {account.displayName}
                </h2>
                {onUpdateProfile && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileNameDraft(account.displayName);
                      setProfileError(null);
                      setEditingProfile(true);
                    }}
                    title="Editar nome do canal"
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 rounded-lg border border-white/15 bg-[#070B14] px-3 sm:px-2 py-1.5 sm:py-1 text-xs font-medium text-slate-300 hover:text-white hover:border-white/25 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" aria-hidden="true" />
                    Editar perfil
                  </button>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  type="text"
                  aria-label="Novo nome do perfil"
                  maxLength={60}
                  value={profileNameDraft}
                  onChange={(e) => setProfileNameDraft(e.target.value)}
                  className="h-11 sm:h-9 w-full sm:w-56 text-base sm:text-sm"
                />
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => void handleSaveProfileName()}
                >
                  Salvar nome
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setEditingProfile(false);
                    setProfileError(null);
                  }}
                >
                  Cancelar
                </Button>
                {profileError && (
                  <span className="text-xs font-medium text-rose-400">{profileError}</span>
                )}
              </div>
            )}
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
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

            {onDeleteAccount && !confirmDeleteAccount && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setConfirmDeleteAccount(true)}
                className="text-rose-300 border-rose-500/35 hover:bg-rose-500/15"
              >
                <UserX className="w-4 h-4" aria-hidden="true" />
                Excluir conta
              </Button>
            )}
            {onDeleteAccount && confirmDeleteAccount && (
              <div className="inline-flex items-center gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => void onDeleteAccount()}
                >
                  Excluir minha conta permanentemente
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmDeleteAccount(false)}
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
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Lives registradas</span>
            <Radio className="w-4 h-4 text-rose-400" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-2">
            {formatNumberPtBr(metrics.totalSessions)}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {formatNumberPtBr(metrics.totalRoundsPlayed)} rodadas concluídas
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Tempo total ao vivo</span>
            <Clock className="w-4 h-4 text-sky-400" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-2">
            {summary.totalHoursLabel}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            Média de {formatNumberPtBr(summary.avgRoundsPerSession)} rodadas por live
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Presentes e diamantes</span>
            <Coins className="w-4 h-4 text-amber-400" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-2">
            {formatNumberPtBr(metrics.totalGiftsReceived)}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {formatNumberPtBr(metrics.totalDiamondsEarned)} diamantes · média {summary.avgGiftsPerSession}/live
          </p>
        </SpotlightCard>

        <SpotlightCard className="p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-400">
            <span>Pico de audiência</span>
            <Users className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          </div>
          <p className="font-mono text-2xl font-bold text-white tabular-nums mt-2">
            {formatNumberPtBr(metrics.peakViewers)}
          </p>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            {formatNumberPtBr(metrics.totalLikesReceived)} curtidas ·{' '}
            {formatNumberPtBr(metrics.totalNewFollowers)} seguidores
          </p>
        </SpotlightCard>
      </section>

      {/* Heroes vs Villain Historical Balance */}
      <SpotlightCard as="section" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">
            Equilíbrio Histórico — Heróis (Chat) × Vilão
          </h3>
          <span className="font-mono text-xs text-slate-400 tabular-nums">
            {formatNumberPtBr(metrics.totalHeroesWins + metrics.totalVillainWins)} disputas decididas
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <span className="text-sm font-semibold text-emerald-200">Vitórias dos Heróis</span>
            </div>
            <span className="font-mono text-base font-bold text-emerald-300 tabular-nums">
              {formatNumberPtBr(metrics.totalHeroesWins)} ({summary.heroesWinRatePct}%)
            </span>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/30">
            <div className="flex items-center gap-2.5">
              <Skull className="w-4 h-4 text-purple-400" aria-hidden="true" />
              <span className="text-sm font-semibold text-purple-200">Vitórias do Vilão</span>
            </div>
            <span className="font-mono text-base font-bold text-purple-300 tabular-nums">
              {formatNumberPtBr(metrics.totalVillainWins)} ({summary.villainWinRatePct}%)
            </span>
          </div>
        </div>

        <div
          aria-hidden="true"
          className="h-3 w-full rounded-full overflow-hidden bg-slate-800 flex"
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
          <div className="h-full flex-1 bg-purple-500" />
        </div>
      </SpotlightCard>

      {/* Session History Table using shadcn/ui Table primitives */}
      <SpotlightCard as="section" className="overflow-hidden">
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-white">Histórico de transmissões</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Últimas {metrics.sessionHistory.length} lives salvas nesta conta
            </p>
          </div>
          {metrics.lastLiveAt && (
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              Último registro: {formatDatePtBr(metrics.lastLiveAt)}
            </span>
          )}
        </div>

        {metrics.sessionHistory.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-white">
              Nenhuma transmissão registrada ainda nesta conta
            </p>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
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
                  <TableCell className="font-mono text-xs text-slate-400 whitespace-nowrap tabular-nums">
                    {formatDatePtBr(session.startedAt)}
                  </TableCell>
                  <TableCell className="font-medium text-white whitespace-nowrap">
                    @{session.tiktokUsername}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-300 tabular-nums">
                    {session.durationMinutes} min
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-white font-semibold tabular-nums">
                    {formatNumberPtBr(session.peakViewers)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs tabular-nums">
                    <span className="text-emerald-400 font-semibold">{session.heroesWins}</span>
                    <span className="text-slate-500"> × </span>
                    <span className="text-purple-400 font-semibold">{session.villainWins}</span>
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-300 tabular-nums">
                    {formatNumberPtBr(session.giftsReceived)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-amber-300 font-semibold tabular-nums">
                    {formatNumberPtBr(session.diamondsEarned)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-300 tabular-nums">
                    {formatNumberPtBr(session.likesReceived)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-xs text-slate-300 tabular-nums">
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
