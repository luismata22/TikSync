import { useEffect, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { ToastContainer } from './components/ToastContainer';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageProvider, useTranslation } from './i18n';
import { AdminPage } from './pages/AdminPage';
import { AnnouncementsPage } from './pages/AnnouncementsPage';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { PublicGameDetailPage } from './pages/PublicGameDetailPage';
import { RegisterPage } from './pages/RegisterPage';
import { StreamerDashboardPage } from './pages/StreamerDashboardPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { useTikSyncStore } from './store/useTikSyncStore';

function FullScreenLoader() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-zinc-950 text-zinc-400">
      <Loader2 className="h-8 w-8 animate-spin text-fuchsia-400" />
      <p className="text-sm">{t('app.verifyingSession')}</p>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const user = useTikSyncStore((s) => s.user);
  const isCheckingAuth = useTikSyncStore((s) => s.isCheckingAuth);

  if (isCheckingAuth) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: ReactNode }) {
  const user = useTikSyncStore((s) => s.user);
  const isCheckingAuth = useTikSyncStore((s) => s.isCheckingAuth);

  if (isCheckingAuth) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const user = useTikSyncStore((s) => s.user);
  const isCheckingAuth = useTikSyncStore((s) => s.isCheckingAuth);

  if (isCheckingAuth) return <FullScreenLoader />;
  if (user) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />;
  }
  return <>{children}</>;
}

export function App() {
  const bootstrapAuth = useTikSyncStore((s) => s.bootstrapAuth);

  useEffect(() => {
    void bootstrapAuth();
  }, [bootstrapAuth]);

  return (
    <ThemeProvider>
      <LanguageProvider>
        <BrowserRouter>
          <Routes>
            {/* Rutas Públicas (SEO / Landing / Fichas de Juegos) */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/juegos/:slug" element={<PublicGameDetailPage />} />

            {/* Autenticación */}
            <Route
              path="/login"
              element={
                <PublicOnly>
                  <LoginPage />
                </PublicOnly>
              }
            />
            <Route
              path="/register"
              element={
                <PublicOnly>
                  <RegisterPage />
                </PublicOnly>
              }
            />
            <Route
              path="/verify-email"
              element={
                <PublicOnly>
                  <VerifyEmailPage />
                </PublicOnly>
              }
            />

            {/* Rutas Protegidas */}
            <Route
              path="/admin/*"
              element={
                <RequireAdmin>
                  <AdminPage />
                </RequireAdmin>
              }
            />
            <Route
              path="/dashboard/*"
              element={
                <RequireAuth>
                  <StreamerDashboardPage />
                </RequireAuth>
              }
            />
            <Route
              path="/games"
              element={
                <RequireAuth>
                  <Navigate to="/dashboard?tab=games" replace />
                </RequireAuth>
              }
            />
            <Route
              path="/subscriptions"
              element={
                <RequireAuth>
                  <Navigate to="/dashboard?tab=subscriptions" replace />
                </RequireAuth>
              }
            />
            <Route
              path="/novedades"
              element={
                <RequireAuth>
                  <AnnouncementsPage />
                </RequireAuth>
              }
            />

            {/* Fallback hacia la Landing Page pública */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>

          <ToastContainer />
        </BrowserRouter>
      </LanguageProvider>
    </ThemeProvider>
  );
}
