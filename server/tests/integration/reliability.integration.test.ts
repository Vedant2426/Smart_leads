import { describe, expect, it } from 'vitest';
import { api, expectErrorEnvelope, expectSuccessEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';

setupIntegrationDatabase();

describe('health endpoints and HTTP error handling', () => {
  it('keeps the existing health endpoint compatible', async () => {
    const response = await api().get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ok' });
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });

  it('reports database readiness when connected', async () => {
    const response = await api().get('/api/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'ready', database: 'connected' });
    expect(Number.isNaN(Date.parse(response.body.timestamp))).toBe(false);
  });

  it('returns a consistent validation error envelope for invalid request bodies', async () => {
    const response = await api().post('/api/auth/register-workspace').send({
      name: 'X',
      email: 'not-an-email',
      password: 'short',
      workspaceName: 'X',
    });

    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Validation failed');
    expect(Array.isArray(response.body.data)).toBe(true);
    expect(response.body.data.length).toBeGreaterThan(0);
  });

  it('returns a consistent error envelope for malformed JSON', async () => {
    const response = await api()
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');

    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Invalid JSON payload');
  });

  it('rejects oversized JSON request bodies with a consistent error envelope', async () => {
    const oversizedBody = JSON.stringify({
      email: 'oversized@example.test',
      password: 'A'.repeat(1_100_000),
    });

    const response = await api()
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(oversizedBody);

    expect(response.status).toBe(413);
    expectErrorEnvelope(response.body, 'Request payload too large');
  });

  it('returns a consistent error envelope for unknown routes', async () => {
    const response = await api().get('/api/unknown-route');

    expect(response.status).toBe(404);
    expectErrorEnvelope(response.body, 'Route not found: GET /api/unknown-route');
    expect(response.body.data).toBeNull();
  });

  it('uses success and error envelopes with the documented fields', async () => {
    const success = await api().post('/api/auth/register-workspace').send({
      name: 'Envelope Check',
      email: 'envelope.check@example.test',
      password: 'SyntheticPass123',
      workspaceName: 'Envelope Workspace',
    });
    expect(success.status).toBe(201);
    expectSuccessEnvelope(success.body);
    expect(success.body).toHaveProperty('message', 'Workspace registered successfully');

    const error = await api().get('/api/leads');
    expect(error.status).toBe(401);
    expectErrorEnvelope(error.body, 'No token provided');
  });
});
