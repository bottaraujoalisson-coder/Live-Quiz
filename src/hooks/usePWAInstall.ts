import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  }, [deferredPrompt]);

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  };
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

/**
 * When viewing the clean 9:16 screen (?view=ranking-916), dynamically points the active
 * Web App Manifest to /api/manifest/standalone.webmanifest so installing / creating a
 * shortcut from the browser opens the clean 9:16 screen directly in standalone app mode.
 */
export function useDynamicStandaloneManifest(
  active: boolean,
  params: { theme: string; pos: string; title: string },
) {
  useEffect(() => {
    const existing = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    const originalHref = existing?.getAttribute('href') || '/manifest.webmanifest';

    if (!active) {
      return;
    }

    const qs = new URLSearchParams();
    qs.set('theme', params.theme);
    qs.set('pos', params.pos);
    if (params.title.trim() && params.title.trim() !== 'Ranking ao Vivo') {
      qs.set('title', params.title.trim());
    }
    const standaloneHref = `/api/manifest/standalone.webmanifest?${qs.toString()}`;

    let linkEl = existing;
    let created = false;
    if (!linkEl) {
      linkEl = document.createElement('link');
      linkEl.rel = 'manifest';
      document.head.appendChild(linkEl);
      created = true;
    }
    linkEl.setAttribute('href', standaloneHref);

    return () => {
      if (created && linkEl?.parentNode) {
        linkEl.parentNode.removeChild(linkEl);
      } else if (linkEl) {
        linkEl.setAttribute('href', originalHref);
      }
    };
  }, [active, params.theme, params.pos, params.title]);
}
