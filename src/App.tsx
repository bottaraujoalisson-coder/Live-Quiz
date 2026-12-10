import { Suspense, useCallback, useEffect, useState } from 'react';
import { PlatformGlobalChrome } from './components/GlobalChrome';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ServiceLandingView } from './components/ServiceLandingView';
import { useAccountAuth } from './hooks/useAccountAuth';
import type { PublicSeoRoutePath } from './seo/publicRoutes';
import { setRuntimeDefaultGameGifts } from './utils/globalGiftConfig';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { parseLiveCaptureRoute } from './utils/liveCaptureHelpers';
import { setRuntimeCreditPackages } from './utils/paymentsHelpers';

const AuthView = lazyWithRetry(() =>
  import('./components/AuthView').then((m) => ({ default: m.AuthView })),
);
const AuthenticatedStudio = lazyWithRetry(() =>
  import('./components/AuthenticatedStudio').then((m) => ({
    default: m.AuthenticatedStudio,
  })),
);
const PublicGuidePageView = lazyWithRetry(() =>
  import('./components/PublicGuidePageView').then((m) => ({
    default: m.PublicGuidePageView,
  })),
);
const PublicPlansPageView = lazyWithRetry(() =>
  import('./components/PublicPlansPageView').then((m) => ({
    default: m.PublicPlansPageView,
  })),
);
const TikTokLiveCaptureView = lazyWithRetry(() =>
  import('./components/TikTokLiveCaptureView').then((m) => ({
    default: m.TikTokLiveCaptureView,
  })),
);

function ViewLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-screen w-full flex flex-col items-center justify-center gap-3 bg-[#070B14] text-slate-300 p-8"
    >
      <div
        className="h-8 w-8 rounded-full border-2 border-rose-500 border-t-transparent animate-spin"
        aria-hidden="true"
      />
      <span className="text-xs font-medium tracking-wide">Carregando estúdio...</span>
    </div>
  );
}

type PublicScreen = 'landing' | 'login' | 'register';

function resolvePublicRoutePath(pathname: string): PublicSeoRoutePath {
  const clean = pathname.trim().replace(/\/+$/, '') || '/';
  if (clean === '/planos') return '/planos';
  if (clean === '/torre-espiral-3d') return '/torre-espiral-3d';
  if (clean === '/como-usar-na-live') return '/como-usar-na-live';
  return '/';
}

export default function App() {
  const liveCaptureRoute = parseLiveCaptureRoute(
    window.location.pathname,
    window.location.search,
  );

  const {
    token,
    account,
    isAuthenticated,
    authLoading,
    completeExternalSession,
    replaceAccount,
    clearSession,
  } = useAccountAuth();

  const [publicPath, setPublicPath] = useState<PublicSeoRoutePath>(() =>
    resolvePublicRoutePath(window.location.pathname),
  );

  const [publicScreen, setPublicScreen] = useState<PublicScreen>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('tiktok_oauth_error') ||
      params.get('tab') === 'credits' ||
      params.get('view') === 'tower-3d' ||
      params.get('view') === 'tower-fullscreen'
      ? 'login'
      : 'landing';
  });

  useEffect(() => {
    let active = true;
    void fetch('/api/config/platform', {
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; packageOverrides?: unknown; defaultGameGifts?: unknown } | null) => {
        if (!active || !data?.ok) return;
        setRuntimeCreditPackages(data.packageOverrides);
        setRuntimeDefaultGameGifts(data.defaultGameGifts);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPublicPath(resolvePublicRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigatePublicPath = useCallback((nextPath: PublicSeoRoutePath) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPublicPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Clear direct tower bypass params from URL if not authenticated
  useEffect(() => {
    if (isAuthenticated || liveCaptureRoute.isCaptureRoute) return;
    const params = new URLSearchParams(window.location.search);
    if (params.has('view')) {
      params.delete('view');
      const next = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`,
      );
    }
  }, [isAuthenticated, liveCaptureRoute.isCaptureRoute]);

  // 0. Public TikTok Live Capture (9:16 1080x1920 Browser Source for TikTok LIVE Studio — clean canvas, no menus/headers/footers)
  if (liveCaptureRoute.isCaptureRoute) {
    return (
      <Suspense fallback={<div className="fixed inset-0 bg-[#03050C]" />}>
        <TikTokLiveCaptureView parsedRoute={liveCaptureRoute} />
      </Suspense>
    );
  }

  // 1. Mandatory Authentication Gate: Visitors NEVER enter games or test modes without logging in
  if (!isAuthenticated || !account) {
    return (
      <>
        {publicScreen === 'landing' ? (
          publicPath === '/' ? (
            <ServiceLandingView
              onOpenLogin={() => setPublicScreen('login')}
              onOpenRegister={() => setPublicScreen('register')}
              onNavigatePublicPath={navigatePublicPath}
            />
          ) : publicPath === '/planos' ? (
            <Suspense fallback={<ViewLoadingFallback />}>
              <PublicPlansPageView
                onNavigate={navigatePublicPath}
                onOpenLogin={() => setPublicScreen('login')}
                onOpenRegister={() => setPublicScreen('register')}
              />
            </Suspense>
          ) : (
            <Suspense fallback={<ViewLoadingFallback />}>
              <PublicGuidePageView
                routePath={publicPath}
                onNavigate={navigatePublicPath}
                onOpenLogin={() => setPublicScreen('login')}
                onOpenRegister={() => setPublicScreen('register')}
              />
            </Suspense>
          )
        ) : (
          <Suspense fallback={<ViewLoadingFallback />}>
            <AuthView
              initialMode={publicScreen === 'register' ? 'register' : 'login'}
              loading={authLoading}
              onCompleteExternalAuth={completeExternalSession}
              onBackToServices={() => setPublicScreen('landing')}
            />
          </Suspense>
        )}
        <OfflineIndicator />
        <PlatformGlobalChrome />
      </>
    );
  }

  // 2. Authenticated Studio Dashboard (code-split so public landing stays ultra-fast)
  return (
    <Suspense fallback={<ViewLoadingFallback />}>
      <AuthenticatedStudio
        token={token}
        account={account}
        replaceAccount={replaceAccount}
        clearSession={clearSession}
        onSignedOut={() => setPublicScreen('landing')}
      />
    </Suspense>
  );
}
