import { act, fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import LandingPage from '../src/pages/LandingPage';
import { ProductShowcase } from '../src/components/shared/ProductShowcase';
import { useAuthStore } from '../src/store/authStore';
import { makeAuthResponse } from './fixtures/auth';
import { apiUrl, renderWithProviders } from './helpers/render';
import { server } from './setup/server';

const button = (name: string) => screen.getByRole('button', { name });
const advance = (ms = 5000) => act(() => vi.advanceTimersByTime(ms));
const current = (title: string) => expect(button(`Show ${title}`)).toHaveAttribute('aria-current', 'true');
const dashboard = 'Dashboard analytics';
const leads = 'Lead management';
const team = 'Team collaboration';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('links the public route to features, the repository and both account flows', async () => {
  renderWithProviders(<LandingPage />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Every lead has an owner.');
  expect(screen.getByText('Features')).toHaveAttribute('href', '#features');
  expect(screen.getByText('Sign in')).toHaveAttribute('href', '/login');
  expect(screen.getByText('Create workspace')).toHaveAttribute('href', '/register');
  expect(screen.getAllByText('GitHub')[0]).toHaveAttribute('href', 'https://github.com/Vedant2426/Smart_leads');
  const user = userEvent.setup();
  await user.click(button('Open menu'));
  expect(button('Close menu')).toHaveAttribute('aria-expanded', 'true');
  await user.keyboard('{Escape}');
  expect(button('Open menu')).toHaveFocus();
});

it.each(['sales', 'admin'] as const)('starts a %s demo directly from the hero', async role => {
  const requests: unknown[] = [];
  const data = makeAuthResponse({ user: { role }, workspace: {
    isDemo: true, demoExpiresAt: new Date(Date.now() + 1800000).toISOString(),
  } });
  server.use(http.post(apiUrl('/demo/start'), async ({ request }) => {
    requests.push(await request.json());
    return HttpResponse.json({ data, success: true }, { status: 201 });
  }));
  renderWithProviders(<Routes>
    <Route path="/" element={<LandingPage />} />
    <Route path="/dashboard" element={<p>Dashboard route</p>} />
  </Routes>);
  await userEvent.setup().click(button(`Try ${role} demo`));
  expect(await screen.findByText('Dashboard route')).toBeVisible();
  expect(requests).toEqual([{ role }]);
  expect(useAuthStore.getState().user?.role).toBe(role);
});

it.each([false, true])('preserves active credentials and offers dashboard access (demo: %s)', isDemo => {
  const data = makeAuthResponse({ workspace: { isDemo, demoExpiresAt: new Date(Date.now() + 60000).toISOString() } });
  useAuthStore.getState().setAuth(data.user, data.token, data.workspace);
  renderWithProviders(<LandingPage />);
  expect(screen.getAllByText('Open dashboard')[0]).toHaveAttribute('href', '/dashboard');
  expect(screen.queryByText('Try admin demo')).toBeNull();
  expect(screen.queryByText('Sign in')).toBeNull();
  expect(!!screen.queryByRole('timer')).toBe(isDemo);
  expect(useAuthStore.getState().token).toBe(data.token);
});

it('rotates three screenshots on five-second intervals and releases the timer', () => {
  vi.useFakeTimers();
  const { unmount } = renderWithProviders(<ProductShowcase />);
  expect(screen.getAllByRole('img', { hidden: true })).toHaveLength(3);
  expect(screen.getAllByRole('img')).toHaveLength(1);
  expect(screen.getByRole('group', { name: '1 of 3: Dashboard analytics' }))
    .toContainElement(screen.getByRole('img'));
  advance(4999);
  current(dashboard);
  advance(1);
  current(leads);
  advance();
  current(team);
  advance();
  current(dashboard);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});

it('wraps in both directions, supports indicators and pauses during keyboard interaction', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  renderWithProviders(<ProductShowcase />);
  const user = userEvent.setup();
  await user.tab();
  expect(button('Previous slide')).toHaveFocus();
  await user.keyboard('{Enter}');
  current(team);
  advance();
  current(team);
  await user.keyboard('{ArrowRight}');
  current(dashboard);
  await user.keyboard('{ArrowLeft}');
  current(team);
  fireEvent.click(button('Next slide'));
  current(dashboard);
  fireEvent.click(button(`Show ${leads}`));
  current(leads);
  act(() => button('Previous slide').blur());
  advance();
  current(team);
});

it('keeps explicit pause independent of hover and document visibility', () => {
  vi.useFakeTimers();
  renderWithProviders(<ProductShowcase />);
  const region = screen.getByLabelText('Product showcase');
  fireEvent.pointerEnter(region, { pointerType: 'mouse' });
  advance();
  current(dashboard);
  fireEvent.click(button('Pause slideshow'));
  fireEvent.pointerLeave(region);
  advance();
  current(dashboard);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  fireEvent.click(button('Play slideshow'));
  advance();
  current(dashboard);
  hidden.mockReturnValue(false);
  fireEvent(document, new Event('visibilitychange'));
  advance();
  current(leads);
});

it('defaults to still images for reduced motion and ignores vertical gestures', () => {
  vi.useFakeTimers();
  const media = window.matchMedia('');
  vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ ...media, matches: query.includes('reduced-motion') }));
  renderWithProviders(<ProductShowcase />);
  advance();
  current(dashboard);
  const image = screen.getByRole('img');
  const swipe = (clientY: number) => {
    fireEvent.touchStart(image, { touches: [{ clientX: 190, clientY: 10 }] });
    fireEvent.touchEnd(image, { changedTouches: [{ clientX: 90, clientY }] });
  };
  swipe(200);
  current(dashboard);
  swipe(15);
  current(leads);
  fireEvent.click(button('Play slideshow'));
  advance();
  current(team);
});
