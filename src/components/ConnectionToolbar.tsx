import { FormEvent } from 'react';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Clock,
  FlipHorizontal2,
  Loader2,
  Play,
  Plug,
  Radio,
  RefreshCw,
  SwitchCamera,
  Timer,
  WifiOff,
  X,
} from 'lucide-react';
import type { LiveCameraController } from '../hooks/useLiveCamera';
import {
  CAMERA_SPLIT_LABELS,
  type CameraSplitPreset,
} from '../utils/cameraHelpers';
import type { LiveHoursWallet, TikTokAccountBinding } from '../types/account';
import type {
  CheckStatusResult,
  ConnectorDiagnosticError,
  LiveConnectionStatus,
} from '../types/tiktok';
import type { TikTokSyncState, VerifiedTikTokSync } from '../hooks/useTikTokLive';
import { formatSecondsHMS } from '../utils/hoursHelpers';
import { formatTimePtBr, sanitizeUsername } from '../utils/tiktokHelpers';
import { Button, Input } from './ui/primitives';
import { SpotlightCard, SubtleTopBeam } from './ui/effects';

interface ConnectionToolbarProps {
  usernameInput: string;
  onUsernameChange: (val: string) => void;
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
  isAdmin?: boolean;
  camera?: LiveCameraController;
}

const STATUS_META: Record<
  LiveConnectionStatus,
  { label: string; textClass: string; showLiveDot: boolean; dotClass?: string }
> = {
  idle: {
    label: 'Aguardando sincronização',
    textClass: 'text-slate-400',
    showLiveDot: false,
  },
  connecting: {
    label: 'Iniciando conexão ao vivo...',
    textClass: 'text-amber-300',
    showLiveDot: true,
    dotClass: 'bg-amber-400 animate-pulse',
  },
  reconnecting: {
    label: 'Reconectando automaticamente...',
    textClass: 'text-amber-300',
    showLiveDot: true,
    dotClass: 'bg-amber-400 animate-pulse',
  },
  connected: {
    label: 'Transmissão ativa ao vivo',
    textClass: 'text-emerald-400',
    showLiveDot: true,
    dotClass: 'bg-emerald-400',
  },
  disconnected: {
    label: 'Desconectado',
    textClass: 'text-rose-400',
    showLiveDot: true,
    dotClass: 'bg-rose-500',
  },
  error: {
    label: 'Falha na conexão',
    textClass: 'text-rose-400',
    showLiveDot: true,
    dotClass: 'bg-rose-500',
  },
};

