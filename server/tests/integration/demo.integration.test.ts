import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Types } from 'mongoose';
import jwt from 'jsonwebtoken';
import { api, bearer } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';
import { makeUserInput, seedWorkspaceWithAdmin } from '../helpers/fixtures';
import { env } from '../../src/config/env';
import { Invitation, Lead, User, Workspace } from '../../src/models';
import { AuthService } from '../../src/services';
import { cleanupDemos, startDemoCleanup } from '../../src/services/demoCleanup';

vi.hoisted(() => { process.env.DEMO_RATE_LIMIT_MAX = '100'; });
setupIntegrationDatabase();
const defaults = { ...env };
beforeEach(() => { env.DEMO_ENABLED = true; });
afterEach(() => {
  Object.assign(env, defaults);
  vi.restoreAllMocks();
});

const start = (role = 'admin') => api().post('/api/demo/start').send({ role });
async function session(role = 'admin') {
  const { body, headers } = await start(role).expect(201);
  expect(headers['cache-control']).toBe('no-store');
  const { token, user, workspace } = body.data;
  expect(user).toMatchObject({ role, workspaceId: workspace.id });
  expect(workspace).toMatchObject({ name: 'Northstar Studio', isDemo: true });
  expect(JSON.stringify(body)).not.toMatch(/password|demoOwnerId|demoSlot|demoState|disabled:/);
  return { auth: bearer(token), token, user, workspace };
}
const lead = { name: 'Elise Reed', email: 'elise@example.test', source: 'phone' };

it('rejects disabled, invalid and over-specified starts before reserving resources', async () => {
  env.DEMO_ENABLED = false;
  await start().expect(503);
  env.DEMO_ENABLED = true;
  for (const body of [{}, { role: 'owner' }, { role: ['sales'] }, ...[
    'workspaceId', 'userId', 'demoExpiresAt', 'permissions', 'isDemo',
  ].map(key => ({ role: 'admin', [key]: 'untrusted' }))]) {
    await api().post('/api/demo/start').send(body).expect(400);
  }
  await api().post('/api/demo/start?workspaceId=other').send({ role: 'sales' }).expect(400);
  expect(await Workspace.countDocuments()).toBe(0);
});

it('builds the team, real UTC cohorts, analytics and a fixed lifetime', async () => {
  const before = Date.now();
  const { auth, token, workspace, user } = await session();
  expect(user.name).toBe('Avery Stone');
  const expiration = Date.parse(workspace.demoExpiresAt);
  expect(expiration).toBeGreaterThanOrEqual(before + 1800000);
  expect(expiration).toBeLessThanOrEqual(Date.now() + 1800000);
  expect((jwt.decode(token) as jwt.JwtPayload).exp).toBe(Math.floor(expiration / 1000));
  const profile = await api().get('/api/auth/profile').set(auth).expect(200);
  expect(profile.body.data.workspace).toEqual(workspace);
  const members = await api().get('/api/workspace/members').set(auth).expect(200);
  expect(members.body.data.map((m: { name: string }) => m.name).sort())
    .toEqual(['Avery Stone', 'Maya Brooks', 'Noah Ellis', 'Priya Shah']);
  const leads = await Lead.find({ workspaceId: workspace.id });
  expect(leads).toHaveLength(90);
  expect(new Set(leads.map(l => l.name)).size).toBe(90);
  expect(new Set(leads.map(l => l.status)).size).toBe(5);
  expect(new Set(leads.map(l => l.source)).size).toBe(6);
  expect(leads.every(l => l.createdAt.getTime() <= Date.now() && l.email.endsWith('@example.test'))).toBe(true);
  const { body: { data } } = await api().get('/api/dashboard/overview?range=30d').set(auth).expect(200);
  const current = leads.filter(l => l.createdAt >= new Date(data.boundaries.current.start));
  expect(data.summary.totalCurrentLeads).toBe(90);
  expect(data.summary.metrics[0].value).toBe(current.length);
  expect(data.summary.metrics[0].comparison.previous).toBeGreaterThan(0);
  expect(data.trend.points.reduce((n: number, p: { count: number }) => n + p.count, 0)).toBe(current.length);
  expect(data.sources.total).toBe(current.length);
  expect(data.recentLeads.items).toHaveLength(5);
});

