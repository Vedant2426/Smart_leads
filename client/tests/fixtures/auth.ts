import type { AuthResponse, User } from '../../src/types';

export const makeUser = (overrides: Partial<User> = {}): User => ({
  id: 'user-synthetic-1',
  name: 'Synthetic Sales User',
  email: 'sales@example.test',
  role: 'sales',
  ...overrides,
});

export const makeAuthResponse = (
  overrides: { user?: Partial<User>; token?: string } = {}
): AuthResponse => ({
  user: makeUser(overrides.user),
  token: overrides.token ?? 'synthetic-test-token',
});
