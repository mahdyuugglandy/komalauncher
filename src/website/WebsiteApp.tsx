import React, { useCallback, useEffect, useState } from 'react';
import { authApi, fetchNews, fetchReleases } from './api';
import { isAppwriteConfigured } from './appwrite';
import { getCurrentAppwriteUser, signOutAppwrite } from './appwriteService';
import {
  clearGitHubSession,
  ghFetchNews,
  ghFetchReleases,
  loadSavedGitHubSession,
  type GitHubSession,
} from './githubCms';
import { clearStoreAuthCache } from './storeApi';
import { WebsiteLayout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { StorePage } from './pages/StorePage';
import { DownloadPage } from './pages/DownloadPage';
import { NewsDetailPage, NewsPage } from './pages/NewsPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { AdminPage } from './pages/AdminPage';
import type { LauncherRelease, NewsArticle, WebUser, WebsiteRoute } from './types';

function parseHashRoute(): WebsiteRoute {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw || raw === '/') return { page: 'home' };
  if (raw === 'store') return { page: 'store' };
  if (raw.startsWith('store/')) {
    return { page: 'store', productId: decodeURIComponent(raw.slice(6)) };
  }
  if (raw === 'download') return { page: 'download' };
  if (raw === 'news') return { page: 'news' };
  if (raw.startsWith('news/')) {
    return { page: 'news-detail', id: decodeURIComponent(raw.slice(5)) };
  }
  if (raw === 'login') return { page: 'auth', mode: 'login' };
  if (raw === 'register') return { page: 'auth', mode: 'register' };
  if (raw === 'forgot') return { page: 'auth', mode: 'forgot' };
  if (raw === 'dashboard') return { page: 'dashboard', tab: 'profile' };
  if (raw === 'dashboard/inventory') return { page: 'dashboard', tab: 'inventory' };
  if (raw === 'dashboard/minecraft') return { page: 'dashboard', tab: 'minecraft' };
  if (raw === 'admin') return { page: 'admin' };
  return { page: 'home' };
}

function routeToHash(route: WebsiteRoute): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'store':
      return route.productId ? `#/store/${encodeURIComponent(route.productId)}` : '#/store';
    case 'download':
      return '#/download';
    case 'news':
      return '#/news';
    case 'news-detail':
      return `#/news/${encodeURIComponent(route.id)}`;
    case 'auth':
      return `#/${route.mode || 'login'}`;
    case 'dashboard':
      if (route.tab === 'inventory') return '#/dashboard/inventory';
      if (route.tab === 'minecraft') return '#/dashboard/minecraft';
      return '#/dashboard';
    case 'admin':
      return '#/admin';
  }
}

