import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Calendar, CalendarDays, Loader2, Trash2, Trophy, X } from 'lucide-react';
import type { BattleTikTokRankingResetScope } from '../../game/battleTikTok/weeklyRecords';

export interface BattleTikTokResetRankingModalProps {
  open: boolean;
  submitting: boolean;
  errorMessage: string | null;
  accountId?: string | null;
  boundHandle?: string | null;
  onClose: () => void;
  onConfirm: (scope: BattleTikTokRankingResetScope) => void | Promise<void>;
}

interface ScopeOption {
  value: BattleTikTokRankingResetScope;
  label: string;
  badge: string;
  description: string;
  confirmHeadline: string;
  icon: typeof Calendar;
}

const SCOPE_OPTIONS: ScopeOption[] = [
  {
    value: 'daily',
    label: 'Ranking Diário',
    badge: 'Hoje',
    description:
      'Zera vitórias de hoje (Lenda e Destaque), rodadas do dia, placares atuais e recordes diários. O Ranking Semanal permanece intacto.',
    confirmHeadline: 'Tem certeza que deseja zerar o Ranking Diário?',
    icon: Calendar,
  },
  {
    value: 'weekly',
    label: 'Ranking Semanal',
    badge: 'Zera domingo 00:00',
    description:
      'Zera o Ranking Semanal (Campeão Moedas, Campeão Curtidas, Top Presente, Top Combo e os Top 10 semanais acumulados de moedas e curtidas). O placar de hoje permanece intacto.',
    confirmHeadline: 'Tem certeza que deseja zerar o Ranking Semanal?',
    icon: Trophy,
  },
  {
    value: 'both',
    label: 'Diário e Semanal',
    badge: 'Reset Completo',
    description:
      'Zera completamente o Ranking Diário, as rodadas de hoje, placares ao vivo e todo o Ranking Semanal (incluindo os Top 10 acumulados).',
    confirmHeadline: 'Tem certeza que deseja zerar o Ranking Diário e o Ranking Semanal?',
    icon: CalendarDays,
  },
];

export function BattleTikTokResetRankingModal({
  open,
  submitting,
  errorMessage,
  accountId,
  boundHandle,
  onClose,
  onConfirm,
}: BattleTikTokResetRankingModalProps) {
  const [selectedScope, setSelectedScope] = useState<BattleTikTokRankingResetScope>('daily');

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const activeOption =
    SCOPE_OPTIONS.find((option) => option.value === selectedScope) ?? SCOPE_OPTIONS[0];

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="btt-reset-modal-title"
      aria-describedby="btt-reset-modal-desc"
      data-testid="btt-reset-ranking-modal"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/82 backdrop-blur-sm"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div className="relative w-full max-w-lg max-h-[90dvh] flex flex-col rounded-2xl border border-rose-500/35 bg-[#161D31] text-white shadow-[0_24px_80px_rgba(0,0,0,0.88)] overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/10 bg-gradient-to-r from-rose-950/55 via-[#161D31] to-[#161D31] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/35 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5 text-rose-400" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="btt-reset-modal-title"
                className="font-display text-base sm:text-lg font-black tracking-tight text-white"
              >
                Zerar Ranking Manualmente
              </h2>
              <p id="btt-reset-modal-desc" className="text-xs text-slate-400 mt-0.5 truncate">
                {accountId
                  ? `Conta: ${accountId}${boundHandle ? ` (@${boundHandle})` : ''}`
                  : boundHandle
                    ? `Perfil ativo: @${boundHandle}`
                    : 'Escolha qual ranking deseja zerar e confirme abaixo.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Fechar janela de reset de ranking"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg border border-white/10 bg-white/[0.04] hover:bg-white/[0.1] disabled:opacity-40 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition-colors shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 space-y-4 overflow-y-auto">
          <div
            role="radiogroup"
            aria-label="Escolha o ranking para zerar"
            className="space-y-2.5"
          >
            {SCOPE_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isSelected = selectedScope === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  disabled={submitting}
                  data-testid={`btt-reset-scope-${option.value}`}
                  onClick={() => setSelectedScope(option.value)}
                  className={`w-full text-left rounded-xl border p-3.5 transition-colors duration-100 cursor-pointer disabled:opacity-50 ${
                    isSelected
                      ? 'border-rose-400/75 bg-rose-500/12 shadow-[0_0_0_1px_rgba(251,113,133,0.28)]'
                      : 'border-white/10 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                        isSelected
                          ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                          : 'bg-white/[0.04] border-white/10 text-slate-400'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-white">{option.label}</span>
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                            isSelected
                              ? 'border-rose-400/45 bg-rose-500/20 text-rose-200'
                              : 'border-white/10 bg-white/[0.04] text-slate-400'
                          }`}
                        >
                          {option.badge}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300/90 leading-relaxed mt-1">
                        {option.description}
                      </p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Explicit Confirmation Warning */}
          <div
            data-testid="btt-reset-confirmation-message"
            className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3.5 flex items-start gap-3"
          >
            <AlertTriangle
              className="w-5 h-5 text-amber-300 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="space-y-1 min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-amber-100">
                {activeOption.confirmHeadline}
              </p>
              <p className="text-xs text-amber-200/85 leading-relaxed">
                Esta ação é manual e não pode ser desfeita. Os registros selecionados serão
                removidos imediatamente do placar e da sua conta.
              </p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              data-testid="btt-reset-error"
              className="rounded-xl border border-rose-400/50 bg-rose-500/15 px-3.5 py-2.5 text-xs font-semibold text-rose-200"
            >
              {errorMessage}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-[#090C15]/85 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 shrink-0">
          <button
            type="button"
            disabled={submitting}
            data-testid="btt-reset-cancel-btn"
            onClick={onClose}
            className="inline-flex items-center justify-center w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-50 text-xs font-bold text-slate-200 cursor-pointer transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={submitting}
            data-testid="btt-reset-confirm-btn"
            onClick={() => void onConfirm(selectedScope)}
            className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] px-4 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:brightness-110 disabled:opacity-60 text-xs font-extrabold text-white cursor-pointer transition-all shadow-[0_0_18px_rgba(225,29,72,0.35)]"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Zerando...
              </>
            ) : (
              <>
                <Trash2 className="w-4 h-4" aria-hidden="true" />
                Confirmar Reset
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
