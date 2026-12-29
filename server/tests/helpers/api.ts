import request from 'supertest';
import { expect } from 'vitest';
import app from '../../src/app';

export const api = () => request(app);

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export function expectErrorEnvelope(body: unknown, expectedMessage?: string): void {
  expect(body).toMatchObject({ success: false });
  const candidate = body as { success?: unknown; message?: unknown; data?: unknown };
  expect(typeof candidate.message).toBe('string');
  expect(Object.prototype.hasOwnProperty.call(candidate, 'data')).toBe(true);
  if (expectedMessage !== undefined) {
    expect(candidate.message).toBe(expectedMessage);
  }
}

export function expectSuccessEnvelope(body: unknown): void {
  expect(body).toMatchObject({ success: true });
  const candidate = body as { success?: unknown; message?: unknown; data?: unknown };
  expect(typeof candidate.message).toBe('string');
  expect(Object.prototype.hasOwnProperty.call(candidate, 'data')).toBe(true);
}
