import { beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Lead } from '../../src/models';
import { PAGINATION, USER_ROLES } from '../../src/constants';
import { api, bearer, expectErrorEnvelope } from '../helpers/api';
import { parseCsv } from '../helpers/csv';
import { setupIntegrationDatabase } from '../helpers/database';
import {
  LeadSeedOptions,
  SeededUser,
  SeededWorkspace,
  seedLead,
  seedUser,
  seedWorkspaceWithAdmin,
} from '../helpers/fixtures';

setupIntegrationDatabase();

const EXPECTED_HEADERS = ['Name', 'Email', 'Status', 'Source', 'Created At'];

describe('CSV lead export', () => {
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

  it('returns the expected headers, content headers and quoted row data', async () => {
    await seedWorkspaceLead({
      name: 'Doe, "Johnny"',
      email: 'johnny@example.test',
      status: 'new',
      source: 'website',
      createdAt: new Date('2026-01-02T03:04:05.000Z'),
    });
    await seedWorkspaceLead({
      name: 'Plain Contact',
      email: 'plain@example.test',
      status: 'qualified',
      source: 'referral',
      createdAt: new Date('2026-01-03T03:04:05.000Z'),
    });

    const response = await api().get('/api/leads/export/csv').set(bearer(sales.token));

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/csv\b/);
    expect(response.headers['content-disposition']).toBe('attachment; filename=leads.csv');

    const rows = parseCsv(response.text);
    expect(rows[0]).toEqual(EXPECTED_HEADERS);
    expect(rows).toHaveLength(3);

    const byEmail = new Map(rows.slice(1).map((row) => [row[1], row]));
    expect(byEmail.get('johnny@example.test')).toEqual([
      'Doe, "Johnny"',
      'johnny@example.test',
      'new',
      'website',
      '2026-01-02T03:04:05.000Z',
    ]);
    expect(byEmail.get('plain@example.test')).toEqual([
      'Plain Contact',
      'plain@example.test',
      'qualified',
      'referral',
      '2026-01-03T03:04:05.000Z',
    ]);
  });

  it('neutralizes spreadsheet formula-leading values', async () => {
    const formulaNames = ['=CMD("calc")', '+SUM(1,1)', '-1+1', '@SUM(A1)'];
    for (const [index, name] of formulaNames.entries()) {
      await seedWorkspaceLead({
        name,
        email: `formula-${index}@example.test`,
        status: 'new',
        source: 'other',
      });
    }

    const response = await api().get('/api/leads/export/csv').set(bearer(sales.token));

    expect(response.status).toBe(200);
    const rows = parseCsv(response.text).slice(1);
    expect(rows).toHaveLength(formulaNames.length);

    const byEmail = new Map(rows.map((row) => [row[1], row[0]]));
    formulaNames.forEach((name, index) => {
      expect(byEmail.get(`formula-${index}@example.test`)).toBe(`'${name}`);
    });
  });

  it('applies combined filters to the exported rows', async () => {
    const expected = await seedWorkspaceLead({
      name: 'Filtered Match',
      email: 'filtered@example.test',
      status: 'new',
      source: 'other',
    });
    await seedWorkspaceLead({ name: 'Wrong Status', email: 'wrong-status@example.test', status: 'won', source: 'other' });
    await seedWorkspaceLead({ name: 'Wrong Source', email: 'wrong-source@example.test', status: 'new', source: 'email' });

    const response = await api()
      .get('/api/leads/export/csv')
      .query({ status: 'new', source: 'other' })
      .set(bearer(sales.token));

    expect(response.status).toBe(200);
    const rows = parseCsv(response.text);
    expect(rows).toHaveLength(2);
    expect(rows[1]?.[0]).toBe(expected.name);
    expect(rows[1]?.[1]).toBe(expected.email);
  });

  it('returns headers only when there are no matching leads', async () => {
    await seedWorkspaceLead({ status: 'won', source: 'other' });

    const response = await api()
      .get('/api/leads/export/csv')
      .query({ status: 'new' })
      .set(bearer(sales.token));

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toMatch(/^text\/csv\b/);
    const rows = parseCsv(response.text);
    expect(rows).toEqual([EXPECTED_HEADERS]);
  });

  it('rejects invalid export filters with a normal error envelope', async () => {
    const response = await api()
      .get('/api/leads/export/csv')
      .query({ status: 'invalid' })
      .set(bearer(sales.token));

    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Validation failed');
  });

  it('caps exports at the configured maximum row count', async () => {
    // Current behaviour silently truncates beyond PAGINATION.MAX_EXPORT_ROWS; this limitation is
    // documented in tests/README.md for a future product decision.
    const total = PAGINATION.MAX_EXPORT_ROWS + 1;
    const now = new Date('2026-02-01T00:00:00.000Z');
    await Lead.collection.insertMany(
      Array.from({ length: total }, (_value, index) => ({
        workspaceId: new mongoose.Types.ObjectId(workspace.id),
        createdBy: new mongoose.Types.ObjectId(admin.id),
        assignedTo: new mongoose.Types.ObjectId(sales.id),
        name: `Limit Lead ${index}`,
        email: `limit-${index}@example.test`,
        status: 'new',
        source: 'website',
        createdAt: now,
        updatedAt: now,
      }))
    );

    const response = await api().get('/api/leads/export/csv').set(bearer(sales.token));

    expect(response.status).toBe(200);
    expect(await Lead.countDocuments({})).toBe(total);
    const rows = parseCsv(response.text);
    expect(rows).toHaveLength(PAGINATION.MAX_EXPORT_ROWS + 1);
  }, 30_000);
});
