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
});
