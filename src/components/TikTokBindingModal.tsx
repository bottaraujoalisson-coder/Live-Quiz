import { useEffect, useState } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, Loader2, ShieldAlert, X } from 'lucide-react';
import type { CheckStatusResult } from '../types/tiktok';
import {
  TIKTOK_BINDING_LOCK_DAYS,
  TIKTOK_BINDING_LOCK_MS,
  formatBindingUnlockDatePtBr,
} from '../utils/authHelpers';
import { isSafeImageUrl } from '../utils/tiktokHelpers';

interface TikTokBindingModalProps {
  checkResult: CheckStatusResult;
  currentBoundUsername: string | null;
  autoConnectAfterBind: boolean;
  submitting: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function TikTokBindingModal({
  checkResult,
  currentBoundUsername,
  autoConnectAfterBind,
  submitting,
  error,
  onConfirm,
  onCancel,
}: TikTokBindingModalProps) {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel, submitting]);

  const owner = checkResult.roomMetadata?.owner ?? null;
  const avatarUrl = isSafeImageUrl(owner?.avatarUrl ?? null);
  const displayName = owner?.nickname || `@${checkResult.username}`;
  const unlockDateStr = formatBindingUnlockDatePtBr(Date.now() + TIKTOK_BINDING_LOCK_MS);
  const initialLetter = (owner?.nickname || checkResult.username || 'T').charAt(0).toUpperCase();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tiktok-binding-modal-title"
      data-testid="tiktok-binding-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden quiz-modal-in">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-4 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="tiktok-binding-modal-title"
                className="text-base font-bold text-slate-950 leading-snug"
              >
                Confirmar vinculação da conta TikTok
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Sincronização positiva encontrada. Revise antes de prosseguir.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Cancelar vinculação"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4">
          {/* Verified Profile Card */}
          <div className="flex items-center gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt={`Foto do perfil @${checkResult.username}`}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-slate-900 text-white font-bold text-sm flex items-center justify-center shrink-0">
                {initialLetter}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-950 truncate">{displayName}</p>
              <p className="text-xs font-mono text-slate-600 truncate">@{checkResult.username}</p>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold shrink-0 border ${
                checkResult.isLive
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-sky-50 border-sky-200 text-sky-700'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  checkResult.isLive ? 'bg-emerald-500' : 'bg-sky-500'
                }`}
              />
              {checkResult.isLive ? 'Ao vivo' : 'Verificada'}
            </span>
          </div>

          {/* 30-Day Lock Notice */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 space-y-2">
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className="w-4 h-4 mt-0.5 text-amber-700 shrink-0"
                aria-hidden="true"
              />
              <div className="text-xs text-amber-950 leading-relaxed space-y-1.5">
                <p className="font-semibold">
                  Esta conta será salva como identificador oficial do seu cadastro.
                </p>
                <p>
                  {currentBoundUsername
                    ? `Ao confirmar, sua conta vinculada será atualizada de @${currentBoundUsername} para @${checkResult.username} e ficará bloqueada para nova alteração por ${TIKTOK_BINDING_LOCK_DAYS} dias.`
                    : `Após confirmar a vinculação com @${checkResult.username}, somente será possível alterar para outra conta do TikTok após ${TIKTOK_BINDING_LOCK_DAYS} dias.`}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 pl-6 text-[11px] font-semibold text-amber-900">
              <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Próxima alteração permitida somente a partir de {unlockDateStr}</span>
            </div>
          </div>

          {/* Explicit User Confirmation Checkbox */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 transition-colors cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="tiktok-binding-confirm-checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 w-4 h-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              Desejo prosseguir com a vinculação de{' '}
              <strong className="font-mono text-slate-900">@{checkResult.username}</strong> e estou
              ciente de que somente após <strong>{TIKTOK_BINDING_LOCK_DAYS} dias</strong> será
              possível alterar a conta vinculada.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-600" aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2.5 px-5 py-4 bg-slate-50 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            data-testid="tiktok-binding-confirm-button"
            onClick={onConfirm}
            disabled={!acknowledged || submitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-rose-600 text-xs sm:text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            {autoConnectAfterBind ? 'Confirmar e conectar' : 'Confirmar vinculação'}
          </button>
        </div>
      </div>
    </div>
  );
}
