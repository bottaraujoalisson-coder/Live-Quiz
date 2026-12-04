import { Suspense, useState } from 'react';
import { Download } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { lazyWithRetry } from '../utils/lazyWithRetry';

const PWAInstallGuideModal = lazyWithRetry(() =>
  import('./PWAInstallGuideModal').then((m) => ({
    default: m.PWAInstallGuideModal,
  })),
);

interface PWAInstallButtonProps {
  variant?: 'solid' | 'outline' | 'dark-floating';
  label?: string;
  className?: string;
}

export function PWAInstallButton({
  variant = 'outline',
  label = 'Instalar App',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isEmbedded, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const baseStyles =
    variant === 'solid'
      ? 'bg-rose-600 text-white hover:bg-rose-500 border border-rose-500 shadow-lg shadow-rose-950/30'
      : variant === 'dark-floating'
        ? 'bg-white/10 border border-white/15 text-white hover:bg-white/15'
        : 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-50';

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${baseStyles} ${className}`}
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        {label}
      </button>

      {showGuide && (
        <Suspense fallback={null}>
          <PWAInstallGuideModal
            isIOS={isIOS}
            isAndroid={isAndroid}
            isEmbedded={isEmbedded}
            onClose={() => setShowGuide(false)}
          />
        </Suspense>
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
      className="fixed bottom-14 sm:bottom-12 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      Modo offline — exibindo dados em cache até a conexão voltar.
    </div>
  );
}
