import { act, renderHook } from '@testing-library/react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LeadsTable } from '../../src/components/leads/LeadsTable';
import { useDebounce } from '../../src/hooks/useDebounce';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser } from '../fixtures/auth';
import { makeLead } from '../fixtures/leads';
import { createLeadsListHandler } from '../helpers/leadsApi';
import { renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function authenticate(role: 'admin' | 'sales') {
  act(() => {
    useAuthStore.getState().setAuth(makeUser({ role }), `synthetic-${role}-token`);
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('lead filtering and search debounce', () => {
  it('debounces changing values before emitting them', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }) => useDebounce(value, 300), {
      initialProps: { value: 'first' },
    });

    expect(result.current).toBe('first');

    rerender({ value: 'second' });
    expect(result.current).toBe('first');

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(result.current).toBe('first');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe('second');
  });

  it('sends status, source and sort filters to the API and clears them', async () => {
    const user = userEvent.setup();
    const requests: URL[] = [];
    const leads = [
      makeLead({ name: 'Qualified Referral', status: 'qualified', source: 'referral' }),
      makeLead({ name: 'New Website Lead', status: 'new', source: 'website' }),
    ];

    server.use(createLeadsListHandler(leads, { requests }));
    authenticate('admin');
    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Qualified Referral')).toBeInTheDocument();
    expect(await screen.findByText('New Website Lead')).toBeInTheDocument();
    requests.length = 0;

    const [statusSelect, sourceSelect, sortSelect] = screen.getAllByRole('combobox');

    await user.selectOptions(statusSelect, 'qualified');
    await waitFor(() => {
      expect(requests.at(-1)?.searchParams.get('status')).toBe('qualified');
    });

    await user.selectOptions(sourceSelect, 'referral');
    await waitFor(() => {
      expect(requests.at(-1)?.searchParams.get('source')).toBe('referral');
    });

    await user.selectOptions(sortSelect, 'oldest');
    await waitFor(() => {
      expect(requests.at(-1)?.searchParams.get('sort')).toBe('oldest');
    });

    expect(await screen.findByText('Qualified Referral')).toBeInTheDocument();
    expect(screen.queryByText('New Website Lead')).not.toBeInTheDocument();

    const clearButton = screen.getByRole('button', { name: /clear/i });
    requests.length = 0;
    await user.click(clearButton);

    await waitFor(() => {
      expect(requests.at(-1)?.searchParams.get('status')).toBeNull();
      expect(requests.at(-1)?.searchParams.get('source')).toBeNull();
      expect(requests.at(-1)?.searchParams.get('sort')).toBeNull();
    });
    expect(await screen.findByText('New Website Lead')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /clear/i })).not.toBeInTheDocument();
  });

  it('debounces search input before requesting matching leads', async () => {
    const user = userEvent.setup();
    const requests: URL[] = [];
    const leads = [
      makeLead({ name: 'Acme Synthetic Target', email: 'target@example.test' }),
      makeLead({ name: 'Other Synthetic Lead', email: 'other@example.test' }),
    ];

    server.use(createLeadsListHandler(leads, { requests }));
    authenticate('admin');
    renderWithProviders(<LeadsTable />);

    expect(await screen.findByText('Acme Synthetic Target')).toBeInTheDocument();
    requests.length = 0;

    const searchInput = screen.getByPlaceholderText(/search by name or email/i);
    await user.type(searchInput, 'Acme');
    expect(requests).toHaveLength(0);

    await waitFor(
      () => {
        expect(requests).toHaveLength(1);
        expect(requests[0].searchParams.get('search')).toBe('Acme');
      },
      { timeout: 2000 }
    );

    expect(await screen.findByText('Acme Synthetic Target')).toBeInTheDocument();
    expect(screen.queryByText('Other Synthetic Lead')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear/i }));
    await waitFor(() => {
      expect(requests.at(-1)?.searchParams.get('search')).toBeNull();
    });
    expect(await screen.findByText('Other Synthetic Lead')).toBeInTheDocument();
  });
});
