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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tiktok-handle-change-title"
      data-testid="tiktok-handle-change-modal"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-rose-500/35 bg-[#0B1222] shadow-[0_24px_80px_rgba(0,0,0,0.85)] overflow-hidden">
        <div
          aria-hidden="true"
          className="h-1 w-full bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500"
        />

        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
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
                  Esta ação reinicia os dados salvos vinculados ao perfil atual.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onCancel}
              disabled={loading}
              aria-label="Fechar aviso de troca de @"
              className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Handle transition summary */}
          <div className="rounded-xl border border-white/10 bg-[#070C18] px-3.5 py-3 flex items-center justify-center gap-2.5 flex-wrap">
            <span className="font-mono text-xs sm:text-sm font-bold text-slate-300 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
              @{currentUsername}
            </span>
            <ArrowRight className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
            <span className="font-mono text-xs sm:text-sm font-bold text-amber-300 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-400/30">
              @{nextUsername}
            </span>
          </div>

          {/* Irreversible progress loss warning */}
          <div
            role="alert"
            className="rounded-xl border border-rose-500/35 bg-rose-950/35 p-3.5 text-xs sm:text-sm text-rose-100 leading-relaxed space-y-2"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 mt-0.5 text-rose-400 shrink-0" aria-hidden="true" />
              <p>
                <strong className="text-white font-bold">Atenção:</strong> ao trocar o{' '}
                <span className="font-mono text-rose-200">@</span> vinculado, você{' '}
                <strong className="text-rose-200">
                  perderá todo o progresso e informações salvas dos jogos
                </strong>
                , incluindo o <strong className="text-white">Top da Semana do Battle TikTok</strong>{' '}
                (vencedores de moedas, vencedores de curtidas, top presente e top combo).
              </p>
            </div>
            <p className="text-[11px] sm:text-xs text-rose-200/80 pl-6">
              Os dados apagados não poderão ser recuperados depois da confirmação.
            </p>
          </div>

          {/* Explicit confirmation checkbox */}
          <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 cursor-pointer select-none hover:bg-white/[0.05] transition-colors">
            <input
              type="checkbox"
              data-testid="tiktok-handle-change-confirm-checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              disabled={loading}
              className="mt-0.5 h-4 w-4 rounded border-white/25 bg-[#070C18] text-rose-500 focus:ring-rose-500 cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-200 leading-snug">
              Estou ciente de que vou perder todo o progresso e informações salvas dos jogos ao
              trocar para <strong className="font-mono text-white">@{nextUsername}</strong>.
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <Button
              type="button"
              variant="outline"
              size="md"
              data-testid="tiktok-handle-change-cancel-btn"
              onClick={onCancel}
              disabled={loading}
              className="w-full min-h-[42px]"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="md"
              data-testid="tiktok-handle-change-confirm-btn"
              onClick={onConfirm}
              disabled={!acknowledged || loading}
              className="w-full min-h-[42px] font-bold"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  <span>Trocando @...</span>
                </>
              ) : (
                <span>Confirmar troca e zerar</span>
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