export default function WebsiteApp() {
  const [route, setRoute] = useState<WebsiteRoute>(() => parseHashRoute());
  const [releases, setReleases] = useState<LauncherRelease[]>([]);
  const [releasesSource, setReleasesSource] = useState<'appwrite' | 'github' | 'api' | 'static'>('static');
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [newsSource, setNewsSource] = useState<'appwrite' | 'github' | 'api' | 'static'>('static');

  const [ghSession, setGhSession] = useState<GitHubSession | null>(() => loadSavedGitHubSession());
  const [apiToken, setApiToken] = useState<string | null>(null);
  const [user, setUser] = useState<WebUser | null>(() => loadSavedGitHubSession()?.user || null);
  const [authReady, setAuthReady] = useState(() => !isAppwriteConfigured());
  const [pendingProductId, setPendingProductId] = useState<string | null>(null);

  const loadPublicData = useCallback(async (activeGhSession?: GitHubSession | null) => {
    const session = activeGhSession !== undefined ? activeGhSession : ghSession;
    if (session && !isAppwriteConfigured()) {
      try {
        const [ghRels, ghNews] = await Promise.all([
          ghFetchReleases(session),
          ghFetchNews(session),
        ]);
        setReleases(ghRels);
        setNews(ghNews);
        setReleasesSource('github');
        setNewsSource('github');
        return;
      } catch {
        // Fallback to public JSON
      }
    }
    const [relRes, newsRes] = await Promise.all([fetchReleases(), fetchNews()]);
    setReleases(relRes.items);
    setReleasesSource(relRes.source);
    setNews(newsRes.items);
    setNewsSource(newsRes.source);
  }, [ghSession]);

  useEffect(() => {
    void loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    if (!isAppwriteConfigured()) {
      setAuthReady(true);
      return;
    }
    let cancelled = false;
    getCurrentAppwriteUser().then((awUser) => {
      if (cancelled) return;
      if (awUser) {
        setUser(awUser);
      }
      setAuthReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next: WebsiteRoute, scrollToId?: string) => {
    setRoute(next);
    const nextHash = routeToHash(next);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
    if (scrollToId) {
      setTimeout(() => {
        const el = document.getElementById(scrollToId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleRequireLoginForProduct = useCallback(
    (productId: string) => {
      setPendingProductId(productId);
      navigate({ page: 'auth', mode: 'login' });
    },
    [navigate]
  );

  const returnToPendingOr = useCallback(
    (fallback: WebsiteRoute) => {
      if (pendingProductId) {
        const id = pendingProductId;
        setPendingProductId(null);
        navigate({ page: 'store', productId: id });
        return;
      }
      navigate(fallback);
    },
    [pendingProductId, navigate]
  );

  const handleAppwriteAuth = (nextUser: WebUser) => {
    clearStoreAuthCache();
    setUser(nextUser);
    void loadPublicData(null);
    if (pendingProductId) {
      const id = pendingProductId;
      setPendingProductId(null);
      navigate({ page: 'store', productId: id });
    }
  };

  const handleGitHubLogin = (session: GitHubSession) => {
    setGhSession(session);
    setUser(session.user);
    void loadPublicData(session);
  };

  const handleApiLogin = (token: string, nextUser: WebUser) => {
    clearStoreAuthCache();
    setApiToken(token);
    setUser(nextUser);
    if (pendingProductId) {
      returnToPendingOr({ page: 'dashboard', tab: 'profile' });
    }
  };

  const handleLogout = async () => {
    clearStoreAuthCache();
    if (user?.provider === 'appwrite') {
      await signOutAppwrite();
    }
    if (ghSession) {
      clearGitHubSession();
      setGhSession(null);
    }
    if (apiToken) {
      await authApi.logout(apiToken);
      setApiToken(null);
    }
    setUser(null);
    setPendingProductId(null);
    navigate({ page: 'home' });
  };

  const latestRelease = releases.find((r) => r.isLatest) || releases[0] || null;

  const renderLoading = () => (
    <div className="max-w-md mx-auto px-5 py-24 text-center text-sm text-slate-400">
      در حال بررسی وضعیت حساب کاربری...
    </div>
  );

  const renderAdminOrAuth = () => {
    if (!authReady) return renderLoading();
    if (user?.provider === 'appwrite' || user?.provider === 'api' || ghSession) {
      return (
        <AdminPage
          currentUser={user || ghSession!.user}
          apiToken={apiToken}
          ghSession={user?.provider === 'github' ? ghSession : null}
          news={news}
          releases={releases}
          releasesSource={releasesSource}
          newsSource={newsSource}
          onReleasesChange={(next, src) => {
            setReleases(next);
            setReleasesSource(src);
          }}
          onNewsChange={(next, src) => {
            setNews(next);
            setNewsSource(src);
          }}
          onRefreshData={() => loadPublicData()}
          onLogout={handleLogout}
        />
      );
    }
    return (
      <AuthPage
        initialMode="login"
        onAppwriteAuth={handleAppwriteAuth}
        onGitHubLogin={handleGitHubLogin}
        onApiLogin={handleApiLogin}
        onNavigate={navigate}
      />
    );
  };

  const renderPage = () => {
    switch (route.page) {
      case 'home':
        return <HomePage latestRelease={latestRelease} news={news} onNavigate={navigate} />;
      case 'store':
        return (
          <StorePage
            user={user}
            apiToken={apiToken}
            initialProductId={route.productId || null}
            onNavigate={navigate}
            onRequireLogin={handleRequireLoginForProduct}
          />
        );
      case 'download':
        return <DownloadPage releases={releases} source={releasesSource} />;
      case 'news':
        return <NewsPage news={news} onNavigate={navigate} />;
      case 'news-detail': {
        const article = news.find((n) => n.id === route.id || n.slug === route.id) || null;
        return <NewsDetailPage article={article} onNavigate={navigate} />;
      }
      case 'auth':
        if (user) {
          return (
            <DashboardPage
              user={user}
              apiToken={apiToken}
              repo={ghSession?.repo || null}
              news={news}
              onUserUpdated={setUser}
              onLogout={handleLogout}
              onNavigate={navigate}
            />
          );
        }
        return (
          <AuthPage
            initialMode={route.mode}
            onAppwriteAuth={handleAppwriteAuth}
            onGitHubLogin={handleGitHubLogin}
            onApiLogin={handleApiLogin}
            onNavigate={navigate}
          />
        );
      case 'dashboard':
        if (!authReady) return renderLoading();
        if (!user) {
          return (
            <AuthPage
              initialMode="login"
              onAppwriteAuth={handleAppwriteAuth}
              onGitHubLogin={handleGitHubLogin}
              onApiLogin={handleApiLogin}
              onNavigate={navigate}
            />
          );
        }
        return (
          <DashboardPage
            user={user}
            apiToken={apiToken}
            initialTab={route.tab || 'profile'}
            repo={ghSession?.repo || null}
            news={news}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onNavigate={navigate}
          />
        );
      case 'admin':
        return renderAdminOrAuth();
    }
  };

  return (
    <WebsiteLayout
      route={route}
      onNavigate={navigate}
      user={user}
      latestVersion={latestRelease?.version || '1.0.0'}
    >
      {renderPage()}
    </WebsiteLayout>
  );
}
