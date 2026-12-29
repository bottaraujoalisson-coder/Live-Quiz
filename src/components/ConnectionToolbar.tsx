import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Loader2,
  Lock,
  Play,
  Plug,
  Radio,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { LiveHoursWallet, TikTokAccountBinding } from '../types/account';
import type {
  CheckStatusResult,
  ConnectorDiagnosticError,
  LiveConnectionStatus,
} from '../types/tiktok';
import type { TikTokSyncState, VerifiedTikTokSync } from '../hooks/useTikTokLive';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import { formatTimePtBr, sanitizeUsername } from '../utils/tiktokHelpers';
import { Button } from './ui/primitives';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';

interface ConnectionToolbarProps {
  syncedTikTokUsername: string | null;
  tiktokUsernameMissing?: boolean;
  accountDisplayName?: string;
  accountAvatarUrl?: string | null;
  tiktokBinding: TikTokAccountBinding | null;
  timeWallet: LiveHoursWallet;
  status: LiveConnectionStatus;
  activeUsername: string;
  connectedAt: number | null;
  browserOnline: boolean;
  checkingStatus: boolean;
  syncState: TikTokSyncState;
  verifiedSync: VerifiedTikTokSync | null;
  checkResult: CheckStatusResult | null;
  validationError: string | null;
  lastError: ConnectorDiagnosticError | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onSyncTikTok: () => void;
  onDismissCheckResult: () => void;
  onNavigateCredits?: () => void;
  onOpenLiveConfig?: () => void;
  livepixEnabled?: boolean;
  isAdmin?: boolean;
}

const STATUS_META: Record<
  LiveConnectionStatus,
  { label: string; shortLabel: string; textClass: string; showLiveDot: boolean; dotClass?: string }
> = {
  idle: {
    label: 'Aguardando sincronização',
    shortLabel: 'Pronto para conectar',
    textClass: 'text-slate-400',
    showLiveDot: false,
  },
  connecting: {
    label: 'Iniciando conexão ao vivo...',
    shortLabel: 'Conectando...',
    textClass: 'text-amber-300',
    showLiveDot: true,
    dotClass: 'bg-amber-400 animate-pulse',
  },
  reconnecting: {
    label: 'Reconectando automaticamente...',
    shortLabel: 'Reconectando...',
    textClass: 'text-amber-300',
    showLiveDot: true,
    dotClass: 'bg-amber-400 animate-pulse',
  },
  connected: {
    label: 'Transmissão ativa ao vivo',
    shortLabel: 'Ao vivo',
    textClass: 'text-emerald-400',
    showLiveDot: true,
    dotClass: 'bg-emerald-400',
  },
  disconnected: {
    label: 'Desconectado',
    shortLabel: 'Desconectado',
    textClass: 'text-rose-400',
    showLiveDot: true,
    dotClass: 'bg-rose-500',
  },
  error: {
    label: 'Falha na conexão',
    shortLabel: 'Falha na conexão',
    textClass: 'text-rose-400',
    showLiveDot: true,
    dotClass: 'bg-rose-500',
  },
};

