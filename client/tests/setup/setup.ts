import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, vi } from 'vitest';
import { useAuthStore } from '../../src/store/authStore';
import { server } from './server';

beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
});

afterEach(() => {
  cleanup();
  server.resetHandlers();
  useAuthStore.setState({
    user: null,
    workspace: null,
    token: null,
    isAuthenticated: false,
  });
  localStorage.clear();
  sessionStorage.clear();
});

afterAll(() => {
  server.close();
});

Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  writable: true,
  value: vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

Object.defineProperty(window.URL, 'createObjectURL', {
  configurable: true,
  writable: true,
  value: vi.fn(() => 'blob:synthetic-download'),
});

Object.defineProperty(window.URL, 'revokeObjectURL', {
  configurable: true,
  writable: true,
  value: vi.fn(),
});
