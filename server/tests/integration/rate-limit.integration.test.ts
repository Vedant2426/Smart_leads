import { describe, expect, it } from 'vitest';
import { api, expectErrorEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';
import { uniqueEmail } from '../helpers/fixtures';

// This dedicated file keeps limiter memory fresh and uses production defaults unchanged.
setupIntegrationDatabase();

describe('authentication rate limiting', () => {
  it('limits repeated failed login attempts with a consistent 429 response', async () => {
    const email = uniqueEmail('rate-limit-missing');

    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await api().post('/api/auth/login').send({
        email,
        password: 'WrongSyntheticPass123',
      });
      expect(response.status).toBe(401);
    }

    const limited = await api().post('/api/auth/login').send({
      email,
      password: 'WrongSyntheticPass123',
    });

    expect(limited.status).toBe(429);
    expectErrorEnvelope(limited.body, 'Too many authentication attempts. Please try again later.');
    expect(limited.body.data).toBeNull();
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('limits repeated registration attempts with a consistent 429 response', async () => {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await api().post('/api/auth/register-workspace').send({});
      expect(response.status).toBe(400);
    }

    const limited = await api().post('/api/auth/register-workspace').send({
      name: 'Synthetic Rate Limited',
      email: uniqueEmail('rate-limit-register'),
      password: 'SyntheticPass123',
      workspaceName: 'Rate Limited Workspace',
    });

    expect(limited.status).toBe(429);
    expectErrorEnvelope(limited.body, 'Too many authentication attempts. Please try again later.');
    expect(limited.body.data).toBeNull();
    expect(limited.headers['retry-after']).toBeDefined();
  });
});
