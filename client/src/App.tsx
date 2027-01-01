import React, { Suspense } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { ProtectedRoute } from './routes/ProtectedRoute';
import { LoadingState } from './components/shared/LoadingState';
import { queryClient } from './queryClient';
import { DemoRestore } from './components/demo/DemoRestore';
import { useAuthStore } from './store/authStore';

const TeamPage = React.lazy(() => import('./pages/TeamPage'));
const AcceptInvitationPage = React.lazy(() => import('./pages/AcceptInvitationPage'));
const LoginPage = React.lazy(() => import('./pages/LoginPage'));
const RegisterPage = React.lazy(() => import('./pages/RegisterPage'));
const DashboardPage = React.lazy(() => import('./pages/DashboardPage'));
const LeadsPage = React.lazy(() => import('./pages/LeadsPage'));
const LandingPage = React.lazy(() => import('./pages/LandingPage'));

function App() {
  const demo = useAuthStore(s => s.workspace?.isDemo);
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Suspense fallback={<div className="min-h-screen flex items-center justify-center bg-white"><LoadingState message="Loading…" /></div>}>
          <DemoRestore>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/accept-invitation" element={demo ? <Navigate to="/dashboard" replace /> : <AcceptInvitationPage />} />
              <Route path="/dashboard" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />
              <Route path="/leads" element={<ProtectedRoute><LeadsPage /></ProtectedRoute>} />
              <Route path="/team" element={<ProtectedRoute allowedRoles={['admin']}><TeamPage /></ProtectedRoute>} />
              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </DemoRestore>
        </Suspense>
        <Toaster
          position="bottom-right"
          toastOptions={{
            duration: 3000,
            style: {
              background: '#FFFFFF',
              color: '#111827',
              border: '1px solid #E5E7EB',
              boxShadow: '0 4px 16px rgba(17,24,39,0.08)',
              borderRadius: '4px',
              fontSize: '0.875rem',
            },
            success: { iconTheme: { primary: '#15803D', secondary: '#fff' } },
            error: { iconTheme: { primary: '#B91C1C', secondary: '#fff' } },
          }}
        />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
