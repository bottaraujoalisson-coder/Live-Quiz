import { useEffect, useState } from 'react';
import { AlertCircle, AtSign, Headphones, Loader2, Lock, ShieldAlert, X } from 'lucide-react';
import { WHATSAPP_SUPPORT_URL } from './GlobalChrome';
import { Button } from './ui/primitives';
import { SubtleTopBeam } from './ui/effects';
import '../styles/quiz-animations.css';

interface TikTokBindingModalProps {
  username: string;
  submitting: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export function TikTokBindingModal({
  username,
  submitting,
  error,
  onConfirm,
  onCancel,
}: TikTokBindingModalProps) {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    setAcknowledged(false);
  }, [username]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel, submitting]);

  const cleanHandle = username.trim().replace(/^@+/, '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tiktok-binding-modal-title"
      data-testid="tiktok-binding-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/80 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onCancel();
        }
      }}
    >
      <div className="relative w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#121726] border border-white/15 shadow-2xl overflow-hidden quiz-modal-in">
        <SubtleTopBeam />

        {/* Header */}
        <div className="shrink-0 flex items-start justify-between gap-3 px-4 sm:px-5 pt-5 pb-4 border-b border-white/10">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 flex items-center justify-center shrink-0">
              <AtSign className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="tiktok-binding-modal-title"
                className="font-display text-base font-bold text-white leading-snug"
              >
                Confirmar vinculação do @ do TikTok
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Revise com atenção se o @ digitado está exatamente correto.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            aria-label="Cancelar vinculação"
            className="min-w-[44px] min-h-[44px] -mr-2 -mt-1.5 flex items-center justify-center rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* Review Card with Exact Typed @ */}
          <div className="rounded-xl bg-[#090C15] border border-[#00D8FF]/30 p-4 text-center space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              @ do TikTok que será vinculado à sua conta
            </p>
            <p
              data-testid="tiktok-binding-modal-handle"
              className="font-mono text-xl sm:text-2xl font-black text-white break-all"
            >
              @{cleanHandle}
            </p>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
              <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Vinculação permanente · confira letra por letra</span>
            </div>
          </div>

          {/* Permanent Lock & Support Notice */}
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/35 p-3.5 space-y-2">
            <div className="flex items-start gap-2.5">
              <ShieldAlert
                className="w-4 h-4 mt-0.5 text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <div className="text-xs text-amber-100 leading-relaxed space-y-1.5 min-w-0">
                <p className="font-bold text-amber-200">
                  Atenção: uma vez vinculado, o @ não poderá ser alterado por você.
                </p>
                <p>
                  Verifique se não há erros de digitação, pontos ou underlines faltando em{' '}
                  <strong className="font-mono text-white break-all">@{cleanHandle}</strong>. Após confirmar,
                  caso precise trocar o arroba no futuro, será necessário{' '}
                  <strong className="text-amber-200">entrar em contato com o suporte</strong>.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 pl-6 text-[11px] font-semibold text-amber-300">
              <Headphones className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Alterações futuras somente mediante solicitação ao{' '}
                <a
                  href={WHATSAPP_SUPPORT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline hover:text-white"
                >
                  suporte oficial
                </a>
                .
              </span>
            </div>
          </div>

          {/* Explicit User Review Confirmation Checkbox */}
          <label className="flex items-start gap-2.5 p-3 rounded-xl border border-white/10 bg-[#090C15]/75 hover:bg-white/[0.03] transition-colors cursor-pointer select-none">
            <input
              type="checkbox"
              data-testid="tiktok-binding-confirm-checkbox"
              checked={acknowledged}
              onChange={(e) => setAcknowledged(e.target.checked)}
              disabled={submitting}
              className="mt-0.5 w-4 h-4 rounded border-white/25 bg-[#090C15] text-rose-600 focus:ring-rose-500 cursor-pointer shrink-0"
            />
            <span className="text-xs text-slate-300 leading-relaxed">
              Revisei e confirmo que{' '}
              <strong className="font-mono text-white break-all">@{cleanHandle}</strong> está correto. Estou
              ciente de que, após vincular, não poderei alterar o @ e só será possível trocá-lo{' '}
              <strong className="text-white">entrando em contato com o suporte</strong>.
            </span>
          </label>

          {error && (
            <div
              role="alert"
              data-testid="tiktok-binding-modal-error"
              className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-950/35 px-3.5 py-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-rose-400" aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-4 sm:px-5 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:py-4 bg-[#090C15]/90 border-t border-white/10">
          <Button
            type="button"
            variant="outline"
            size="md"
            data-testid="tiktok-binding-cancel-button"
            onClick={onCancel}
            disabled={submitting}
            className="w-full sm:w-auto"
          >
            Voltar e corrigir
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            data-testid="tiktok-binding-confirm-button"
            onClick={onConfirm}
            disabled={!acknowledged || submitting}
            className="w-full sm:w-auto"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            Confirmar e vincular @
          </Button>
        </div>
      </div>
    </div>
  );
}