export function ConnectionToolbar({
  usernameInput,
  onUsernameChange,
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
  isAdmin = false,
  camera,
}: ConnectionToolbarProps) {
  const isBusy = status === 'connecting' || status === 'reconnecting';
  const isConnected = status === 'connected';
  const statusInfo = STATUS_META[status];
  void tiktokBinding;

  const hasInfiniteHours = Boolean(isAdmin);
  const availableSeconds = Math.max(0, timeWallet?.availableSeconds ?? 0);
  const usedSeconds = Math.max(0, timeWallet?.totalUsedSeconds ?? 0);
  const activeSession = timeWallet?.activeSession ?? null;
  const sessionStartTs = activeSession?.startedAt ?? (isConnected ? connectedAt : null);

  const sanitizedInput = sanitizeUsername(usernameInput);
  const normalizedTyped = sanitizedInput.ok ? sanitizedInput.username.toLowerCase() : '';

  const isVerifiedForCurrentInput = Boolean(
    verifiedSync &&
      normalizedTyped &&
      verifiedSync.username.toLowerCase() === normalizedTyped &&
      verifiedSync.expiresAt > Date.now(),
  );

  const canStartLive =
    (hasInfiniteHours || (availableSeconds > 0 && isVerifiedForCurrentInput)) &&
    browserOnline &&
    !isBusy;

  const isLowTime = !hasInfiniteHours && availableSeconds > 0 && availableSeconds <= 600;
  const isZeroTime = !hasInfiniteHours && availableSeconds <= 0;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isConnected || isBusy) {
      onDisconnect();
    } else if (canStartLive) {
      onConnect();
    }
  };

  return (
    <SpotlightCard
      as="section"
      aria-label="Controle de conexão e horas da live"
      className="p-4 sm:p-6 border-white/10 bg-[#0F172A]/95"
    >
      <SubtleTopBeam />

      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-black tracking-tight text-white text-balance">
            Conexão e Controle da Live TikTok
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-400">
            <span className={`inline-flex items-center gap-1.5 font-semibold ${statusInfo.textClass}`}>
              {statusInfo.showLiveDot && (
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${statusInfo.dotClass}`}
                />
              )}
              {statusInfo.label}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-200 font-semibold">@{activeUsername}</span>
            {sessionStartTs && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-slate-400">
                  Início às {formatTimePtBr(sessionStartTs)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Hours Wallet Live Telemetry Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 shrink-0">
          <div
            data-testid="toolbar-available-hours"
            className={`rounded-xl border px-3.5 py-2.5 ${
              isZeroTime
                ? 'border-rose-500/40 bg-rose-950/30'
                : isLowTime
                  ? 'border-amber-500/40 bg-amber-950/25'
                  : 'border-emerald-500/30 bg-emerald-950/20'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Timer className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>Saldo de Horas</span>
            </div>
            <p
              className={`mt-0.5 font-mono text-base sm:text-lg font-extrabold tabular-nums ${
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

          <div className="rounded-xl border border-white/10 bg-[#0B1120] px-3.5 py-2.5">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Tempo Usado</span>
            </div>
            <p className="mt-0.5 font-mono text-base sm:text-lg font-bold text-white tabular-nums">
              {formatSecondsHMS(usedSeconds)}
            </p>
          </div>

          <div className="col-span-2 sm:col-span-1 rounded-xl border border-white/10 bg-[#0B1120] px-3.5 py-2.5 flex items-center justify-between sm:block">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Sessão Atual
            </p>
            <p className="mt-0.5 font-mono text-sm sm:text-base font-bold text-slate-200 tabular-nums">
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
          className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
            <span>
              Seu saldo de horas disponíveis está zerado. Não é possível iniciar novas transmissões
              até adicionar créditos ou receber nova liberação.
            </span>
          </div>
          {onNavigateCredits && (
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={onNavigateCredits}
              className="shrink-0"
            >
              Gerenciar Horas e Créditos
            </Button>
          )}
        </div>
      )}

      {/* Reconnection / Connection Loss Banner with billing pause info */}
      {(status === 'reconnecting' || !browserOnline || activeSession?.status === 'paused_reconnect') && (
        <div
          role="status"
          data-testid="reconnect-status-banner"
          className="mt-4 flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs sm:text-sm text-amber-200"
        >
          {!browserOnline ? (
            <WifiOff className="w-4 h-4 mt-0.5 shrink-0 text-amber-300" aria-hidden="true" />
          ) : (
            <RefreshCw className="w-4 h-4 mt-0.5 shrink-0 text-amber-300 animate-spin" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-bold text-amber-200">
              {!browserOnline
                ? 'Conexão de internet interrompida — aguardando retorno da rede'
                : 'Oscilação detectada — tentando reconexão automática com intervalos progressivos'}
            </p>
            <p className="mt-0.5 text-xs text-amber-200/85">
              O estado da sua sessão foi preservado e o desconto de horas está temporariamente
              pausado até a transmissão restabelecer.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-5">
        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="tiktok-username"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              Usuário do TikTok para Transmissão (@usuario)
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 font-mono text-sm"
              >
                @
              </span>
              <Input
                id="tiktok-username"
                name="username"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={usernameInput}
                onChange={(e) => onUsernameChange(e.target.value)}
                disabled={isBusy || isConnected}
                placeholder="seu_usuario_tiktok"
                aria-invalid={Boolean(validationError)}
                className="h-11 pl-8 pr-4 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:flex md:items-center gap-2.5 w-full md:w-auto shrink-0">
            <Button
              type="button"
              variant="outline"
              size="lg"
              data-testid="sync-tiktok-btn"
              onClick={onSyncTikTok}
              disabled={checkingStatus || isBusy || isConnected || !browserOnline}
              className="w-full md:w-auto px-4 text-xs sm:text-sm font-bold whitespace-nowrap"
            >
              {checkingStatus || syncState === 'validating' ? (
                <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-300" aria-hidden="true" />
              ) : (
                <Radio className="w-4 h-4 shrink-0 text-emerald-400" aria-hidden="true" />
              )}
              {checkingStatus ? 'SINCRONIZANDO...' : 'SINCRONIZAR TIKTOK'}
            </Button>

            {isConnected || isBusy ? (
              <Button
                type="submit"
                variant="destructive"
                size="lg"
                data-testid="stop-live-btn"
                className="w-full md:w-auto px-5 text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Plug className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                {isBusy ? 'CANCELAR CONEXÃO' : 'ENCERRAR LIVE'}
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                size="lg"
                data-testid="start-live-btn"
                disabled={!canStartLive}
                title={
                  hasInfiniteHours
                    ? 'Acesso Total Admin: iniciar transmissão com horas ilimitadas'
                    : !isVerifiedForCurrentInput
                      ? 'Clique primeiro em SINCRONIZAR TIKTOK para confirmar que o perfil está ao vivo.'
                      : isZeroTime
                        ? 'Saldo de horas insuficiente.'
                        : 'Iniciar transmissão e consumo de horas'
                }
                className="w-full md:w-auto px-5 text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                INICIAR LIVE
              </Button>
            )}

            {camera && (
              <Button
                type="button"
                variant={camera.enabled ? 'emerald' : 'outline'}
                size="lg"
                data-testid="toolbar-camera-toggle-btn"
                aria-pressed={camera.enabled}
                onClick={() => void camera.toggleCamera()}
                title={
                  camera.enabled
                    ? 'Desativar câmera e voltar jogo para tela cheia'
                    : 'Ativar câmera na parte superior e jogo na parte inferior'
                }
                className="w-full sm:col-span-2 md:col-span-1 md:w-auto px-4 text-xs sm:text-sm font-bold whitespace-nowrap"
              >
                {camera.enabled ? (
                  <>
                    <CameraOff className="w-4 h-4 shrink-0" aria-hidden="true" />
                    Câmera Ativa
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4 shrink-0 text-sky-400" aria-hidden="true" />
                    Usar Câmera
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        {camera?.enabled && (
          <div
            data-testid="toolbar-camera-controls"
            className="mt-3 rounded-xl border border-sky-500/30 bg-sky-950/20 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs"
          >
            <div className="flex items-center gap-2 text-sky-100 min-w-0">
              <Camera className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              <span className="font-semibold truncate">
                Modo Câmera na Live: <strong className="text-white">Live em cima</strong> ·{' '}
                <strong className="text-emerald-300">Jogo em baixo</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div
                role="group"
                aria-label="Proporção câmera e jogo"
                className="inline-flex items-center rounded-lg bg-[#070B14] p-0.5 border border-white/10"
              >
                {(['compact', 'standard', 'balanced'] as CameraSplitPreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    data-testid={`camera-split-${preset}`}
                    onClick={() => camera.setSplitPreset(preset)}
                    aria-pressed={camera.splitPreset === preset}
                    className={`px-2.5 py-1.5 sm:py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      camera.splitPreset === preset
                        ? 'bg-sky-600 text-white shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                    title={CAMERA_SPLIT_LABELS[preset]}
                  >
                    {preset === 'compact'
                      ? 'Jogo +'
                      : preset === 'standard'
                        ? 'Padrão'
                        : '50 / 50'}
                  </button>
                ))}
              </div>

              <button
                type="button"
                data-testid="toolbar-camera-switch-btn"
                onClick={() => void camera.switchCamera()}
                className="inline-flex items-center gap-1 min-h-[36px] sm:min-h-[30px] px-2.5 py-1 rounded-lg bg-[#070B14] border border-white/15 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer whitespace-nowrap"
              >
                <SwitchCamera className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                Trocar
              </button>

              <button
                type="button"
                data-testid="toolbar-camera-mirror-btn"
                onClick={camera.toggleMirror}
                aria-pressed={camera.mirrored}
                className={`inline-flex items-center gap-1 min-h-[36px] sm:min-h-[30px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  camera.mirrored
                    ? 'bg-emerald-600/25 border-emerald-400/50 text-emerald-200'
                    : 'bg-[#070B14] border-white/15 text-slate-300 hover:text-white'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" aria-hidden="true" />
                Espelhar
              </button>
            </div>
          </div>
        )}

        {!isConnected && !isBusy && hasInfiniteHours && !isVerifiedForCurrentInput && (
          <p className="mt-2.5 text-[11px] sm:text-xs text-emerald-300/90">
            Modo Administrador ativo: <strong className="text-emerald-300">créditos e horas ilimitadas</strong> com acesso total liberado para sincronizar ou iniciar a live diretamente.
          </p>
        )}

        {!isConnected && !isBusy && !hasInfiniteHours && !isVerifiedForCurrentInput && !isZeroTime && (
          <p className="mt-2.5 text-[11px] sm:text-xs text-slate-400">
            Para liberar o botão <strong className="text-slate-200">INICIAR LIVE</strong>, informe
            seu @usuario e clique em{' '}
            <strong className="text-emerald-400">SINCRONIZAR TIKTOK</strong> com a transmissão já
            aberta no TikTok.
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

      {!validationError && lastError && status !== 'connected' && (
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
            checkResult.isLive && isVerifiedForCurrentInput
              ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
              : 'border-rose-500/30 bg-[#0B1120] text-slate-200'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {checkResult.isLive && isVerifiedForCurrentInput ? (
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
                  {checkResult.isLive && isVerifiedForCurrentInput
                    ? `Validação confirmada: @${checkResult.username} está ao vivo agora`
                    : checkResult.error?.title ??
                      `@${checkResult.username} não está com transmissão ao vivo ativa`}
                </p>
                <p className="mt-0.5 text-xs text-slate-300 leading-relaxed">
                  {checkResult.isLive && isVerifiedForCurrentInput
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
