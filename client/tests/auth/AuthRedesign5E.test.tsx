import { http, HttpResponse } from 'msw';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LoginPage } from '../../src/pages/LoginPage';
import { RegisterPage } from '../../src/pages/RegisterPage';
import { useAuthStore } from '../../src/store/authStore';
import { makeAuthResponse } from '../fixtures/auth';
import { createDeferred } from '../helpers/async';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function renderAuthRoutes(route = '/login') {
  return renderWithProviders(
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/dashboard" element={<div>Dashboard ready</div>} />
    </Routes>,
    { route }
  );
}

describe('authentication interface redesign', () => {
  it('navigates between sign in and create workspace with current-page indication', async () => {
    const user = userEvent.setup();
    renderAuthRoutes();

    const signIn = screen.getByRole('link', { name: 'Sign in' });
    const createWorkspace = screen.getByRole('link', { name: 'Create workspace' });
    expect(signIn).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();

    await user.click(createWorkspace);
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create workspace' })).toHaveAttribute('aria-current', 'page');

    await user.click(screen.getByRole('link', { name: 'Sign in' }));
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('toggles password visibility with an accessible control on both pages', async () => {
    const user = userEvent.setup();
    renderAuthRoutes();

    const loginPassword = screen.getByLabelText('Password');
    expect(loginPassword).toHaveAttribute('type', 'password');
    const loginToggle = screen.getByRole('button', { name: 'Show password' });
    expect(loginToggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(loginToggle);
    expect(loginPassword).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('link', { name: 'Create workspace' }));
    const registerPassword = screen.getByLabelText('Password');
    expect(registerPassword).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(registerPassword).toHaveAttribute('type', 'text');
  });

  it('associates validation messages and password requirements with their inputs', async () => {
    const user = userEvent.setup();
    renderAuthRoutes('/register');

    const password = screen.getByLabelText('Password');
    const hint = screen.getByText('8–72 characters, at least one letter and one number.');
    expect(password).toHaveAttribute('aria-describedby', hint.id);

    await user.click(screen.getByRole('button', { name: /create workspace/i }));
    const error = await screen.findByText('Password must be at least 8 characters');
    expect(error).toHaveAttribute('role', 'alert');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(password.getAttribute('aria-describedby')).toContain(error.id);
    expect(password.getAttribute('aria-describedby')).toContain(hint.id);
    expect(password).toHaveAttribute('autocomplete', 'new-password');
  });

  it('prevents duplicate login submissions while a request is pending', async () => {
    const user = userEvent.setup();
    const gate = createDeferred();
    let calls = 0;
    server.use(
      http.post(apiUrl('/auth/login'), async () => {
        calls += 1;
        await gate.promise;
        return HttpResponse.json({ success: true, message: 'Login successful', data: makeAuthResponse() });
      })
    );
    renderAuthRoutes();

    await user.type(screen.getByLabelText('Email address'), 'duplicate@example.test');
    await user.type(screen.getByLabelText('Password'), 'SyntheticPass123');
    const submit = screen.getByRole('button', { name: /sign in/i });
    await user.click(submit);
    const pending = await screen.findByRole('button', { name: /signing in/i });
    expect(pending).toBeDisabled();
    expect(pending).toHaveAttribute('aria-busy', 'true');
    await user.click(pending);
    expect(calls).toBe(1);

    gate.resolve();
    expect(await screen.findByText('Dashboard ready')).toBeInTheDocument();
  });

  it('submits login with Enter and announces a 401 credential failure', async () => {
    const user = userEvent.setup();
    let calls = 0;
    server.use(
      http.post(apiUrl('/auth/login'), () => {
        calls += 1;
        return HttpResponse.json(
          { success: false, message: 'Invalid email or password', data: null },
          { status: 401 }
        );
      })
    );
    renderAuthRoutes();

    const email = screen.getByLabelText('Email address');
    expect(email).toHaveAttribute('autocomplete', 'username');
    await user.type(email, 'failed@example.test');
    await user.type(screen.getByLabelText('Password'), 'WrongSyntheticPass123{Enter}');

    const message = await screen.findByText('Invalid email or password');
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(calls).toBe(1);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('surfaces duplicate-email registration failures without authenticating', async () => {
    const user = userEvent.setup();
    server.use(
      http.post(apiUrl('/auth/register-workspace'), () =>
        HttpResponse.json(
          { success: false, message: 'An account with this email already exists', data: null },
          { status: 409 }
        )
      )
    );
    renderAuthRoutes('/register');

    await user.type(screen.getByLabelText('Workspace name'), 'Synthetic Workspace');
    await user.type(screen.getByLabelText('Full name'), 'Synthetic Owner');
    await user.type(screen.getByLabelText('Email address'), 'existing@example.test');
    await user.type(screen.getByLabelText('Password'), 'SyntheticPass123');
    await user.click(screen.getByRole('button', { name: /create workspace/i }));

    const message = await screen.findByText('An account with this email already exists');
    expect(message.closest('[role="alert"]')).not.toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('redirects already authenticated users away from authentication pages', () => {
    act(() => {
      useAuthStore.getState().setAuth(
        makeAuthResponse().user,
        'synthetic-existing-token',
        makeAuthResponse().workspace
      );
    });
    const { unmount } = renderAuthRoutes('/login');
    expect(screen.getByText('Dashboard ready')).toBeInTheDocument();
    unmount();
    renderAuthRoutes('/register');
    expect(screen.getByText('Dashboard ready')).toBeInTheDocument();
  });
});
