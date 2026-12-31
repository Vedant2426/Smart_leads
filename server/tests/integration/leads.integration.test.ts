import { beforeEach, describe, expect, it } from 'vitest';
import { Lead } from '../../src/models';
import { USER_ROLES } from '../../src/constants';
import { api, bearer, expectErrorEnvelope, expectSuccessEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';
import {
  LeadSeedOptions,
  SeededUser,
  SeededWorkspace,
  seedLead,
  seedUser,
  seedWorkspaceWithAdmin,
} from '../helpers/fixtures';

const MISSING_ID = '0123456789abcdef01234567';

setupIntegrationDatabase();

/**
 * Phase 4A scopes these CRUD, filtering and pagination tests to one workspace.
 * Cross-workspace and same-workspace sales isolation are covered in workspace.integration.test.ts.
 */
describe('lead management', () => {
  let workspace: SeededWorkspace;
  let sales: SeededUser;
  let admin: SeededUser;

  const seedWorkspaceLead = (options: Partial<LeadSeedOptions> = {}) =>
    seedLead({
      workspaceId: workspace.id,
      createdBy: admin.id,
      assignedTo: sales.id,
      ...options,
    });

  beforeEach(async () => {
    const seeded = await seedWorkspaceWithAdmin();
    workspace = seeded.workspace;
    admin = seeded.admin;
    sales = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES });
  });

  it('supports create, read, update and administrator delete', async () => {
    const created = await api().post('/api/leads').set(bearer(sales.token)).send({
      name: '  Synthetic Alice  ',
      email: 'ALICE@Example.Test',
      source: 'website',
    });

    expect(created.status).toBe(201);
    expectSuccessEnvelope(created.body);
    expect(created.body.data).toMatchObject({
      name: 'Synthetic Alice',
      email: 'alice@example.test',
      status: 'new',
      source: 'website',
    });
    const leadId = created.body.data._id as string;
    expect(leadId).toEqual(expect.any(String));

    const fetched = await api().get(`/api/leads/${leadId}`).set(bearer(sales.token));
    expect(fetched.status).toBe(200);
    expectSuccessEnvelope(fetched.body);
    expect(fetched.body.data._id).toBe(leadId);

    const updated = await api()
      .put(`/api/leads/${leadId}`)
      .set(bearer(sales.token))
      .send({ name: 'Synthetic Alice Updated', status: 'qualified', source: 'referral' });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      _id: leadId,
      name: 'Synthetic Alice Updated',
      email: 'alice@example.test',
      status: 'qualified',
      source: 'referral',
    });

    const deleted = await api().delete(`/api/leads/${leadId}`).set(bearer(admin.token));
    expect(deleted.status).toBe(200);
    expectSuccessEnvelope(deleted.body);
    expect(deleted.body.data).toBeNull();

    const afterDelete = await api().get(`/api/leads/${leadId}`).set(bearer(sales.token));
    expect(afterDelete.status).toBe(404);
    expectErrorEnvelope(afterDelete.body, 'Lead not found');
  });

  it('rejects missing required fields with field-level validation details', async () => {
    const response = await api().post('/api/leads').set(bearer(sales.token)).send({});

    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Validation failed');
    expect(response.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'body.name' }),
        expect.objectContaining({ field: 'body.email' }),
        expect.objectContaining({ field: 'body.source' }),
      ])
    );
  });

  it('requires authentication for lead listing, creation and CSV export', async () => {
    const requests = [
      api().get('/api/leads'),
      api().get('/api/leads/export/csv'),
      api().post('/api/leads').send({ name: 'Unauthorized', email: 'unauthorized@example.test', source: 'website' }),
    ];

    for (const request of requests) {
      const response = await request;
      expect(response.status).toBe(401);
      expectErrorEnvelope(response.body, 'No token provided');
    }
  });

  it('forbids sales users from deleting leads', async () => {
    const lead = await seedWorkspaceLead();

    const response = await api().delete(`/api/leads/${lead.id}`).set(bearer(sales.token));

    expect(response.status).toBe(403);
    expectErrorEnvelope(response.body);
    expect(await Lead.countDocuments({ _id: lead.id })).toBe(1);
  });

  it('rejects invalid lead identifiers with validation envelopes', async () => {
    const getResponse = await api().get('/api/leads/not-an-object-id').set(bearer(sales.token));
    expect(getResponse.status).toBe(400);
    expectErrorEnvelope(getResponse.body, 'Validation failed');
    expect(getResponse.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'params.id' })])
    );

    const deleteResponse = await api().delete('/api/leads/not-an-object-id').set(bearer(admin.token));
    expect(deleteResponse.status).toBe(400);
    expectErrorEnvelope(deleteResponse.body, 'Validation failed');
  });

  it('returns 404 for missing leads on read, update and delete', async () => {
    const fetched = await api().get(`/api/leads/${MISSING_ID}`).set(bearer(sales.token));
    expect(fetched.status).toBe(404);
    expectErrorEnvelope(fetched.body, 'Lead not found');

    const updated = await api()
      .put(`/api/leads/${MISSING_ID}`)
      .set(bearer(sales.token))
      .send({ name: 'Nobody' });
    expect(updated.status).toBe(404);
    expectErrorEnvelope(updated.body, 'Lead not found');

    const deleted = await api().delete(`/api/leads/${MISSING_ID}`).set(bearer(admin.token));
    expect(deleted.status).toBe(404);
    expectErrorEnvelope(deleted.body, 'Lead not found');
  });

  it('strips unknown fields on create and update instead of persisting them', async () => {
    const created = await api().post('/api/leads').set(bearer(sales.token)).send({
      name: 'Synthetic Allowlist',
      email: 'allowlist@example.test',
      source: 'website',
      role: 'admin',
      isAdmin: true,
      createdAt: '1999-01-01T00:00:00.000Z',
    });

    expect(created.status).toBe(201);
    expect(created.body.data).not.toHaveProperty('role');
    expect(created.body.data).not.toHaveProperty('isAdmin');
    expect(new Date(created.body.data.createdAt).getTime()).toBeGreaterThan(
      new Date('2000-01-01T00:00:00.000Z').getTime()
    );

    const leadId = created.body.data._id as string;
    const updated = await api()
      .put(`/api/leads/${leadId}`)
      .set(bearer(sales.token))
      .send({ name: 'Synthetic Allowlist Updated', role: 'admin', salary: 100 });
    expect(updated.status).toBe(200);
    expect(updated.body.data.name).toBe('Synthetic Allowlist Updated');
    expect(updated.body.data).not.toHaveProperty('role');
    expect(updated.body.data).not.toHaveProperty('salary');

    const persisted = await api().get(`/api/leads/${leadId}`).set(bearer(sales.token));
    expect(persisted.body.data).not.toHaveProperty('role');
    expect(persisted.body.data).not.toHaveProperty('salary');

    const unknownOnly = await api()
      .put(`/api/leads/${leadId}`)
      .set(bearer(sales.token))
      .send({ role: 'admin' });
    expect(unknownOnly.status).toBe(400);
    expectErrorEnvelope(unknownOnly.body, 'Validation failed');
  });

  it('validates status and source values on create and update', async () => {
    const invalidCreateStatus = await api()
      .post('/api/leads')
      .set(bearer(sales.token))
      .send({ name: 'Bad Status', email: 'bad-status@example.test', status: 'unknown', source: 'website' });
    expect(invalidCreateStatus.status).toBe(400);
    expectErrorEnvelope(invalidCreateStatus.body, 'Validation failed');

    const invalidCreateSource = await api()
      .post('/api/leads')
      .set(bearer(sales.token))
      .send({ name: 'Bad Source', email: 'bad-source@example.test', source: 'unknown' });
    expect(invalidCreateSource.status).toBe(400);
    expectErrorEnvelope(invalidCreateSource.body, 'Validation failed');

    const lead = await seedWorkspaceLead();
    const invalidUpdateStatus = await api()
      .put(`/api/leads/${lead.id}`)
      .set(bearer(sales.token))
      .send({ status: 'unknown' });
    expect(invalidUpdateStatus.status).toBe(400);
    expectErrorEnvelope(invalidUpdateStatus.body, 'Validation failed');

    const emptyUpdate = await api()
      .put(`/api/leads/${lead.id}`)
      .set(bearer(sales.token))
      .send({});
    expect(emptyUpdate.status).toBe(400);
    expectErrorEnvelope(emptyUpdate.body, 'Validation failed');
  });

  it('paginates results and reports pagination metadata', async () => {
    const base = new Date('2026-01-01T00:00:00.000Z').getTime();
    const seeded = [];
    for (let index = 0; index < 5; index += 1) {
      seeded.push(
        await seedWorkspaceLead({
          name: `Pagination Lead ${index}`,
          createdAt: new Date(base + index * 60_000),
        })
      );
    }

    const pageOne = await api()
      .get('/api/leads')
      .query({ page: 1, limit: 2 })
      .set(bearer(sales.token));
    expect(pageOne.status).toBe(200);
    expectSuccessEnvelope(pageOne.body);
    expect(pageOne.body.pagination).toEqual({ total: 5, page: 1, pages: 3, limit: 2 });
    expect(pageOne.body.data.map((lead: { _id: string }) => lead._id)).toEqual([
      seeded[4].id,
      seeded[3].id,
    ]);

    const pageThree = await api()
      .get('/api/leads')
      .query({ page: 3, limit: 2 })
      .set(bearer(sales.token));
    expect(pageThree.status).toBe(200);
    expect(pageThree.body.data.map((lead: { _id: string }) => lead._id)).toEqual([seeded[0].id]);
  });

  it('sorts by createdAt in latest and oldest order', async () => {
    const oldest = await seedWorkspaceLead({ name: 'Oldest Lead', createdAt: new Date('2026-01-01T00:00:00.000Z') });
    const middle = await seedWorkspaceLead({ name: 'Middle Lead', createdAt: new Date('2026-01-02T00:00:00.000Z') });
    const newest = await seedWorkspaceLead({ name: 'Newest Lead', createdAt: new Date('2026-01-03T00:00:00.000Z') });

    const latest = await api()
      .get('/api/leads')
      .query({ sort: 'latest' })
      .set(bearer(sales.token));
    expect(latest.status).toBe(200);
    expect(latest.body.data.map((lead: { _id: string }) => lead._id)).toEqual([
      newest.id,
      middle.id,
      oldest.id,
    ]);

    const ascending = await api()
      .get('/api/leads')
      .query({ sort: 'oldest' })
      .set(bearer(sales.token));
    expect(ascending.status).toBe(200);
    expect(ascending.body.data.map((lead: { _id: string }) => lead._id)).toEqual([
      oldest.id,
      middle.id,
      newest.id,
    ]);
  });

  it('combines status and source filters', async () => {
    const matchingA = await seedWorkspaceLead({ name: 'Matching A', status: 'new', source: 'website' });
    await seedWorkspaceLead({ name: 'Matching B', status: 'new', source: 'referral' });
    await seedWorkspaceLead({ name: 'Non Matching', status: 'won', source: 'website' });
    const matchingB = await seedWorkspaceLead({ name: 'Matching C', status: 'new', source: 'website' });

    const response = await api()
      .get('/api/leads')
      .query({ status: 'new', source: 'website' })
      .set(bearer(sales.token));

    expect(response.status).toBe(200);
    expect(response.body.pagination.total).toBe(2);
    expect(new Set(response.body.data.map((lead: { _id: string }) => lead._id))).toEqual(
      new Set([matchingA.id, matchingB.id])
    );
  });

  it('searches literally and case-insensitively without treating patterns as regex', async () => {
    const alice = await seedWorkspaceLead({
      name: 'Alice Regex [VIP] (test)',
      email: 'alice.regex@example.test',
    });
    const dave = await seedWorkspaceLead({
      name: 'Dave DotStar .*',
      email: 'dave.dotstar@example.test',
    });
    await seedWorkspaceLead({ name: 'Bob Builder', email: 'bob@example.test' });

    const bracketSearch = await api()
      .get('/api/leads')
      .query({ search: '[VIP]' })
      .set(bearer(sales.token));
    expect(bracketSearch.status).toBe(200);
    expect(bracketSearch.body.pagination.total).toBe(1);
    expect(bracketSearch.body.data[0]._id).toBe(alice.id);

    const wildcardSearch = await api()
      .get('/api/leads')
      .query({ search: '.*' })
      .set(bearer(sales.token));
    expect(wildcardSearch.status).toBe(200);
    expect(wildcardSearch.body.pagination.total).toBe(1);
    expect(wildcardSearch.body.data[0]._id).toBe(dave.id);

    const caseInsensitive = await api()
      .get('/api/leads')
      .query({ search: 'alice' })
      .set(bearer(sales.token));
    expect(caseInsensitive.status).toBe(200);
    expect(caseInsensitive.body.pagination.total).toBe(1);
    expect(caseInsensitive.body.data[0]._id).toBe(alice.id);
  });

  it('enforces the maximum search length while accepting the boundary value', async () => {
    const overLimit = await api()
      .get('/api/leads')
      .query({ search: 'a'.repeat(101) })
      .set(bearer(sales.token));
    expect(overLimit.status).toBe(400);
    expectErrorEnvelope(overLimit.body, 'Validation failed');

    const atLimit = await api()
      .get('/api/leads')
      .query({ search: 'a'.repeat(100) })
      .set(bearer(sales.token));
    expect(atLimit.status).toBe(200);
    expect(atLimit.body.data).toEqual([]);
  });

  it('rejects invalid pagination, sort and filter values', async () => {
    const invalidQueries = [
      { page: 0 },
      { limit: 0 },
      { limit: 101 },
      { page: 1_000_001 },
      { sort: 'invalid' },
      { status: 'invalid' },
      { source: 'invalid' },
    ];

    for (const query of invalidQueries) {
      const response = await api().get('/api/leads').query(query).set(bearer(sales.token));
      expect(response.status).toBe(400);
      expectErrorEnvelope(response.body, 'Validation failed');
    }
  });

  it('returns an empty result set with zero total when nothing matches', async () => {
    await seedWorkspaceLead({ status: 'new', source: 'website' });

    const response = await api()
      .get('/api/leads')
      .query({ status: 'won' })
      .set(bearer(sales.token));

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
    expect(response.body.pagination).toEqual({ total: 0, page: 1, pages: 0, limit: 10 });
  });
});
