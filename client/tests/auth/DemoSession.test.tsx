import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { DemoActions } from '../../src/components/demo/DemoActions';
import { DemoIndicator } from '../../src/components/demo/DemoIndicator';
import { DemoRestore } from '../../src/components/demo/DemoRestore';
import { LoginPage } from '../../src/pages/LoginPage';
import TeamPage from '../../src/pages/TeamPage';
import { queryClient } from '../../src/queryClient';
import { ProtectedRoute } from '../../src/routes/ProtectedRoute';
import api from '../../src/services/api';
import { demoError } from '../../src/services/demoService';
import { demoRemaining, useAuthStore } from '../../src/store/authStore';
import { extractErrorMessage } from '../../src/utils/errorUtils';
import { makeAuthResponse } from '../fixtures/auth';
import { createDeferred } from '../helpers/async';
import { apiUrl, renderWithProviders } from '../helpers/render';
import { server } from '../setup/server';

function demo(role: 'admin' | 'sales' = 'admin', duration = 1800000) {
  return makeAuthResponse({
    user: { role, workspaceId: 'temporary', id: 'visitor' },
    token: 'test-demo-only',
    workspace: { id: 'temporary', isDemo: true, demoExpiresAt: new Date(Date.now() + duration).toISOString() },
  });
}
function signIn(data = demo()) {
  act(() => useAuthStore.getState().setAuth(data.user, data.token, data.workspace));
}
function routes(route = '/dashboard') {
  return renderWithProviders(<DemoRestore>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/dashboard" element={<ProtectedRoute><DemoIndicator /></ProtectedRoute>} />
    </Routes>
  </DemoRestore>, { route, queryClient });
}
afterEach(() => {
  vi.useRealTimers();
  queryClient.clear();
  useAuthStore.setState({ demoNotice: undefined, restoringDemo: false, clockOffset: 0 });
});

