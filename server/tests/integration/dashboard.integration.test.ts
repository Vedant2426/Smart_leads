import { describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { Lead } from '../../src/models';
import { USER_ROLES } from '../../src/constants';
import { api, bearer, expectErrorEnvelope, expectSuccessEnvelope } from '../helpers/api';

import { setupIntegrationDatabase } from '../helpers/database';
import {
  seedLead,
  seedUser,
  seedWorkspaceWithAdmin,
} from '../helpers/fixtures';

setupIntegrationDatabase();

function dayStart(d: Date) { return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); }
function addDays(d: Date, n: number) { return new Date(d.getTime() + n * 86400000); }
function iso(d: Date) { return d.toISOString(); }
function startOfUtcMonth(date: Date): Date { return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)); }
function addUtcDays(date: Date, days: number): Date { return new Date(date.getTime() + days * 86400000); }


describe('dashboard overview analytics', () => {

  it('requires authentication', async () => {
    const response = await api().get('/api/dashboard/overview');
    expect(response.status).toBe(401);
    expectErrorEnvelope(response.body, 'No token provided');
  });

  it('rejects invalid ranges through validation', async () => {
    const { admin } = await seedWorkspaceWithAdmin();
    const response = await api().get('/api/dashboard/overview').query({ range: '14d' }).set(bearer(admin.token));
    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Validation failed');
  });

  it('returns an accurate empty workspace overview', async () => {
    const { admin } = await seedWorkspaceWithAdmin();
    const response = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin.token));
    expect(response.status).toBe(200);
    expectSuccessEnvelope(response.body);
    const data = response.body.data;
    const end = addDays(dayStart(new Date(data.generatedAt)), 1);
    const start = addDays(end, -30);
    const prevEnd = start;
    const prevStart = addDays(prevEnd, -30);
    expect(data.range).toBe('30d');
    expect(data.timezone).toBe('UTC');
    expect(data.boundaries.current).toEqual({ start: iso(start), end: iso(end) });
    expect(data.boundaries.previous).toEqual({ start: iso(prevStart), end: iso(prevEnd) });
    expect(data.summary.totalCurrentLeads).toBe(0);
    for (const metric of data.summary.metrics) {
      expect(metric.value).toBe(0);
      expect(metric.comparison).toMatchObject({ current: 0, previous: 0, percentageChange: 0 });
    }
    expect(data.trend.bucket).toBe('day');
    expect(data.trend.points).toHaveLength(30);
    expect(data.trend.points.every((p: { count: number }) => p.count === 0)).toBe(true);
    expect(data.trend.points[0].date).toBe(iso(start).slice(0, 10));
    expect(data.sources).toEqual({ total: 0, items: [] });
    expect(data.recentLeads.items).toEqual([]);
  });

  it('returns workspace-scoped admin analytics and excludes other workspaces', async () => {
    const now = new Date();
    const end = addDays(dayStart(now), 1);
    const start = addDays(end, -30);
    const { workspace: w1, admin: admin1 } = await seedWorkspaceWithAdmin({ workspaceName: 'W1' });
    const { workspace: w2, admin: admin2 } = await seedWorkspaceWithAdmin({ workspaceName: 'W2' });
    const sales1 = await seedUser({ workspaceId: w1.id, role: USER_ROLES.SALES, name: 'Sam Sales' });
    // In-window W1 leads
    await seedLead({ workspaceId: w1.id, createdBy: admin1.id, assignedTo: sales1.id, name: 'A', email: 'a@example.test', status: 'new', source: 'website', createdAt: addDays(start, 1) });
    await seedLead({ workspaceId: w1.id, createdBy: admin1.id, assignedTo: sales1.id, name: 'B', email: 'b@example.test', status: 'contacted', source: 'referral', createdAt: addDays(start, 2) });
    await seedLead({ workspaceId: w1.id, createdBy: admin1.id, assignedTo: sales1.id, name: 'C', email: 'c@example.test', status: 'won', source: 'website', createdAt: addDays(start, 3) });
    await seedLead({ workspaceId: w1.id, createdBy: admin1.id, assignedTo: sales1.id, name: 'D', email: 'd@example.test', status: 'qualified', source: 'social', createdAt: addDays(start, 4) });
    // Out of window but same workspace (should not count in 30d cohort, but should count in totalCurrentLeads)
    await seedLead({ workspaceId: w1.id, createdBy: admin1.id, assignedTo: sales1.id, name: 'Old', email: 'old@example.test', status: 'won', source: 'email', createdAt: addDays(start, -40) });
    // Other workspace
    await seedLead({ workspaceId: w2.id, createdBy: admin2.id, assignedTo: admin2.id, name: 'Other', email: 'other@example.test', status: 'won', source: 'phone', createdAt: new Date('2026-04-12T10:00:00.000Z') });

    const response = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin1.token));
    expect(response.status).toBe(200);
    const data = response.body.data;
    const metrics = data.summary.metrics as Array<{ key: string; value: number; comparison: { previous: number | null; current: number; percentageChange: number | null } | null }>;
    const byKey = Object.fromEntries(metrics.map((m) => [m.key, m]));
    expect(byKey.total.value).toBe(4);
    expect(byKey.new.value).toBe(1);
    expect(byKey.contacted.value).toBe(1);
    expect(byKey.converted.value).toBe(1);
    expect(data.summary.totalCurrentLeads).toBe(5);
    expect(data.sources.total).toBe(4);
    const website = data.sources.items.find((i: { source: string }) => i.source === 'website');
    expect(website).toMatchObject({ count: 2, percentage: 50 });
    // no cross-workspace leak
    expect(JSON.stringify(data)).not.toContain('Other');
    expect(JSON.stringify(data)).not.toContain(w2.id);
  });

  it('limits sales analytics to leads they are authorized to access', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const salesA = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES, name: 'Sales A' });
    const salesB = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES, name: 'Sales B' });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: salesA.id, name: 'A1', email: 'a1@example.test', status: 'new', source: 'website', createdAt: addDays(start, 1) });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: salesA.id, name: 'A2', email: 'a2@example.test', status: 'won', source: 'referral', createdAt: addDays(start, 2) });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: salesB.id, name: 'B1', email: 'b1@example.test', status: 'won', source: 'phone', createdAt: addDays(start, 3) });

    const response = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(salesA.token));
    expect(response.status).toBe(200);
    const data = response.body.data;
    const metrics = data.summary.metrics as Array<{ key: string; value: number; comparison: { previous: number | null; current: number; percentageChange: number | null } | null }>;
    const byKey = Object.fromEntries(metrics.map((m) => [m.key, m]));
    expect(byKey.total.value).toBe(2);
    expect(byKey.converted.value).toBe(1);
    expect(data.summary.totalCurrentLeads).toBe(2);
    expect(data.recentLeads.items.every((l: { name: string }) => l.name.startsWith('A'))).toBe(true);
    expect(JSON.stringify(data)).not.toContain('B1');
  });

  it('returns recent leads in stable descending order with limit 5 and safe fields', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const sales = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES, name: 'Visible Assignee' });
    const ids: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const lead = await seedLead({
        workspaceId: workspace.id,
        createdBy: admin.id,
        assignedTo: sales.id,
        name: `Lead ${i}`,
        email: `lead${i}@example.test`,
        source: 'website',
        createdAt: addDays(start, i),
      });
      ids.push(lead.id);
    }
    const response = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin.token));
    expect(response.status).toBe(200);
    const items = response.body.data.recentLeads.items;
    expect(items).toHaveLength(5);
    expect(items.map((l: { name: string }) => l.name)).toEqual(['Lead 5', 'Lead 4', 'Lead 3', 'Lead 2', 'Lead 1']);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(['assignedTo', 'createdAt', 'id', 'name', 'source', 'status']);
      expect(item.assignedTo).toBe('Visible Assignee');
      expect(item).not.toHaveProperty('email');
      expect(item).not.toHaveProperty('password');
      expect(item).not.toHaveProperty('workspaceId');
    }
    expect(ids.includes(items[0].id)).toBe(true);
  });
});

  it('computes previous-period comparisons and handles zero previous values', async () => {
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const fixedNow = new Date('2026-04-15T12:00:00.000Z');
    const end = addDays(dayStart(fixedNow), 1);
    const start = addDays(end, -30);
    const prevStart = addDays(start, -30);
    const prevEnd = start;
    // Previous 30d window
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Prev1', email: 'p1@example.test', status: 'new', source: 'website', createdAt: addDays(prevStart, 5) });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Prev2', email: 'p2@example.test', status: 'won', source: 'website', createdAt: new Date(prevEnd.getTime() - 1) });
    // Current 30d window (all <= generatedAt)
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Cur1', email: 'c1@example.test', status: 'won', source: 'website', createdAt: start });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Cur2', email: 'c2@example.test', status: 'won', source: 'website', createdAt: new Date(fixedNow.getTime() - 60_000) }); // before generatedAt
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Cur3', email: 'c3@example.test', status: 'contacted', source: 'email', createdAt: addDays(start, 10) });

    const { DashboardService } = await import('../../src/services/dashboard.service');
    const data = await DashboardService.getOverview(
      { id: admin.id, name: admin.name, email: admin.email, role: admin.role, workspaceId: workspace.id },
      '30d',
      fixedNow,
    );
    expect(data.boundaries.current).toEqual({ start: start.toISOString(), end: end.toISOString() });
    expect(data.boundaries.previous).toEqual({ start: prevStart.toISOString(), end: prevEnd.toISOString() });
    const metrics = data.summary.metrics;
    const byKey = Object.fromEntries(metrics.map((m) => [m.key, m]));
    expect(byKey.total).toMatchObject({ value: 3, comparison: { current: 3, previous: 2, percentageChange: 50 } });
    expect(byKey.converted).toMatchObject({ value: 2, comparison: { current: 2, previous: 1, percentageChange: 100 } });
    expect(byKey.contacted).toMatchObject({ value: 1, comparison: { current: 1, previous: 0, percentageChange: null } });
    expect(byKey.new).toMatchObject({ value: 0, comparison: { current: 0, previous: 1, percentageChange: -100 } });
  });

  it('returns zero percentageChange when both current and previous are zero', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Cur', email: 'c@example.test', status: 'contacted', source: 'website', createdAt: addDays(start, 5) });
    const res = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin.token));
    const metrics = (res.body.data.summary.metrics as Array<{ key: string; value: number; comparison: { previous: number | null; current: number; percentageChange: number | null } | null }>);
    const byKey = Object.fromEntries(metrics.map((m) => [m.key, m]));
    expect(byKey.new.comparison).toEqual({ current: 0, previous: 0, percentageChange: 0 });
    expect(byKey.converted.comparison).toEqual({ current: 0, previous: 0, percentageChange: 0 });
  });

  it('supports 7d, 90d and all ranges with correct boundaries/buckets', async () => {
    const { admin } = await seedWorkspaceWithAdmin();
    const now = new Date();
    const end = addDays(dayStart(now), 1);

    const seven = await api().get('/api/dashboard/overview').query({ range: '7d' }).set(bearer(admin.token));
    expect(seven.status).toBe(200);
    expect(seven.body.data.boundaries.current).toEqual({ start: iso(addDays(end, -7)), end: iso(end) });
    expect(seven.body.data.boundaries.previous).toEqual({ start: iso(addDays(end, -14)), end: iso(addDays(end, -7)) });
    expect(seven.body.data.trend.bucket).toBe('day');
    expect(seven.body.data.trend.points).toHaveLength(7);
    expect(seven.body.data.trend.points[0].date).toBe(iso(addDays(end, -7)).slice(0, 10));
    expect(seven.body.data.trend.points[6].date).toBe(iso(addDays(end, -1)).slice(0, 10));

    const ninety = await api().get('/api/dashboard/overview').query({ range: '90d' }).set(bearer(admin.token));
    expect(ninety.status).toBe(200);
    expect(ninety.body.data.boundaries.current.start).toBe(iso(addDays(end, -90)));
    expect(ninety.body.data.trend.bucket).toBe('week');
    expect(ninety.body.data.trend.points.length).toBeGreaterThan(10);
    const dates = (ninety.body.data.trend.points as Array<{ date: string }>).map((p) => p.date);
    expect([...dates].sort()).toEqual(dates);
    expect(new Date(dates[0] + 'T00:00:00Z').getUTCDay()).toBe(1); // Monday

    const all = await api().get('/api/dashboard/overview').query({ range: 'all' }).set(bearer(admin.token));
    expect(all.status).toBe(200);
    expect(all.body.data.boundaries).toEqual({ current: { start: null, end: iso(end) }, previous: null });
    expect(all.body.data.trend.bucket).toBe('week');
    expect((all.body.data.summary.metrics as Array<{ comparison: unknown }>).every((m) => m.comparison === null)).toBe(true);
  });

  it('uses exact UTC boundaries and zero-fills missing buckets', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -7);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    // exactly at start included
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Start', email: 'start@example.test', source: 'website', createdAt: new Date(start) });
    // exactly at end excluded
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'End', email: 'end@example.test', source: 'website', createdAt: new Date(end) });
    // inside
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Mid', email: 'mid@example.test', source: 'website', createdAt: addDays(start, 3) });

    const res = await api().get('/api/dashboard/overview').query({ range: '7d' }).set(bearer(admin.token));
    expect(res.status).toBe(200);
    const points = res.body.data.trend.points as Array<{ date: string; count: number }>;
    expect(points).toHaveLength(7);
    const map = Object.fromEntries(points.map((p) => [p.date, p.count]));
    expect(map[iso(start).slice(0,10)]).toBe(1);
    expect(map[iso(addDays(start,3)).slice(0,10)]).toBe(1);
    expect(map[iso(end).slice(0,10)]).toBeUndefined(); // excluded
    expect(Object.values(map).filter((v) => v === 0)).toHaveLength(5);
    expect((res.body.data.summary.metrics as Array<{ key: string; value: number }>).find((m) => m.key === 'total')?.value).toBe(2);
  });

  it('aggregates sources with percentages and handles unknown legacy values', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'W1', email: 'w1@example.test', source: 'website', createdAt: addDays(start, 1) });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'W2', email: 'w2@example.test', source: 'website', createdAt: addDays(start, 1) });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'R1', email: 'r1@example.test', source: 'referral', createdAt: addDays(start, 1) });
    // legacy/missing source inserted directly
    await Lead.collection.insertOne({
      workspaceId: new mongoose.Types.ObjectId(workspace.id),
      createdBy: new mongoose.Types.ObjectId(admin.id),
      assignedTo: new mongoose.Types.ObjectId(admin.id),
      name: 'Legacy',
      email: 'legacy@example.test',
      status: 'new',
      source: 'legacy_source',
      createdAt: addDays(start, 1),
      updatedAt: addDays(start, 1),
    });

    const res = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin.token));
    expect(res.status).toBe(200);
    const { total, items } = res.body.data.sources;
    expect(total).toBe(4);
    const website = (items as Array<{ source: string; count: number; percentage: number }>).find((i) => i.source === 'website');
    const referral = (items as Array<{ source: string; count: number; percentage: number }>).find((i) => i.source === 'referral');
    const unknown = (items as Array<{ source: string; count: number; percentage: number; label: string }>).find((i) => i.source === 'unknown');
    expect(website).toMatchObject({ count: 2, percentage: 50 });
    expect(referral).toMatchObject({ count: 1, percentage: 25 });
    expect(unknown).toMatchObject({ count: 1, percentage: 25, label: 'Unknown' });
    // ordered by count desc then source asc
    expect(items[0].source).toBe('website');
  });

  it('ignores client-supplied workspace identifiers and uses authenticated scope', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace: w1, admin: admin1 } = await seedWorkspaceWithAdmin();
    const { workspace: w2, admin: admin2 } = await seedWorkspaceWithAdmin();
    await seedLead({ workspaceId: w1.id, createdBy: admin1.id, assignedTo: admin1.id, name: 'W1', email: 'w1@example.test', source: 'website', createdAt: addDays(start, 1) });
    await seedLead({ workspaceId: w2.id, createdBy: admin2.id, assignedTo: admin2.id, name: 'W2', email: 'w2@example.test', source: 'website', createdAt: addDays(start, 1) });

    const res = await api().get('/api/dashboard/overview')
      .query({ range: '30d', workspaceId: w2.id, workspace: w2.id })
      .set(bearer(admin1.token));
    expect(res.status).toBe(200);
    expect((res.body.data.summary.metrics as Array<{ key: string; value: number }>).find((m) => m.key === 'total')?.value).toBe(1);
    expect(JSON.stringify(res.body.data)).not.toContain('W2');
  });

  it('reflects newly assigned and reassigned leads for sales users', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const salesA = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES, name: 'Sales A' });
    const salesB = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES, name: 'Sales B' });
    const lead = await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: salesB.id, name: 'Reassigned', email: 'r@example.test', source: 'website', createdAt: addDays(start, 1) });

    const before = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(salesA.token));
    expect((before.body.data.summary.metrics as Array<{ key: string; value: number }>).find((m) => m.key === 'total')?.value).toBe(0);

    await Lead.updateOne({ _id: lead.id }, { $set: { assignedTo: new mongoose.Types.ObjectId(salesA.id) } });

    const after = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(salesA.token));
    expect((after.body.data.summary.metrics as Array<{ key: string; value: number }>).find((m) => m.key === 'total')?.value).toBe(1);
    expect(after.body.data.recentLeads.items[0].name).toBe('Reassigned');
  });

  it('keeps totals consistent across summary, trend, and sources for datasets larger than page limits', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const statuses = ['new', 'contacted', 'qualified', 'won', 'lost'] as const;
    const sources = ['website', 'referral', 'social', 'email', 'phone', 'other'] as const;
    const docs: Record<string, unknown>[] = [];
    for (let i = 0; i < 120; i += 1) {
      docs.push({
        workspaceId: new mongoose.Types.ObjectId(workspace.id),
        createdBy: new mongoose.Types.ObjectId(admin.id),
        assignedTo: new mongoose.Types.ObjectId(admin.id),
        name: `Lead ${i}`,
        email: `bulk${i}@example.test`,
        status: statuses[i % statuses.length],
        source: sources[i % sources.length],
        createdAt: addDays(start, i % 20),
        updatedAt: addDays(start, 1),
      });
    }
    // 10 outside range but before end (counted in totalCurrentLeads, not cohort)
    for (let i = 0; i < 10; i += 1) {
      docs.push({
        workspaceId: new mongoose.Types.ObjectId(workspace.id),
        createdBy: new mongoose.Types.ObjectId(admin.id),
        assignedTo: new mongoose.Types.ObjectId(admin.id),
        name: `Old ${i}`,
        email: `oldbulk${i}@example.test`,
        status: 'won',
        source: 'website',
        createdAt: addDays(start, -60),
        updatedAt: addDays(start, -60),
      });
    }
    // 2 future-dated records must be excluded from every metric
    for (let i = 0; i < 2; i += 1) {
      docs.push({
        workspaceId: new mongoose.Types.ObjectId(workspace.id),
        createdBy: new mongoose.Types.ObjectId(admin.id),
        assignedTo: new mongoose.Types.ObjectId(admin.id),
        name: `Future ${i}`,
        email: `future${i}@example.test`,
        status: 'new',
        source: 'website',
        createdAt: addDays(end, 5 + i),
        updatedAt: addDays(end, 5 + i),
      });
    }
    await Lead.collection.insertMany(docs);

    const res = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin.token));
    expect(res.status).toBe(200);
    const data = res.body.data;
    const total = (data.summary.metrics as Array<{ key: string; value: number }>).find((m: { key: string }) => m.key === 'total')!.value;
    expect(total).toBe(120);
    const trendSum = (data.trend.points as Array<{ count: number }>).reduce((sum: number, p) => sum + p.count, 0);
    expect(trendSum).toBe(total);
    expect(data.sources.total).toBe(total);
    const sourceSum = (data.sources.items as Array<{ count: number }>).reduce((sum: number, p) => sum + p.count, 0);
    expect(sourceSum).toBe(total);
    expect(data.recentLeads.items).toHaveLength(5);
    expect(data.summary.totalCurrentLeads).toBe(130); // excludes future-dated
  });

  it('uses the last included instant for weekly boundaries and never returns a future bucket', async () => {
    // 2026-04-19 is a Sunday UTC; end boundary becomes 2026-04-20T00:00:00Z (next day start).
    // generatedAt is Sunday 12:00:00Z (request time) - records after it must be excluded even if same UTC day.
    const sundayNow = new Date('2026-04-19T12:00:00.000Z');
    const end = addDays(dayStart(sundayNow), 1); // 2026-04-20
    const expectedLastWeekStart = '2026-04-13'; // Monday containing Sunday 2026-04-19
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'SundayIncluded', email: 'sunday@example.test', source: 'website', createdAt: new Date('2026-04-19T11:59:59.000Z') }); // before generatedAt
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'LaterSameDay', email: 'later-same-day@example.test', source: 'website', createdAt: new Date('2026-04-19T12:30:00.000Z') }); // after generatedAt, same UTC day
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Future', email: 'future-boundary@example.test', source: 'website', createdAt: end }); // excluded at end boundary

    const { DashboardService } = await import('../../src/services/dashboard.service');
    const data = await DashboardService.getOverview(
      { id: admin.id, name: admin.name, email: admin.email, role: admin.role, workspaceId: workspace.id },
      '90d',
      sundayNow,
    );
    const points = data.trend.points;
    const dates = points.map((p) => p.date);
    expect(dates[dates.length - 1]).toBe(expectedLastWeekStart);
    expect(dates).not.toContain('2026-04-20'); // no future Monday bucket
    expect(points.find((p) => p.date === expectedLastWeekStart)?.count).toBe(1);
    expect(data.summary.metrics.find((m) => m.key === 'total')?.value).toBe(1);
    expect(data.boundaries.current.end).toBe('2026-04-20T00:00:00.000Z');
    expect(data.recentLeads.items.map((l) => l.name)).toEqual(['SundayIncluded']);
  });

  it('normalizes multiple unsupported/missing/null sources into one Unknown bucket', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Known', email: 'known@example.test', source: 'website', createdAt: addDays(start, 1) });
    await Lead.collection.insertMany([
      { workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id), name: 'Legacy A', email: 'la@example.test', status: 'new', source: 'legacy_a', createdAt: addDays(start, 2), updatedAt: addDays(start, 2) },
      { workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id), name: 'Legacy B', email: 'lb@example.test', status: 'new', source: 'legacy_b', createdAt: addDays(start, 2), updatedAt: addDays(start, 2) },
      { workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id), name: 'Null Source', email: 'ln@example.test', status: 'new', source: null, createdAt: addDays(start, 2), updatedAt: addDays(start, 2) },
      { workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id), name: 'Missing Source', email: 'lm@example.test', status: 'new', createdAt: addDays(start, 2), updatedAt: addDays(start, 2) },
    ]);

    const res = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin.token));
    expect(res.status).toBe(200);
    const items = res.body.data.sources.items as Array<{ source: string; count: number; percentage: number }>;
    const unknowns = items.filter((i) => i.source === 'unknown');
    expect(unknowns).toHaveLength(1);
    expect(unknowns[0].count).toBe(4);
    expect(items.find((i) => i.source === 'website')?.count).toBe(1);
    expect(res.body.data.sources.total).toBe(5);
    expect(items.reduce((s, i) => s + i.count, 0)).toBe(5);
    const pctSum = items.reduce((s, i) => s + i.percentage, 0);
    expect(pctSum).toBeGreaterThan(99.9);
    expect(pctSum).toBeLessThan(100.1);
  });

  it('excludes records after generatedAt (including later same UTC day) consistently across all sections', async () => {
    const fixedNow = new Date('2026-04-15T12:00:00.000Z'); // generatedAt
    const end = addDays(dayStart(fixedNow), 1); // 2026-04-16T00:00:00Z calendar boundary
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    // immediately before generatedAt (included)
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Before', email: 'before@example.test', source: 'website', status: 'new', createdAt: new Date(fixedNow.getTime() - 1) });
    // exactly at generatedAt (included - not after generatedAt)
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Exact', email: 'exact@example.test', source: 'email', status: 'contacted', createdAt: new Date(fixedNow.getTime()) });
    // later on same UTC day, after generatedAt but before calendar end (must be excluded)
    await Lead.collection.insertOne({
      workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id),
      name: 'LaterSameDay', email: 'later-same-day@example.test', status: 'won', source: 'referral', createdAt: new Date(fixedNow.getTime() + 60 * 60 * 1000), updatedAt: fixedNow,
    });
    // after calendar end as well
    await Lead.collection.insertOne({
      workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id),
      name: 'Future', email: 'future-all@example.test', status: 'won', source: 'referral', createdAt: addDays(end, 30), updatedAt: fixedNow,
    });

    const { DashboardService } = await import('../../src/services/dashboard.service');
    const data = await DashboardService.getOverview(
      { id: admin.id, name: admin.name, email: admin.email, role: admin.role, workspaceId: workspace.id },
      'all',
      fixedNow,
    );
    expect(data.generatedAt).toBe(fixedNow.toISOString());
    expect(data.summary.totalCurrentLeads).toBe(2);
    expect(data.summary.metrics.find((m) => m.key === 'total')?.value).toBe(2);
    expect(data.summary.metrics.find((m) => m.key === 'converted')?.value).toBe(0);
    expect(data.summary.metrics.find((m) => m.key === 'new')?.value).toBe(1);
    expect(data.summary.metrics.find((m) => m.key === 'contacted')?.value).toBe(1);
    const trendSum = data.trend.points.reduce((sum, p) => sum + p.count, 0);
    expect(trendSum).toBe(2);
    expect(data.sources.total).toBe(2);
    expect(data.sources.items.reduce((s, i) => s + i.count, 0)).toBe(2);
    expect(data.sources.items.some((i) => i.source === 'referral')).toBe(false);
    expect(data.recentLeads.items).toHaveLength(2);
    const names = data.recentLeads.items.map((l) => l.name).sort();
    expect(names).toEqual(['Before', 'Exact']);
    expect(JSON.stringify(data.recentLeads.items)).not.toContain('LaterSameDay');
    expect(JSON.stringify(data.recentLeads.items)).not.toContain('Future');
  });

  it('adapts all-time bucketing for histories longer than 520 weekly buckets without truncation', async () => {
    const fixedNow = new Date('2026-04-15T12:00:00.000Z');
    const end = addDays(dayStart(fixedNow), 1);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const docs: Record<string, unknown>[] = [];
    const earliest = addUtcDays(end, -7 * 530); // > 520 weeks
    const latestIncluded = new Date(fixedNow.getTime() - 60_000);
    docs.push({ workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id), name: 'Earliest', email: 'earliest@example.test', status: 'new', source: 'website', createdAt: earliest, updatedAt: earliest });
    docs.push({ workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id), name: 'Latest', email: 'latest@example.test', status: 'won', source: 'referral', createdAt: latestIncluded, updatedAt: latestIncluded });
    for (let i = 0; i < 24; i += 1) {
      const createdAt = addDays(startOfUtcMonth(earliest), i * 30);
      if (createdAt.getTime() <= fixedNow.getTime()) {
        docs.push({ workspaceId: new mongoose.Types.ObjectId(workspace.id), createdBy: new mongoose.Types.ObjectId(admin.id), assignedTo: new mongoose.Types.ObjectId(admin.id), name: `M${i}`, email: `m${i}@example.test`, status: 'contacted', source: 'social', createdAt, updatedAt: createdAt });
      }
    }
    await Lead.collection.insertMany(docs);

    const { DashboardService } = await import('../../src/services/dashboard.service');
    const data = await DashboardService.getOverview(
      { id: admin.id, name: admin.name, email: admin.email, role: admin.role, workspaceId: workspace.id },
      'all',
      fixedNow,
    );
    expect(['month', 'quarter', 'year']).toContain(data.trend.bucket);
    expect(data.trend.points.length).toBeLessThanOrEqual(520);
    const trendSum = data.trend.points.reduce((sum, p) => sum + p.count, 0);
    expect(trendSum).toBe(data.summary.metrics.find((m) => m.key === 'total')?.value);
    expect(trendSum).toBe(docs.length);
    const firstNonZero = data.trend.points.find((p) => p.count > 0);
    const lastNonZero = [...data.trend.points].reverse().find((p) => p.count > 0);
    expect(firstNonZero).toBeDefined();
    expect(lastNonZero).toBeDefined();
    expect(firstNonZero!.date <= iso(startOfUtcMonth(earliest)).slice(0, 10)).toBe(true);
    expect(lastNonZero!.date >= iso(startOfUtcMonth(latestIncluded)).slice(0, 10)).toBe(true);
  });

  it('caps all-time trend to <=520 points even for extremely long histories via multi-year buckets', async () => {
    const fixedNow = new Date('2026-04-15T12:00:00.000Z');
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const docs: Record<string, unknown>[] = [];
    // 700-year span => yearly would exceed 520; service must use multi-year buckets.
    for (let year = 1400; year <= 2000; year += 50) {
      docs.push({
        workspaceId: new mongoose.Types.ObjectId(workspace.id),
        createdBy: new mongoose.Types.ObjectId(admin.id),
        assignedTo: new mongoose.Types.ObjectId(admin.id),
        name: `Y${year}`,
        email: `y${year}@example.test`,
        status: 'new',
        source: 'website',
        createdAt: new Date(Date.UTC(year, 0, 2)),
        updatedAt: new Date(Date.UTC(year, 0, 2)),
      });
    }
    // Ensure earliest is very old so yearly count > 520
    docs.push({
      workspaceId: new mongoose.Types.ObjectId(workspace.id),
      createdBy: new mongoose.Types.ObjectId(admin.id),
      assignedTo: new mongoose.Types.ObjectId(admin.id),
      name: 'Ancient',
      email: 'ancient@example.test',
      status: 'won',
      source: 'referral',
      createdAt: new Date(Date.UTC(1200, 0, 1)),
      updatedAt: new Date(Date.UTC(1200, 0, 1)),
    });
    // one near generatedAt (included)
    docs.push({
      workspaceId: new mongoose.Types.ObjectId(workspace.id),
      createdBy: new mongoose.Types.ObjectId(admin.id),
      assignedTo: new mongoose.Types.ObjectId(admin.id),
      name: 'Recent',
      email: 'recent-ancient@example.test',
      status: 'contacted',
      source: 'email',
      createdAt: new Date('2026-04-10T00:00:00.000Z'),
      updatedAt: new Date('2026-04-10T00:00:00.000Z'),
    });
    await Lead.collection.insertMany(docs);

    const { DashboardService } = await import('../../src/services/dashboard.service');
    const data = await DashboardService.getOverview(
      { id: admin.id, name: admin.name, email: admin.email, role: admin.role, workspaceId: workspace.id },
      'all',
      fixedNow,
    );
    expect(data.trend.bucket).toBe('year');
    expect(data.trend.points.length).toBeLessThanOrEqual(520);
    expect(data.trend.points.length).toBeGreaterThan(0);
    const trendSum = data.trend.points.reduce((sum, p) => sum + p.count, 0);
    expect(trendSum).toBe(docs.length);
    expect(trendSum).toBe(data.summary.metrics.find((m) => m.key === 'total')?.value);
    // first/last included preserved
    expect(data.trend.points[0].count).toBeGreaterThan(0);
    expect(data.trend.points[data.trend.points.length - 1].count).toBeGreaterThan(0);
  });

  it('keeps admin/sales isolation after correctness fixes', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    const sales = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES, name: 'Sales' });
    const other = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES, name: 'Other' });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: sales.id, name: 'Mine', email: 'mine@example.test', source: 'website', status: 'won', createdAt: addDays(start, 2) });
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: other.id, name: 'Not mine', email: 'notmine@example.test', source: 'referral', status: 'won', createdAt: addDays(start, 2) });

    const adminRes = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(admin.token));
    const salesRes = await api().get('/api/dashboard/overview').query({ range: '30d' }).set(bearer(sales.token));
    expect(adminRes.body.data.summary.metrics.find((m: { key: string }) => m.key === 'total')?.value).toBe(2);
    expect(salesRes.body.data.summary.metrics.find((m: { key: string }) => m.key === 'total')?.value).toBe(1);
    expect(JSON.stringify(salesRes.body.data)).not.toContain('Not mine');
  });

  it('does not expose sensitive fields and does not treat client range shortcuts as workspace overrides', async () => {
    const now = new Date(); const end = addDays(dayStart(now), 1); const start = addDays(end, -30);
    const { workspace, admin } = await seedWorkspaceWithAdmin();
    await seedLead({ workspaceId: workspace.id, createdBy: admin.id, assignedTo: admin.id, name: 'Safe', email: 'safe@example.test', source: 'website', createdAt: addDays(start, 1) });
    const res = await api().get('/api/dashboard/overview').query({ range: '30d', userId: admin.id, role: 'admin' }).set(bearer(admin.token));
    expect(res.status).toBe(200);
    const body = JSON.stringify(res.body);
    expect(body).not.toContain('password');
    expect(body).not.toContain('pendingInvitationId');
    expect(body).not.toContain('membershipStatus');
  });
