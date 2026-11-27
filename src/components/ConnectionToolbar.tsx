import { FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Plug,
  PlugZap,
  Search,
  Unlock,
  X,
} from 'lucide-react';
import type { TikTokAccountBinding } from '../types/account';
import type {
  CheckStatusResult,
  ConnectorDiagnosticError,
  LiveConnectionStatus,
} from '../types/tiktok';
import {
  formatBindingUnlockDatePtBr,
  getTikTokBindingStatus,
} from '../utils/authHelpers';
import { formatTimePtBr } from '../utils/tiktokHelpers';

interface ConnectionToolbarProps {
  usernameInput: string;
  onUsernameChange: (val: string) => void;
  tiktokBinding: TikTokAccountBinding | null;
  status: LiveConnectionStatus;
  activeUsername: string;
  connectedAt: number | null;
  checkingStatus: boolean;
  checkResult: CheckStatusResult | null;
  validationError: string | null;
  lastError: ConnectorDiagnosticError | null;
  onConnect: () => void;
  onDisconnect: () => void;
  onCheckStatus: () => void;
  onDismissCheckResult: () => void;
}

const STATUS_META: Record<
  LiveConnectionStatus,
  { label: string; textClass: string; showLiveDot: boolean; dotClass?: string }
> = {
  idle: {
    label: 'Aguardando conexão',
    textClass: 'text-slate-500',
    showLiveDot: false,
  },
  connecting: {
    label: 'Conectando à live',
    textClass: 'text-amber-700',
    showLiveDot: true,
    dotClass: 'bg-amber-500',
  },
  reconnecting: {
    label: 'Tentando reconectar...',
    textClass: 'text-amber-700',
    showLiveDot: true,
    dotClass: 'bg-amber-500',
  },
  connected: {
    label: 'Conectado ao vivo',
    textClass: 'text-emerald-700',
    showLiveDot: true,
    dotClass: 'bg-emerald-600',
  },
  disconnected: {
    label: 'Desconectado',
    textClass: 'text-rose-700',
    showLiveDot: true,
    dotClass: 'bg-rose-500',
  },
  error: {
    label: 'Falha na conexão',
    textClass: 'text-rose-700',
    showLiveDot: true,
    dotClass: 'bg-rose-500',
  },
};