it.each(['admin', 'sales'] as const)('starts one %s session, locks both controls and isolates credentials', async role => {
  const gate = createDeferred();
  const requests: unknown[] = [];
  const session = demo(role);
  server.use(http.post(apiUrl('/demo/start'), async ({ request }) => {
    requests.push([request.headers.get('Authorization'), await request.json()]);
    await gate.promise;
    return HttpResponse.json({ success: true, data: session }, { status: 201 });
  }));
  queryClient.setQueryData(['dashboard', 'other'], 'private');
  routes('/login');
  const user = userEvent.setup();
  await user.dblClick(screen.getByRole('button', { name: `Try ${role} demo` }));
  expect(screen.getByText('Starting…')).toBeDisabled();
  expect(screen.getByText(role === 'admin' ? 'Try sales demo' : 'Try admin demo')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
  gate.resolve();
  expect(await screen.findByRole('timer')).toBeVisible();
  expect(requests).toEqual([[null, { role }]]);
  expect(useAuthStore.getState().user?.role).toBe(role);
  expect(sessionStorage.getItem('demo-session')).toContain(session.token);
  expect(JSON.stringify(localStorage)).not.toContain(session.token);
  expect(queryClient.getQueryData(['dashboard', 'other'])).toBeUndefined();
  expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
});

it.each([
  [503, 'Demos are disabled', 'Demonstrations are currently unavailable.'],
  [503, 'Demo temporarily unavailable. Please retry later.', 'All demo workspaces are currently in use. Please try again shortly.'],
  [429, 'internal diagnostic', 'Too many demo requests. Please try again later.'],
] as const)('handles %i %s without exposing diagnostics or automatically provisioning', async (status, message, expected) => {
  let calls = 0;
  server.use(http.post(apiUrl('/demo/start'), () => {
    calls++;
    return HttpResponse.json({ message }, { status, headers: { 'Retry-After': '60' } });
  }));
  renderWithProviders(<DemoActions />);
  fireEvent.click(screen.getByText('Try admin demo'));
  expect(await screen.findByRole('alert')).toHaveTextContent(expected);
  expect(screen.getByText('Try admin demo')).toBeDisabled();
  expect(screen.getByText('Try sales demo')).toBeDisabled();
  fireEvent.click(screen.getByText('Try sales demo'));
  expect(calls).toBe(1);
  expect(demoError({ isAxiosError: true, response: { headers: { 'retry-after': '60' } } }).retryMs).toBe(60000);
});

it('revalidates restored metadata before rendering private content and rejects an expired restore', async () => {
  const data = demo();
  signIn(data);
  const gate = createDeferred();
  let sent = '';
  server.use(http.get(apiUrl('/auth/profile'), async ({ request }) => {
    sent = request.headers.get('authorization') ?? '';
    await gate.promise;
    return HttpResponse.json({ data: { user: data.user, workspace: demo('admin', 45000).workspace } });
  }));
  await useAuthStore.persist.rehydrate();
  const view = routes();
  expect(screen.queryByRole('timer')).toBeNull();
  gate.resolve();
  expect(await screen.findByRole('timer')).toHaveTextContent(/00:4[45]/);
  expect(sent).toBe(`Bearer ${data.token}`);
  view.unmount();
  server.use(http.get(apiUrl('/auth/profile'), () => new HttpResponse(null, { status: 401 })));
  await useAuthStore.persist.rehydrate();
  routes();
  expect(await screen.findByText('Your demo session has ended.')).toBeVisible();
  expect(sessionStorage.getItem('demo-session')).toBeNull();
});

it('keeps restored data hidden offline and adjusts for clock skew on reconnection', async () => {
  const data = demo();
  signIn(data);
  await useAuthStore.persist.rehydrate();
  server.use(http.get(apiUrl('/auth/profile'), () => HttpResponse.error()));
  routes();
  expect(await screen.findByRole('alert')).toHaveTextContent(/Unable to connect/);
  expect(screen.queryByRole('timer')).toBeNull();
  const serverNow = Date.now() + 3600000;
  server.use(http.get(apiUrl('/auth/profile'), () => HttpResponse.json({
    data: { user: data.user, workspace: { ...data.workspace, demoExpiresAt: new Date(serverNow + 120000).toISOString() } },
  }, { headers: { Date: new Date(serverNow).toUTCString() } })));
  fireEvent(window, new Event('online'));
  expect(await screen.findByRole('timer')).toBeVisible();
  expect(demoRemaining(useAuthStore.getState())).toBeGreaterThan(118000);
  expect(demoRemaining(useAuthStore.getState())).toBeLessThan(122000);
});

it('does not submit a lead after the deadline, even before the next timer tick', async () => {
  let calls = 0;
  server.use(http.post(apiUrl('/leads'), () => {
    calls++;
    return HttpResponse.json({});
  }));
  signIn(demo('admin', -1000));
  await expect(api.post('/leads', {})).rejects.toThrow('Demo ended');
  expect(calls).toBe(0);
  expect(useAuthStore.getState().token).toBeNull();
});

it('discards a delayed demo start when a permanent account takes over', async () => {
  const gate = createDeferred();
  const sent = createDeferred();
  const settled = createDeferred();
  server.use(http.post(apiUrl('/demo/start'), async () => {
    sent.resolve();
    await gate.promise;
    return HttpResponse.json({ data: demo() });
  }));
  renderWithProviders(<DemoActions onBusy={busy => { if (!busy) settled.resolve(); }} />);
  fireEvent.click(screen.getByText('Try admin demo'));
  await sent.promise;
  const permanent = makeAuthResponse();
  signIn(permanent);
  await act(async () => {
    gate.resolve();
    await settled.promise;
  });
  expect(screen.getByText('Continue to workspace')).toBeVisible();
  expect(sessionStorage.getItem('demo-session')).toBeNull();
  expect(useAuthStore.getState().token).toBe(permanent.token);
});

it('recalculates absolute time after sleep, announces thresholds and clears cached data at expiry', () => {
  vi.useFakeTimers();
  const now = Date.now();
  signIn(demo('admin', 301000));
  queryClient.setQueryData(['leads', 'temporary'], ['record']);
  const view = renderWithProviders(<DemoIndicator />);
  expect(screen.getByRole('timer')).toHaveTextContent('05:01');
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByRole('status')).toHaveTextContent(/five minutes/i);
  vi.setSystemTime(now + 260000);
  fireEvent(document, new Event('visibilitychange'));
  expect(screen.getByRole('timer')).toHaveTextContent('00:41');
  expect(screen.getByRole('status')).toHaveTextContent(/one minute/i);
  vi.setSystemTime(now + 302000);
  fireEvent(window, new Event('focus'));
  expect(useAuthStore.getState().isAuthenticated).toBe(false);
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  view.unmount();
});

