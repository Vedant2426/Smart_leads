import React, { Suspense } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { LoadingState } from './components/shared/LoadingState';

import { queryClient } from './queryClient';

const TeamPage = React.lazy(() => import('./pages/TeamPage'));
const AcceptInvitationPage = React.lazy(() => import('./pages/AcceptInvitationPage'));

// Lazy load pages for code splitting
const LoginPage = React.lazy(() => import('./pages/LoginPage'));
const RegisterPage = React.lazy(() => import('./pages/RegisterPage'));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage'));

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<LoadingState message="Loading…" />}>
          <Routes>
            <Route path="/team" element={<ProtectedRoute allowedRoles={['admin']}><TeamPage /></ProtectedRoute>} />
            <Route path="/accept-invitation" element={<AcceptInvitationPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Suspense>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3000,
            style: {
              background: 'var(--surface)',
              color: 'var(--text)',
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-overlay)',
              borderRadius: 'var(--radius-overlay)',
              fontSize: '0.875rem',
            },
            success: {
              iconTheme: { primary: 'var(--color-success)', secondary: '#fff' },
            },
            error: {
              iconTheme: { primary: 'var(--color-danger)', secondary: '#fff' },
            },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
