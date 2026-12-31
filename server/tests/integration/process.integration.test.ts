import { ChildProcess } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { createEphemeralMongo } from '../helpers/database';
import { TEST_JWT_SECRET } from '../helpers/constants';
import {
  buildChildServerEnv,
  getFreePort,
  isPortClosed,
  spawnServerProcess,
  waitForHealth,
  withTimeout,
} from '../helpers/process';

function forceKill(child: ChildProcess): void {
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL');
  }
}

async function fetchJson(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(20_000),
  });
  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  return { response, body: body as Record<string, unknown>, text };
}

describe('server process reliability', () => {
  it('fails startup with a clear error when environment validation fails', async () => {
    const port = await getFreePort();
    const server = spawnServerProcess(
      buildChildServerEnv('mongodb://127.0.0.1:27017/smart-leads-placeholder', port, {
        JWT_SECRET: 'too-short',
      })
    );

    try {
      const result = await withTimeout(server.exited, 15_000, 'environment validation exit');
      const output = server.currentOutput();

      expect(result.code).toBe(1);
      expect(output).toContain('JWT_SECRET must be at least 32 characters');
      expect(output).not.toContain('too-short');
    } finally {
      forceKill(server.child);
    }
  });

  it('handles SIGTERM gracefully, closes the HTTP server and never logs secrets', async () => {
    const mongo = await createEphemeralMongo('smart-leads-graceful-test');
    const uri = mongo.getUri('smart-leads-graceful-test');
    const port = await getFreePort();
    const server = spawnServerProcess(buildChildServerEnv(uri, port));

    try {
      await waitForHealth(port);
      server.child.kill('SIGTERM');
      const result = await withTimeout(server.exited, 10_000, 'graceful shutdown');
      const output = server.currentOutput();

      expect(result.code).toBe(0);
      expect(output).toContain('Received SIGTERM. Shutting down gracefully...');
      expect(output).toContain('Shutdown complete');
      expect(output).not.toContain(TEST_JWT_SECRET);
      expect(output).not.toContain('mongodb://');
      expect(await isPortClosed(port)).toBe(true);
    } finally {
      forceKill(server.child);
      await mongo.stop().catch(() => undefined);
    }
  });

  it('returns a generic 503 when the database becomes unavailable in production', async () => {
    const mongo = await createEphemeralMongo('smart-leads-db-down-test');
    const uri = mongo.getUri('smart-leads-db-down-test');
    const port = await getFreePort();
    const password = 'SyntheticDbDownPass123';
    const email = 'db-down@example.test';
    const server = spawnServerProcess(
      buildChildServerEnv(uri, port, {
        NODE_ENV: 'production',
      })
    );
    let mongoStopped = false;

    try {
      await waitForHealth(port);
      const baseUrl = `http://127.0.0.1:${port}`;

      const registration = await fetchJson(`${baseUrl}/api/auth/register-workspace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Database Down Check',
          email,
          password,
          workspaceName: 'Database Down Workspace',
        }),
      });
      expect(registration.response.status).toBe(201);
      const token = (registration.body.data as { token?: string } | undefined)?.token;
      expect(typeof token).toBe('string');

      await mongo.stop();
      mongoStopped = true;

      const unavailable = await fetchJson(`${baseUrl}/api/leads`, {
        headers: { Authorization: `Bearer ${token}` },
      });

      expect(unavailable.response.status).toBe(503);
      expect(unavailable.body).toEqual({
        success: false,
        message: 'Service temporarily unavailable',
        data: null,
      });
      expect(unavailable.text).not.toMatch(
        /mongodb|ECONNREFUSED|stack|127\.0\.0\.1|findOne|buffering/i
      );

      server.child.kill('SIGTERM');
      const shutdown = await withTimeout(server.exited, 10_000, 'database-down shutdown');
      const output = server.currentOutput();
      expect(shutdown.code).toBe(0);
      expect(output).toContain('Database unavailable:');
      expect(output).toContain('Shutdown complete');
      expect(output).not.toContain(password);
      expect(output).not.toContain(token as string);
      expect(output).not.toContain(TEST_JWT_SECRET);
      expect(output).not.toMatch(/Bearer\s+\S+/);
      expect(output).not.toContain('mongodb://');
    } finally {
      forceKill(server.child);
      if (!mongoStopped) {
        await mongo.stop().catch(() => undefined);
      }
    }
  }, 40_000);
});
