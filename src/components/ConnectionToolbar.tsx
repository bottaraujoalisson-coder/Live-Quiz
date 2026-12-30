import { FormEvent, useState } from 'react';
import {
  AlertCircle,
  AtSign,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Headphones,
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
import {
  evaluateConnectionButtonPermissions,
  evaluateTikTokBindingPermissions,
} from '../utils/tiktokBindingRules';
import { formatTimePtBr } from '../utils/tiktokHelpers';
import { WHATSAPP_SUPPORT_URL } from './GlobalChrome';
import { Button } from './ui/primitives';

interface ConnectionToolbarProps {
  boundTikTokUsername: string | null;
  handleInput: string;
  onHandleInputChange: (value: string) => void;
  onRequestBindHandle: (rawHandle: string) => void;
  bindingSubmitting?: boolean;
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
  onConnect: (overrideHandle?: string) => void;
  onDisconnect: () => void;
  onSyncTikTok: (overrideHandle?: string) => void;
  onDismissCheckResult: () => void;
  onNavigateCredits?: () => void;
  onOpenLiveConfig?: () => void;
  onOpenTutorial?: () => void;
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
  boundTikTokUsername,
  handleInput,
  onHandleInputChange,
  onRequestBindHandle,
  bindingSubmitting = false,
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
  onOpenTutorial,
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

  const bindingPermissions = evaluateTikTokBindingPermissions({
    boundHandle: boundTikTokUsername,
    isAdmin,
  });

  const preliminaryButtonPerms = evaluateConnectionButtonPermissions({
    isAdmin,
    boundHandle: boundTikTokUsername,
    draftInput: handleInput,
    isVerifiedForTarget: false,
    availableSeconds,
    browserOnline,
    checkingStatus,
    isConnecting,
    isConnected,
  });

  const targetHandle = preliminaryButtonPerms.targetHandle;

  const isVerifiedForTarget = Boolean(
    verifiedSync &&
      targetHandle &&
      verifiedSync.username.toLowerCase() === targetHandle.toLowerCase() &&
      verifiedSync.expiresAt > Date.now(),
  );

  const buttonPerms = evaluateConnectionButtonPermissions({
    isAdmin,
    boundHandle: boundTikTokUsername,
    draftInput: handleInput,
    isVerifiedForTarget,
    availableSeconds,
    browserOnline,
    checkingStatus,
    isConnecting,
    isConnected,
  });

  const isLowTime = !hasInfiniteHours && availableSeconds > 0 && availableSeconds <= 600;
  const isZeroTime = !hasInfiniteHours && availableSeconds <= 0;

  const headerHandleLabel = targetHandle
    ? `@${targetHandle}`
    : activeUsername
      ? `@${activeUsername}`
      : 'Sem @ vinculado';

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isConnected || (isBusy && !isVerifiedForTarget && !isAdmin)) {
      onDisconnect();
      return;
    }
    if (!isAdmin && !bindingPermissions.hasBoundHandle) {
      if (buttonPerms.canBindDraft && !bindingSubmitting) {
        onRequestBindHandle(handleInput);
      }
      return;
    }
    if (buttonPerms.canStartLive) {
      onConnect(isAdmin ? targetHandle ?? handleInput : undefined);
    } else if (buttonPerms.canSyncLive) {
      onSyncTikTok(isAdmin ? targetHandle ?? handleInput : undefined);
    } else if (isBusy) {
      onDisconnect();
    }
  };

  const disabledHintText = (() => {
    if (isConnected || isBusy || isZeroTime) return null;
    if (!browserOnline) return 'Sem internet no momento. Aguarde a rede voltar para conectar.';
    if (isAdmin && !targetHandle) return 'Digite um @ do TikTok acima para liberar a transmissão.';
    return null;
  })();

  return (
    <section
      aria-label="Controle de conexão e horas da live"
      className="rounded-2xl border border-white/10 bg-[#121726] p-3.5 sm:p-5 shadow-lg shadow-black/25"
    >
      {/* Top Row: Compact on Mobile, Full Telemetry Strip on Desktop */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-lg font-black tracking-tight text-white truncate">
                Conexão e Controle da Live TikTok
              </h2>
              {onOpenTutorial && (
                <button
                  type="button"
                  onClick={onOpenTutorial}
                  data-testid="connection-toolbar-tutorial-btn"
                  className="hidden sm:inline-flex items-center gap-1 min-h-[36px] lg:min-h-[28px] px-2.5 rounded-lg border border-[#00D8FF]/30 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/20 text-[11px] font-bold text-[#7CEBFF] transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>Como conectar?</span>
                </button>
              )}
            </div>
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
                {headerHandleLabel}
              </span>
              {sessionStartTs && (
                <span className="hidden sm:inline tabular-nums text-slate-400">
                  · Início às {formatTimePtBr(sessionStartTs)}
                </span>
              )}
            </div>
          </div>

          {/* Mobile Controls: Help + Minimize/Expand Toggle */}
          <div className="md:hidden flex items-center gap-1.5 shrink-0">
            {onOpenTutorial && (
              <button
                type="button"
                onClick={onOpenTutorial}
                aria-label="Como conectar sua live"
                className="sm:hidden inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 text-[#7CEBFF] cursor-pointer active:scale-[0.96] touch-manipulation"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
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
              className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-xl border border-white/10 bg-[#090C15] text-xs font-semibold text-slate-200 hover:text-white shrink-0 cursor-pointer active:scale-[0.98] touch-manipulation"
            >
              <span>{mobileMinimized ? 'Expandir' : 'Minimizar'}</span>
              {mobileMinimized ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Compact Quick Action Bar when Minimized on Mobile */}
        {mobileMinimized && (
          <div className="md:hidden flex items-center gap-2 pt-1">
            {isConnected || (isBusy && !isVerifiedForTarget && !isAdmin) ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={onDisconnect}
                className="flex-1 min-h-[44px] text-xs font-bold"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Plug className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{isBusy ? 'Cancelar' : 'Encerrar Live'}</span>
              </Button>
            ) : buttonPerms.canStartLive ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => onConnect(isAdmin ? targetHandle ?? handleInput : undefined)}
                className="flex-1 min-h-[44px] text-xs font-bold"
              >
                <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Iniciar Live</span>
              </Button>
            ) : buttonPerms.canSyncLive ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onSyncTikTok(isAdmin ? targetHandle ?? handleInput : undefined)}
                className="flex-1 min-h-[44px] text-xs font-bold"
              >
                {checkingStatus || syncState === 'validating' ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-300" aria-hidden="true" />
                ) : (
                  <Radio className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
                )}
                <span>{checkingStatus ? 'Sincronizando...' : 'Sincronizar Live'}</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMobileMinimized(false)}
                className="flex-1 min-h-[44px] text-xs font-bold"
              >
                <span>Configurar conexão</span>
              </Button>
            )}

            <div className="rounded-xl border border-white/10 bg-[#090C15] px-3 min-h-[44px] flex flex-col justify-center shrink-0">
              <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">
                Saldo
              </span>
              <span
                className={`mt-0.5 font-mono text-xs font-extrabold tabular-nums leading-none ${
                  isZeroTime ? 'text-rose-300' : isLowTime ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {hasInfiniteHours ? '∞' : formatSecondsHMS(availableSeconds)}
              </span>
            </div>
          </div>
        )}

        {/* Hours Wallet Live Telemetry Strip */}
        <div
          className={`grid grid-cols-2 sm:grid-cols-3 gap-2 shrink-0 ${
            mobileMinimized ? 'hidden md:grid' : 'grid'
          }`}
        >
          <div
            data-testid="toolbar-available-hours"
            className={`rounded-xl border px-3 py-2 sm:px-3.5 sm:py-2.5 ${
              isZeroTime
                ? 'border-[#FF1E56]/40 bg-[#FF1E56]/10'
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
              className={`mt-0.5 font-mono text-sm sm:text-lg font-extrabold tabular-nums truncate ${
                isZeroTime
                  ? 'text-rose-300'
                  : isLowTime
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
            >
              {hasInfiniteHours ? '∞ Ilimitado' : formatSecondsHMS(availableSeconds)}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#090C15]/85 px-3 py-2 sm:px-3.5 sm:py-2.5">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Tempo Usado</span>
            </div>
            <p className="mt-0.5 font-mono text-sm sm:text-lg font-bold text-white tabular-nums truncate">
              {formatSecondsHMS(usedSeconds)}
            </p>
          </div>

          <div className="hidden sm:block rounded-xl border border-white/10 bg-[#090C15]/85 px-3.5 py-2.5">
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
              className="w-full sm:w-auto shrink-0 min-h-[44px]"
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
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
          {/* TikTok @ Input or Locked Bound Identity Card */}
          {bindingPermissions.canEditHandle ? (
            <div
              data-testid="toolbar-manual-handle-box"
              className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center gap-2"
            >
              <div className="relative flex-1 min-w-0">
                <label htmlFor="tiktok-handle-field" className="sr-only">
                  @ do TikTok
                </label>
                <AtSign
                  className="w-4 h-4 text-[#00D8FF] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="tiktok-handle-field"
                  type="text"
                  enterKeyHint="go"
                  data-testid="tiktok-handle-input"
                  value={handleInput}
                  onChange={(e) => onHandleInputChange(e.target.value)}
                  disabled={isConnected || isBusy || bindingSubmitting}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={
                    isAdmin
                      ? 'Digite qualquer @ (ADM)'
                      : 'Digite seu @ do TikTok'
                  }
                  className="w-full min-h-[44px] pl-10 pr-11 rounded-xl border border-white/15 bg-[#090C15] text-base sm:text-sm font-mono font-semibold text-white placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-[#00D8FF]/70 focus:ring-2 focus:ring-[#00D8FF]/25 disabled:opacity-60"
                />
                {handleInput && !isConnected && !isBusy && !bindingSubmitting && (
                  <button
                    type="button"
                    onClick={() => onHandleInputChange('')}
                    aria-label="Limpar @ do TikTok"
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              <Button
                type="button"
                variant={isAdmin ? 'outline' : 'primary'}
                size="lg"
                data-testid="bind-tiktok-handle-btn"
                disabled={bindingSubmitting || (!isAdmin && !buttonPerms.canBindDraft) || isConnected || isBusy}
                onClick={() => onRequestBindHandle(handleInput)}
                className="w-full sm:w-auto px-4 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap shrink-0"
              >
                {bindingSubmitting ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{isAdmin ? 'Salvar @' : 'Vincular @'}</span>
              </Button>
            </div>
          ) : (
            <div
              data-testid="toolbar-synced-tiktok-identity"
              className="flex-1 min-w-0 rounded-xl border border-emerald-500/25 bg-[#090C15] px-3.5 py-2.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                {accountAvatarUrl ? (
                  <img
                    src={accountAvatarUrl}
                    alt={accountDisplayName || 'Perfil TikTok'}
                    className="w-9 h-9 rounded-full object-cover ring-1 ring-[#00D8FF]/40 shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#121726] border border-white/10 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-4 h-4 text-[#00D8FF]" aria-hidden="true" />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span
                      data-testid="toolbar-readonly-handle"
                      className="font-mono text-sm sm:text-base font-extrabold text-white truncate"
                    >
                      @{bindingPermissions.boundHandle}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                      <Lock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      <span>@ Vinculado</span>
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug mt-0.5">
                    @ bloqueado para edição. Para alterar o arroba,{' '}
                    <a
                      href={WHATSAPP_SUPPORT_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="toolbar-support-change-handle-link"
                      className="inline-flex items-center gap-1 text-amber-300 font-semibold underline hover:text-amber-200"
                    >
                      <Headphones className="w-3 h-3 inline shrink-0" aria-hidden="true" />
                      <span>entre em contato com o suporte</span>
                    </a>
                    .
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Live Action Buttons */}
          <div className="grid grid-cols-2 md:flex md:items-center gap-2 w-full lg:w-auto shrink-0">
            <Button
              type="button"
              variant="outline"
              size="lg"
              data-testid="sync-tiktok-btn"
              onClick={() => onSyncTikTok(isAdmin ? targetHandle ?? handleInput : undefined)}
              disabled={!buttonPerms.canSyncLive}
              title={
                !isAdmin && !bindingPermissions.hasBoundHandle
                  ? 'Vincule primeiro o seu @ do TikTok para liberar a sincronização.'
                  : !targetHandle
                    ? 'Digite um @ válido do TikTok.'
                    : 'Verificar se a live do perfil está ativa agora'
              }
              className="w-full md:w-auto px-2.5 sm:px-4 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap"
            >
              {checkingStatus || syncState === 'validating' ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-300" aria-hidden="true" />
              ) : (
                <Radio className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
              )}
              <span className="sm:hidden truncate">{checkingStatus ? 'Sincronizando...' : 'Sincronizar'}</span>
              <span className="hidden sm:inline truncate">{checkingStatus ? 'SINCRONIZANDO...' : 'SINCRONIZAR LIVE'}</span>
            </Button>

            {isConnected || (isBusy && !isVerifiedForTarget && !isAdmin) ? (
              <Button
                type="submit"
                variant="destructive"
                size="lg"
                data-testid="stop-live-btn"
                className="w-full md:w-auto px-2.5 sm:px-5 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Plug className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span className="sm:hidden truncate">{isBusy ? 'Cancelar' : 'Encerrar'}</span>
                <span className="hidden sm:inline truncate">{isBusy ? 'CANCELAR CONEXÃO' : 'ENCERRAR LIVE'}</span>
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="lg"
                data-testid="start-live-btn"
                disabled={!buttonPerms.canStartLive}
                title={
                  !isAdmin && !bindingPermissions.hasBoundHandle
                    ? 'Vincule primeiro o seu @ do TikTok e sincronize a live.'
                    : isAdmin
                      ? targetHandle
                        ? 'Modo ADM: iniciar live imediatamente sem verificação'
                        : 'Digite um @ do TikTok para iniciar a live.'
                      : !isVerifiedForTarget
                        ? 'Toque primeiro em Sincronizar para confirmar que sua live está ativa.'
                        : isZeroTime
                          ? 'Saldo de horas insuficiente.'
                          : 'Iniciar transmissão e consumo de horas'
                }
                className="w-full md:w-auto px-2.5 sm:px-5 min-h-[44px] text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="sm:hidden truncate">Iniciar Live</span>
                <span className="hidden sm:inline truncate">INICIAR LIVE</span>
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

        {/* Touch-friendly micro-hint for disabled states */}
        {disabledHintText && (
          <p className="mt-2 text-xs text-amber-300/90 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{disabledHintText}</span>
          </p>
        )}

        {/* Step-by-step status hints */}
        {!isAdmin && !bindingPermissions.hasBoundHandle && (
          <div
            role="status"
            data-testid="toolbar-unbound-guide"
            className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-950/25 px-3.5 py-2.5 text-xs text-amber-100"
          >
            <Lock className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-bold text-amber-200">
                Passo 1: Vincule seu @ do TikTok para liberar os botões da live
              </p>
              <p className="text-amber-100/85 leading-relaxed">
                Digite seu @ exatamente como aparece no TikTok e toque em{' '}
                <strong className="text-white">Vincular @</strong>. Uma caixa de confirmação será
                exibida para revisão — após vincular, o @ não poderá ser alterado diretamente
                (apenas entrando em contato com o{' '}
                <a
                  href={WHATSAPP_SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold text-amber-200 hover:text-white"
                >
                  suporte
                </a>
                ).
              </p>
            </div>
          </div>
        )}

        {isAdmin && !isConnected && !isBusy && (
          <p
            data-testid="toolbar-admin-freedom-note"
            className="mt-2.5 text-[11px] sm:text-xs text-emerald-300/90"
          >
            <strong className="text-emerald-300">Modo Administrador:</strong> troca livre de @ sem
            limite, sem confirmação e sem necessidade de verificação prévia para iniciar a live.
          </p>
        )}

        {!isAdmin &&
          bindingPermissions.hasBoundHandle &&
          !isConnected &&
          !isBusy &&
          !isVerifiedForTarget &&
          !isZeroTime && (
            <p
              data-testid="toolbar-sync-step-note"
              className="mt-2.5 text-[11px] sm:text-xs text-slate-300"
            >
              <strong className="text-emerald-400">Passo 2:</strong> abra sua live no TikTok com{' '}
              <strong className="font-mono text-white">@{bindingPermissions.boundHandle}</strong> e
              toque em <strong className="text-emerald-400">Sincronizar</strong> para liberar
              o botão <strong className="text-white">Iniciar Live</strong>.
            </p>
          )}
      </form>

      {validationError && (
        <div
          role="alert"
          data-testid="toolbar-validation-error"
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
            checkResult.isLive && isVerifiedForTarget
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
              : 'border-rose-500/30 bg-[#161D31] text-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {checkResult.isLive && isVerifiedForTarget ? (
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
                  {checkResult.isLive && isVerifiedForTarget
                    ? `Validação confirmada: @${checkResult.username} está ao vivo agora`
                    : checkResult.error?.title ??
                      `@${checkResult.username} não está com transmissão ao vivo ativa`}
                </p>
                <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">
                  {checkResult.isLive && isVerifiedForTarget
                    ? `${
                        checkResult.roomMetadata?.title
                          ? `Sala: "${checkResult.roomMetadata.title}" · `
                          : ''
                      }${
                        checkResult.roomMetadata?.viewerCount !== null &&
                        checkResult.roomMetadata?.viewerCount !== undefined
                          ? `${checkResult.roomMetadata.viewerCount.toLocaleString('pt-BR')} espectadores · `
                          : ''
                      }Botão INICIAR LIVE liberado! Clique em INICIAR LIVE para abrir o painel interativo.`
                    : checkResult.error?.detail ??
                      'Abra sua live no TikTok primeiro e clique novamente em SINCRONIZAR LIVE. O botão INICIAR LIVE permanece bloqueado até a confirmação real.'}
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
    </section>
  );
}
