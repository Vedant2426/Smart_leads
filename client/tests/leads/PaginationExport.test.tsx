import { http, HttpResponse } from 'msw';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LeadsTable } from '../../src/components/leads/LeadsTable';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser } from '../fixtures/auth';
import { makeLead } from '../fixtures/leads';
import { createLeadsListHandler } from '../helpers/leadsApi';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function authenticate(role: 'admin' | 'sales') {
  act(() => {
    useAuthStore.getState().setAuth(makeUser({ role }), `synthetic-${role}-token`);
  });
}

describe('lead pagination and CSV export', () => {
  it('requests the next page and updates the displayed range', async () => {
    const user = userEvent.setup();
    const requests: URL[] = [];
    const leads = Array.from({ length: 12 }, (_, index) =>
      makeLead({
        name: `Paged Synthetic Lead ${index + 1}`,
        email: `paged-${index + 1}@example.test`,
        createdAt: new Date(2026, 0, index + 1).toISOString(),
      })
    );

    server.use(createLeadsListHandler(leads, { requests }));
    authenticate('admin');
    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Paged Synthetic Lead 12')).toBeInTheDocument();
    expect(screen.getByText('Showing 1–10 of 12')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /prev/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /next/i }));

    await waitFor(() => {
      expect(requests.at(-1)?.searchParams.get('page')).toBe('2');
    });
    expect(await screen.findByText('Showing 11–12 of 12')).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next/i })).toBeDisabled();
    expect(screen.getByText('Paged Synthetic Lead 1')).toBeInTheDocument();
    expect(screen.queryByText('Paged Synthetic Lead 12')).not.toBeInTheDocument();
  });

  it('exports filtered CSV data and downloads it with a dated filename', async () => {
    const user = userEvent.setup();
    const exportRequests: URL[] = [];
    const lead = makeLead({ name: 'Export Synthetic Lead', status: 'qualified' });
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
      () => undefined
    );

    server.use(
      createLeadsListHandler([lead]),
      http.get(apiUrl('/leads/export/csv'), ({ request }) => {
        exportRequests.push(new URL(request.url));
        return new HttpResponse('name,email\nExport Synthetic Lead,export@example.test\n', {
          headers: {
            'Content-Type': 'text/csv',
            'Content-Disposition': 'attachment; filename=leads.csv',
          },
        });
      })
    );

    authenticate('sales');
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('Export Synthetic Lead')).toBeInTheDocument();

    const [statusSelect] = screen.getAllByRole('combobox');
    await user.selectOptions(statusSelect, 'qualified');
    await user.click(screen.getByRole('button', { name: /export csv/i }));

    await waitFor(() => {
      expect(exportRequests).toHaveLength(1);
    });
    expect(exportRequests[0].searchParams.get('status')).toBe('qualified');

    expect(window.URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(window.URL.createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(window.URL.revokeObjectURL).toHaveBeenCalledWith('blob:synthetic-download');
    expect(await screen.findByText('CSV exported successfully')).toBeInTheDocument();
    expect(anchorClick.mock.instances[0]).toBeInstanceOf(HTMLAnchorElement);
  });

  it('shows an export error without crashing or downloading a file', async () => {
    const user = userEvent.setup();
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(
      () => undefined
    );

    server.use(
      createLeadsListHandler([makeLead({ name: 'Export Error Lead' })]),
      http.get(apiUrl('/leads/export/csv'), () => HttpResponse.error())
    );

    authenticate('admin');
    renderWithProviders(<LeadsTable />);
    expect(await screen.findByText('Export Error Lead')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /export csv/i }));

    expect(
      await screen.findByText('Network error — please check your connection')
    ).toBeInTheDocument();
    expect(anchorClick).not.toHaveBeenCalled();
    expect(window.URL.createObjectURL).not.toHaveBeenCalled();
  });
});
