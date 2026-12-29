import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { isKnownPublicSeoPath } from './seo/publicRoutes.ts';
import './index.css';

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const isPublicSeo = isKnownPublicSeoPath(window.location.pathname);
  const canonicalUrl = isPublicSeo
    ? `${window.location.origin}${window.location.pathname.replace(/\/+$/, '') || '/'}`
    : `${window.location.origin}/`;
  const canonicalLink = document.querySelector('link[rel="canonical"]');
  if (canonicalLink) {
    canonicalLink.setAttribute('href', canonicalUrl);
  }
  const ogUrlMeta = document.querySelector('meta[property="og:url"]');
  if (ogUrlMeta) {
    ogUrlMeta.setAttribute('content', canonicalUrl);
  }

  const registerPwaLater = () => {
    if (!import.meta.env.PROD) return;
    void import('virtual:pwa-register')
      .then(({ registerSW }) => {
        registerSW({
          immediate: true,
          onRegisteredSW(_swUrl, registration) {
            if (registration) {
              window.setInterval(() => {
                void registration.update();
              }, 60 * 60 * 1000);
            }
          },
        });
      })
      .catch(() => {
        // Ignore transient service worker registration failure
      });
  };

  const schedulePwaRegistration = () => {
    // If an older Service Worker is already controlling the page (e.g., before OAuth denylist fix),
    // update it immediately instead of waiting 4s so /auth/tiktok/callback is never intercepted.
    if (import.meta.env.PROD && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
      registerPwaLater();
      return;
    }
    const idleWindow = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    window.setTimeout(() => {
      if (typeof idleWindow.requestIdleCallback === 'function') {
        idleWindow.requestIdleCallback(registerPwaLater, { timeout: 2500 });
      } else {
        registerPwaLater();
      }
    }, 4000);
  };

  if (document.readyState === 'complete') {
    schedulePwaRegistration();
  } else {
    window.addEventListener('load', schedulePwaRegistration, { once: true });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
