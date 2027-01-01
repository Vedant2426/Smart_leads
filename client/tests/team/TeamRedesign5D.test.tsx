import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Route, Routes } from 'react-router-dom';
import TeamPage from '../../src/pages/TeamPage';
import { ProtectedRoute } from '../../src/routes/ProtectedRoute';
import { useAuthStore } from '../../src/store/authStore';
import type { Invitation } from '../../src/types';
import { makeUser, makeWorkspace } from '../fixtures/auth';
import { apiUrl, createTestQueryClient, renderWithProviders } from '../helpers/render';
import { createDeferred } from '../helpers/async';
import { server } from '../setup/server';

const secret = 'c'.repeat(64);
const link = `https://crm.example.test/accept-invitation?token=${secret}`;
const result = (data: unknown) => HttpResponse.json({ success: true, data });
const expiresAt = '2031-01-02T12:00:00Z';
const createdAt = '2030-12-31T12:00:00Z';

function invitation(status: Invitation['status'], overrides: Partial<Invitation> = {}): Invitation {
  return {
    id: status,
    email: `${status}@example.test`,
    role: 'sales',
    status,
    createdAt,
    expiresAt,
    acceptedAt: status === 'accepted' ? createdAt : null,
    revokedAt: status === 'revoked' ? createdAt : null,
    ...overrides,
  };
}

function session(role: 'admin' | 'sales' = 'admin') {
  act(() => useAuthStore.getState().setAuth(
    makeUser({ workspaceId: 'alpha', role }),
    'alpha',
    makeWorkspace({ id: 'alpha', name: 'Alpha workspace' })
  ));
}

function renderTeam(client = createTestQueryClient()) {
  return renderWithProviders(<Routes>
    <Route path="/team" element={<ProtectedRoute allowedRoles={['admin']}><TeamPage /></ProtectedRoute>} />
    <Route path="/login" element={<p>Login screen</p>} />
    <Route path="/dashboard" element={<p>Sales dashboard</p>} />
  </Routes>, { route: '/team', queryClient: client });
}

function stubMedia(matches: boolean) {
  const original = window.matchMedia;
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: matches && query.includes('1280px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
  return () => Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: original });
}

