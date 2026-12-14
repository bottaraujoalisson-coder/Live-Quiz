import { Suspense, useCallback, useEffect, useState } from 'react';
import { PlatformGlobalChrome } from './components/GlobalChrome';
import { NotFoundView } from './components/NotFoundView';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ServiceLandingView } from './components/ServiceLandingView';
import { useAccountAuth } from './hooks/useAccountAuth';
import {
  isKnownPublicSeoPath,
  normalizePublicRoutePath,
  resolveDirectAuthRoute,
  type PublicSeoRoutePath,
} from './seo/publicRoutes';
import { setRuntimeDefaultGameGifts } from './utils/globalGiftConfig';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { parseLiveCaptureRoute } from './utils/liveCaptureHelpers';
import { setRuntimeCreditPackages } from './utils/paymentsHelpers';
import { captureReferralCodeFromUrl } from './utils/referralTracking';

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

type PublicScreen = 'landing' | 'login' | 'register' | 'not-found';

function resolveInitialScreen(pathname: string, search: string): PublicScreen {
  const directAuth = resolveDirectAuthRoute(pathname);
  if (directAuth) return directAuth;

  const params = new URLSearchParams(search);
  if (
    params.has('tiktok_oauth_error') ||
    params.get('tab') === 'credits' ||
    params.get('view') === 'tower-3d' ||
    params.get('view') === 'tower-fullscreen'
  ) {
    return 'login';
  }

  return isKnownPublicSeoPath(pathname) ? 'landing' : 'not-found';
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
    recentSignupBonusGranted,
    dismissSignupBonusBanner,
    completeExternalSession,
    replaceAccount,
    clearSession,
  } = useAccountAuth();

  const [publicPath, setPublicPath] = useState<PublicSeoRoutePath>(() =>
    normalizePublicRoutePath(window.location.pathname),
  );
  const [currentPathname, setCurrentPathname] = useState<string>(
    () => window.location.pathname || '/',
  );

  const [capturedReferralCode, setCapturedReferralCode] = useState<string>(() =>
    captureReferralCodeFromUrl(window.location.search),
  );

  const [publicScreen, setPublicScreen] = useState<PublicScreen>(() =>
    resolveInitialScreen(window.location.pathname, window.location.search),
  );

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
      const nextPathname = window.location.pathname || '/';
      setCurrentPathname(nextPathname);
      setPublicPath(normalizePublicRoutePath(nextPathname));
      const nextRef = captureReferralCodeFromUrl(window.location.search);
      if (nextRef) setCapturedReferralCode(nextRef);
      setPublicScreen(resolveInitialScreen(nextPathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigatePublicPath = useCallback((nextPath: PublicSeoRoutePath) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setCurrentPathname(nextPath);
    setPublicPath(nextPath);
    setPublicScreen('landing');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const openAuthScreen = useCallback((mode: 'login' | 'register') => {
    const targetPath = mode === 'register' ? '/cadastro' : '/login';
    if (window.location.pathname !== targetPath) {
      const search = window.location.search || '';
      window.history.pushState({}, '', `${targetPath}${search}`);
      setCurrentPathname(targetPath);
    }
    setPublicScreen(mode);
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
        {publicScreen === 'not-found' ? (
          <NotFoundView
            requestedPath={currentPathname}
            onNavigate={navigatePublicPath}
            onOpenLogin={() => openAuthScreen('login')}
          />
        ) : publicScreen === 'landing' ? (
          publicPath === '/' ? (
            <ServiceLandingView
              onOpenLogin={() => openAuthScreen('login')}
              onOpenRegister={() => openAuthScreen('register')}
              onNavigatePublicPath={navigatePublicPath}
            />
          ) : publicPath === '/planos' ? (
            <Suspense fallback={<ViewLoadingFallback />}>
              <PublicPlansPageView
                onNavigate={navigatePublicPath}
                onOpenLogin={() => openAuthScreen('login')}
                onOpenRegister={() => openAuthScreen('register')}
              />
            </Suspense>
          ) : (
            <Suspense fallback={<ViewLoadingFallback />}>
              <PublicGuidePageView
                routePath={publicPath}
                onNavigate={navigatePublicPath}
                onOpenLogin={() => openAuthScreen('login')}
                onOpenRegister={() => openAuthScreen('register')}
              />
            </Suspense>
          )
        ) : (
          <Suspense fallback={<ViewLoadingFallback />}>
            <AuthView
              initialMode={publicScreen === 'register' ? 'register' : 'login'}
              initialReferralCode={capturedReferralCode}
              loading={authLoading}
              onCompleteExternalAuth={completeExternalSession}
              onBackToServices={() => navigatePublicPath('/')}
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
        recentSignupBonusGranted={recentSignupBonusGranted}
        onDismissSignupBonusBanner={dismissSignupBonusBanner}
        replaceAccount={replaceAccount}
        clearSession={clearSession}
        onSignedOut={() => navigatePublicPath('/')}
      />
    </Suspense>
  );
}
