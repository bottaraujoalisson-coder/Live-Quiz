import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Loader2, ShieldAlert, X } from 'lucide-react';
import { Button } from './ui/primitives';

export interface TikTokHandleChangeModalProps {
  open: boolean;
  currentUsername: string;
  nextUsername: string;
  loading?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function TikTokHandleChangeModal({
  open,
  currentUsername,
  nextUsername,
  loading = false,
  error = null,
  onCancel,
  onConfirm,
}: TikTokHandleChangeModalProps) {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (!open) {
      setAcknowledged(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tiktok-handle-change-title"
      data-testid="tiktok-handle-change-modal"
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm ui-backdrop-fade"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) {
          onCancel();
        }
      }}
    >
      <div className="relative w-full max-w-lg max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-rose-500/35 bg-[#121726] shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden overscroll-contain ui-sheet-up">
        <div
          aria-hidden="true"
          className="h-1 w-full shrink-0 bg-gradient-to-r from-amber-500 via-[#FF1E56] to-amber-500"
        />
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 shrink-0" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        <div className="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-6 pt-3 sm:pt-5 pb-3 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl border border-rose-500/40 bg-rose-500/15 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-rose-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="tiktok-handle-change-title"
                className="font-display text-base sm:text-lg font-black tracking-tight text-white"
              >
                Trocar @ vinculado da conta?
              </h2>
              <p className="text-xs text-slate-400">
                O perfil TikTok será atualizado e seus rankings continuam vinculados à sua conta.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            aria-label="Fechar aviso de troca de @"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1.5 flex items-center justify-center rounded-xl text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer disabled:opacity-50 shrink-0 active:scale-[0.96] touch-manipulation"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
          {/* Handle transition summary */}
          <div className="rounded-xl border border-white/10 bg-[#090C15] px-3.5 py-3 flex items-center justify-center gap-2.5 flex-wrap">
            <span className="font-mono text-xs sm:text-sm font-bold text-slate-300 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 break-all max-w-full">
              @{currentUsername}
            </span>
            <ArrowRight className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="font-mono text-xs sm:text-sm font-bold text-amber-300 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-400/30 break-all max-w-full">
              @{nextUsername}
            </span>
          </div>

          {/* Account-ID-bound ranking preservation notice */}
          <div
            role="status"
            className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-3.5 text-xs sm:text-sm text-emerald-100 leading-relaxed space-y-2"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 mt-0.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <p>
                <strong className="text-white font-bold">Seus rankings ficam protegidos:</strong>{' '}
                todos os rankings salvos (diário, semanal e ao vivo) são vinculados ao{' '}
                <strong className="text-emerald-200">ID da sua conta</strong> e permanecem intactos
                ao trocar o <span className="font-mono text-emerald-200">@</span> do TikTok.
              </p>
            </div>
            <p className="text-[11px] sm:text-xs text-emerald-200/80 pl-6 break-words">
              O perfil anterior será liberado e sua conta passará a transmitir em @{nextUsername}.
            </p>
          </div>

          {/* Explicit confirmation checkbox */}
          <label className="flex items-start gap-3 rounded-xl border border-white/12 bg-[#090C15]/75 px-3.5 py-3 cursor-pointer select-none hover:bg-white/[0.04] transition-colors">
            <input
              type="checkbox"
              data-testid="tiktok-handle-change-confirm-checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              disabled={loading}
              className="mt-0.5 h-5 w-5 rounded border-white/25 bg-[#090C15] accent-emerald-500 focus:ring-emerald-500 cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-200 leading-snug">
              Confirmo a troca do perfil TikTok vinculado para{' '}
              <strong className="font-mono text-white break-all">@{nextUsername}</strong>, mantendo meus
              rankings vinculados ao ID da minha conta.
            </span>
          </label>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}
        </div>

        <div
          className="shrink-0 px-4 sm:px-6 pt-3 border-t border-white/10 bg-[#090C15]/95 space-y-2"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {!acknowledged && !loading && (
            <p className="text-[11px] text-center text-slate-400">
              Marque a caixa de confirmação acima para liberar a troca.
            </p>
          )}
          <div className="flex flex-col-reverse sm:grid sm:grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="md"
              data-testid="tiktok-handle-change-cancel-btn"
              onClick={onCancel}
              disabled={loading}
              className="w-full"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              data-testid="tiktok-handle-change-confirm-btn"
              onClick={onConfirm}
              disabled={!acknowledged || loading}
              className="w-full font-bold"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>Trocando @...</span>
                </>
              ) : (
                <span>Confirmar troca de @</span>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
