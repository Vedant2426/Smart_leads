import { http, HttpResponse } from 'msw';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { RegisterPage } from '../../src/pages/RegisterPage';
import { useAuthStore } from '../../src/store/authStore';
import { makeAuthResponse } from '../fixtures/auth';
import { createDeferred } from '../helpers/async';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function renderRegisterRoute() {
  return renderWithProviders(
    <Routes>
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/dashboard" element={<div>Dashboard ready</div>} />
    </Routes>,
    { route: '/register' }
  );
}

describe('RegisterPage', () => {
  it('validates workspace name, name, email and password requirements without calling the API', async () => {
    const user = userEvent.setup();
    renderRegisterRoute();

    await user.click(screen.getByRole('button', { name: /create workspace/i }));

    expect(
      await screen.findByText('Workspace name must be at least 2 characters')
    ).toBeInTheDocument();
    expect(screen.getByText('Name must be at least 2 characters')).toBeInTheDocument();
    expect(screen.getByText('Invalid email address')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Workspace name'), 'Synthetic Workspace');
    await user.type(screen.getByLabelText('Full name'), 'Synthetic User');
    await user.type(screen.getByLabelText('Email address'), 'register@example.test');
    await user.type(screen.getByLabelText('Password'), 'onlyletters');
    await user.click(screen.getByRole('button', { name: /create workspace/i }));

    expect(
      await screen.findByText('Password must include at least one number')
    ).toBeInTheDocument();
    expect(
      screen.queryByText('Workspace name must be at least 2 characters')
    ).not.toBeInTheDocument();
    expect(screen.queryByText('Name must be at least 2 characters')).not.toBeInTheDocument();
    expect(screen.getByText('Create an account')).toBeInTheDocument();
  });

  it('shows a loading state and registers a new workspace administrator session', async () => {
    const user = userEvent.setup();
    const gate = createDeferred();
    const auth = makeAuthResponse({
      user: {
        name: 'Synthetic New Owner',
        email: 'new@example.test',
        role: 'admin',
        workspaceId: 'workspace-new',
      },
      workspace: { id: 'workspace-new', name: 'New Workspace' },
      token: 'synthetic-register-token',
    });
    const requestBodies: unknown[] = [];

    server.use(
      http.post(apiUrl('/auth/register-workspace'), async ({ request }) => {
        requestBodies.push(await request.json());
        await gate.promise;
        return HttpResponse.json(
          {
            success: true,
            message: 'Workspace registered successfully',
            data: auth,
          },
          { status: 201 }
        );
      })
    );

    renderRegisterRoute();
    await user.type(screen.getByLabelText('Workspace name'), 'New Workspace');
    await user.type(screen.getByLabelText('Full name'), 'Synthetic New Owner');
    await user.type(screen.getByLabelText('Email address'), 'new@example.test');
    await user.type(screen.getByLabelText('Password'), 'SyntheticPass123');
    await user.click(screen.getByRole('button', { name: /create workspace/i }));

    const pendingButton = await screen.findByRole('button', { name: /creating workspace/i });
    expect(pendingButton).toBeDisabled();

    gate.resolve();
    expect(await screen.findByText('Dashboard ready')).toBeInTheDocument();
    expect(requestBodies).toEqual([
      {
        workspaceName: 'New Workspace',
        name: 'Synthetic New Owner',
        email: 'new@example.test',
        password: 'SyntheticPass123',
      },
    ]);
    expect(useAuthStore.getState()).toMatchObject({
      isAuthenticated: true,
      user: auth.user,
      workspace: auth.workspace,
      token: auth.token,
    });
  });
});
