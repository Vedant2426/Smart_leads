import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { it, expect } from 'vitest';
import { LeadsTable } from '../../src/components/leads/LeadsTable';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser } from '../fixtures/auth';
import { makeLead } from '../fixtures/leads';
import { createLeadsListHandler } from '../helpers/leadsApi';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

it('resolves assignee names and submits chosen workspace members on create and edit', async () => {
  const user = userEvent.setup();
  const admin = makeUser({ role: 'admin' });
  const member = makeUser({ id: '111111111111111111111111', name: 'Workspace assignee' });
  useAuthStore.getState().setAuth(admin, 'admin-token');
  const lead = makeLead({ assignedTo: member.id });
  const bodies: unknown[] = [];
  async function save({ request }: { request: Request }) {
    bodies.push(await request.json());
    return HttpResponse.json({ success: true, data: lead });
  }
  server.use(createLeadsListHandler([lead]), http.get(apiUrl('/workspace/members'), () => HttpResponse.json({ data: [admin, member] })),
    http.post(apiUrl('/leads'), save), http.put(apiUrl(`/leads/${lead._id}`), save));
  renderWithProviders(<LeadsTable />);
  expect(await screen.findByText(member.name)).toBeVisible();
  await user.click(screen.getByText('Add Lead'));
  await user.type(screen.getByLabelText('Full Name'), 'Assigned lead');
  await user.type(screen.getByLabelText('Email'), 'assigned@example.test');
  await user.selectOptions(screen.getByLabelText('Assigned to'), member.id);
  await user.click(screen.getByText('Create Lead'));
  await waitFor(() => expect(screen.queryByText('Create New Lead')).toBeNull());
  await user.click(screen.getByTitle('Edit'));
  await user.selectOptions(screen.getByLabelText('Assigned to'), admin.id);
  await user.click(screen.getByText('Save Changes'));
  await waitFor(() => expect(bodies).toEqual([expect.objectContaining({ assignedTo: member.id }), expect.objectContaining({ assignedTo: admin.id })]));
});

it('shows the sales assignee without querying the admin roster or offering reassignment', async () => {
  const sales = makeUser();
  useAuthStore.getState().setAuth(sales, 'sales-token');
  let requests = 0;
  server.use(createLeadsListHandler([makeLead({ assignedTo: sales.id })]), http.get(apiUrl('/workspace/members'), () => { requests++; return HttpResponse.json({ data: [] }); }));
  renderWithProviders(<LeadsTable />);
  expect(await within(await screen.findByRole('table', { name: 'Leads' })).findByText(sales.name)).toBeVisible();
  await userEvent.setup().click(screen.getByTitle('Edit'));
  expect(screen.queryByLabelText('Assigned to')).toBeNull();
  expect(requests).toBe(0);
});
