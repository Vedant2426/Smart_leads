import { http, HttpResponse } from 'msw';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LeadsTable } from '../../src/components/leads/LeadsTable';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser } from '../fixtures/auth';
import { makeLead, makePaginatedLeads } from '../fixtures/leads';
import { createDeferred } from '../helpers/async';
import { createLeadsListHandler } from '../helpers/leadsApi';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function authenticate(role: 'admin' | 'sales') {
  act(() => {
    useAuthStore.getState().setAuth(
      makeUser({ role, name: `Synthetic ${role} user` }),
      `synthetic-${role}-token`
    );
  });
}

describe('LeadsTable', () => {
  it('shows a loading state while the list request is pending', async () => {
    const user = userEvent.setup();
    const gate = createDeferred();

    server.use(
      http.get(apiUrl('/leads'), async () => {
        await gate.promise;
        return HttpResponse.json(makePaginatedLeads([makeLead()]));
      })
    );

    authenticate('admin');
    renderWithProviders(<LeadsTable />);

    expect(screen.getByText('Loading leads…')).toBeInTheDocument();

    gate.resolve();
    expect(await screen.findByText(/Synthetic Lead/)).toBeInTheDocument();
    expect(user).toBeDefined();
  });

  it('shows an error state and retries the request when requested', async () => {
    const user = userEvent.setup();
    const lead = makeLead({ name: 'Recovered Synthetic Lead', email: 'recovered@example.test' });
    let attempts = 0;

    server.use(
      http.get(apiUrl('/leads'), () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(
            { success: false, message: 'Database unavailable', data: null },
            { status: 500 }
          );
        }
        return HttpResponse.json(makePaginatedLeads([lead]));
      })
    );

    authenticate('admin');
    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Failed to load leads')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry/i }));

    expect(await screen.findByText('Recovered Synthetic Lead')).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it('shows the empty state with creation affordances for permitted roles', async () => {
    server.use(createLeadsListHandler([]));

    authenticate('admin');
    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('No leads yet')).toBeInTheDocument();
    expect(screen.getByText('0 total leads')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /add lead/i })).toHaveLength(2);
    expect(screen.getByRole('button', { name: /export csv/i })).toBeInTheDocument();
  });

  it('renders loaded lead details', async () => {
    const lead = makeLead({
      name: 'Ada Synthetic',
      email: 'ada@example.test',
      status: 'qualified',
      source: 'referral',
    });

    server.use(createLeadsListHandler([lead]));

    authenticate('sales');
    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Ada Synthetic')).toBeInTheDocument();
    expect(screen.getByText('ada@example.test')).toBeInTheDocument();
    expect(screen.getByText('qualified')).toBeInTheDocument();
    expect(screen.getByText('referral')).toBeInTheDocument();
    expect(screen.getByText('1 total leads')).toBeInTheDocument();
    expect(screen.getByTitle('Edit')).toBeInTheDocument();
    expect(screen.queryByTitle('Delete')).not.toBeInTheDocument();
  });

  it('shows delete controls to admins and hides them from sales users', async () => {
    const leads = [makeLead({ name: 'Role Controlled Lead' })];
    server.use(createLeadsListHandler(leads));

    authenticate('admin');
    const view = renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Role Controlled Lead')).toBeInTheDocument();
    expect(screen.getByTitle('Delete')).toBeInTheDocument();
    expect(screen.getByTitle('Edit')).toBeInTheDocument();
    view.unmount();

    authenticate('sales');
    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Role Controlled Lead')).toBeInTheDocument();
    expect(screen.getByTitle('Edit')).toBeInTheDocument();
    expect(screen.queryByTitle('Delete')).not.toBeInTheDocument();
  });

  it('hides restricted actions and shows errors as accessible text', async () => {
    server.use(createLeadsListHandler([makeLead({ name: 'Visible Lead' })]));
    act(() => {
      useAuthStore.setState({ user: null, token: null, isAuthenticated: false });
    });

    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Visible Lead')).toBeInTheDocument();
    expect(screen.queryByTitle('Edit')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Delete')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add lead/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /export csv/i })).not.toBeInTheDocument();

    await waitFor(() => expect(screen.queryByText('Loading leads…')).not.toBeInTheDocument());
  });
});
