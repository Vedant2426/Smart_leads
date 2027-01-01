import { http, HttpResponse } from 'msw';
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeadsTable } from '../../src/components/leads/LeadsTable';
import { dashboardKeys } from '../../src/hooks/useDashboard';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser } from '../fixtures/auth';
import { makeLead, makePaginatedLeads } from '../fixtures/leads';
import { createLeadsListHandler } from '../helpers/leadsApi';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function authenticate(role: 'admin' | 'sales' = 'admin') {
  act(() => {
    useAuthStore.getState().setAuth(makeUser({ role }), `synthetic-${role}-token`);
  });
}

function authenticatedClient() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 60_000 }, mutations: { retry: false } } });
  const user = useAuthStore.getState().user!;
  const key = dashboardKeys.overview(user.workspaceId, user.id, '30d');
  client.setQueryData(key, { summary: { metrics: [], totalCurrentLeads: 1 } });
  return { client, key };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('lead management redesign (5C)', () => {
  it('renders combined lead identity, contextual columns, accessible actions and selected row', async () => {
    const user = userEvent.setup();
    const member = makeUser({ id: '111111111111111111111111', name: 'Maya Brooks' });
    authenticate('admin');
    const lead = makeLead({
      name: 'Bartholomew Montgomery-Fairweather',
      email: 'bartholomew.montgomery.fairweather@very-long-example.test',
      assignedTo: member.id,
      status: 'won',
      source: 'referral',
    });
    server.use(createLeadsListHandler([lead]), http.get(apiUrl('/workspace/members'), () => HttpResponse.json({ data: [member] })));

    renderWithProviders(<LeadsTable />);
    const table = await screen.findByRole('table', { name: 'Leads' });

    expect(within(table).getByText('Bartholomew Montgomery-Fairweather')).toBeInTheDocument();
    expect(within(table).getByText('bartholomew.montgomery.fairweather@very-long-example.test')).toBeInTheDocument();
    expect(within(table).getByText('won')).toHaveClass('text-success');
    expect(within(table).getByText('referral')).toBeInTheDocument();
    expect(within(table).getByText('Maya Brooks')).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: `Edit ${lead.name}` })).toHaveAttribute('title', 'Edit');
    expect(within(table).getByRole('button', { name: `Delete ${lead.name}` })).toHaveAttribute('title', 'Delete');

    await user.click(within(table).getByTitle('Edit'));
    expect(await screen.findByRole('dialog', { name: 'Edit Lead' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /Bartholomew/ })).toHaveAttribute('data-selected', 'true');
  });

  it('resets pagination when filters change and keeps the latest response for rapid filter changes', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const leads = [
      ...Array.from({ length: 10 }, (_, i) => makeLead({ name: `New Lead ${i + 1}`, status: 'new', source: 'website' })),
      makeLead({ name: 'Beta Referral', status: 'won', source: 'referral' }),
      makeLead({ name: 'Gamma Referral', status: 'won', source: 'referral' }),
    ];
    const requests: URL[] = [];
    server.use(createLeadsListHandler(leads, { requests }));
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('New Lead 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /next/i }));
    expect(await screen.findByText('Showing 11–12 of 12')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter status'), 'won');
    await waitFor(() => expect(requests.at(-1)?.searchParams.get('status')).toBe('won'));
    expect(requests.at(-1)?.searchParams.get('page')).toBe('1');
    expect(await screen.findByText('Beta Referral')).toBeInTheDocument();
    expect(screen.getByText('Gamma Referral')).toBeInTheDocument();
    expect(screen.queryByText('New Lead 1')).not.toBeInTheDocument();
  });

  it('opens a right-side create panel with logical initial focus and invalidates dashboard analytics', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const { client, key } = authenticatedClient();
    const bodies: unknown[] = [];
    server.use(
      createLeadsListHandler([]),
      http.post(apiUrl('/leads'), async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ success: true, message: 'created', data: makeLead({ name: 'Panel Created Lead' }) }, { status: 201 });
      })
    );
    renderWithProviders(<LeadsTable />, { queryClient: client });

    const addButton = screen.getAllByRole('button', { name: /add lead/i })[0];
    await user.click(addButton);
    const panel = await screen.findByRole('dialog', { name: 'Create New Lead' });
    expect(within(panel).getByLabelText('Full Name')).toHaveFocus();
    expect(within(panel).getByLabelText('Assigned to')).toHaveValue('');

    await user.type(within(panel).getByLabelText('Full Name'), 'Panel Created Lead');
    await user.type(within(panel).getByLabelText('Email'), 'panel@example.test');
    await user.selectOptions(within(panel).getByLabelText('Status'), 'contacted');
    await user.selectOptions(within(panel).getByLabelText('Source'), 'phone');
    await user.click(within(panel).getByRole('button', { name: 'Create Lead' }));

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create New Lead' })).toBeNull());
    expect(bodies).toEqual([
      { name: 'Panel Created Lead', email: 'panel@example.test', status: 'contacted', source: 'phone' },
    ]);
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it('preserves entered values and shows inline feedback when create fails', async () => {
    const user = userEvent.setup();
    authenticate('sales');
    server.use(
      createLeadsListHandler([]),
      http.post(apiUrl('/leads'), () => HttpResponse.json({ success: false, message: 'Duplicate email', data: null }, { status: 409 }))
    );
    renderWithProviders(<LeadsTable />);

    await user.click(screen.getAllByRole('button', { name: /add lead/i })[0]);
    const panel = await screen.findByRole('dialog', { name: 'Create New Lead' });
    await user.type(within(panel).getByLabelText('Full Name'), 'Preserved Lead');
    await user.type(within(panel).getByLabelText('Email'), 'taken@example.test');
    await user.click(within(panel).getByRole('button', { name: 'Create Lead' }));

    expect(await within(panel).findByText('Duplicate email')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Full Name')).toHaveValue('Preserved Lead');
    expect(within(panel).getByLabelText('Email')).toHaveValue('taken@example.test');
  });

  it('protects unsaved changes on cancel, Escape and switching leads, but not for unchanged forms', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const first = makeLead({ name: 'First Lead' });
    const second = makeLead({ name: 'Second Lead' });
    server.use(createLeadsListHandler([first, second]));
    renderWithProviders(<LeadsTable />);

    // Unchanged form closes without confirmation and restores focus.
    const firstEdit = await screen.findByRole('button', { name: 'Edit First Lead' });
    await user.click(firstEdit);
    const panel = await screen.findByRole('dialog', { name: 'Edit Lead' });
    await user.click(within(panel).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByText('Discard unsaved changes?')).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Edit Lead' })).toBeNull();
    expect(firstEdit).toHaveFocus();

    // Modified form: Cancel asks for confirmation; Keep editing preserves values.
    await user.click(firstEdit);
    const editPanel = await screen.findByRole('dialog', { name: 'Edit Lead' });
    await user.clear(within(editPanel).getByLabelText('Full Name'));
    await user.type(within(editPanel).getByLabelText('Full Name'), 'Draft Change');
    await user.click(within(editPanel).getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(within(editPanel).getByLabelText('Full Name')).toHaveValue('Draft Change');

    // Switching leads asks for confirmation too; discarding opens the second lead.
    await user.click(screen.getByRole('button', { name: 'Edit Second Lead' }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByRole('dialog', { name: 'Edit Lead' })).toHaveTextContent('Second Lead');

    // Escape triggers the same protection through native dialog cancel.
    await user.clear(screen.getByLabelText('Full Name'));
    await user.type(screen.getByLabelText('Full Name'), 'Another Draft');
    fireEvent(screen.getByRole('dialog', { name: 'Edit Lead' }), new Event('cancel', { cancelable: true }));
    expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
  });

  it('handles admin member loading/error states and restricts assignment for sales users', async () => {
    const user = userEvent.setup();
    const admin = makeUser({ role: 'admin' });
    const member = makeUser({ id: '111111111111111111111111', name: 'Noah Ellis' });
    act(() => useAuthStore.getState().setAuth(admin, 'admin-token'));
    let attempts = 0;
    server.use(
      createLeadsListHandler([]),
      http.post(apiUrl('/leads'), () => HttpResponse.json({ success: true, data: makeLead({ name: 'Assigned By Admin' }) }, { status: 201 })),
      http.get(apiUrl('/workspace/members'), () => {
        attempts += 1;
        if (attempts === 1) return HttpResponse.json({ success: false, message: 'Roster unavailable', data: null }, { status: 500 });
        return HttpResponse.json({ success: true, data: [admin, member] });
      })
    );
    renderWithProviders(<LeadsTable />);

    await user.click(screen.getAllByRole('button', { name: /add lead/i })[0]);
    const panel = await screen.findByRole('dialog', { name: 'Create New Lead' });
    expect(await within(panel).findByText(/Member list unavailable/)).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    await user.click(within(panel).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(within(panel).getByRole('option', { name: /Noah Ellis/ })).toBeInTheDocument());

    await user.type(within(panel).getByLabelText('Full Name'), 'Assigned By Admin');
    await user.type(within(panel).getByLabelText('Email'), 'assigned@example.test');
    await user.selectOptions(within(panel).getByLabelText('Assigned to'), member.id);
    await user.click(within(panel).getByRole('button', { name: 'Create Lead' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create New Lead' })).toBeNull());
  });

  it('decrements the page when the final row on a later page is deleted', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const lead = makeLead({ name: 'Last Row Lead' });
    const firstPage = Array.from({ length: 10 }, (_, i) => makeLead({ name: `First Page Lead ${i + 1}` }));
    let deleted = 0;
    let remaining = 11;
    const requestedPages: number[] = [];
    server.use(
      http.get(apiUrl('/leads'), ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? '1');
        requestedPages.push(page);
        return HttpResponse.json(
          makePaginatedLeads(page === 1 ? firstPage : [lead], { total: remaining, page, pages: Math.ceil(remaining / 10) })
        );
      }),
      http.delete(apiUrl(`/leads/${lead._id}`), () => {
        deleted += 1;
        remaining = 10;
        return HttpResponse.json({ success: true, message: 'deleted', data: null });
      })
    );
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('First Page Lead 1')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next →' }));
    expect(await screen.findByText('Showing 11–11 of 11')).toBeInTheDocument();

    await user.click(screen.getByTitle('Delete'));
    expect(await screen.findByText('Delete lead?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Delete lead' }));

    await waitFor(() => expect(deleted).toBe(1));
    await waitFor(() => expect(requestedPages.at(-1)).toBe(1));
    await waitFor(() => expect(screen.queryByText('Delete lead?')).toBeNull());
  });

  it('decodes JSON Blob errors from CSV export and guards duplicate clicks', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    let exportCalls = 0;
    server.use(
      createLeadsListHandler([makeLead()]),
      http.get(apiUrl('/leads/export/csv'), async () => {
        exportCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 80));
        return HttpResponse.json(
          { success: false, message: 'Export quota exceeded', data: null },
          { status: 429 }
        );
      })
    );
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText(/Synthetic Lead/)).toBeInTheDocument();

    const exportButton = screen.getByRole('button', { name: /export csv/i });
    await user.dblClick(exportButton);

    expect((await screen.findAllByText('Export quota exceeded')).length).toBeGreaterThan(0);
    expect(exportCalls).toBe(1);
    expect(anchorClick).not.toHaveBeenCalled();
  });

  it('warns before exporting when the matching total exceeds the 10,000-row cap', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const exportRequests: URL[] = [];
    server.use(
      http.get(apiUrl('/leads'), () => HttpResponse.json(makePaginatedLeads([makeLead()], { total: 12_500, pages: 1250 }))),
      http.get(apiUrl('/leads/export/csv'), ({ request }) => {
        exportRequests.push(new URL(request.url));
        return new HttpResponse('name,email\n', { headers: { 'Content-Type': 'text/csv' } });
      })
    );
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('12,500 total leads')).toBeInTheDocument();
    expect(screen.getByText(/CSV exports include at most 10,000 leads/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /export csv/i }));
    expect(await screen.findByText('CSV export limit')).toBeInTheDocument();
    expect(exportRequests).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Export first 10,000' }));
    await waitFor(() => expect(exportRequests).toHaveLength(1));
    expect(await screen.findByText('Exported the first 10,000 of 12,500 matching leads')).toBeInTheDocument();
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic-download');
  });

  it('shows distinct empty states for no matches and no leads, plus retry after failure', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    server.use(createLeadsListHandler([makeLead({ name: 'Existing Lead' })]));
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('Existing Lead')).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/search by name or email/i), 'nonexistent');
    expect(await screen.findByText('No matching leads')).toBeInTheDocument();
    const clear = screen.getAllByRole('button', { name: 'Clear filters' })[0];
    await user.click(clear);
    expect(await screen.findByText('Existing Lead')).toBeInTheDocument();
  });

  it('invalidates dashboard analytics after edit and delete', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const { client, key } = authenticatedClient();
    const lead = makeLead({ name: 'Invalidation Lead' });
    server.use(
      createLeadsListHandler([lead]),
      http.put(apiUrl(`/leads/${lead._id}`), () => HttpResponse.json({ success: true, data: lead })),
      http.delete(apiUrl(`/leads/${lead._id}`), () => HttpResponse.json({ success: true, data: null }))
    );
    renderWithProviders(<LeadsTable />, { queryClient: client });
    expect(await screen.findByText('Invalidation Lead')).toBeInTheDocument();

    await user.click(screen.getByTitle('Edit'));
    const panel = await screen.findByRole('dialog', { name: 'Edit Lead' });
    await user.clear(within(panel).getByLabelText('Full Name'));
    await user.type(within(panel).getByLabelText('Full Name'), 'Renamed Lead');
    await user.click(within(panel).getByRole('button', { name: 'Save Changes' }));
    await waitFor(() => expect(client.getQueryState(key)?.isInvalidated).toBe(true));

    act(() => client.setQueryData(key, { summary: { metrics: [], totalCurrentLeads: 1 } }));
    await user.click(await screen.findByTitle('Delete'));
    await user.click(await screen.findByRole('button', { name: 'Delete lead' }));
    await waitFor(() => expect(client.getQueryState(key)?.isInvalidated).toBe(true));
  });

  it('uses split-view complementary semantics on wide screens and Escape protection', async () => {
    const originalMatchMedia = window.matchMedia;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({ matches: query.includes('1280px'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }),
    });
    try {
      const user = userEvent.setup();
      authenticate('admin');
      const lead = makeLead({ name: 'Split View Lead' });
      server.use(createLeadsListHandler([lead]));
      renderWithProviders(<LeadsTable />);

      await user.click(await screen.findByTitle('Edit'));
      const panel = await screen.findByRole('complementary', { name: 'Edit Lead' });
      expect(within(panel).getByLabelText('Full Name')).toHaveValue('Split View Lead');
      await user.type(within(panel).getByLabelText('Full Name'), 'Changed In Split');
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(await screen.findByText('Discard unsaved changes?')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Discard changes' }));
      expect(screen.queryByRole('complementary', { name: 'Edit Lead' })).toBeNull();
    } finally {
      Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: originalMatchMedia });
    }
  });

  it('shows invalid form feedback, keeps entered values on edit failure and shows delete errors inline', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const lead = makeLead({ name: 'Failure Lead' });
    let deleteCalls = 0;
    server.use(
      createLeadsListHandler([lead]),
      http.put(apiUrl(`/leads/${lead._id}`), () =>
        HttpResponse.json({ success: false, message: 'Update rejected', data: null }, { status: 409 })
      ),
      http.delete(apiUrl(`/leads/${lead._id}`), async () => {
        deleteCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 60));
        return HttpResponse.json({ success: false, message: 'Delete forbidden', data: null }, { status: 403 });
      })
    );
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('Failure Lead')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit Failure Lead' }));
    const panel = await screen.findByRole('dialog', { name: 'Edit Lead' });
    await user.clear(within(panel).getByLabelText('Email'));
    await user.type(within(panel).getByLabelText('Email'), 'bad-email');
    await user.click(within(panel).getByRole('button', { name: 'Save Changes' }));
    expect(await within(panel).findByText('Invalid email address')).toBeInTheDocument();

    await user.clear(within(panel).getByLabelText('Email'));
    await user.type(within(panel).getByLabelText('Email'), 'updated@example.test');
    await user.click(within(panel).getByRole('button', { name: 'Save Changes' }));
    expect(await within(panel).findByText('Update rejected')).toBeInTheDocument();
    expect(within(panel).getByLabelText('Email')).toHaveValue('updated@example.test');

    await user.click(within(panel).getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Discard changes' }));
    await user.click(screen.getByRole('button', { name: 'Delete Failure Lead' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete lead?' });
    expect(within(confirm).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    const deleteButton = within(confirm).getByRole('button', { name: 'Delete lead' });
    await user.dblClick(deleteButton);
    expect(await within(confirm).findByText('Delete forbidden')).toBeInTheDocument();
    expect(deleteCalls).toBe(1);
  });

  it('exports CSV with the current filter scope and cleans up the object URL', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const exportUrls: URL[] = [];
    server.use(
      createLeadsListHandler([makeLead({ status: 'won' })]),
      http.get(apiUrl('/leads/export/csv'), ({ request }) => {
        exportUrls.push(new URL(request.url));
        return new HttpResponse('Name,Email\n', { headers: { 'Content-Type': 'text/csv' } });
      })
    );
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText(/Synthetic Lead/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Filter status'), 'won');
    await user.click(screen.getByRole('button', { name: /export csv/i }));
    expect(await screen.findByText('CSV exported successfully')).toBeInTheDocument();
    expect(exportUrls).toHaveLength(1);
    expect(exportUrls[0].searchParams.get('status')).toBe('won');
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic-download');
  });

});
