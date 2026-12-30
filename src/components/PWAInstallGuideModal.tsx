import { useEffect, useState } from 'react';
import { Check, Copy, Share, Smartphone, X } from 'lucide-react';
import { copyTextToClipboard } from '../utils/clipboard';
import '../styles/app-tailwind.css';

interface PWAInstallGuideModalProps {
  isIOS: boolean;
  isAndroid: boolean;
  isEmbedded: boolean;
  onClose: () => void;
}

export function PWAInstallGuideModal({
  isIOS,
  isAndroid,
  isEmbedded,
  onClose,
}: PWAInstallGuideModalProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const appUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : '';

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const handleCopyAppUrl = async () => {
    if (!appUrl) return;
    const ok = await copyTextToClipboard(appUrl);
    if (ok) {
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2400);
    } else {
      setCopyState('fallback');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4 ui-backdrop-fade"
    >
      <div className="w-full sm:max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-white/15 bg-[#121726] text-slate-100 shadow-2xl overflow-hidden overscroll-contain ui-sheet-up">
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 shrink-0" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 pt-3 sm:pt-5 pb-3 sm:pb-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#FF1E56]/15 border border-[#FF1E56]/30 text-[#FF5480] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="pwa-install-guide-title"
                className="font-display text-base sm:text-lg font-bold text-white leading-tight"
              >
                Instalar Level Up no celular
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-snug">
                App em tela cheia direto na tela inicial, sem ocupar memória da loja.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar instruções de instalação"
            className="min-w-[44px] min-h-[44px] lg:min-w-0 lg:min-h-0 lg:p-2 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0 -mr-1 -mt-1 sm:m-0 active:scale-[0.96] touch-manipulation"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 space-y-4">
        {isEmbedded && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
            Para o navegador exibir o botão de instalação nativa no celular, abra este link
            diretamente no <strong>Chrome</strong> (Android) ou <strong>Safari</strong> (iPhone).
          </div>
        )}

        {isIOS ? (
          <ol className="space-y-3 text-sm text-slate-200">
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                01.
              </span>
              <span>
                Abra esta página no <strong>Safari</strong> e toque no ícone{' '}
                <strong className="inline-flex items-center gap-1 text-white">
                  <Share className="w-3.5 h-3.5 inline" aria-hidden="true" />
                  Compartilhar
                </strong>{' '}
                na barra inferior.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                02.
              </span>
              <span>
                Role para baixo e toque em{' '}
                <strong className="text-white">Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                03.
              </span>
              <span>
                Toque em <strong className="text-white">Adicionar</strong> para instalar o app
                Level Up com ícone próprio.
              </span>
            </li>
          </ol>
        ) : isAndroid ? (
          <ol className="space-y-3 text-sm text-slate-200">
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                01.
              </span>
              <span>
                Abra este endereço no <strong className="text-white">Google Chrome</strong> do
                seu celular.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                02.
              </span>
              <span>
                Toque no menu <strong className="text-white">⋮</strong> no canto superior
                direito da tela.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                03.
              </span>
              <span>
                Escolha <strong className="text-white">Instalar aplicativo</strong> (ou{' '}
                <strong className="text-white">Adicionar à tela inicial</strong>) e confirme.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-sm text-slate-200">
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                01.
              </span>
              <span>
                No <strong className="text-white">Android (Chrome)</strong>: toque no menu{' '}
                <strong className="text-white">⋮ → Instalar aplicativo</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                02.
              </span>
              <span>
                No <strong className="text-white">iPhone (Safari)</strong>: toque em{' '}
                <strong className="text-white">Compartilhar → Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-[#00D8FF] mt-0.5 tabular-nums">
                03.
              </span>
              <span>
                No <strong className="text-white">Computador (Chrome/Edge)</strong>: clique no
                ícone de instalação na barra de endereço.
              </span>
            </li>
          </ol>
        )}

        {copyState === 'fallback' && appUrl && (
          <div className="rounded-xl border border-[#00D8FF]/30 bg-[#090C15] p-3 space-y-1.5">
            <p className="text-[11px] font-semibold text-[#7CEBFF]">
              Toque no endereço abaixo e pressione &ldquo;Copiar&rdquo; para abrir no Chrome ou Safari:
            </p>
            <input
              type="text"
              readOnly
              inputMode="none"
              value={appUrl}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              aria-label="Endereço do aplicativo Level Up"
              className="w-full min-h-[44px] rounded-lg border border-white/15 bg-[#121726] px-3 text-base sm:text-xs font-mono text-white select-all"
            />
          </div>
        )}
        </div>

        <div
          className="px-4 sm:px-6 pt-3 border-t border-white/10 flex flex-col gap-2.5 shrink-0 bg-[#090C15]/95"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={() => void handleCopyAppUrl()}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-white/15 bg-white/5 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-white/10 transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
          >
            {copyState === 'copied' ? (
              <>
                <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
                <span>Link do app copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Copiar link para abrir no celular</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-sm font-bold text-white shadow-md shadow-[#FF1E56]/25 transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}