it('isolates two demos and permanent records even with known identifiers', async () => {
  const first = await session();
  const second = await session();
  const { admin } = await seedWorkspaceWithAdmin({ workspaceName: 'Northstar Studio' });
  expect(first.workspace.id).not.toBe(second.workspace.id);
  expect(first.user.email).not.toBe(second.user.email);
  const permanent = await api().post('/api/leads').set(bearer(admin.token)).send(lead).expect(201);
  const other = await Lead.findOne({ workspaceId: second.workspace.id }).orFail();
  for (const id of [permanent.body.data._id, other.id]) {
    await api().get(`/api/leads/${id}`).set(first.auth).expect(404);
    await api().put(`/api/leads/${id}`).set(first.auth).send({ status: 'won' }).expect(404);
    await api().delete(`/api/leads/${id}`).set(first.auth).expect(404);
  }
  await api().get(`/api/leads/${other.id}`).set(bearer(admin.token)).expect(404);
  await api().post('/api/leads').set(first.auth).send({ ...lead, assignedTo: admin.id }).expect(400);
  await api().post('/api/demo/end').set(bearer(admin.token)).expect(403);
  await api().post('/api/demo/end').set(first.auth).send({ workspaceId: second.workspace.id }).expect(400);
  await api().post('/api/demo/end').set(first.auth).expect(200);
  await api().get('/api/auth/profile').set(first.auth).expect(401);
  await api().get('/api/auth/profile').set(second.auth).expect(200);
  await api().get(`/api/leads/${permanent.body.data._id}`).set(bearer(admin.token)).expect(200);
  expect(await User.countDocuments({ workspaceId: first.workspace.id })).toBe(0);
  expect(await Lead.countDocuments({ workspaceId: first.workspace.id })).toBe(0);
});

it('allows admin assignment, reassignment, filters, export and deletion without exposing slot data', async () => {
  const { auth, user } = await session();
  const assignee = await User.findOne({ role: 'sales' }).orFail();
  const created = await api().post('/api/leads').set(auth)
    .send({ ...lead, assignedTo: assignee.id, isDemo: false, demoSlot: 0 }).expect(201);
  expect(created.body.data.assignedTo).toBe(assignee.id);
  expect(JSON.stringify(created.body)).not.toMatch(/demoSlot|demoOwnerId/);
  const path = `/api/leads/${created.body.data._id}`;
  const updated = await api().put(path).set(auth).send({ assignedTo: user.id, status: 'won' }).expect(200);
  expect(updated.body.data).toMatchObject({ status: 'won', assignedTo: user.id });
  const list = await api().get('/api/leads?search=elise&sort=oldest&source=phone&status=won').set(auth).expect(200);
  expect(list.body.pagination.total).toBe(1);
  const csv = await api().get('/api/leads/export/csv?search=elise').set(auth).expect(200);
  expect(csv.text).toContain(lead.email);
  await api().delete(path).set(auth).expect(200);
  await api().get(path).set(auth).expect(404);
});

