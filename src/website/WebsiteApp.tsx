import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { authApi, fetchNews, fetchReleases } from './api';
import { auth } from './firebase';
import { signOutCloud, syncFirebaseUserProfile } from './cloudService';
import { WebsiteLayout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { DownloadPage } from './pages/DownloadPage';
import { NewsDetailPage, NewsPage } from './pages/NewsPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { AdminPage } from './pages/AdminPage';
import type { LauncherRelease, NewsArticle, WebUser, WebsiteRoute } from './types';

function parseHashRoute(): WebsiteRoute {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw || raw === '/') return { page: 'home' };
  if (raw === 'download') return { page: 'download' };
  if (raw === 'news') return { page: 'news' };
  if (raw.startsWith('news/')) {
    return { page: 'news-detail', id: decodeURIComponent(raw.slice(5)) };
  }
  if (raw === 'login') return { page: 'auth', mode: 'login' };
  if (raw === 'register') return { page: 'auth', mode: 'register' };
  if (raw === 'forgot') return { page: 'auth', mode: 'forgot' };
  if (raw === 'dashboard') return { page: 'dashboard' };
  if (raw === 'admin') return { page: 'admin' };
  return { page: 'home' };
}

function routeToHash(route: WebsiteRoute): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'download':
      return '#/download';
    case 'news':
      return '#/news';
    case 'news-detail':
      return `#/news/${encodeURIComponent(route.id)}`;
    case 'auth':
      return `#/${route.mode || 'login'}`;
    case 'dashboard':
      return '#/dashboard';
    case 'admin':
      return '#/admin';
  }
}

export default function WebsiteApp() {
  const [route, setRoute] = useState<WebsiteRoute>(() => parseHashRoute());
  const [releases, setReleases] = useState<LauncherRelease[]>([]);
  const [releasesSource, setReleasesSource] = useState<'cloud' | 'api' | 'static'>('static');
  const [news, setNews] = useState<NewsArticle[]>([]);
  const [newsSource, setNewsSource] = useState<'cloud' | 'api' | 'static'>('static');

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<WebUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const loadPublicData = useCallback(async () => {
    const [relRes, newsRes] = await Promise.all([fetchReleases(), fetchNews()]);
    setReleases(relRes.items);
    setReleasesSource(relRes.source);
    setNews(newsRes.items);
    setNewsSource(newsRes.source);
  }, []);

  useEffect(() => {
    loadPublicData();
  }, [loadPublicData]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const synced = await syncFirebaseUserProfile(fbUser);
          setUser(synced);
          setToken('firebase');
        } catch (err) {
          console.error('Failed to sync Firebase user profile:', err);
          setUser(null);
          setToken(null);
        }
      } else {
        setUser((prev) => (prev?.provider === 'api' ? prev : null));
        setToken((prev) => (prev && prev !== 'firebase' ? prev : null));
      }
      setAuthReady(true);
    });
    return unsubscribe;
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

  const handleAuthSuccess = (nextToken: string, nextUser: WebUser) => {
    setToken(nextToken);
    setUser(nextUser);
  };

  const handleLogout = async () => {
    if (user?.provider === 'google' || token === 'firebase') {
      await signOutCloud();
    } else if (token) {
      await authApi.logout(token);
    }
    setToken(null);
    setUser(null);
    navigate({ page: 'home' });
  };

  const latestRelease = releases.find((r) => r.isLatest) || releases[0] || null;

  const renderAuthGateLoading = () => (
    <div className="max-w-md mx-auto px-5 py-24 text-center text-sm text-slate-400">
      در حال بررسی وضعیت حساب کاربری...
    </div>
  );

  const renderPage = () => {
    switch (route.page) {
      case 'home':
        return <HomePage latestRelease={latestRelease} news={news} onNavigate={navigate} />;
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
              token={token || 'firebase'}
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
            onAuthSuccess={handleAuthSuccess}
            onNavigate={navigate}
          />
        );
      case 'dashboard':
        if (!authReady) return renderAuthGateLoading();
        if (!user || !token) {
          return (
            <AuthPage
              initialMode="login"
              onAuthSuccess={handleAuthSuccess}
              onNavigate={navigate}
            />
          );
        }
        return (
          <DashboardPage
            user={user}
            token={token}
            news={news}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onNavigate={navigate}
          />
        );
      case 'admin':
        if (!authReady) return renderAuthGateLoading();
        if (!user || !token) {
          return (
            <AuthPage
              initialMode="login"
              onAuthSuccess={handleAuthSuccess}
              onNavigate={navigate}
            />
          );
        }
        return (
          <AdminPage
            token={token}
            currentUser={user}
            news={news}
            releases={releases}
            releasesSource={releasesSource}
            newsSource={newsSource}
            onRefreshData={loadPublicData}
          />
        );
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
