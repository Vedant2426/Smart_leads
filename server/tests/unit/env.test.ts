import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('dotenv', () => ({
  default: {
    config: vi.fn(),
  },
}));

const ENV_KEYS = [
  'NODE_ENV',
  'PORT',
  'MONGODB_URI',
  'JWT_SECRET',
  'JWT_EXPIRES_IN',
  'CORS_ORIGIN',
  'FRONTEND_URL',
] as const;

type EnvKey = (typeof ENV_KEYS)[number];

const VALID_ENV: Record<EnvKey, string> = {
  NODE_ENV: 'test',
  PORT: '5000',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/smart-leads-env-test',
  JWT_SECRET: 'synthetic-test-jwt-secret-0123456789abcdef0123456789',
  JWT_EXPIRES_IN: '1h',
  CORS_ORIGIN: 'http://localhost:5173',
  FRONTEND_URL: 'http://localhost:5173',
};

let originalEnv: Record<EnvKey, string | undefined>;

async function loadEnv(overrides: Partial<Record<EnvKey, string | undefined>> = {}) {
  vi.resetModules();
  const values = { ...VALID_ENV, ...overrides };
  for (const key of ENV_KEYS) {
    const value = values[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  return import('../../src/config/env');
}

beforeEach(() => {
  originalEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  vi.resetModules();
});

describe('environment validation', () => {
  it('rejects invalid demo switches, unbounded limits and fractional durations', async () => {
    for (const [key, value] of [
      ['DEMO_ENABLED', 'yes'], ['DEMO_MAX_ACTIVE_WORKSPACES', '0'],
      ['DEMO_DURATION_MINUTES', '1.5'], ['DEMO_MAX_LEADS_PER_WORKSPACE', 'Infinity'],
      ['DEMO_RATE_LIMIT_MAX', '-1'], ['DEMO_RATE_LIMIT_WINDOW_MINUTES', '1441'],
    ]) {
      vi.stubEnv(key, value);
      try {
        await expect(loadEnv()).rejects.toThrow(key);
      } finally {
        vi.unstubAllEnvs();
      }
    }
  });

  it('loads valid configuration and parses the port', async () => {
    const { env } = await loadEnv({
      PORT: '5100',
      CORS_ORIGIN: 'http://localhost:5173/',
      FRONTEND_URL: 'https://app.example.test/',
    });

    expect(env.NODE_ENV).toBe('test');
    expect(env.PORT).toBe(5100);
    expect(env.CORS_ORIGIN).toBe('http://localhost:5173');
    expect(env.FRONTEND_URL).toBe('https://app.example.test');
    expect(env.JWT_EXPIRES_IN).toBe('1h');
  });

  it.each([
    ['missing MONGODB_URI', { MONGODB_URI: undefined }, 'Missing required environment variable: MONGODB_URI'],
    ['unsupported NODE_ENV', { NODE_ENV: 'staging' }, 'NODE_ENV must be one of'],
    ['out-of-range PORT', { PORT: '70000' }, 'PORT must be an integer between 1 and 65535'],
    ['short JWT_SECRET', { JWT_SECRET: 'short-secret' }, 'JWT_SECRET must be at least 32 characters'],
    [
      'placeholder JWT_SECRET',
      { JWT_SECRET: 'change-this-in-production-0123456789abcdef' },
      'JWT_SECRET must not use a placeholder value',
    ],
    ['invalid JWT_EXPIRES_IN', { JWT_EXPIRES_IN: 'forever' }, 'JWT_EXPIRES_IN must be a valid duration'],
    ['invalid CORS_ORIGIN', { CORS_ORIGIN: 'not-a-url' }, 'CORS_ORIGIN must be a valid http(s) URL'],
    [
      'missing FRONTEND_URL',
      { FRONTEND_URL: undefined },
      'Missing required environment variable: FRONTEND_URL',
    ],
    [
      'invalid FRONTEND_URL',
      { FRONTEND_URL: 'javascript:alert(1)' },
      'FRONTEND_URL must be a valid http(s) URL',
    ],
    [
      'FRONTEND_URL with credentials',
      { FRONTEND_URL: 'https://user:pass@app.example.test' },
      'FRONTEND_URL must be a valid http(s) URL',
    ],
  ])('rejects %s', async (_label, overrides, expectedMessage) => {
    await expect(loadEnv(overrides)).rejects.toThrow(expectedMessage);
  });
});
