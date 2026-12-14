import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { ToastProvider } from './components/ui/Toast';
import { BrandingProvider, useBranding } from './providers/BrandingProvider';
import { AuthProvider, useAuth } from './providers/AuthProvider';
import { FinanceDataProvider } from './providers/FinanceDataProvider';
import { AppShell } from './layouts/AppShell';
import {
  FirebaseUnconfiguredScreen,
  ForgotPasswordPage,
  LoginPage,
  SignupPage,
  VerifyEmailGatePage,
} from './pages/AuthPages';
import { BrandMark } from './components/ui/BrandMark';
import { OfflineIndicator } from './components/ui/OfflineIndicator';

const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const TransactionsPage = lazy(() => import('./pages/TransactionsPage').then((m) => ({ default: m.TransactionsPage })));
const AccountsPage = lazy(() => import('./pages/AccountsPage').then((m) => ({ default: m.AccountsPage })));
const BudgetsPage = lazy(() => import('./pages/BudgetsPage').then((m) => ({ default: m.BudgetsPage })));
const SavingsPage = lazy(() => import('./pages/SavingsPage').then((m) => ({ default: m.SavingsPage })));
const RecurringPage = lazy(() => import('./pages/RecurringPage').then((m) => ({ default: m.RecurringPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
const IntelligencePage = lazy(() => import('./pages/IntelligencePage').then((m) => ({ default: m.IntelligencePage })));
const ReportsBackupPage = lazy(() => import('./pages/ReportsBackupPage').then((m) => ({ default: m.ReportsBackupPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const BrandingStudioPage = lazy(() => import('./pages/BrandingStudioPage').then((m) => ({ default: m.BrandingStudioPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const LoadingScreen: React.FC = () => {
  const { branding } = useBranding();
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--brand-bg)] text-[var(--brand-text)] p-6">
      <BrandMark size="lg" />
      <p className="mt-4 font-display text-sm font-semibold">{branding.appName}</p>
      <p className="mt-1 text-xs text-[var(--brand-text-muted)]">{branding.authBranding.loadingLabel}</p>
    </div>
  );
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, firebaseUser, isConfigured } = useAuth();
  if (!isConfigured) return <FirebaseUnconfiguredScreen />;
  if (!authReady) return <LoadingScreen />;
  if (!firebaseUser) return <Navigate to="/login" replace />;
  if (!firebaseUser.emailVerified) return <VerifyEmailGatePage />;
  return <AppShell>{children}</AppShell>;
};

const PublicAuthRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { authReady, firebaseUser, isConfigured } = useAuth();
  if (!isConfigured) return <FirebaseUnconfiguredScreen />;
  if (!authReady) return <LoadingScreen />;
  if (firebaseUser && firebaseUser.emailVerified) return <Navigate to="/" replace />;
  if (firebaseUser && !firebaseUser.emailVerified) return <VerifyEmailGatePage />;
  return <>{children}</>;
};

const AppRoutes: React.FC = () => (
  <Suspense fallback={<LoadingScreen />}>
    <Routes>
      <Route
        path="/login"
        element={
          <PublicAuthRoute>
            <LoginPage />
          </PublicAuthRoute>
        }
      />
      <Route
        path="/signup"
        element={
          <PublicAuthRoute>
            <SignupPage />
          </PublicAuthRoute>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <PublicAuthRoute>
            <ForgotPasswordPage />
          </PublicAuthRoute>
        }
      />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/transactions"
        element={
          <ProtectedRoute>
            <TransactionsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/accounts"
        element={
          <ProtectedRoute>
            <AccountsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/budgets"
        element={
          <ProtectedRoute>
            <BudgetsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/savings"
        element={
          <ProtectedRoute>
            <SavingsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/recurring"
        element={
          <ProtectedRoute>
            <RecurringPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/analytics"
        element={
          <ProtectedRoute>
            <AnalyticsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/intelligence"
        element={
          <ProtectedRoute>
            <IntelligencePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute>
            <ReportsBackupPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/notifications"
        element={
          <ProtectedRoute>
            <NotificationsPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/branding-studio"
        element={
          <ProtectedRoute>
            <BrandingStudioPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/settings"
        element={
          <ProtectedRoute>
            <SettingsPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </Suspense>
);

export default function App() {
  return (
    <ErrorBoundary>
      <BrandingProvider>
        <ToastProvider>
          <AuthProvider>
            <FinanceDataProvider>
              <BrowserRouter>
                <AppRoutes />
                <OfflineIndicator />
              </BrowserRouter>
            </FinanceDataProvider>
          </AuthProvider>
        </ToastProvider>
      </BrandingProvider>
    </ErrorBoundary>
  );
}
