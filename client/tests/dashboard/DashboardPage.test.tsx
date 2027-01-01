import { http, HttpResponse } from 'msw';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/store/authStore';
import { makeUser } from '../fixtures/auth';
import { makeDashboardForRange, makeDashboardOverview } from '../fixtures/dashboard';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';
import DashboardPage from '../../src/pages/DashboardPage';

function authenticate(role: 'admin' | 'sales' = 'admin') {
  act(() => {
    useAuthStore.getState().setAuth(
      makeUser({ id: 'u1', role, name: role === 'admin' ? 'Alex Admin' : 'Sam Sales', workspaceId: 'w1' }),
      `synthetic-${role}-token`,
      { id: 'w1', name: 'Acme Workspace' }
    );
  });
}

function renderDashboard() {
  return renderWithProviders(
    <Routes>
      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/leads" element={<div>Leads page</div>} />
      <Route path="/login" element={<div>Login page</div>} />
    </Routes>,
    { route: '/dashboard' }
  );
}

describe('DashboardPage', () => {
  it('renders real-shaped API data with default 30d range', async () => {
    authenticate('admin');
    const requests: string[] = [];
    server.use(http.get(apiUrl('/dashboard/overview'), ({ request }) => {
      requests.push(new URL(request.url).searchParams.get('range') || '');
      return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview() });
    }));

    renderDashboard();

    expect((await screen.findAllByText('Overview')).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Date range')).toHaveValue('30d');
    expect(await screen.findByText('Jane Smith')).toBeInTheDocument();
    expect(screen.getAllByText('120').length).toBeGreaterThan(0);
    expect(screen.getByText('+20% vs prior period')).toBeInTheDocument();
    expect(screen.getByText('-20% vs prior period')).toBeInTheDocument();
    expect(screen.getByText('New vs prior period')).toBeInTheDocument();
    expect(screen.getByText('0% vs prior period')).toBeInTheDocument();
    expect(screen.getByText('Jane Smith')).toBeInTheDocument();
    expect(screen.getByText('Bob Lee')).toBeInTheDocument();
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Recent leads' })).toBeVisible();
    expect(requests).toEqual(['30d']);
  });

  it('keeps all lead fields on phones and exposes the full trend beyond visible tick labels', async () => {
    const media = window.matchMedia('');
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...media, matches: query.includes('width <') }));
    authenticate();
    const points = Array.from({ length: 30 }, (_, i) => ({
      date: `2026-04-${String(i + 1).padStart(2, '0')}`, label: `Apr ${i + 1}`, count: i,
    }));
    server.use(http.get(apiUrl('/dashboard/overview'), () => HttpResponse.json({
      data: makeDashboardOverview({ trend: { bucket: 'day', points } }),
    })));
    renderDashboard();
    const list = await screen.findByRole('list', { name: 'Recent leads' });
    const first = within(list).getAllByRole('listitem')[0];
    for (const detail of ['Jane Smith', 'New', 'Website', 'Alex Admin', '15 Apr 2026']) {
      expect(first).toHaveTextContent(detail);
    }
    expect(screen.queryByRole('table', { name: 'Recent leads' })).toBeNull();
    const trend = screen.getByRole('table', { name: 'Leads over time data' });
    expect(within(trend).getAllByRole('row')).toHaveLength(31);
    const slider = screen.getByRole('slider', { name: 'Trend details' });
    fireEvent.change(slider, { target: { value: '29' } });
    expect(slider).toHaveAttribute('aria-valuetext', 'Apr 30: 29');
  });

  it('changes date range and refetches', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    const requests: string[] = [];
    server.use(http.get(apiUrl('/dashboard/overview'), ({ request }) => {
      const range = (new URL(request.url).searchParams.get('range') || '30d') as '7d'|'30d'|'90d'|'all';
      requests.push(range);
      return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardForRange(range) });
    }));

    renderDashboard();
    expect((await screen.findAllByText('120')).length).toBeGreaterThan(0);
    await user.selectOptions(screen.getByLabelText('Date range'), '7d');
    await waitFor(() => expect(requests).toContain('7d'));
    await user.selectOptions(screen.getByLabelText('Date range'), 'all');
    await waitFor(() => expect(requests).toContain('all'));
    expect(screen.queryByText('No previous period')).not.toBeInTheDocument();
    expect(requests).toEqual(expect.arrayContaining(['30d', '7d', 'all']));
  });

  it('shows loading state then empty workspace state', async () => {
    authenticate('admin');
    let resolve!: (v: unknown) => void;
    const pending = new Promise((r) => { resolve = r; });
    server.use(http.get(apiUrl('/dashboard/overview'), async () => {
      await pending;
      return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview({
        summary: {
          metrics: [
            { key: 'total', label: 'Total leads', definition: '', value: 0, comparison: { current: 0, previous: 0, percentageChange: 0 } },
            { key: 'new', label: 'New', definition: '', value: 0, comparison: { current: 0, previous: 0, percentageChange: 0 } },
            { key: 'contacted', label: 'Contacted', definition: '', value: 0, comparison: { current: 0, previous: 0, percentageChange: 0 } },
            { key: 'converted', label: 'Converted', definition: '', value: 0, comparison: { current: 0, previous: 0, percentageChange: 0 } },
          ],
          totalCurrentLeads: 0,
        },
        trend: { bucket: 'day', points: [] },
        sources: { total: 0, items: [] },
        recentLeads: { items: [] },
      }) });
    }));

    renderDashboard();
    expect(screen.getAllByLabelText('Loading value').length).toBeGreaterThan(0);
    resolve(null);
    expect(await screen.findByText('No leads yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add your first lead/i })).toBeInTheDocument();
  });

  it('shows error state and retries', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    let attempts = 0;
    server.use(http.get(apiUrl('/dashboard/overview'), () => {
      attempts++;
      if (attempts === 1) return HttpResponse.json({ success: false, message: 'boom', data: null }, { status: 500 });
      return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview() });
    }));

    renderDashboard();
    expect((await screen.findAllByRole('alert')).some(el => el.textContent?.includes('boom') || el.textContent?.includes('status code 500'))).toBe(true);
    await user.click(screen.getByRole('button', { name: /retry/i }));
    expect((await screen.findAllByText('120')).length).toBeGreaterThan(0);
    expect(attempts).toBe(2);
  });

  it('opens add lead modal and invalidates dashboard on success', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    let overviewCalls = 0;
    server.use(
      http.get(apiUrl('/dashboard/overview'), () => {
        overviewCalls++;
        return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview() });
      }),
      http.post(apiUrl('/leads'), async ({ request }) => {
        const body = await request.json() as Record<string, unknown>;
        return HttpResponse.json({ success: true, message: 'created', data: { _id: 'n1', workspaceId: 'w1', createdBy: 'u1', assignedTo: 'u1', ...body, createdAt: '2026-04-15T00:00:00Z', updatedAt: '2026-04-15T00:00:00Z' } });
      }),
      http.get(apiUrl('/leads'), () => HttpResponse.json({ success: true, data: [], pagination: { total: 0, page: 1, pages: 1, limit: 10 } }))
    );

    renderDashboard();
    expect((await screen.findAllByText('120')).length).toBeGreaterThan(0);
    const callsBefore = overviewCalls;
    await user.click(screen.getByRole('button', { name: /add lead/i }));
    expect(await screen.findByRole('dialog', { name: /create new lead/i })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Full Name'), 'New Person');
    await user.type(screen.getByLabelText('Email'), 'new@example.test');
    await user.click(screen.getByRole('button', { name: /^create lead$/i }));
    await waitFor(() => expect(overviewCalls).toBeGreaterThan(callsBefore));
  });

  it('shows admin navigation and hides Team for sales', async () => {
    authenticate('admin');
    server.use(http.get(apiUrl('/dashboard/overview'), () => HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview() })));
    const view = renderDashboard();
    expect((await screen.findAllByText('Overview')).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'Team' }).length).toBeGreaterThan(0);
    view.unmount();

    authenticate('sales');
    renderDashboard();
    expect((await screen.findAllByText('Overview')).length).toBeGreaterThan(0);
    expect(screen.queryAllByRole('link', { name: 'Team' })).toHaveLength(0);
  });

  it('logs out and clears session', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    server.use(http.get(apiUrl('/dashboard/overview'), () => HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview() })));
    renderDashboard();
    expect((await screen.findAllByText('Overview')).length).toBeGreaterThan(0);
    await user.click(screen.getAllByRole('button', { name: /sign out/i })[0]);
    expect(await screen.findByText('Login page')).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });


  it('shows empty-period state with View all time action (workspace has leads)', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    server.use(http.get(apiUrl('/dashboard/overview'), ({ request }) => {
      const range = (new URL(request.url).searchParams.get('range') || '30d') as '7d'|'30d'|'90d'|'all';
      if (range === '7d') {
        return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview({
          range: '7d',
          summary: {
            metrics: [
              { key: 'total', label: 'Total leads', definition: '', value: 0, comparison: { current: 0, previous: 10, percentageChange: -100 } },
              { key: 'new', label: 'New', definition: '', value: 0, comparison: { current: 0, previous: 5, percentageChange: -100 } },
              { key: 'contacted', label: 'Contacted', definition: '', value: 0, comparison: { current: 0, previous: 3, percentageChange: -100 } },
              { key: 'converted', label: 'Converted', definition: '', value: 0, comparison: { current: 0, previous: 2, percentageChange: -100 } },
            ],
            totalCurrentLeads: 50,
          },
          trend: { bucket: 'day', points: [] },
          sources: { total: 0, items: [] },
          recentLeads: { items: [] },
        }) });
      }
      return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardForRange(range) });
    }));

    renderDashboard();
    expect((await screen.findAllByText('120')).length).toBeGreaterThan(0);
    await user.selectOptions(screen.getByLabelText('Date range'), '7d');
    expect(await screen.findByText('No leads in this period')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /view all time/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /view all time/i }));
    expect((await screen.findAllByText('200')).length).toBeGreaterThan(0);
  });

  it('isolates dashboard cache across workspace/user changes', async () => {
    authenticate('admin');
    const seen: string[] = [];
    server.use(http.get(apiUrl('/dashboard/overview'), ({ request }) => {
      const auth = request.headers.get('authorization') || '';
      seen.push(auth);
      const isSales = auth.includes('synthetic-sales-token');
      return HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview({
        summary: {
          metrics: [
            { key: 'total', label: 'Total leads', definition: '', value: isSales ? 7 : 120, comparison: null },
            { key: 'new', label: 'New', definition: '', value: 0, comparison: null },
            { key: 'contacted', label: 'Contacted', definition: '', value: 0, comparison: null },
            { key: 'converted', label: 'Converted', definition: '', value: 0, comparison: null },
          ],
          totalCurrentLeads: isSales ? 7 : 120,
        },
      }) });
    }));

    const view = renderDashboard();
    expect((await screen.findAllByText('120')).length).toBeGreaterThan(0);
    view.unmount();

    act(() => {
      useAuthStore.getState().setAuth(
        makeUser({ id: 'u2', role: 'sales', name: 'Sam Sales', workspaceId: 'w2' }),
        'synthetic-sales-token',
        { id: 'w2', name: 'Beta Workspace' }
      );
    });
    renderDashboard();
    expect((await screen.findAllByText('7')).length).toBeGreaterThan(0);
    expect(seen.some((t) => t.includes('synthetic-admin-token'))).toBe(true);
    expect(seen.some((t) => t.includes('synthetic-sales-token'))).toBe(true);
  });
  it('mobile nav opens and closes via Escape', async () => {
    const user = userEvent.setup();
    authenticate('admin');
    server.use(http.get(apiUrl('/dashboard/overview'), () => HttpResponse.json({ success: true, message: 'ok', data: makeDashboardOverview() })));
    renderDashboard();
    expect((await screen.findAllByText('Overview')).length).toBeGreaterThan(0);
    const open = screen.getByRole('button', { name: /open navigation/i });
    expect(document.getElementById('mobile-nav')).toBeNull();
    expect(screen.queryByLabelText('Close navigation')).toBeNull();
    await user.click(open);
    expect(screen.getByRole('dialog', { name: 'Main navigation' })).toHaveAttribute('open');
    expect(screen.getAllByRole('button', { name: /close navigation/i }).length).toBeGreaterThan(0);
    // focus starts on close button and Tab stays within the drawer
    const panel = screen.getByRole('complementary', { name: 'Navigation menu' });
    expect(within(panel).getByRole('button', { name: /close navigation/i })).toHaveFocus();
    await user.tab();
    expect(panel.contains(document.activeElement)).toBe(true);
    within(panel).getByRole('link', { name: 'Smart Leads home' }).focus();
    await user.tab({ shift: true });
    expect(within(panel).getByRole('button', { name: 'Sign out' })).toHaveFocus();
    await user.tab();
    expect(within(panel).getByRole('link', { name: 'Smart Leads home' })).toHaveFocus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.getByRole('button', { name: /open navigation/i })).toHaveAttribute('aria-expanded', 'false'));
    expect(open).toHaveFocus();
    expect(panel).not.toBeInTheDocument();
  });
});
