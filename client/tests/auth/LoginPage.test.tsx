import { http, HttpResponse } from 'msw';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LoginPage } from '../../src/pages/LoginPage';
import { useAuthStore } from '../../src/store/authStore';
import { makeAuthResponse } from '../fixtures/auth';
import { createDeferred } from '../helpers/async';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function renderLoginRoute() {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/dashboard" element={<div>Dashboard ready</div>} />
    </Routes>,
    { route: '/login' }
  );
}

describe('LoginPage', () => {
  it('validates required fields and email format without calling the API', async () => {
    const user = userEvent.setup();
    renderLoginRoute();

    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Invalid email address')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();

    const emailInput = screen.getByLabelText('Email address');
    await user.type(emailInput, 'user@localhost');
    await user.type(screen.getByLabelText('Password'), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Invalid email address')).toBeInTheDocument();
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
  });

  it('logs in successfully and persists the returned session', async () => {
    const user = userEvent.setup();
    const auth = makeAuthResponse({
      user: { name: 'Synthetic Login User', email: 'login@example.test', role: 'sales' },
      token: 'synthetic-login-token',
    });
    const requestBodies: unknown[] = [];

    server.use(
      http.post(apiUrl('/auth/login'), async ({ request }) => {
        requestBodies.push(await request.json());
        return HttpResponse.json({
          success: true,
          message: 'Login successful',
          data: auth,
        });
      })
    );

    renderLoginRoute();
    await user.type(screen.getByLabelText('Email address'), 'Login@Example.Test');
    await user.type(screen.getByLabelText('Password'), 'SyntheticPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Dashboard ready')).toBeInTheDocument();
    expect(requestBodies).toEqual([
      { email: 'login@example.test', password: 'SyntheticPass123' },
    ]);
    expect(useAuthStore.getState()).toMatchObject({
      isAuthenticated: true,
      user: auth.user,
      workspace: auth.workspace,
      token: auth.token,
    });
  });

  it('shows a loading state while login is pending', async () => {
    const user = userEvent.setup();
    const gate = createDeferred();
    const auth = makeAuthResponse({ token: 'synthetic-loading-token' });

    server.use(
      http.post(apiUrl('/auth/login'), async () => {
        await gate.promise;
        return HttpResponse.json({
          success: true,
          message: 'Login successful',
          data: auth,
        });
      })
    );

    renderLoginRoute();
    await user.type(screen.getByLabelText('Email address'), 'loading@example.test');
    await user.type(screen.getByLabelText('Password'), 'SyntheticPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    const pendingButton = await screen.findByRole('button', { name: /signing in/i });
    expect(pendingButton).toBeDisabled();
    expect(screen.queryByText('Dashboard ready')).not.toBeInTheDocument();

    gate.resolve();
    expect(await screen.findByText('Dashboard ready')).toBeInTheDocument();
    expect(useAuthStore.getState().token).toBe(auth.token);
  });

  it('shows the API error and stays unauthenticated when login fails', async () => {
    const user = userEvent.setup();

    server.use(
      http.post(apiUrl('/auth/login'), () =>
        HttpResponse.json(
          { success: false, message: 'Invalid email or password', data: null },
          { status: 401 }
        )
      )
    );

    renderLoginRoute();
    await user.type(screen.getByLabelText('Email address'), 'failed@example.test');
    await user.type(screen.getByLabelText('Password'), 'WrongSyntheticPass123');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Invalid email or password')).toBeInTheDocument();
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    expect(screen.queryByText('Dashboard ready')).not.toBeInTheDocument();
    expect(useAuthStore.getState()).toMatchObject({
      user: null,
      token: null,
      isAuthenticated: false,
    });
  });
});
