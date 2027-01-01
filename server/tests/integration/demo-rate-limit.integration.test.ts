import { expect, it } from 'vitest';
import { env } from '../../src/config/env';
import { api, expectErrorEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';
import { Workspace } from '../../src/models';

setupIntegrationDatabase();

it('limits demo starts per IP, including successful sessions, with retry information', async () => {
  env.DEMO_ENABLED = true;
  const start = () => api().post('/api/demo/start').set('Origin', env.CORS_ORIGIN).send({ role: 'admin' });
  for (let i = 0; i < 5; i++) await start().expect(201);
  const limited = await start().expect(429);
  expectErrorEnvelope(limited.body);
  expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
  expect(limited.headers['access-control-allow-origin']).toBe(env.CORS_ORIGIN);
  expect(limited.headers['access-control-allow-credentials']).toBe('true');
  expect(limited.headers['access-control-expose-headers'].toLowerCase().split(/,\s*/))
    .toEqual(expect.arrayContaining(['retry-after', 'date']));
  expect(await Workspace.countDocuments()).toBe(5);
  await api().post('/api/auth/login').send({ email: 'other@example.test', password: 'invalid' }).expect(401);
});
