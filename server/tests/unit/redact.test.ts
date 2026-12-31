import { describe, expect, it } from 'vitest';
import { formatErrorForLog, redactSensitiveText } from '../../src/utils/redact';

const SYNTHETIC_JWT = [
  'eyJhbGciOiJIUzI1NiJ9',
  'eyJpZCI6IjEyMzQ1Njc4OTBhYmNkZWYxMjM0NTY3OCJ9',
  'synthetic-signature',
].join('.');

describe('log redaction', () => {
  it('redacts database credentials, password values, tokens and JWTs', () => {
    const input = [
      'mongodb+srv://synthetic-user:synthetic-pass@example.invalid/db',
      'password=SyntheticPass123',
      `token=${SYNTHETIC_JWT}`,
      'Bearer synthetic-bearer-token',
    ].join(' ');

    const redacted = redactSensitiveText(input);

    expect(redacted).toContain('mongodb+srv://<redacted>@example.invalid/db');
    expect(redacted).toContain('password=[REDACTED]');
    expect(redacted).toContain('token=[REDACTED]');
    expect(redacted).toContain('Bearer [REDACTED]');
    expect(redacted).not.toContain('synthetic-user');
    expect(redacted).not.toContain('synthetic-pass');
    expect(redacted).not.toContain('SyntheticPass123');
    expect(redacted).not.toContain(SYNTHETIC_JWT);
    expect(redacted).not.toContain('synthetic-bearer-token');
  });

  it('formats errors for logs without leaking embedded credentials', () => {
    const error = new Error(
      'Connection failed for mongodb://synthetic-user:synthetic-pass@example.invalid/db using Bearer synthetic-bearer-token'
    );

    const formatted = formatErrorForLog(error);

    expect(formatted).toContain('Connection failed');
    expect(formatted).not.toContain('synthetic-user');
    expect(formatted).not.toContain('synthetic-pass');
    expect(formatted).not.toContain('synthetic-bearer-token');
    expect(formatted).toContain('mongodb://<redacted>@example.invalid/db');
  });

  it('formats string and non-Error values safely', () => {
    expect(formatErrorForLog('secret=SyntheticSecret123')).toBe('secret=[REDACTED]');
    expect(formatErrorForLog({ detail: 'safe synthetic detail' })).toContain('safe synthetic detail');
  });

  it('fully removes tokens from Authorization Bearer header values', () => {
    const input =
      'Authorization: Bearer synthetic-header-token-123 rejected for request 42';
    const redacted = redactSensitiveText(input);

    expect(redacted).toContain('Authorization: Bearer [REDACTED]');
    expect(redacted).toContain('rejected for request 42');
    expect(redacted).not.toContain('synthetic-header-token-123');
  });

  it('redacts Authorization Bearer headers across case and spacing variations', () => {
    const inputs = [
      'AUTHORIZATION: BEARER SyntheticUpperToken',
      'authorization = bearer SyntheticLowerToken',
      'AuthorIzation:Bearer SyntheticCompactToken',
    ];
    const tokens = ['SyntheticUpperToken', 'SyntheticLowerToken', 'SyntheticCompactToken'];

    inputs.forEach((input, index) => {
      const redacted = redactSensitiveText(input);
      expect(redacted).toContain('[REDACTED]');
      expect(redacted).not.toContain(tokens[index]);
      expect(redacted.toLowerCase()).not.toContain('bearer synthetic');
    });
  });

  it('redacts multiple sensitive values without removing ordinary diagnostic text', () => {
    const input = [
      'Request failed for workspace=acme.',
      'Authorization: Bearer synthetic-token-one;',
      'password=SyntheticPass456;',
      'token=synthetic-token-two;',
      'secret=synthetic-secret-three;',
      'Authorization: bearer synthetic-token-four;',
      'mongodb://synthetic-user:synthetic-pass@example.invalid/db',
    ].join(' ');

    const redacted = redactSensitiveText(input);

    expect(redacted).toContain('Request failed for workspace=acme.');
    expect(redacted).toContain('Authorization: Bearer [REDACTED]');
    expect(redacted).toContain('password=[REDACTED]');
    expect(redacted).toContain('token=[REDACTED]');
    expect(redacted).toContain('secret=[REDACTED]');
    expect(redacted).toContain('mongodb://<redacted>@example.invalid/db');
    expect(redacted).not.toMatch(/synthetic-token-(one|two|four)/);
    expect(redacted).not.toContain('SyntheticPass456');
    expect(redacted).not.toContain('synthetic-secret-three');
    expect(redacted).not.toContain('synthetic-user');
    expect(redacted).not.toContain('synthetic-pass');
  });

  it('preserves ordinary diagnostic text unchanged', () => {
    const input = 'Lead import completed: 3 records processed, 0 rejected.';
    expect(redactSensitiveText(input)).toBe(input);
  });

  it('redacts Authorization Bearer tokens when formatted from an Error', () => {
    const error = new Error('Rejected header Authorization: Bearer synthetic-error-token');

    const formatted = formatErrorForLog(error);

    expect(formatted).toContain('Authorization: Bearer [REDACTED]');
    expect(formatted).not.toContain('synthetic-error-token');
  });

  it('redacts invitation links, query tokens and JSON token fields', () => {
    const rawToken = 'a'.repeat(64);
    const input = [
      `Invitation link: http://localhost:5173/accept-invitation?token=${rawToken}&mode=accept`,
      `{"token":"${rawToken}"}`,
      `invitationToken=${rawToken}`,
    ].join(' ');

    const redacted = redactSensitiveText(input);

    expect(redacted).toContain('token=[REDACTED]');
    expect(redacted).toContain('"token":"[REDACTED]"');
    expect(redacted).toContain('invitationToken=[REDACTED]');
    expect(redacted).not.toContain(rawToken);
  });
});
