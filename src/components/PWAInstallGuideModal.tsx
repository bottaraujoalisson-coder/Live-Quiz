import { useEffect, useState } from 'react';
import { Check, Copy, Share, Smartphone, X } from 'lucide-react';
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
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleCopyAppUrl = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/`);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard failure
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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-4"
    >
      <div className="w-full sm:max-w-md max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-2xl border border-white/15 bg-[#121726] text-slate-100 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 p-4 sm:p-6 pb-3 sm:pb-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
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
            className="min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 sm:p-1.5 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0 -mr-1 -mt-1 sm:m-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
        {isEmbedded && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
            Para o navegador exibir o botão de instalação nativa no celular, abra este link
            diretamente no <strong>Chrome</strong> (Android) ou <strong>Safari</strong> (iPhone).
          </div>
        )}

        {isIOS ? (
          <ol className="space-y-3 text-sm text-slate-200">
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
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
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
                02.
              </span>
              <span>
                Role para baixo e toque em{' '}
                <strong className="text-white">Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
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
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
                01.
              </span>
              <span>
                Abra este endereço no <strong className="text-white">Google Chrome</strong> do
                seu celular.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
                02.
              </span>
              <span>
                Toque no menu <strong className="text-white">⋮</strong> no canto superior
                direito da tela.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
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
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
                01.
              </span>
              <span>
                No <strong className="text-white">Android (Chrome)</strong>: toque no menu{' '}
                <strong className="text-white">⋮ → Instalar aplicativo</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
                02.
              </span>
              <span>
                No <strong className="text-white">iPhone (Safari)</strong>: toque em{' '}
                <strong className="text-white">Compartilhar → Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="flex items-start gap-3">
              <span className="font-mono text-xs font-bold text-rose-400 mt-0.5 tabular-nums">
                03.
              </span>
              <span>
                No <strong className="text-white">Computador (Chrome/Edge)</strong>: clique no
                ícone de instalação na barra de endereço.
              </span>
            </li>
          </ol>
        )}
        </div>

        <div
          className="px-4 sm:px-6 pt-3 border-t border-white/10 flex flex-col gap-2.5 shrink-0 bg-[#0E1321]/70"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            onClick={() => void handleCopyAppUrl()}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-white/15 bg-white/5 text-xs sm:text-sm font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            {copiedUrl ? (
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
            className="w-full min-h-[44px] rounded-xl bg-rose-600 text-sm font-semibold text-white hover:bg-rose-500 transition-colors cursor-pointer"
          >
            Entendi
          </button>
        </div>
      </div>
    </div>
  );
}