export function ConnectionToolbar({
  syncedTikTokUsername,
  tiktokUsernameMissing = false,
  accountDisplayName = '',
  accountAvatarUrl = null,
  tiktokBinding,
  timeWallet,
  status,
  activeUsername,
  connectedAt,
  browserOnline,
  checkingStatus,
  syncState,
  verifiedSync,
  checkResult,
  validationError,
  lastError,
  onConnect,
  onDisconnect,
  onSyncTikTok,
  onDismissCheckResult,
  onNavigateCredits,
  onOpenLiveConfig,
  livepixEnabled = false,
  isAdmin = false,
}: ConnectionToolbarProps) {
  const [mobileMinimized, setMobileMinimized] = useState(false);
  const isConnecting = status === 'connecting';
  const isReconnecting = status === 'reconnecting';
  const isBusy = isConnecting || isReconnecting;
  const isConnected = status === 'connected';
  const statusInfo = STATUS_META[status];
  void tiktokBinding;

  const hasInfiniteHours = Boolean(isAdmin);
  const availableSeconds = Math.max(0, timeWallet?.availableSeconds ?? 0);
  const usedSeconds = Math.max(0, timeWallet?.totalUsedSeconds ?? 0);
  const activeSession = timeWallet?.activeSession ?? null;
  const sessionStartTs = activeSession?.startedAt ?? (isConnected ? connectedAt : null);

  const sanitizedSynced = syncedTikTokUsername ? sanitizeUsername(syncedTikTokUsername) : null;
  const normalizedSynced = sanitizedSynced?.ok ? sanitizedSynced.username.toLowerCase() : '';
  const hasSyncedHandle = Boolean(normalizedSynced);

  const isVerifiedForSynced = Boolean(
    verifiedSync &&
      normalizedSynced &&
      verifiedSync.username.toLowerCase() === normalizedSynced &&
      verifiedSync.expiresAt > Date.now(),
  );

  const canSync = hasSyncedHandle && !checkingStatus && !isConnecting && !isConnected && browserOnline;
  const canStartLive =
    hasSyncedHandle &&
    (hasInfiniteHours || (availableSeconds > 0 && isVerifiedForSynced)) &&
    browserOnline &&
    !isConnecting;

  const isLowTime = !hasInfiniteHours && availableSeconds > 0 && availableSeconds <= 600;
  const isZeroTime = !hasInfiniteHours && availableSeconds <= 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isConnected || (isBusy && !isVerifiedForSynced)) {
      onDisconnect();
    } else if (canStartLive) {
      onConnect();
    } else if (isBusy) {
      onDisconnect();
    }
  };

  return (
    <SpotlightCard
      as="section"
      aria-label="Controle de conexão e horas da live"
      className="p-3 sm:p-5 border-white/10 bg-[#121726]/95"
    >
      <SubtleTopBeam />

      {/* Top Row: Compact on Mobile, Full Telemetry Strip on Desktop */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-xl font-black tracking-tight text-white truncate">
              Conexão e Controle da Live TikTok
            </h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              <span className={`inline-flex items-center gap-1.5 font-semibold ${statusInfo.textClass}`}>
                {statusInfo.showLiveDot && (
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full ${statusInfo.dotClass}`}
                  />
                )}
                <span className="sm:hidden">{statusInfo.shortLabel}</span>
                <span className="hidden sm:inline">{statusInfo.label}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-200 font-semibold truncate max-w-[160px] sm:max-w-none">
                {hasSyncedHandle ? `@${normalizedSynced}` : activeUsername ? `@${activeUsername}` : 'Aguardando @'}
              </span>
              {sessionStartTs && (
                <span className="hidden sm:inline tabular-nums text-slate-400">
                  · Início às {formatTimePtBr(sessionStartTs)}
                </span>
              )}
            </div>
          </div>

          {/* Mobile Minimize/Expand Toggle */}
          <button
            type="button"
            data-testid="mobile-toolbar-collapse-btn"
            onClick={() => setMobileMinimized((prev) => !prev)}
            aria-expanded={!mobileMinimized}
            aria-label={
              mobileMinimized
                ? 'Expandir controles de conexão da live'
                : 'Recolher controles de conexão da live'
            }
            className="md:hidden inline-flex items-center gap-1 min-h-[40px] px-2.5 rounded-xl border border-white/10 bg-[#161D31] text-[11px] font-semibold text-slate-300 hover:text-white shrink-0 cursor-pointer"
          >
            <span>{mobileMinimized ? 'Expandir' : 'Minimizar'}</span>
            {mobileMinimized ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Hours Wallet Live Telemetry Strip */}
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 gap-2 shrink-0 ${
            mobileMinimized ? 'hidden md:grid' : 'grid'
          }`}
        >
          <div
            data-testid="toolbar-available-hours"
            className={`rounded-xl border px-3 py-1.5 sm:px-3.5 sm:py-2.5 ${
              isZeroTime
                ? 'border-rose-500/40 bg-rose-950/30'
                : isLowTime
                  ? 'border-amber-500/40 bg-amber-950/25'
                  : 'border-emerald-500/30 bg-emerald-950/20'
            }`}
          >
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Timer className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Saldo de Horas</span>
            </div>
            <p
              className={`mt-0.5 font-mono text-sm sm:text-lg font-extrabold tabular-nums ${
                isZeroTime
                  ? 'text-rose-400'
                  : isLowTime
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
            >
              {hasInfiniteHours ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#161D31] px-3 py-1.5 sm:px-3.5 sm:py-2.5">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Tempo Usado</span>
            </div>
            <p className="mt-0.5 font-mono text-sm sm:text-lg font-bold text-white tabular-nums">
              {formatSecondsHMS(usedSeconds)}
            </p>
          </div>

          <div className="hidden sm:block rounded-xl border border-white/10 bg-[#161D31] px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Sessão Atual
            </p>
            <p className="mt-0.5 font-mono text-base font-bold text-slate-200 tabular-nums">
              {activeSession
                ? formatSecondsHMS(activeSession.billedSeconds)
                : isConnected
                  ? '00:00:00'
                  : 'Inativa'}
            </p>
          </div>
        </div>
      </div>

      {/* Zero hours warning */}
      {isZeroTime && (
        <div
          role="alert"
          data-testid="zero-hours-alert"
          className={`mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/35 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200 ${
            mobileMinimized ? 'hidden md:flex' : 'flex'
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
            <span>
              Seu saldo de horas disponíveis está zerado. Contrate um plano de horas para iniciar
              sua transmissão ao vivo.
            </span>
          </div>
          {onNavigateCredits && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onNavigateCredits}
              className="shrink-0 min-h-[40px]"
            >
              Recarregar Horas
            </Button>
          )}
        </div>
      )}

      {/* Reconnection / Connection Loss Banner */}
      {(status === 'reconnecting' || !browserOnline || activeSession?.status === 'paused_reconnect') && (
        <div
          role="status"
          data-testid="reconnect-status-banner"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs sm:text-sm text-amber-200"
        >
          {!browserOnline ? (
            <WifiOff className="w-4 h-4 mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
          ) : (
            <RefreshCw className="w-4 h-4 mt-0.5 shrink-0 text-amber-300 animate-spin" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-bold text-amber-200">
              {!browserOnline
                ? 'Sem conexão com a internet — aguardando retorno da rede'
                : 'Reconectando automaticamente à transmissão'}
            </p>
            <p className="mt-0.5 text-xs text-amber-200/85">
              Sua sessão foi preservada e o consumo de horas está pausado até a conexão voltar.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className={`mt-3 sm:mt-4 ${mobileMinimized ? 'hidden md:block' : 'block'}`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
          {/* Read-Only Synced TikTok Profile Card (ZERO manual @ input) */}
          <div
            data-testid="toolbar-synced-tiktok-identity"
            className="flex-1 min-w-0 rounded-xl border border-white/10 bg-[#0D1322] px-3.5 py-2.5 flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              {accountAvatarUrl ? (
                <img
                  src={accountAvatarUrl}
                  alt={accountDisplayName || 'Perfil TikTok'}
                  className="w-9 h-9 rounded-full object-cover ring-1 ring-[#00D8FF]/40 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-[#161D31] border border-white/10 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-[#00D8FF]" aria-hidden="true" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span
                    data-testid="toolbar-readonly-handle"
                    className="font-mono text-sm sm:text-base font-extrabold text-white truncate"
                  >
                    {hasSyncedHandle
                      ? `@${normalizedSynced}`
                      : accountDisplayName?.trim() || 'Criador TikTok'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                    <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                    <span>Oficial TikTok</span>
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  {hasSyncedHandle
                    ? 'Sincronizado automaticamente via login do TikTok (somente leitura).'
                    : 'Autenticado com perfil básico oficial do TikTok (somente leitura).'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:flex md:items-center gap-2 w-full md:w-auto shrink-0">
            <Button
              type="button"
              variant="outline"
              size="lg"
              data-testid="sync-tiktok-btn"
              onClick={onSyncTikTok}
              disabled={!canSync}
              className="w-full md:w-auto px-3 sm:px-4 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap"
            >
              {checkingStatus || syncState === 'validating' ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-300" aria-hidden="true" />
              ) : (
                <Radio className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
              )}
              <span>{checkingStatus ? 'SINCRONIZANDO...' : 'SINCRONIZAR TIKTOK'}</span>
            </Button>

            {isConnected || (isBusy && !isVerifiedForSynced) ? (
              <Button
                type="submit"
                variant="destructive"
                size="lg"
                data-testid="stop-live-btn"
                className="w-full md:w-auto px-3 sm:px-5 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Plug className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{isBusy ? 'CANCELAR CONEXÃO' : 'ENCERRAR LIVE'}</span>
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="lg"
                data-testid="start-live-btn"
                disabled={!canStartLive}
                title={
                  !hasSyncedHandle
                    ? 'Aguardando sincronização automática do @ pelo TikTok.'
                    : hasInfiniteHours
                      ? 'Acesso Total Admin: iniciar transmissão com horas ilimitadas'
                      : !isVerifiedForSynced
                        ? 'Clique primeiro em SINCRONIZAR TIKTOK para confirmar que o perfil está ao vivo.'
                        : isZeroTime
                          ? 'Saldo de horas insuficiente.'
                          : 'Iniciar transmissão e consumo de horas'
                }
                className="w-full md:w-auto px-3 sm:px-5 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>INICIAR LIVE</span>
              </Button>
            )}

            {onOpenLiveConfig && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                data-testid="toolbar-live-config-btn"
                onClick={onOpenLiveConfig}
                title="Abrir Level Up Studio (LivePix, câmera, voz e aparência)"
                className="col-span-2 md:col-span-1 w-full md:w-auto px-3 sm:px-4 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                <SlidersHorizontal className="w-4 h-4 shrink-0 text-rose-400" aria-hidden="true" />
                <span>Level Up Studio</span>
                {livepixEnabled && (
                  <Zap
                    className="w-3.5 h-3.5 shrink-0 text-emerald-400"
                    aria-label="LivePix ativo"
                  />
                )}
              </Button>
            )}
          </div>
        </div>

        {(!hasSyncedHandle || tiktokUsernameMissing) && (
          <div
            role="status"
            data-testid="toolbar-missing-username-warning"
            className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-100"
          >
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-bold text-amber-200">
                Perfil autenticado via escopo básico do TikTok
              </p>
              <p className="mt-0.5 text-amber-100/85 leading-relaxed">
                Seu login foi validado com segurança pelo seu ID único do TikTok e nome de exibição
                (<code className="font-mono">user.info.basic</code>). Por segurança, a edição manual
                do @ permanece bloqueada.
              </p>
            </div>
          </div>
        )}

        {hasSyncedHandle && !isConnected && !isBusy && hasInfiniteHours && !isVerifiedForSynced && (
          <p className="mt-2 text-[11px] sm:text-xs text-emerald-300/90">
            Modo Administrador ativo: <strong className="text-emerald-300">horas ilimitadas</strong>{' '}
            para iniciar a live do seu perfil sincronizado{' '}
            <strong className="font-mono text-white">@{normalizedSynced}</strong>.
          </p>
        )}

        {hasSyncedHandle && !isConnected && !isBusy && !hasInfiniteHours && !isVerifiedForSynced && !isZeroTime && (
          <p className="mt-2 text-[11px] sm:text-xs text-slate-400">
            Abra sua live no TikTok com o perfil{' '}
            <strong className="font-mono text-slate-200">@{normalizedSynced}</strong> e toque em{' '}
            <strong className="text-emerald-400">SINCRONIZAR TIKTOK</strong> para liberar o início.
          </p>
        )}
      </form>

      {validationError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
          <p>{validationError}</p>
        </div>
      )}

      {!validationError && lastError && (status !== 'connected' || lastError.code === 'SIGN_RATE_LIMIT') && (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-amber-500/35 bg-amber-950/30 px-4 py-3.5 text-xs sm:text-sm text-amber-100"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="w-4 h-4 mt-0.5 shrink-0 text-amber-400"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-white">{lastError.title}</p>
              <p className="mt-0.5 text-xs sm:text-sm text-amber-200/85 leading-relaxed">
                {lastError.detail}
              </p>
            </div>
          </div>
        </div>
      )}

      {checkResult && (
        <div
          role="status"
          data-testid="sync-verification-result"
          className={`mt-4 rounded-xl border px-4 py-3.5 text-xs sm:text-sm ${
            checkResult.isLive && isVerifiedForSynced
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
              : 'border-rose-500/30 bg-[#161D31] text-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {checkResult.isLive && isVerifiedForSynced ? (
                <CheckCircle2
                  className="w-4 h-4 mt-0.5 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="w-4 h-4 mt-0.5 shrink-0 text-amber-400"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="font-semibold text-white">
                  {checkResult.isLive && isVerifiedForSynced
                    ? `Validação confirmada: @${checkResult.username} está ao vivo agora`
                    : checkResult.error?.title ??
                      `@${checkResult.username} não está com transmissão ao vivo ativa`}
                </p>
                <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">
                  {checkResult.isLive && isVerifiedForSynced
                    ? `${
                        checkResult.roomMetadata?.title
                          ? `Sala: "${checkResult.roomMetadata.title}" · `
                          : ''
                      }${
                        checkResult.roomMetadata?.viewerCount !== null &&
                        checkResult.roomMetadata?.viewerCount !== undefined
                          ? `${checkResult.roomMetadata.viewerCount.toLocaleString('pt-BR')} espectadores · `
                          : ''
                      }Clique em INICIAR LIVE para abrir o painel interativo.`
                    : checkResult.error?.detail ??
                      'Abra sua live no TikTok primeiro e clique novamente em SINCRONIZAR TIKTOK. O botão INICIAR LIVE permanece bloqueado até a confirmação real.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissCheckResult}
              aria-label="Fechar resultado da sincronização"
              className="w-11 h-11 sm:w-8 sm:h-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-white cursor-pointer shrink-0 -mr-1.5 -mt-1.5 sm:mr-0 sm:mt-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </SpotlightCard>
  );
}
