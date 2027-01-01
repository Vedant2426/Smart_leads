import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // Keep all Axios clients on the jsdom origin, regardless of build or shell settings.
    env: { VITE_API_BASE_URL: '/api' },
    environmentOptions: { jsdom: { url: 'http://localhost:3000/' } },
    maxWorkers: 4,
    setupFiles: ['./tests/setup/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    clearMocks: true,
    restoreMocks: true,
  },
});
