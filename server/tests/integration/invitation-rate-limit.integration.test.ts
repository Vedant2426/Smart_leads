import { describe, expect, it } from 'vitest';
import { api, expectErrorEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';

setupIntegrationDatabase();

describe('public invitation rate limiting', () => {
  it('limits repeated failed invitation validation attempts with a consistent 429 response', async () => {
    for (let attempt = 1; attempt <= 60; attempt += 1) {
      const response = await api()
        .post('/api/invitations/validate')
        .send({ token: 'not-a-token' });
      expect(response.status).toBe(400);
    }

    const limited = await api()
      .post('/api/invitations/validate')
      .send({ token: 'not-a-token' });

    expect(limited.status).toBe(429);
    expectErrorEnvelope(
      limited.body,
      'Too many invitation validation attempts. Please try again later.'
    );
    expect(limited.body.data).toBeNull();
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('limits repeated invitation acceptance attempts with a consistent 429 response', async () => {
    for (let attempt = 1; attempt <= 10; attempt += 1) {
      const response = await api()
        .post('/api/invitations/accept')
        .send({
          token: 'not-a-token',
          name: 'Rate Limited Invitee',
          password: 'SyntheticPass123',
        });
      expect(response.status).toBe(400);
    }

    const limited = await api()
      .post('/api/invitations/accept')
      .send({
        token: 'not-a-token',
        name: 'Rate Limited Invitee',
        password: 'SyntheticPass123',
      });

    expect(limited.status).toBe(429);
    expectErrorEnvelope(
      limited.body,
      'Too many invitation attempts. Please try again later.'
    );
    expect(limited.body.data).toBeNull();
    expect(limited.headers['retry-after']).toBeDefined();
  });
});