it('scopes sales reads, analytics, CSV, mutations and self-assignment', async () => {
  const { auth, user } = await session('sales');
  expect(user.name).toBe('Maya Brooks');
  const assigned = await Lead.find({ assignedTo: user.id });
  const hidden = await Lead.findOne({ assignedTo: { $ne: user.id } }).orFail();
  expect(assigned.length).toBeGreaterThan(20);
  const list = await api().get('/api/leads?limit=100&sort=oldest').set(auth).expect(200);
  expect(list.body.pagination.total).toBe(assigned.length);
  const overview = await api().get('/api/dashboard/overview?range=all').set(auth).expect(200);
  expect(overview.body.data.summary.totalCurrentLeads).toBe(assigned.length);
  const csv = await api().get('/api/leads/export/csv').set(auth).expect(200);
  for (const row of assigned) expect(csv.text).toContain(row.email);
  expect(csv.text).not.toContain(hidden.email);
  await api().get(`/api/leads/${hidden.id}`).set(auth).expect(404);
  await api().put(`/api/leads/${hidden.id}`).set(auth).send({ status: 'lost' }).expect(404);
  const created = await api().post('/api/leads').set(auth).send({ ...lead, assignedTo: hidden.assignedTo }).expect(201);
  expect(created.body.data.assignedTo).toBe(user.id);
  const path = `/api/leads/${created.body.data._id}`;
  const edit = await api().put(path).set(auth).send({ status: 'qualified', assignedTo: hidden.assignedTo }).expect(200);
  expect(edit.body.data).toMatchObject({ status: 'qualified', assignedTo: user.id });
  await api().delete(path).set(auth).expect(403);
  await api().get('/api/workspace/members').set(auth).expect(403);
});

it('blocks invitations, account conversion and password login for both demo roles', async () => {
  for (const role of ['admin', 'sales']) {
    const { auth, user } = await session(role);
    await api().post('/api/invitations').set(auth).send({ email: lead.email }).expect(403);
    await api().post('/api/invitations/accept').set(auth).send({}).expect(403);
    await api().post('/api/auth/register-workspace').set(auth)
      .send({ ...makeUserInput(), workspaceName: 'Another' }).expect(403);
    const stored = await User.findById(user.id).select('+password').orFail();
    await api().post('/api/auth/login').send({ email: user.email, password: stored.password }).expect(401);
  }
  expect(await Invitation.countDocuments()).toBe(0);
  expect(await User.countDocuments()).toBe(8);
});

it('checks active identity, ownership, lifecycle and server expiry even with an unexpired JWT', async () => {
  const { auth, workspace, user } = await session();
  const denied = () => api().get('/api/leads').set(auth).expect(401);
  await User.updateOne({ _id: user.id }, { membershipStatus: 'pending' });
  await denied();
  await User.updateOne({ _id: user.id }, { membershipStatus: 'active' });
  const identity = { _id: new Types.ObjectId(user.id) };
  await User.collection.updateOne(identity, { $set: { workspaceId: new Types.ObjectId() } });
  await denied();
  await User.collection.updateOne(identity, { $set: { workspaceId: new Types.ObjectId(workspace.id) } });
  const filter = { _id: workspace.id };
  await Workspace.updateOne(filter, { demoState: 'provisioning' });
  await denied();
  await Workspace.updateOne(filter, { demoState: 'active' });
  await api().get('/api/leads').set(auth).expect(200);
  const unbound = AuthService.generateToken({ id: user.id, email: user.email, role: user.role });
  await api().get('/api/leads').set(bearer(unbound)).expect(401);
  await Workspace.updateOne(filter, { demoExpiresAt: new Date(0) });
  await denied();
  expect(await Lead.countDocuments()).toBe(90);
  await start().expect(201);
  expect(await Lead.countDocuments({ workspaceId: workspace.id })).toBe(0);
});

it('does not remove unmarked or mismatched records even when their workspace reference matches', async () => {
  const { auth, workspace } = await session();
  const workspaceId = new Types.ObjectId(workspace.id);
  const example = await Lead.findOne({ workspaceId }).lean().orFail();
  const unmarked = new Types.ObjectId();
  const mismatched = new Types.ObjectId();
  await Lead.collection.insertMany([
    { ...example, _id: unmarked },
    { ...example, _id: mismatched, isDemo: true, demoSlot: 112, demoOwnerId: new Types.ObjectId() },
  ]);
  await api().delete(`/api/leads/${unmarked}`).set(auth).expect(404);
  await api().post('/api/demo/end').set(auth).expect(200);
  await cleanupDemos();
  expect(await Lead.countDocuments({ _id: { $in: [unmarked, mismatched] } })).toBe(2);
});

