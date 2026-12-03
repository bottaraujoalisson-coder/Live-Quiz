import { Suspense, lazy, useEffect, useState } from 'react';
import { PlatformGlobalChrome } from './components/GlobalChrome';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ServiceLandingView } from './components/ServiceLandingView';
import { useAccountAuth } from './hooks/useAccountAuth';

const AuthView = lazy(() =>
  import('./components/AuthView').then((m) => ({ default: m.AuthView })),
);
const AuthenticatedStudio = lazy(() =>
  import('./components/AuthenticatedStudio').then((m) => ({
    default: m.AuthenticatedStudio,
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

export default function App() {
  const {
    token,
    account,
    isAuthenticated,
    authLoading,
    register,
    login,
    recoverPassword,
    completeExternalSession,
    logout,
    replaceAccount,
    updateSettings,
    updateProfile,
    deleteAccount,
  } = useAccountAuth();

  const [publicScreen, setPublicScreen] = useState<PublicScreen>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.has('tiktok_oauth_error') ||
      params.get('tab') === 'credits' ||
      params.get('view') === 'tower-3d' ||
      params.get('view') === 'tower-fullscreen'
      ? 'login'
      : 'landing';
  });

  // Clear direct tower bypass params from URL if not authenticated
  useEffect(() => {
    if (isAuthenticated) return;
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
  }, [isAuthenticated]);

  // 1. Mandatory Authentication Gate: Visitors NEVER enter games or test modes without logging in
  if (!isAuthenticated || !account) {
    return (
      <>
        {publicScreen === 'landing' ? (
          <ServiceLandingView
            onOpenLogin={() => setPublicScreen('login')}
            onOpenRegister={() => setPublicScreen('register')}
          />
        ) : (
          <Suspense fallback={<ViewLoadingFallback />}>
            <AuthView
              initialMode={publicScreen === 'register' ? 'register' : 'login'}
              loading={authLoading}
              onLogin={login}
              onRegister={register}
              onRecoverPassword={recoverPassword}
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
        logout={logout}
        replaceAccount={replaceAccount}
        updateSettings={updateSettings}
        updateProfile={updateProfile}
        deleteAccount={deleteAccount}
        onSignedOut={() => setPublicScreen('landing')}
      />
    </Suspense>
  );
}
