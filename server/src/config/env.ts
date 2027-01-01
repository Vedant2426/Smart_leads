import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export type NodeEnv = 'development' | 'test' | 'production';

export interface EnvConfig {
  NODE_ENV: NodeEnv;
  PORT: number;
  MONGODB_URI: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  CORS_ORIGIN: string;
  FRONTEND_URL: string;
  DEMO_ENABLED: boolean;
  DEMO_DURATION_MINUTES: number;
  DEMO_MAX_ACTIVE_WORKSPACES: number;
  DEMO_MAX_LEADS_PER_WORKSPACE: number;
  DEMO_RATE_LIMIT_MAX: number;
  DEMO_RATE_LIMIT_WINDOW_MINUTES: number;
}

const getRequiredEnvVar = (key: string): string => {
  const value = process.env[key];
  if (value === undefined || value.trim() === '') {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value.trim();
};

const parseNodeEnv = (): NodeEnv => {
  const raw = (process.env.NODE_ENV ?? 'development').trim();
  if (raw !== 'development' && raw !== 'test' && raw !== 'production') {
    throw new Error('NODE_ENV must be one of: development, test, production');
  }
  return raw;
};

const parsePort = (): number => {
  const raw = (process.env.PORT ?? '5000').trim();
  if (!/^\d+$/.test(raw)) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535');
  }
  return port;
};

const parseMongoUri = (): string => {
  const uri = getRequiredEnvVar('MONGODB_URI');
  if (!uri.startsWith('mongodb://') && !uri.startsWith('mongodb+srv://')) {
    throw new Error('MONGODB_URI must start with mongodb:// or mongodb+srv://');
  }
  return uri;
};

const parseJwtSecret = (): string => {
  const secret = getRequiredEnvVar('JWT_SECRET');
  if (secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long');
  }
  if (/^(change[-_]?me|change-this|your[_-]|replace[-_]?with|secret$)/i.test(secret)) {
    throw new Error('JWT_SECRET must not use a placeholder value');
  }
  return secret;
};

const parseJwtExpiresIn = (): string => {
  const value = (process.env.JWT_EXPIRES_IN ?? '7d').trim();
  if (!/^\d+(ms|s|m|h|d|w|y)$/.test(value)) {
    throw new Error('JWT_EXPIRES_IN must be a valid duration (e.g. 7d, 12h, 30m)');
  }
  return value;
};

const parseCorsOrigin = (): string => {
  const value = (process.env.CORS_ORIGIN ?? 'http://localhost:5173').trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('invalid protocol');
    }
  } catch {
    throw new Error('CORS_ORIGIN must be a valid http(s) URL');
  }
  return value;
};

const parseFrontendUrl = (): string => {
  const value = getRequiredEnvVar('FRONTEND_URL').replace(/\/+$/, '');
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('invalid protocol');
    }
    if (parsed.username || parsed.password) {
      throw new Error('invalid credentials');
    }
    if (parsed.search || parsed.hash) {
      throw new Error('invalid query or fragment');
    }
  } catch {
    throw new Error('FRONTEND_URL must be a valid http(s) URL');
  }
  return value;
};

function demoLimit(key: string, fallback: number, max: number): number {
  const raw = (process.env[key] ?? String(fallback)).trim();
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > max) {
    throw new Error(`${key} must be an integer between 1 and ${max}`);
  }
  return Number(raw);
}

const enabled = (process.env.DEMO_ENABLED ?? 'false').trim();
if (enabled !== 'true' && enabled !== 'false') {
  throw new Error('DEMO_ENABLED must be true or false');
}

export const env: EnvConfig = {
  NODE_ENV: parseNodeEnv(),
  PORT: parsePort(),
  MONGODB_URI: parseMongoUri(),
  JWT_SECRET: parseJwtSecret(),
  JWT_EXPIRES_IN: parseJwtExpiresIn(),
  CORS_ORIGIN: parseCorsOrigin(),
  FRONTEND_URL: parseFrontendUrl(),
  DEMO_ENABLED: enabled === 'true',
  DEMO_DURATION_MINUTES: demoLimit('DEMO_DURATION_MINUTES', 30, 1440),
  DEMO_MAX_ACTIVE_WORKSPACES: demoLimit('DEMO_MAX_ACTIVE_WORKSPACES', 20, 1000),
  DEMO_MAX_LEADS_PER_WORKSPACE: demoLimit('DEMO_MAX_LEADS_PER_WORKSPACE', 150, 10000),
  DEMO_RATE_LIMIT_MAX: demoLimit('DEMO_RATE_LIMIT_MAX', 5, 10000),
  DEMO_RATE_LIMIT_WINDOW_MINUTES: demoLimit('DEMO_RATE_LIMIT_WINDOW_MINUTES', 15, 1440),
};
