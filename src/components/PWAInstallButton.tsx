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
      ? 'bg-[#FF1E56] text-white hover:bg-[#E01447] border border-[#FF1E56] shadow-lg shadow-[#FF1E56]/25'
      : variant === 'dark-floating'
        ? 'bg-[#121726] border border-white/15 text-slate-100 hover:bg-[#1A2136] hover:border-[#00D8FF]/40'
        : 'bg-[#121726] border border-white/15 text-slate-100 hover:bg-[#1A2136] hover:border-[#00D8FF]/40';

  return (
    <>
      <button
        type="button"
        data-testid="pwa-install-button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-2 rounded-xl min-h-[44px] px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF1E56] ${baseStyles} ${className}`}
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
      className="fixed inset-x-3 sm:inset-x-auto sm:left-4 sm:max-w-md bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] sm:bottom-14 z-50 flex items-center gap-2 rounded-xl bg-amber-600/95 backdrop-blur-md px-3.5 py-2.5 text-xs font-semibold text-white shadow-xl border border-amber-400/40"
    >
      Modo offline — exibindo dados em cache até a conexão voltar.
    </div>
  );
}
