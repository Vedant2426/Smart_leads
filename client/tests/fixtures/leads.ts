import type { Lead, PaginatedResponse } from '../../src/types';

let sequence = 0;

export const makeLead = (overrides: Partial<Lead> = {}): Lead => {
  sequence += 1;
  return {
    _id: `synthetic-lead-${sequence}`,
    workspaceId: 'workspace-synthetic-1',
    createdBy: 'user-synthetic-1',
    assignedTo: 'user-synthetic-1',
    name: `Synthetic Lead ${sequence}`,
    email: `lead-${sequence}@example.test`,
    status: 'new',
    source: 'website',
    createdAt: '2026-01-01T12:00:00.000Z',
    updatedAt: '2026-01-01T12:00:00.000Z',
    ...overrides,
  };
};

export const makePaginatedLeads = (
  data: Lead[],
  pagination: Partial<PaginatedResponse<Lead>['pagination']> = {}
): PaginatedResponse<Lead> => ({
  success: true,
  data,
  pagination: {
    total: data.length,
    page: 1,
    pages: data.length > 0 ? 1 : 0,
    limit: 10,
    ...pagination,
  },
});
