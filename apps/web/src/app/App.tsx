import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSettings } from '../db/settings';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AppShell } from './AppShell';
import { HomePage } from '../features/home';
import { OnboardingPage } from '../features/onboarding';

// Route pages are lazy-loaded straight from their files so each screen becomes its own chunk.
const ScanPage = lazy(() => import('../features/scan/ScanPage').then((m) => ({ default: m.ScanPage })));
const ResultPage = lazy(() => import('../features/scan/ResultPage').then((m) => ({ default: m.ResultPage })));
const FieldsPage = lazy(() => import('../features/fields/FieldsPage').then((m) => ({ default: m.FieldsPage })));
const HistoryPage = lazy(() => import('../features/scan/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const WeatherPage = lazy(() => import('../features/weather/WeatherPage').then((m) => ({ default: m.WeatherPage })));
const MandiPage = lazy(() => import('../features/mandi/MandiPage').then((m) => ({ default: m.MandiPage })));
const BoardPage = lazy(() => import('../features/board/BoardPage').then((m) => ({ default: m.BoardPage })));
const MarketPage = lazy(() => import('../features/market/MarketPage').then((m) => ({ default: m.MarketPage })));
const AdPage = lazy(() => import('../features/market/AdPage').then((m) => ({ default: m.AdPage })));
const AdFormPage = lazy(() => import('../features/market/AdFormPage').then((m) => ({ default: m.AdFormPage })));
const MyAdsPage = lazy(() => import('../features/market/MyAdsPage').then((m) => ({ default: m.MyAdsPage })));
const AccountPage = lazy(() => import('../features/market/AccountPage').then((m) => ({ default: m.AccountPage })));
const CommunityPage = lazy(() => import('../features/community/CommunityPage').then((m) => ({ default: m.CommunityPage })));
const PostPage = lazy(() => import('../features/community/PostPage').then((m) => ({ default: m.PostPage })));
const NewPostPage = lazy(() => import('../features/community/NewPostPage').then((m) => ({ default: m.NewPostPage })));
const SettingsPage = lazy(() => import('../features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const queryClient = new QueryClient();

function RequireOnboarding() {
  const done = useSettings((s) => s.onboardingDone);
  return done ? <Outlet /> : <Navigate to="/onboarding" replace />;
}

function Loading() {
  const { t } = useTranslation();
  return <p role="status" className="py-10 text-center text-muted">{t('common.loading')}</p>;
}

export function App() {
  return (
    <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/onboarding" element={<OnboardingPage />} />
            <Route element={<RequireOnboarding />}>
              <Route element={<AppShell />}>
                <Route index element={<HomePage />} />
                <Route path="scan" element={<ScanPage />} />
                <Route path="result/:id" element={<ResultPage />} />
                <Route path="fields" element={<FieldsPage />} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="weather" element={<WeatherPage />} />
                <Route path="mandi" element={<MandiPage />} />
                <Route path="board" element={<BoardPage />} />
                <Route path="market" element={<MarketPage />} />
                <Route path="market/ad/:id" element={<AdPage />} />
                <Route path="market/new" element={<AdFormPage />} />
                <Route path="market/edit/:id" element={<AdFormPage />} />
                <Route path="market/mine" element={<MyAdsPage />} />
                <Route path="market/account" element={<AccountPage />} />
                <Route path="community" element={<CommunityPage />} />
                <Route path="community/post/:id" element={<PostPage />} />
                <Route path="community/new" element={<NewPostPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </QueryClientProvider>
    </ErrorBoundary>
  );
}
