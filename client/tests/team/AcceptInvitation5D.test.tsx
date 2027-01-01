import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import AcceptInvitationPage from '../../src/pages/AcceptInvitationPage';
import { apiUrl, createTestQueryClient, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

const token = 'd'.repeat(64);
const details = { email: 'invited.long.address@example.test', workspaceName: 'Synthetic Team', expiresAt: '2030-01-01T12:00:00Z' };
const validate = apiUrl('/invitations/validate');
const accept = apiUrl('/invitations/accept');
const valid = () => HttpResponse.json({ success: true, data: details });

function open(value = token) {
  renderWithProviders(<AcceptInvitationPage />, {
    route: `/accept-invitation?token=${value}`,
    queryClient: createTestQueryClient(),
  });
}

it('shows branding, workspace details and field validation before accepting', async () => {
  server.use(http.post(validate, () => valid()));
  open();
  const user = userEvent.setup();
  expect(screen.getByLabelText('Smart Leads')).toBeVisible();
  expect(await screen.findByText('Synthetic Team')).toBeVisible();
  expect(screen.getByText(details.email)).toBeVisible();
  expect(screen.getByText(/Expires 01 Jan 2030, 12:00 UTC/)).toBeVisible();
  expect(screen.getByRole('heading', { name: /Join Synthetic Team/ })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Accept invitation' }));
  expect(await screen.findByText('Enter at least 2 characters.')).toBeVisible();
  expect(screen.getByText('Use at least 8 characters.')).toBeVisible();
});

it.each([
  [409, 'An account with this email already exists'],
  [429, 'Too many attempts'],
])('reports %i acceptance errors without losing the form', async (status, text) => {
  server.use(http.post(validate, () => valid()),
    http.post(accept, () => HttpResponse.json({ success: false, message: 'Denied', data: null }, { status })));
  open();
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Full name'), 'New Member');
  await user.type(screen.getByLabelText('Password'), 'Original123');
  await user.click(screen.getByRole('button', { name: 'Accept invitation' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(text);
  expect(screen.getByLabelText('Full name')).toHaveValue('New Member');
  expect(screen.getByRole('button', { name: 'Accept invitation' })).toBeEnabled();
});