it.each([true, false])('confirms ending once and clears the tab when server confirmation is %s', async success => {
  signIn();
  let calls = 0;
  const gate = createDeferred();
  server.use(http.post(apiUrl('/demo/end'), async () => {
    calls++;
    await gate.promise;
    return success ? HttpResponse.json({ success: true, data: null }) : HttpResponse.error();
  }));
  routes();
  const user = userEvent.setup();
  await user.click(screen.getByText('End demo'));
  await user.click(screen.getByText('Cancel'));
  expect(calls).toBe(0);
  await user.click(screen.getByText('End demo'));
  await user.dblClick(within(screen.getByRole('dialog')).getByText('End demo'));
  expect(screen.getByText('Working…')).toBeDisabled();
  gate.resolve();
  expect(await screen.findByText(success ? /Your demo session has ended/ : /expire automatically/)).toBeVisible();
  expect(calls).toBe(1);
  expect(sessionStorage.getItem('demo-session')).toBeNull();
  expect(screen.getByText('Try sales demo')).toBeEnabled();
});

it('preserves an account signed in elsewhere across a demo, refresh and end', async () => {
  signIn();
  const permanent = makeAuthResponse();
  const saved = JSON.stringify({ state: { ...permanent, isAuthenticated: true }, version: 0 });
  localStorage.setItem('auth-storage', saved);
  window.dispatchEvent(new StorageEvent('storage', { key: 'auth-storage', storageArea: localStorage }));
  await useAuthStore.persist.rehydrate();
  expect(useAuthStore.getState().workspace?.isDemo).toBe(true);
  useAuthStore.getState().finishDemo(demo().token);
  expect(localStorage.getItem('auth-storage')).toEqual(saved);
  routes('/login');
  fireEvent.click(screen.getByText('Continue to workspace'));
  await waitFor(() => expect(useAuthStore.getState().token).toBe(permanent.token));
  expect(screen.queryByText('End demo')).toBeNull();
});

it('ignores a stale 401 but terminates the matching demo on a live 401', async () => {
  signIn();
  const gate = createDeferred();
  const sent = createDeferred();
  server.use(http.get(apiUrl('/leads'), async () => {
    sent.resolve();
    await gate.promise;
    return new HttpResponse(null, { status: 401 });
  }));
  const pending = api.get('/leads');
  await sent.promise;
  const next = { ...demo(), token: 'test-newer' };
  signIn(next);
  gate.resolve();
  await expect(pending).rejects.toThrow();
  expect(useAuthStore.getState().token).toBe(next.token);
  await expect(api.get('/leads')).rejects.toThrow();
  expect(useAuthStore.getState().token).toBeNull();
  expect(sessionStorage.getItem('demo-session')).toBeNull();
});

it('shows a read-only roster without fetching invitations or offering permanent logout', async () => {
  let calls = 0;
  server.use(http.get(apiUrl('/invitations'), () => {
    calls++;
    return HttpResponse.json({ data: [] });
  }));
  signIn();
  renderWithProviders(<TeamPage />);
  expect(await screen.findByText('No active members.')).toBeVisible();
  expect(screen.queryByText('Invite member')).toBeNull();
  expect(screen.queryByText('Invitations')).toBeNull();
  expect(screen.queryByText('Sign out')).toBeNull();
  expect(calls).toBe(0);
});

it('handles disconnected starts and explains a demo lead quota separately', async () => {
  server.use(http.post(apiUrl('/demo/start'), () => HttpResponse.error()));
  renderWithProviders(<DemoActions />);
  fireEvent.click(screen.getByText('Try sales demo'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unable to connect. Please try again.');
  expect(screen.getByText('Try admin demo')).toBeEnabled();
  expect(extractErrorMessage({ isAxiosError: true, response: {
    status: 429, data: { message: 'Demo lead limit reached. Delete a lead to create another.' },
  } })).toContain('temporary workspace has reached its lead limit');
});
