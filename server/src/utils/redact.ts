/**
 * Removes credential-like values from text before it is written to logs.
 */
export const redactSensitiveText = (value: string): string => {
  return value
    .replace(/(mongodb(?:\+srv)?:\/\/)[^\s/@]+@/gi, '$1<redacted>@')
    // Redact Bearer credentials first so the key/value pass does not stop at the "Bearer" prefix.
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(
      /((?:invitationToken|token)["']?\s*[=:]\s*["']?)(?!\[REDACTED\])[^\s,;&"'#]+/gi,
      '$1[REDACTED]'
    )
    .replace(
      /((?:password|passwd|token|secret|authorization)\s*[=:]\s*)(?!Bearer\s+\[REDACTED\])[^\s,;&"'#]+/gi,
      '$1[REDACTED]'
    )
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[REDACTED_JWT]');
};

export const formatErrorForLog = (error: unknown): string => {
  if (error instanceof Error) {
    return redactSensitiveText(error.stack ?? `${error.name}: ${error.message}`);
  }
  if (typeof error === 'string') {
    return redactSensitiveText(error);
  }
  try {
    return redactSensitiveText(JSON.stringify(error));
  } catch {
    return '[Unserializable error]';
  }
};
