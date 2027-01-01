import { http, HttpResponse } from 'msw';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { Sidebar } from '../../src/components/layout/Sidebar';
import { ProtectedRoute } from '../../src/routes/ProtectedRoute';
import api from '../../src/services/api';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser, makeWorkspace } from '../fixtures/auth';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

describe('authentication state and route protection', () => {
  it('keeps authenticated requests on the same-origin MSW API in test builds', () => {
    expect(api.defaults.baseURL).toBe('/api');
    expect(new URL(api.getUri({ url: '/auth/profile' }), document.baseURI).href)
      .toBe(apiUrl('/auth/profile'));
  });

  it('persists authentication state and hydrates it from storage', async () => {
    const user = makeUser({ name: 'Synthetic Hydrated User', role: 'admin' });
    const workspace = makeWorkspace();

    act(() => {
      useAuthStore.getState().setAuth(user, 'synthetic-persisted-token', workspace);
    });

    const stored = JSON.parse(localStorage.getItem('auth-storage') ?? '{}') as {
      state?: unknown;
    };
    expect(stored.state).toMatchObject({
      user,
      workspace,
      token: 'synthetic-persisted-token',
      isAuthenticated: true,
    });

    // Simulate a fresh app load by clearing memory and rehydrating from persisted storage.
    useAuthStore.setState({
      user: null,
      workspace: null,
      token: null,
      isAuthenticated: false,
    });
    localStorage.setItem(
      'auth-storage',
      JSON.stringify({
        state: {
          user,
          workspace,
          token: 'synthetic-persisted-token',
          isAuthenticated: true,
        },
        version: 0,
      })
    );

    await act(async () => {
      await useAuthStore.persist.rehydrate();
    });

    expect(useAuthStore.persist.hasHydrated()).toBe(true);
    expect(useAuthStore.getState()).toMatchObject({
      user,
      workspace,
      token: 'synthetic-persisted-token',
      isAuthenticated: true,
    });
  });

  it('logs out from the sidebar and navigates to the login screen', async () => {
    const user = userEvent.setup();
    act(() => {
      useAuthStore.getState().setAuth(makeUser(), 'synthetic-logout-token');
    });

    renderWithProviders(
      <Routes>
        <Route
          path="/dashboard"
          element={<Sidebar isOpen onClose={() => undefined} />}
        />
        <Route path="/login" element={<div>Login screen</div>} />
      </Routes>,
      { route: '/dashboard' }
    );

    await user.click(screen.getAllByRole('button', { name: /sign out/i })[0]);

    expect(await screen.findByText('Login screen')).toBeInTheDocument();
    expect(useAuthStore.getState()).toMatchObject({
      user: null,
      workspace: null,
      token: null,
      isAuthenticated: false,
    });
  });

  it('redirects unauthenticated users away from protected routes', async () => {
    renderWithProviders(
      <Routes>
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <div>Protected dashboard</div>
            </ProtectedRoute>
          }
        />
        <Route path="/login" element={<div>Login route</div>} />
      </Routes>,
      { route: '/dashboard' }
    );

    expect(await screen.findByText('Login route')).toBeInTheDocument();
    expect(screen.queryByText('Protected dashboard')).not.toBeInTheDocument();
  });

  it('renders protected routes for authenticated users and enforces allowed roles', async () => {
    const user = userEvent.setup();
    act(() => {
      useAuthStore.getState().setAuth(makeUser({ role: 'sales' }), 'synthetic-sales-token');
    });

    const view = renderWithProviders(
      <Routes>
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <div>Protected dashboard</div>
            </ProtectedRoute>
          }
        />
        <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><div>Admin panel</div></ProtectedRoute>} />
        <Route path="/login" element={<div>Login route</div>} />
      </Routes>,
      { route: '/dashboard' }
    );

    expect(await screen.findByText('Protected dashboard')).toBeInTheDocument();
    view.unmount();

    renderWithProviders(
      <Routes>
        <Route path="/dashboard" element={<div>Dashboard route</div>} />
        <Route
          path="/admin"
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <div>Admin panel</div>
            </ProtectedRoute>
          }
        />
      </Routes>,
      { route: '/admin' }
    );

    expect(await screen.findByText('Dashboard route')).toBeInTheDocument();
    expect(screen.queryByText('Admin panel')).not.toBeInTheDocument();
    expect(user).toBeDefined();
  });

  it('clears the session and redirects on an unauthorized API response', async () => {
    const originalLocation = window.location;
    const fakeLocation = { href: 'http://localhost/dashboard' };
    Object.defineProperty(window, 'location', {
      configurable: true,
      writable: true,
      value: fakeLocation,
    });

    try {
      act(() => {
        useAuthStore.getState().setAuth(makeUser(), 'synthetic-stale-token');
      });

      let authorizationHeader: string | null = null;
      server.use(
        http.get(apiUrl('/leads'), ({ request }) => {
          authorizationHeader = request.headers.get('authorization');
          return HttpResponse.json(
            { success: false, message: 'Unauthorized', data: null },
            { status: 401 }
          );
        })
      );

      await expect(api.get('/leads')).rejects.toThrow();

      expect(authorizationHeader).toBe('Bearer synthetic-stale-token');
      expect(useAuthStore.getState()).toMatchObject({
        user: null,
        workspace: null,
        token: null,
        isAuthenticated: false,
      });
      expect(window.location.href).toBe('/login');
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        writable: true,
        value: originalLocation,
      });
    }
  });
});