export function ConnectionToolbar({
  usernameInput,
  onUsernameChange,
  tiktokBinding,
  status,
  activeUsername,
  connectedAt,
  checkingStatus,
  checkResult,
  validationError,
  lastError,
  onConnect,
  onDisconnect,
  onCheckStatus,
  onDismissCheckResult,
}: ConnectionToolbarProps) {
  const isBusy = status === 'connecting' || status === 'reconnecting';
  const isConnected = status === 'connected';
  const statusInfo = STATUS_META[status];
  const bindingStatus = getTikTokBindingStatus(tiktokBinding);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isConnected || isBusy) {
      onDisconnect();
    } else {
      onConnect();
    }
  };

  return (
    <section
      aria-label="Controle de conexão com a live"
      className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6"
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 text-balance">
            Conexão com a Live do TikTok
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm text-slate-500">
            <span className={`inline-flex items-center gap-1.5 font-medium ${statusInfo.textClass}`}>
              {statusInfo.showLiveDot && (
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${statusInfo.dotClass}`}
                />
              )}
              {statusInfo.label}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-slate-700">@{activeUsername}</span>
            {connectedAt && isConnected && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums text-slate-500">
                  Desde {formatTimePtBr(connectedAt)}
                </span>
              </>
            )}
          </div>
        </div>

        {/* TikTok Identifier Binding Status */}
        <div
          data-testid="tiktok-binding-status"
          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs ${
            bindingStatus.isBound && bindingStatus.isLocked
              ? 'bg-slate-50 border-slate-200 text-slate-700'
              : bindingStatus.isBound
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                : 'bg-amber-50/70 border-amber-200 text-amber-900'
          }`}
        >
          {bindingStatus.isBound && bindingStatus.isLocked ? (
            <>
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>
                Identificador vinculado:{' '}
                <strong className="font-mono text-slate-900">@{bindingStatus.username}</strong>
                {bindingStatus.unlockAt ? (
                  <>
                    {' '}
                    · Troca liberada em{' '}
                    <strong className="tabular-nums">
                      {formatBindingUnlockDatePtBr(bindingStatus.unlockAt)}
                    </strong>{' '}
                    ({bindingStatus.remainingDays}{' '}
                    {bindingStatus.remainingDays === 1 ? 'dia' : 'dias'})
                  </>
                ) : null}
              </span>
            </>
          ) : bindingStatus.isBound ? (
            <>
              <Unlock className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>
                Identificador:{' '}
                <strong className="font-mono">@{bindingStatus.username}</strong> · Período de 30
                dias concluído (troca liberada)
              </span>
            </>
          ) : (
            <>
              <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
              <span>
                Nenhuma conta vinculada · Sincronize um perfil válido para vincular (regra de 30
                dias)
              </span>
            </>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1 min-w-0">
            <label
              htmlFor="tiktok-username"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Usuário do TikTok{' '}
              {bindingStatus.isBound && bindingStatus.isLocked && (
                <span className="font-normal text-slate-500">
                  (vinculado por 30 dias)
                </span>
              )}
            </label>
            <div className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400 font-mono text-sm"
              >
                @
              </span>
              <input
                id="tiktok-username"
                name="username"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={usernameInput}
                onChange={(e) => onUsernameChange(e.target.value)}
                disabled={isBusy || (bindingStatus.isBound && bindingStatus.isLocked)}
                placeholder="aladdin_ofc"
                aria-invalid={Boolean(validationError)}
                className="w-full h-11 pl-8 pr-4 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500 focus:border-rose-500 disabled:bg-slate-50 disabled:text-slate-500 transition-colors"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onCheckStatus}
              disabled={checkingStatus || isBusy}
              className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              {checkingStatus ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-4 h-4" aria-hidden="true" />
              )}
              Verificar Status
            </button>

            {isConnected || isBusy ? (
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2"
              >
                {isBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Plug className="w-4 h-4" aria-hidden="true" />
                )}
                {isBusy ? 'Cancelar' : 'Desconectar'}
              </button>
            ) : (
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-rose-600 text-sm font-semibold text-white hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600 focus-visible:ring-offset-2"
              >
                <PlugZap className="w-4 h-4" aria-hidden="true" />
                Conectar à Live
              </button>
            )}
          </div>
        </div>
      </form>

      {validationError && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" aria-hidden="true" />
          <p>{validationError}</p>
        </div>
      )}

      {!validationError && lastError && status !== 'connected' && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50/80 px-4 py-3.5 text-sm text-slate-800"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="w-4 h-4 mt-0.5 shrink-0 text-amber-700"
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{lastError.title}</p>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
                {lastError.detail}
              </p>
            </div>
          </div>
        </div>
      )}

      {checkResult && (
        <div
          role="status"
          className={`mt-4 rounded-lg border px-4 py-3.5 text-sm ${
            checkResult.isLive
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-slate-200 bg-slate-50 text-slate-800'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {checkResult.isLive ? (
                <CheckCircle2
                  className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="w-4 h-4 mt-0.5 shrink-0 text-slate-500"
                  aria-hidden="true"
                />
              )}
              <div className="min-w-0">
                <p className="font-semibold">
                  {checkResult.isLive
                    ? `@${checkResult.username} está ao vivo agora`
                    : checkResult.error?.title ?? `@${checkResult.username} não está ao vivo`}
                </p>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-600">
                  {checkResult.isLive
                    ? `${
                        checkResult.roomMetadata?.title
                          ? `${checkResult.roomMetadata.title} · `
                          : ''
                      }Clique em "Conectar à Live" para iniciar o acompanhamento ao vivo.`
                    : checkResult.error?.detail ??
                      'Nenhuma transmissão ativa detectada para este perfil.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissCheckResult}
              aria-label="Fechar resultado da verificação"
              className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
