import { screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useLocation } from 'react-router-dom';
import { it, expect } from 'vitest';
import AcceptInvitationPage from '../../src/pages/AcceptInvitationPage';
import { useAuthStore } from '../../src/store/authStore';
import { makeAuthResponse } from '../fixtures/auth';
import { apiUrl, createTestQueryClient, renderWithProviders } from '../helpers/render';
import { createDeferred } from '../helpers/async';
import { server } from '../setup/server';

const token = 'a'.repeat(64);
const details = { email: 'new@example.test', workspaceName: 'Sample team', expiresAt: '2030-01-01T12:00:00Z' };
const validate = apiUrl('/invitations/validate');
const accept = apiUrl('/invitations/accept');
const valid = () => HttpResponse.json({ success: true, data: details });
function Location() { return <output data-testid="search">{useLocation().search}</output>; }
function open(value = token) {
  const queryClient = createTestQueryClient();
  renderWithProviders(<><AcceptInvitationPage /><Location /></>, { route: `/accept-invitation?token=${value}`, queryClient });
  return queryClient;
}

it.each([[410, 'Invitation has expired'], [410, 'Invitation has already been accepted'], [410, 'Invitation has been revoked'], [404, 'Invalid invitation link.']] as const)('handles %i: %s', async (status, message) => {
  server.use(http.post(validate, () => HttpResponse.json({ success: false, message }, { status })));
  open();
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(screen.getByTestId('search')).toBeEmptyDOMElement();
});

it('rejects malformed tokens locally', () => {
  open('malformed');
  expect(screen.getByRole('alert')).toHaveTextContent('Invalid invitation');
});

it('allows retry after service failure and preserves the current session until explicit sign-out', async () => {
  const auth = makeAuthResponse();
  useAuthStore.getState().setAuth(auth.user, auth.token, auth.workspace);
  let calls = 0;
  server.use(http.post(validate, ({ request }) => {
    expect(request.headers.get('authorization')).toBeNull();
    return calls++ ? valid() : HttpResponse.error();
  }));
  open();
  const user = userEvent.setup();
  await user.click(await screen.findByText('Retry validation'));
  expect(await screen.findByText('Sign out and continue')).toBeVisible();
  expect(screen.queryByLabelText('Password')).toBeNull();
  expect(useAuthStore.getState().token).toBe(auth.token);
  await user.click(screen.getByText('Sign out and continue'));
  expect(await screen.findByLabelText('Password')).toBeVisible();
});

it('recovers with the original password, prevents duplicate submissions and never caches the invitation secret', async () => {
  const gate = createDeferred();
  const bodies: unknown[] = [];
  server.use(http.post(validate, async ({ request }) => {
    expect(await request.json()).toEqual({ token });
    return valid();
  }), http.post(accept, async ({ request }) => {
    bodies.push(await request.json());
    if (bodies.length === 1) return HttpResponse.json({ message: token }, { status: 401 });
    await gate.promise;
    return HttpResponse.json({ success: true, data: makeAuthResponse() }, { status: 201 });
  }));
  const client = open();
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Full name'), 'Test Member');
  const input = screen.getByLabelText('Password');
  await user.type(input, 'Mismatch123');
  const button = screen.getByText('Accept invitation');
  await user.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('original password');
  expect(screen.getByRole('alert')).not.toHaveTextContent(token);
  await user.clear(input);
  await user.type(input, 'Original123');
  const form = button.closest('form')!;
  fireEvent.submit(form);
  fireEvent.submit(form);
  await waitFor(() => expect(bodies).toHaveLength(2));
  expect(bodies[1]).toEqual({ token, name: 'Test Member', password: 'Original123' });
  gate.resolve();
  expect(await screen.findByText('Registration complete')).toBeVisible();
  expect(bodies).toHaveLength(2);
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  await user.click(screen.getByText('Continue to workspace'));
  expect(useAuthStore.getState().token).toBe(makeAuthResponse().token);
  expect(JSON.stringify([localStorage, sessionStorage, client.getQueriesData({}), client.getMutationCache().getAll()])).not.toContain(token);
});