it('arbitrates concurrent reservations and leaves registration available at capacity', async () => {
  env.DEMO_MAX_ACTIVE_WORKSPACES = 2;
  const results = await Promise.all(Array.from({ length: 6 }, () => start()));
  expect(results.filter(r => r.status === 201)).toHaveLength(2);
  expect(results.filter(r => r.status === 503 && r.headers['retry-after'])).toHaveLength(4);
  expect(await Workspace.countDocuments()).toBe(2);
  expect(await Lead.countDocuments()).toBe(180);
  const registered = await api().post('/api/auth/register-workspace')
    .send({ ...makeUserInput(), workspaceName: 'Northstar Studio', isDemo: true }).expect(201);
  expect(registered.body.data.workspace.isDemo).toBeUndefined();
  await api().get('/api/auth/profile').set(bearer(registered.body.data.token)).expect(200);
});

it('bounds concurrent lead creation and reuses a deleted slot', async () => {
  env.DEMO_MAX_LEADS_PER_WORKSPACE = 91;
  const { auth } = await session();
  const create = () => api().post('/api/leads').set(auth).send(lead);
  const results = await Promise.all([create(), create(), create()]);
  expect(results.map(r => r.status).sort()).toEqual([201, 429, 429]);
  expect(await Lead.countDocuments()).toBe(91);
  const success = results.find(r => r.status === 201)!;
  await api().delete(`/api/leads/${success.body.data._id}`).set(auth).expect(200);
  await create().expect(201);
  expect(await Lead.countDocuments()).toBe(91);
});

it('rolls back failures at each provisioning stage without leaking diagnostics or losing capacity', async () => {
  env.DEMO_MAX_ACTIVE_WORKSPACES = 1;
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const failure = new Error('private-test-diagnostic');
  for (const inject of [
    () => vi.spyOn(User, 'insertMany').mockRejectedValueOnce(failure),
    () => vi.spyOn(Lead, 'insertMany').mockRejectedValueOnce(failure),
    () => vi.spyOn(AuthService, 'generateToken').mockImplementationOnce(() => { throw failure; }),
  ]) {
    inject();
    const result = await start().expect(503);
    expect(result.body.data).toBeNull();
    expect(JSON.stringify([result.body, warn.mock.calls])).not.toContain(failure.message);
    expect(await Workspace.countDocuments()).toBe(0);
    expect(await User.countDocuments()).toBe(0);
    expect(await Lead.countDocuments()).toBe(0);
  }
  await start().expect(201);
});

it('invalidates before deleting, retries interrupted cleanup and preserves unrelated data', async () => {
  const { admin } = await seedWorkspaceWithAdmin();
  await api().post('/api/leads').set(bearer(admin.token)).send(lead).expect(201);
  const { auth } = await session();
  vi.spyOn(Lead, 'deleteMany').mockRejectedValueOnce(new Error('transient'));
  await api().post('/api/demo/end').set(auth).expect(200);
  await api().get('/api/auth/profile').set(auth).expect(401);
  expect(await Workspace.countDocuments({ demoState: 'closing' })).toBe(1);
  await Promise.all([cleanupDemos(), cleanupDemos()]);
  await cleanupDemos();
  expect(await Workspace.countDocuments()).toBe(1);
  expect(await User.countDocuments()).toBe(1);
  expect(await Lead.countDocuments()).toBe(1);
  await api().get('/api/auth/profile').set(bearer(admin.token)).expect(200);
});

it('recovers abandoned provisioning and late orphan writes on startup, then stops the timer', async () => {
  const abandoned = await session();
  const orphan = await session();
  await Workspace.collection.updateOne({ _id: new Types.ObjectId(abandoned.workspace.id) },
    { $set: { demoState: 'provisioning', createdAt: new Date(0) } });
  await Workspace.deleteOne({ _id: orphan.workspace.id, isDemo: true });
  const stop = await startDemoCleanup();
  await stop();
  expect(await Workspace.countDocuments()).toBe(0);
  expect(await User.countDocuments()).toBe(0);
  expect(await Lead.countDocuments()).toBe(0);
});
