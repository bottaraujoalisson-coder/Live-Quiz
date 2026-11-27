import { useState } from 'react';
import { Check, Copy, Download, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'solid' | 'outline' | 'dark-floating';
  label?: string;
  standaloneUrl?: string;
  className?: string;
}

export function PWAInstallButton({
  variant = 'outline',
  label = 'Instalar App',
  standaloneUrl,
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const resolvedStandaloneUrl =
    standaloneUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/?view=ranking-916&theme=dark&pos=top`
      : '/?view=ranking-916&theme=dark&pos=top');

  const handleCopyStandalone = async () => {
    try {
      await navigator.clipboard.writeText(resolvedStandaloneUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const baseStyles =
    variant === 'solid'
      ? 'bg-rose-600 text-white hover:bg-rose-700 border border-rose-600'
      : variant === 'dark-floating'
        ? 'bg-slate-900/90 border border-slate-700 text-slate-100 hover:bg-slate-800'
        : 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-50';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${baseStyles} ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        {label}
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                </div>
                <div>
                  <h3
                    id="pwa-install-guide-title"
                    className="text-base font-bold text-slate-900"
                  >
                    Instalar aplicativo ou atalho 9:16
                  </h3>
                  <p className="text-xs text-slate-500">
                    Abre em janela própria, sem barra de endereço do navegador.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar instruções de instalação"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700 list-decimal list-inside">
                <li>
                  Toque no botão <strong>Compartilhar</strong> na barra do Safari.
                </li>
                <li>
                  Role para baixo e escolha <strong>Adicionar à Tela de Início</strong>.
                </li>
                <li>
                  Confirme em <strong>Adicionar</strong> para abrir em tela cheia sozinha.
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-sm text-slate-700 list-decimal list-inside">
                <li>
                  No Chrome ou Edge, clique no ícone de <strong>Instalar</strong> na barra de
                  endereço (ou menu <strong>⋮ → Salvar e compartilhar → Instalar página como app</strong>).
                </li>
                <li>
                  Para criar um atalho que abre <strong>somente a tela 9:16 sozinha</strong>, abra o
                  link direto abaixo em uma aba e clique em <strong>Instalar / Criar atalho (Abrir como janela)</strong>.
                </li>
              </ol>
            )}

            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2.5">
              <button
                type="button"
                onClick={() => void handleCopyStandalone()}
                className="w-full inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg border border-slate-300 bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                {copiedUrl ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                    Link da Tela 9:16 copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    Copiar link da Tela 9:16 sozinha
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full h-10 rounded-lg bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      Modo offline — exibindo dados em cache até a conexão voltar.
    </div>
  );
}