describe('Phase 5D team redesign', () => {
  let restoreMedia: () => void;
  beforeEach(() => { restoreMedia = stubMedia(true); });
  afterEach(() => restoreMedia());

  it('switches tabs with keyboard and mouse and labels the current member', async () => {
    session();
    const user = userEvent.setup();
    const self = makeUser({ id: 'user-synthetic-1', name: 'Alex Admin', email: 'alex@example.test', role: 'admin', joinedAt: '2026-01-01' });
    const other = makeUser({ id: 'user-2', name: 'Sam Sales', email: 'sam@example.test', role: 'sales', joinedAt: '2026-02-01' });
    server.use(http.get(apiUrl('/workspace/members'), () => result([self, other])),
      http.get(apiUrl('/invitations'), () => result([invitation('pending')])));

    renderTeam();
    expect(await screen.findByText('2 active members')).toBeVisible();
    const membersPanel = within(await screen.findByRole('tabpanel', { name: /Members/ }));
    expect(membersPanel.getByText('You')).toBeVisible();
    expect(membersPanel.getByText('alex@example.test')).toBeVisible();
    const table = membersPanel.getByRole('table', { name: 'Active members' });
    expect(within(table).getByRole('columnheader', { name: 'Joined' })).toBeVisible();
    expect(within(table).getByRole('columnheader', { name: 'Membership' })).toBeVisible();

    const membersTab = screen.getByRole('tab', { name: /Members/ });
    const invitationsTab = screen.getByRole('tab', { name: /Invitations/ });
    expect(membersTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(membersTab, { key: 'ArrowRight' });
    expect(invitationsTab).toHaveFocus();
    expect(invitationsTab).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('table', { name: 'Invitations' })).toBeVisible();
    fireEvent.keyDown(invitationsTab, { key: 'ArrowLeft' });
    expect(membersTab).toHaveAttribute('aria-selected', 'true');
    await user.click(invitationsTab);
    expect(screen.getByRole('tabpanel', { name: /Invitations/ })).toBeVisible();
  });

  it('generates an invitation with role and actual expiration details and validates email', async () => {
    session();
    const user = userEvent.setup();
    const bodies: unknown[] = [];
    server.use(http.get(apiUrl('/invitations'), () => result([])),
      http.post(apiUrl('/invitations'), async ({ request }) => {
        const body = await request.json() as { email: string };
        bodies.push(body);
        return result({ invitation: invitation('pending', { email: body.email }), invitationLink: link });
      }));
    renderTeam();
    await user.click(screen.getByRole('button', { name: 'Invite member' }));
    const panel = await screen.findByRole('complementary', { name: 'Invite member' });
    expect(within(panel).getByText('Sales')).toBeVisible();
    expect(within(panel).getByText(/48 hours/)).toBeVisible();

    await user.click(within(panel).getByRole('button', { name: 'Generate invitation link' }));
    expect(await within(panel).findByText('Enter a recipient email.')).toBeVisible();
    expect(bodies).toHaveLength(0);

    await user.type(within(panel).getByLabelText('Recipient email'), 'new@example.test');
    await user.click(within(panel).getByRole('button', { name: 'Generate invitation link' }));
    expect(await within(panel).findByDisplayValue(link)).toBeVisible();
    expect(within(panel).getByText(/cannot be retrieved later/)).toBeVisible();
    expect(within(panel).getByText(/02 Jan 2031, 12:00 UTC/)).toBeVisible();
    expect(bodies).toEqual([{ email: 'new@example.test' }]);
  });

  it('offers manual copy when clipboard is blocked and protects an uncopied link', async () => {
    session();
    const user = userEvent.setup();
    server.use(http.get(apiUrl('/invitations'), () => result([])),
      http.post(apiUrl('/invitations'), () => result({ invitation: invitation('pending'), invitationLink: link })));
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
    const client = createTestQueryClient();
    renderTeam(client);

    await user.click(screen.getByRole('button', { name: 'Invite member' }));
    await user.type(screen.getByLabelText('Recipient email'), 'new@example.test');
    await user.click(screen.getByRole('button', { name: 'Generate invitation link' }));
    await user.click(await screen.findByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText(/Select the invitation link and copy it manually/)).toBeVisible();
    expect(document.activeElement).toBe(screen.getByDisplayValue(link));

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(await screen.findByRole('dialog', { name: 'Dismiss uncopied invitation link?' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Keep link' }));
    expect(screen.getByDisplayValue(link)).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Close panel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Dismiss uncopied invitation link?' });
    await user.click(within(dialog).getByRole('button', { name: 'Dismiss link' }));
    expect(screen.queryByDisplayValue(link)).toBeNull();
    expect(JSON.stringify([localStorage, sessionStorage, client.getQueriesData({})])).not.toContain(secret);
    writeText.mockRestore();
  });

  it('requires confirmation before revoking or cancelling and never offers actions on accepted memberships', async () => {
    session();
    const user = userEvent.setup();
    const deleted: string[] = [];
    const rows = [
      invitation('pending'),
      invitation('activation_pending'),
      invitation('accepted'),
    ];
    server.use(http.get(apiUrl('/invitations'), () => result(rows)),
      http.delete(apiUrl('/invitations/:id'), ({ params }) => {
        deleted.push(String(params.id));
        return result({});
      }));
    renderTeam();
    await user.click(screen.getByRole('tab', { name: /Invitations/ }));
    const table = within(await screen.findByRole('table', { name: 'Invitations' }));
    const acceptedRow = table.getByText('accepted@example.test').closest('tr')!;
    expect(within(acceptedRow).queryByRole('button')).toBeNull();

    await user.click(table.getByRole('button', { name: 'Revoke' }));
    const dialog = await screen.findByRole('dialog', { name: 'Revoke invitation?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(deleted).toHaveLength(0);
    await user.click(table.getByRole('button', { name: 'Revoke' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'Revoke invitation?' })).getByRole('button', { name: 'Revoke invitation' }));
    await waitFor(() => expect(deleted).toEqual(['pending']));
    expect(await screen.findByText('Invitation to pending@example.test cancelled.')).toBeVisible();
  });

  it('reissues only eligible invitations and prevents duplicate requests', async () => {
    session();
    const user = userEvent.setup();
    const gate = createDeferred();
    const bodies: unknown[] = [];
    server.use(
      http.get(apiUrl('/workspace/members'), () => result([makeUser({ email: 'member@example.test', joinedAt: '2026-01-01' })])),
      http.get(apiUrl('/invitations'), () => result([
        invitation('expired', { email: 'old@example.test' }),
        invitation('revoked', { email: 'member@example.test' }),
        invitation('pending', { email: 'active@example.test' }),
      ])),
      http.post(apiUrl('/invitations'), async ({ request }) => {
        bodies.push(await request.json());
        await gate.promise;
        return result({ invitation: invitation('pending', { email: 'old@example.test' }), invitationLink: link });
      })
    );
    renderTeam();
    await user.click(screen.getByRole('tab', { name: /Invitations/ }));
    const table = within(await screen.findByRole('table', { name: 'Invitations' }));
    expect(table.getAllByRole('button', { name: 'Reissue' })).toHaveLength(1);
    const reissue = table.getByRole('button', { name: 'Reissue' });
    fireEvent.click(reissue);
    fireEvent.click(reissue);
    await waitFor(() => expect(bodies).toEqual([{ email: 'old@example.test' }]));
    gate.resolve();
    expect(await screen.findByDisplayValue(link)).toBeVisible();
  });

  it('shows empty and error states with retry for both tables', async () => {
    session();
    const user = userEvent.setup();
    let attempts = 0;
    server.use(
      http.get(apiUrl('/workspace/members'), () => result([])),
      http.get(apiUrl('/invitations'), () => attempts++ ? result([]) : new HttpResponse(null, { status: 503 }))
    );
    renderTeam();
    expect(await screen.findByText('No active members.')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: /Invitations/ }));
    expect(await screen.findByText('Could not load invitations.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Retry invitations' }));
    expect(await screen.findByText('No invitations yet.')).toBeVisible();
  });

  it('opens an overlay dialog on narrow screens, restores focus and surfaces authorization errors', async () => {
    session();
    restoreMedia();
    const restore = stubMedia(false);
    const user = userEvent.setup();
    server.use(
      http.get(apiUrl('/invitations'), () => result([])),
      http.post(apiUrl('/invitations'), () => HttpResponse.json(
        { success: false, message: 'Admin role required', data: null },
        { status: 403 }
      ))
    );
    try {
      renderTeam();
      const trigger = screen.getByRole('button', { name: 'Invite member' });
      await user.click(trigger);
      const dialog = await screen.findByRole('dialog', { name: 'Invite member' });
      await user.type(within(dialog).getByLabelText('Recipient email'), 'new@example.test');
      await user.click(within(dialog).getByRole('button', { name: 'Generate invitation link' }));
      expect(await within(dialog).findByText('Admin role required')).toBeVisible();
      expect(screen.queryByDisplayValue(link)).toBeNull();
      fireEvent(dialog, new Event('cancel', { bubbles: true, cancelable: true }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Invite member' })).toBeNull());
      expect(trigger).toHaveFocus();
    } finally {
      restore();
      restoreMedia = stubMedia(true);
    }
  });
});
