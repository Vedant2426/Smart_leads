import { act, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { Route, Routes } from 'react-router-dom';
import TeamPage from '../../src/pages/TeamPage';
import { ProtectedRoute } from '../../src/routes/ProtectedRoute';
import { useAuthStore } from '../../src/store/authStore';
import { queryClient } from '../../src/queryClient';
import type { Invitation } from '../../src/types';
import { makeUser, makeWorkspace } from '../fixtures/auth';
import { apiUrl, createTestQueryClient, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

const secret = 'b'.repeat(64);
const link = `https://crm.example.test/accept-invitation?token=${secret}`;
const result = (data: unknown) => HttpResponse.json({ success: true, data });
function invitation(status: Invitation['status']): Invitation {
  return { id: status, email: `${status}@example.test`, role: 'sales', status, expiresAt: '2031-01-02T12:00:00Z', createdAt: '2030-12-31T12:00:00Z', acceptedAt: null, revokedAt: null };
}
function session(id = 'alpha', role: 'admin' | 'sales' = 'admin') {
  act(() => useAuthStore.getState().setAuth(makeUser({ workspaceId: id, role }), id, makeWorkspace({ id, name: `${id} workspace` })));
}
function renderTeam(client = createTestQueryClient()) {
  return renderWithProviders(<Routes>
    <Route path="/team" element={<ProtectedRoute allowedRoles={['admin']}><TeamPage /></ProtectedRoute>} />
    <Route path="/login" element={<p>Login screen</p>} /><Route path="/dashboard" element={<p>Sales dashboard</p>} />
  </Routes>, { route: '/team', queryClient: client });
}

describe('workspace team', () => {
  it('redirects signed-out and sales visitors without querying the roster', async () => {
    let requests = 0;
    server.use(http.get(apiUrl('/workspace/members'), () => { requests++; return result([]); }));
    const view = renderTeam();
    expect(await screen.findByText('Login screen')).toBeVisible();
    view.unmount();
    session('alpha', 'sales');
    renderTeam();
    expect(await screen.findByText('Sales dashboard')).toBeVisible();
    expect(requests).toBe(0);
  });

  it('shows active members and all five invitation states; cancels only incomplete onboarding', async () => {
    session();
    const user = userEvent.setup();
    const rows = (['pending', 'activation_pending', 'expired', 'accepted', 'revoked'] as const).map(invitation);
    const removed: string[] = [];
    server.use(http.get(apiUrl('/workspace/members'), () => result([{ ...makeUser(), joinedAt: '2026-01-01' }])),
      http.get(apiUrl('/invitations'), () => result(rows)),
      http.delete(apiUrl('/invitations/:id'), ({ params }) => { removed.push(String(params.id)); return result({}); }));
    renderTeam();
    expect(await screen.findByText('sales@example.test')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: /Invitations/ }));
    const table = within(await screen.findByRole('table', { name: 'Invitations' }));
    for (const label of ['Pending', 'Activation pending', 'Accepted', 'Expired', 'Revoked']) expect(table.getByText(label)).toBeVisible();
    expect(table.getAllByText('Reissue')).toHaveLength(2);
    await user.click(table.getByText('Cancel onboarding'));
    const cancelDialog = await screen.findByRole('dialog', { name: 'Cancel onboarding?' });
    await user.click(within(cancelDialog).getByRole('button', { name: 'Cancel onboarding' }));
    await waitFor(() => expect(removed).toEqual(['activation_pending']));
    await waitFor(() => expect(table.getByText('Revoke')).toBeEnabled());
    await user.click(table.getByText('Revoke'));
    const revokeDialog = await screen.findByRole('dialog', { name: 'Revoke invitation?' });
    await user.click(within(revokeDialog).getByRole('button', { name: 'Revoke invitation' }));
    await waitFor(() => expect(removed).toEqual(['activation_pending', 'pending']));
  });

  it('creates and reissues by email, copies the one-time link without caching it', async () => {
    session();
    const user = userEvent.setup();
    const client = createTestQueryClient();
    const old = invitation('expired');
    const bodies: unknown[] = [];
    server.use(http.get(apiUrl('/invitations'), () => result([old])),
      http.post(apiUrl('/invitations'), async ({ request }) => {
        const body = await request.json() as { email: string };
        bodies.push(body);
        return result({ invitation: { ...invitation('pending'), email: body.email }, invitationLink: link });
      }));
    renderTeam(client);
    await user.click(screen.getByRole('tab', { name: /Invitations/ }));
    await user.click(await screen.findByText('Reissue'));
    await user.click(await screen.findByText('Copy link'));
    expect(await navigator.clipboard.readText()).toBe(link);
    await user.click(screen.getByText('Dismiss link'));
    expect(screen.queryByDisplayValue(link)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Invite member' }));
    await user.type(screen.getByLabelText('Recipient email'), 'new@example.test');
    await user.click(screen.getByText('Generate invitation link'));
    expect(await screen.findByDisplayValue(link)).toBeVisible();
    expect(bodies).toEqual([{ email: old.email }, { email: 'new@example.test' }]);
    expect(JSON.stringify([localStorage, sessionStorage, client.getQueriesData({}), client.getMutationCache().getAll()])).not.toContain(secret);
  });

  it('retries failed member loading and reports a conflicting invitation without exposing a link', async () => {
    session();
    let attempts = 0;
    const conflict = 'An active invitation already exists for this email';
    server.use(
      http.get(apiUrl('/workspace/members'), () => attempts++ ? result([]) : new HttpResponse(null, { status: 503 })),
      http.get(apiUrl('/invitations'), () => result([])),
      http.post(apiUrl('/invitations'), () => HttpResponse.json({ success: false, message: conflict, data: null }, { status: 409 })),
    );
    const user = userEvent.setup();
    renderTeam();
    await user.click(await screen.findByText('Retry members'));
    expect(await screen.findByText('No active members.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Invite member' }));
    await user.type(screen.getByLabelText('Recipient email'), 'occupied@example.test');
    await user.click(screen.getByText('Generate invitation link'));
    expect(await screen.findByText(conflict)).toBeVisible();
    expect(screen.queryByText('Copy link')).toBeNull();
  });

  it('clears previous workspace data on account changes and on logout', async () => {
    session();
    server.use(http.get(apiUrl('/invitations'), () => result([])),
      http.get(apiUrl('/workspace/members'), ({ request }) => result([{ ...makeUser(), name: request.headers.get('Authorization'), joinedAt: '2026-01-01' }])));
    renderTeam(queryClient);
    expect(await screen.findByText('Bearer alpha')).toBeVisible();
    // Model another tab persisting a different account in this browser.
    const saved = JSON.parse(localStorage.getItem('auth-storage')!);
    localStorage.setItem('auth-storage', JSON.stringify({ ...saved, state: {
      ...saved.state, user: makeUser({ workspaceId: 'beta', role: 'admin' }),
      workspace: makeWorkspace({ id: 'beta' }), token: 'beta',
    } }));
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'auth-storage', storageArea: localStorage })));
    expect(screen.queryByText('Bearer alpha')).toBeNull();
    expect(await screen.findByText('Bearer beta')).toBeVisible();
    expect(JSON.stringify(queryClient.getQueriesData({}))).not.toContain('Bearer alpha');
    await userEvent.setup().click(screen.getAllByRole('button', { name: /sign out/i })[0]);
    expect(await screen.findByText('Login screen')).toBeVisible();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
