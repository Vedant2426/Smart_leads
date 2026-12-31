import type { AuthResponse, User, WorkspaceSummary } from '../../src/types';

export const makeWorkspace = (
  overrides: Partial<WorkspaceSummary> = {}
): WorkspaceSummary => ({
  id: 'workspace-synthetic-1',
  name: 'Synthetic Workspace',
  ...overrides,
});

export const makeUser = (overrides: Partial<User> = {}): User => ({
  id: 'user-synthetic-1',
  workspaceId: 'workspace-synthetic-1',
  name: 'Synthetic Sales User',
  email: 'sales@example.test',
  role: 'sales',
  ...overrides,
});

export const makeAuthResponse = (
  overrides: {
    user?: Partial<User>;
    token?: string;
    workspace?: Partial<WorkspaceSummary>;
  } = {}
): AuthResponse => ({
  user: makeUser(overrides.user),
  workspace: makeWorkspace(overrides.workspace),
  token: overrides.token ?? 'synthetic-test-token',
});
