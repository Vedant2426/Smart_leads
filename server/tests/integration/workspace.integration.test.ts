import { beforeEach, describe, expect, it, vi } from 'vitest';
import mongoose from 'mongoose';
import { Lead, User, Workspace } from '../../src/models';
import { USER_ROLES } from '../../src/constants';
import { api, bearer, expectErrorEnvelope, expectSuccessEnvelope } from '../helpers/api';
import { parseCsv } from '../helpers/csv';
import { setupIntegrationDatabase } from '../helpers/database';
import {
  seedLead,
  seedUser,
  seedWorkspaceWithAdmin,
  uniqueEmail,
  uniqueWorkspaceName,
} from '../helpers/fixtures';

const getDatabase = setupIntegrationDatabase();

const registerWorkspace = (overrides: Record<string, unknown> = {}) =>
  api()
    .post('/api/auth/register-workspace')
    .send({
      name: 'Synthetic Workspace Owner',
      email: uniqueEmail('workspace-owner'),
      password: 'SyntheticPass123',
      workspaceName: uniqueWorkspaceName('Registered Workspace'),
      ...overrides,
    });

describe('workspace registration and membership', () => {
  beforeEach(() => {
    getDatabase();
  });

  it('creates a workspace and promotes its creator to administrator of that workspace only', async () => {
    const workspaceName = uniqueWorkspaceName('Owner Workspace');
    const email = uniqueEmail('owner');
    const response = await registerWorkspace({
      name: '  Synthetic Owner  ',
      email,
      workspaceName,
    });

    expect(response.status).toBe(201);
    expectSuccessEnvelope(response.body);
    expect(response.body.data.user).toMatchObject({
      name: 'Synthetic Owner',
      email,
      role: USER_ROLES.ADMIN,
    });
    expect(response.body.data.workspace.name).toBe(workspaceName);
    expect(response.body.data.user.workspaceId).toBe(response.body.data.workspace.id);

    const workspace = await Workspace.findById(response.body.data.workspace.id);
    expect(workspace).not.toBeNull();
    expect(workspace?.name).toBe(workspaceName);
    expect(workspace?.createdBy.toString()).toBe(response.body.data.user.id);
    expect(workspace?.createdAt).toBeInstanceOf(Date);
    expect(workspace?.updatedAt).toBeInstanceOf(Date);

    const user = await User.findById(response.body.data.user.id);
    expect(user?.workspaceId.toString()).toBe(response.body.data.workspace.id);
    expect(user?.role).toBe(USER_ROLES.ADMIN);
  });

  it.each([
    ['empty', ''],
    ['whitespace only', '   '],
    ['shorter than two characters', 'A'],
    ['longer than 100 characters', 'W'.repeat(101)],
  ])('rejects an invalid workspace name that is %s', async (_label, workspaceName) => {
    const response = await registerWorkspace({ workspaceName });

    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Validation failed');
    expect(response.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'body.workspaceName' }),
      ])
    );
    expect(await Workspace.countDocuments({})).toBe(0);
    expect(await User.countDocuments({})).toBe(0);
  });

  it('ignores client-selected workspace and role fields during registration', async () => {
    const { workspace: existingWorkspace, admin: existingAdmin } =
      await seedWorkspaceWithAdmin();
    const workspaceName = uniqueWorkspaceName('Server Chosen Workspace');
    const response = await registerWorkspace({
      workspaceName,
      role: USER_ROLES.SALES,
      workspaceId: existingWorkspace.id,
      createdBy: existingAdmin.id,
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user.role).toBe(USER_ROLES.ADMIN);
    expect(response.body.data.workspace.id).not.toBe(existingWorkspace.id);
    expect(response.body.data.workspace.name).toBe(workspaceName);
    expect(
      await User.countDocuments({ workspaceId: existingWorkspace.id })
    ).toBe(1);
  });

  it('cleans up the workspace when workspace member creation fails', async () => {
    const workspaceName = uniqueWorkspaceName('Cleanup Workspace');
    const email = uniqueEmail('cleanup-owner');
    const createSpy = vi
      .spyOn(User, 'create')
      .mockRejectedValueOnce(new Error('Simulated user creation failure'));

    try {
      const response = await registerWorkspace({
        email,
        workspaceName,
      });

      expect(response.status).toBe(500);
      expectErrorEnvelope(response.body);
      expect(await Workspace.countDocuments({ name: workspaceName })).toBe(0);
      expect(await User.countDocuments({ email })).toBe(0);
    } finally {
      createSpy.mockRestore();
    }
  });

  it('leaves a single user and workspace when duplicate registrations race', async () => {
    const email = uniqueEmail('race-owner');
    const [first, second] = await Promise.all([
      registerWorkspace({ email }),
      registerWorkspace({ email }),
    ]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);

    expect(statuses).toEqual([201, 409]);
    expect(await User.countDocuments({ email })).toBe(1);
    expect(await Workspace.countDocuments({})).toBe(1);
    const winner = first.status === 201 ? first : second;
    expect(await User.countDocuments({ workspaceId: winner.body.data.workspace.id })).toBe(1);
  });

  it('rejects legacy users without a workspace and users whose workspace no longer exists', async () => {
    const legacy = await seedWorkspaceWithAdmin();
    await User.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(legacy.admin.id) },
      { $unset: { workspaceId: '' } }
    );

    const legacyLogin = await api().post('/api/auth/login').send({
      email: legacy.admin.email,
      password: legacy.admin.password,
    });
    expect(legacyLogin.status).toBe(401);
    expectErrorEnvelope(legacyLogin.body, 'Workspace membership is unavailable');

    const legacyProfile = await api()
      .get('/api/auth/profile')
      .set(bearer(legacy.admin.token));
    expect(legacyProfile.status).toBe(401);
    expectErrorEnvelope(legacyProfile.body, 'Workspace membership is unavailable');

    const legacyLeads = await api().get('/api/leads').set(bearer(legacy.admin.token));
    expect(legacyLeads.status).toBe(401);
    expectErrorEnvelope(legacyLeads.body, 'Workspace membership is unavailable');

    const orphaned = await seedWorkspaceWithAdmin();
    await Workspace.deleteOne({ _id: orphaned.workspace.id });

    const orphanedLogin = await api().post('/api/auth/login').send({
      email: orphaned.admin.email,
      password: orphaned.admin.password,
    });
    expect(orphanedLogin.status).toBe(401);
    expectErrorEnvelope(orphanedLogin.body, 'Workspace membership is unavailable');

    const orphanedProfile = await api()
      .get('/api/auth/profile')
      .set(bearer(orphaned.admin.token));
    expect(orphanedProfile.status).toBe(401);
    expectErrorEnvelope(orphanedProfile.body, 'Workspace membership is unavailable');
  });
});

describe('workspace and role data isolation', () => {
  let workspaceA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let workspaceB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let adminB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let salesA1: Awaited<ReturnType<typeof seedUser>>;
  let salesA2: Awaited<ReturnType<typeof seedUser>>;
  let salesB: Awaited<ReturnType<typeof seedUser>>;

  beforeEach(async () => {
    const seededA = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Workspace Alpha'),
    });
    const seededB = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Workspace Beta'),
    });
    workspaceA = seededA.workspace;
    adminA = seededA.admin;
    workspaceB = seededB.workspace;
    adminB = seededB.admin;
    salesA1 = await seedUser({ workspaceId: workspaceA.id, role: USER_ROLES.SALES });
    salesA2 = await seedUser({ workspaceId: workspaceA.id, role: USER_ROLES.SALES });
    salesB = await seedUser({ workspaceId: workspaceB.id, role: USER_ROLES.SALES });
  });

  it('lets administrators manage workspace leads and denies cross-workspace access', async () => {
    const created = await api().post('/api/leads').set(bearer(adminA.token)).send({
      name: 'Admin A Lead',
      email: 'admin-a-lead@example.test',
      source: 'website',
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: adminA.id,
    });
    const adminLeadId = created.body.data._id as string;

    const assigned = await api()
      .post('/api/leads')
      .set(bearer(adminA.token))
      .send({
        name: 'Assigned To Sales A1',
        email: 'assigned-sales-a1@example.test',
        source: 'website',
        assignedTo: salesA1.id,
      });
    expect(assigned.status).toBe(201);
    expect(assigned.body.data.assignedTo).toBe(salesA1.id);
    const assignedLeadId = assigned.body.data._id as string;

    const adminAList = await api().get('/api/leads').set(bearer(adminA.token));
    expect(adminAList.status).toBe(200);
    expect(adminAList.body.pagination.total).toBe(2);

    const adminBList = await api().get('/api/leads').set(bearer(adminB.token));
    expect(adminBList.status).toBe(200);
    expect(adminBList.body.data).toEqual([]);
    expect(adminBList.body.pagination.total).toBe(0);

    const crossRead = await api()
      .get(`/api/leads/${assignedLeadId}`)
      .set(bearer(adminB.token));
    expect(crossRead.status).toBe(404);
    expectErrorEnvelope(crossRead.body, 'Lead not found');

    const crossUpdate = await api()
      .put(`/api/leads/${assignedLeadId}`)
      .set(bearer(adminB.token))
      .send({ name: 'Cross Workspace Update' });
    expect(crossUpdate.status).toBe(404);
    expectErrorEnvelope(crossUpdate.body, 'Lead not found');

    const crossDelete = await api()
      .delete(`/api/leads/${assignedLeadId}`)
      .set(bearer(adminB.token));
    expect(crossDelete.status).toBe(404);
    expectErrorEnvelope(crossDelete.body, 'Lead not found');
    expect(await Lead.countDocuments({ _id: assignedLeadId })).toBe(1);

    const crossAssignCreate = await api()
      .post('/api/leads')
      .set(bearer(adminB.token))
      .send({
        name: 'Cross Workspace Assignee',
        email: 'cross-assignee@example.test',
        source: 'website',
        assignedTo: salesA1.id,
      });
    expect(crossAssignCreate.status).toBe(400);
    expectErrorEnvelope(crossAssignCreate.body, 'Assignee must belong to this workspace');

    const crossAssignUpdate = await api()
      .put(`/api/leads/${adminLeadId}`)
      .set(bearer(adminA.token))
      .send({ assignedTo: salesB.id });
    expect(crossAssignUpdate.status).toBe(400);
    expectErrorEnvelope(crossAssignUpdate.body, 'Assignee must belong to this workspace');
    expect((await Lead.findById(adminLeadId))?.assignedTo.toString()).toBe(adminA.id);

    const adminADelete = await api()
      .delete(`/api/leads/${adminLeadId}`)
      .set(bearer(adminA.token));
    expect(adminADelete.status).toBe(200);
    expect(await Lead.countDocuments({ _id: adminLeadId })).toBe(0);
  });

  it('lets sales create leads assigned to themselves and access only their current assignments', async () => {
    const created = await api()
      .post('/api/leads')
      .set(bearer(salesA1.token))
      .send({
        name: 'Sales A1 Lead',
        email: 'sales-a1-lead@example.test',
        source: 'website',
        workspaceId: workspaceB.id,
        createdBy: adminB.id,
        assignedTo: salesA2.id,
      });

    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      workspaceId: workspaceA.id,
      createdBy: salesA1.id,
      assignedTo: salesA1.id,
    });
    const leadId = created.body.data._id as string;

    const ownList = await api().get('/api/leads').set(bearer(salesA1.token));
    expect(ownList.status).toBe(200);
    expect(ownList.body.pagination.total).toBe(1);
    expect(ownList.body.data[0]._id).toBe(leadId);

    const ownRead = await api().get(`/api/leads/${leadId}`).set(bearer(salesA1.token));
    expect(ownRead.status).toBe(200);

    const ownUpdate = await api()
      .put(`/api/leads/${leadId}`)
      .set(bearer(salesA1.token))
      .send({ status: 'qualified' });
    expect(ownUpdate.status).toBe(200);
    expect(ownUpdate.body.data.status).toBe('qualified');

    const sameWorkspaceOtherSalesList = await api()
      .get('/api/leads')
      .set(bearer(salesA2.token));
    expect(sameWorkspaceOtherSalesList.status).toBe(200);
    expect(sameWorkspaceOtherSalesList.body.pagination.total).toBe(0);

    const sameWorkspaceOtherSalesRead = await api()
      .get(`/api/leads/${leadId}`)
      .set(bearer(salesA2.token));
    expect(sameWorkspaceOtherSalesRead.status).toBe(404);
    expectErrorEnvelope(sameWorkspaceOtherSalesRead.body, 'Lead not found');

    const sameWorkspaceOtherSalesUpdate = await api()
      .put(`/api/leads/${leadId}`)
      .set(bearer(salesA2.token))
      .send({ name: 'Denied Update' });
    expect(sameWorkspaceOtherSalesUpdate.status).toBe(404);
    expectErrorEnvelope(sameWorkspaceOtherSalesUpdate.body, 'Lead not found');

    const crossWorkspaceRead = await api()
      .get(`/api/leads/${leadId}`)
      .set(bearer(salesB.token));
    expect(crossWorkspaceRead.status).toBe(404);
    expectErrorEnvelope(crossWorkspaceRead.body, 'Lead not found');

    const crossWorkspaceUpdate = await api()
      .put(`/api/leads/${leadId}`)
      .set(bearer(salesB.token))
      .send({ name: 'Cross Workspace Update' });
    expect(crossWorkspaceUpdate.status).toBe(404);
    expectErrorEnvelope(crossWorkspaceUpdate.body, 'Lead not found');

    const salesDelete = await api()
      .delete(`/api/leads/${leadId}`)
      .set(bearer(salesA1.token));
    expect(salesDelete.status).toBe(403);
    expectErrorEnvelope(salesDelete.body);

    const adminReassign = await api()
      .put(`/api/leads/${leadId}`)
      .set(bearer(adminA.token))
      .send({ assignedTo: salesA2.id });
    expect(adminReassign.status).toBe(200);
    expect(adminReassign.body.data.assignedTo).toBe(salesA2.id);

    const originalCreatorRead = await api()
      .get(`/api/leads/${leadId}`)
      .set(bearer(salesA1.token));
    expect(originalCreatorRead.status).toBe(404);
    expectErrorEnvelope(originalCreatorRead.body, 'Lead not found');

    const originalCreatorList = await api()
      .get('/api/leads')
      .set(bearer(salesA1.token));
    expect(originalCreatorList.status).toBe(200);
    expect(originalCreatorList.body.pagination.total).toBe(0);

    const newAssigneeRead = await api()
      .get(`/api/leads/${leadId}`)
      .set(bearer(salesA2.token));
    expect(newAssigneeRead.status).toBe(200);
    expect(newAssigneeRead.body.data._id).toBe(leadId);
  });

  it('protects workspace and assignment metadata from sales updates', async () => {
    const lead = await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA1.id,
      name: 'Metadata Protected Lead',
    });

    const update = await api()
      .put(`/api/leads/${lead.id}`)
      .set(bearer(salesA1.token))
      .send({
        name: 'Name Only Changed',
        workspaceId: workspaceB.id,
        createdBy: salesA2.id,
        assignedTo: salesA2.id,
      });

    expect(update.status).toBe(200);
    expect(update.body.data).toMatchObject({
      _id: lead.id,
      name: 'Name Only Changed',
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA1.id,
    });

    const persisted = await Lead.findById(lead.id);
    expect(persisted?.workspaceId.toString()).toBe(workspaceA.id);
    expect(persisted?.createdBy.toString()).toBe(adminA.id);
    expect(persisted?.assignedTo.toString()).toBe(salesA1.id);

    const metadataOnly = await api()
      .put(`/api/leads/${lead.id}`)
      .set(bearer(salesA1.token))
      .send({ assignedTo: salesA2.id, workspaceId: workspaceB.id });
    expect(metadataOnly.status).toBe(400);
    expectErrorEnvelope(metadataOnly.body, 'No valid fields to update');

    const stillAssigned = await api()
      .put(`/api/leads/${lead.id}`)
      .set(bearer(adminA.token))
      .send({ assignedTo: salesB.id });
    expect(stillAssigned.status).toBe(400);
    expectErrorEnvelope(stillAssigned.body, 'Assignee must belong to this workspace');
    expect((await Lead.findById(lead.id))?.assignedTo.toString()).toBe(salesA1.id);
  });

  it('scopes search, filters, sorting and pagination totals by workspace and assignee', async () => {
    const base = new Date('2026-03-01T00:00:00.000Z').getTime();
    const a1 = await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA1.id,
      name: 'Alpha One',
      email: 'alpha-one@example.test',
      status: 'new',
      source: 'website',
      createdAt: new Date(base),
    });
    const a2 = await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA1.id,
      name: 'Alpha Two',
      email: 'alpha-two@example.test',
      status: 'contacted',
      source: 'referral',
      createdAt: new Date(base + 60_000),
    });
    const a3 = await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA2.id,
      name: 'Alpha Needle',
      email: 'alpha-needle@example.test',
      status: 'new',
      source: 'website',
      createdAt: new Date(base + 120_000),
    });
    const a4 = await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA1.id,
      name: 'Alpha Four',
      email: 'alpha-four@example.test',
      status: 'won',
      source: 'email',
      createdAt: new Date(base + 180_000),
    });
    const b1 = await seedLead({
      workspaceId: workspaceB.id,
      createdBy: adminB.id,
      assignedTo: salesB.id,
      name: 'Beta Needle',
      email: 'beta-needle@example.test',
      status: 'new',
      source: 'website',
      createdAt: new Date(base + 240_000),
    });
    const b2 = await seedLead({
      workspaceId: workspaceB.id,
      createdBy: adminB.id,
      assignedTo: salesB.id,
      name: 'Beta Two',
      email: 'beta-two@example.test',
      status: 'new',
      source: 'website',
      createdAt: new Date(base + 300_000),
    });

    const adminSearch = await api()
      .get('/api/leads')
      .query({ search: 'Needle' })
      .set(bearer(adminA.token));
    expect(adminSearch.status).toBe(200);
    expect(adminSearch.body.pagination.total).toBe(1);
    expect(adminSearch.body.data.map((lead: { _id: string }) => lead._id)).toEqual([a3.id]);

    const adminFiltered = await api()
      .get('/api/leads')
      .query({ status: 'new', source: 'website' })
      .set(bearer(adminA.token));
    expect(adminFiltered.status).toBe(200);
    expect(adminFiltered.body.pagination.total).toBe(2);
    expect(
      new Set(adminFiltered.body.data.map((lead: { _id: string }) => lead._id))
    ).toEqual(new Set([a1.id, a3.id]));

    const adminOldest = await api()
      .get('/api/leads')
      .query({ sort: 'oldest' })
      .set(bearer(adminA.token));
    expect(adminOldest.status).toBe(200);
    expect(adminOldest.body.data.map((lead: { _id: string }) => lead._id)).toEqual([
      a1.id,
      a2.id,
      a3.id,
      a4.id,
    ]);

    const adminPageTwo = await api()
      .get('/api/leads')
      .query({ page: 2, limit: 2 })
      .set(bearer(adminA.token));
    expect(adminPageTwo.status).toBe(200);
    expect(adminPageTwo.body.pagination).toEqual({
      total: 4,
      page: 2,
      pages: 2,
      limit: 2,
    });
    expect(adminPageTwo.body.data.map((lead: { _id: string }) => lead._id)).toEqual([
      a2.id,
      a1.id,
    ]);

    const salesList = await api().get('/api/leads').set(bearer(salesA1.token));
    expect(salesList.status).toBe(200);
    expect(salesList.body.pagination.total).toBe(3);
    expect(salesList.body.pagination).toEqual({
      total: 3,
      page: 1,
      pages: 1,
      limit: 10,
    });
    expect(
      new Set(salesList.body.data.map((lead: { _id: string }) => lead._id))
    ).toEqual(new Set([a1.id, a2.id, a4.id]));

    const salesSearch = await api()
      .get('/api/leads')
      .query({ search: 'Needle' })
      .set(bearer(salesA1.token));
    expect(salesSearch.status).toBe(200);
    expect(salesSearch.body.pagination.total).toBe(0);
    expect(salesSearch.body.data).toEqual([]);

    const salesFiltered = await api()
      .get('/api/leads')
      .query({ status: 'new', source: 'website' })
      .set(bearer(salesA1.token));
    expect(salesFiltered.status).toBe(200);
    expect(salesFiltered.body.pagination.total).toBe(1);
    expect(salesFiltered.body.data[0]._id).toBe(a1.id);

    const salesPaginated = await api()
      .get('/api/leads')
      .query({ page: 2, limit: 2 })
      .set(bearer(salesA1.token));
    expect(salesPaginated.status).toBe(200);
    expect(salesPaginated.body.pagination).toEqual({
      total: 3,
      page: 2,
      pages: 2,
      limit: 2,
    });
    expect(salesPaginated.body.data.map((lead: { _id: string }) => lead._id)).toEqual([
      a1.id,
    ]);

    const workspaceBSearch = await api()
      .get('/api/leads')
      .query({ search: 'Needle' })
      .set(bearer(salesB.token));
    expect(workspaceBSearch.status).toBe(200);
    expect(workspaceBSearch.body.pagination.total).toBe(1);
    expect(workspaceBSearch.body.data[0]._id).toBe(b1.id);

    const workspaceBFiltered = await api()
      .get('/api/leads')
      .query({ status: 'new', source: 'website' })
      .set(bearer(salesB.token));
    expect(workspaceBFiltered.status).toBe(200);
    expect(workspaceBFiltered.body.pagination.total).toBe(2);
    expect(
      new Set(workspaceBFiltered.body.data.map((lead: { _id: string }) => lead._id))
    ).toEqual(new Set([b1.id, b2.id]));
  });

  it('scopes CSV exports to the workspace and current sales assignments', async () => {
    await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA1.id,
      name: 'Export A1',
      email: 'export-a1@example.test',
      status: 'new',
    });
    await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA1.id,
      name: 'Export A1 Won',
      email: 'export-a1-won@example.test',
      status: 'won',
    });
    await seedLead({
      workspaceId: workspaceA.id,
      createdBy: adminA.id,
      assignedTo: salesA2.id,
      name: 'Export A2',
      email: 'export-a2@example.test',
      status: 'new',
    });
    await seedLead({
      workspaceId: workspaceB.id,
      createdBy: adminB.id,
      assignedTo: salesB.id,
      name: 'Export B',
      email: 'export-b@example.test',
      status: 'new',
    });

    const adminExport = await api()
      .get('/api/leads/export/csv')
      .set(bearer(adminA.token));
    expect(adminExport.status).toBe(200);
    const adminEmails = parseCsv(adminExport.text)
      .slice(1)
      .map((row) => row[1]);
    expect(new Set(adminEmails)).toEqual(
      new Set(['export-a1@example.test', 'export-a1-won@example.test', 'export-a2@example.test'])
    );

    const salesExport = await api()
      .get('/api/leads/export/csv')
      .set(bearer(salesA1.token));
    expect(salesExport.status).toBe(200);
    const salesEmails = parseCsv(salesExport.text)
      .slice(1)
      .map((row) => row[1]);
    expect(new Set(salesEmails)).toEqual(
      new Set(['export-a1@example.test', 'export-a1-won@example.test'])
    );

    const salesFilteredExport = await api()
      .get('/api/leads/export/csv')
      .query({ status: 'new' })
      .set(bearer(salesA1.token));
    expect(salesFilteredExport.status).toBe(200);
    expect(
      parseCsv(salesFilteredExport.text)
        .slice(1)
        .map((row) => row[1])
    ).toEqual(['export-a1@example.test']);

    const otherWorkspaceExport = await api()
      .get('/api/leads/export/csv')
      .set(bearer(adminB.token));
    expect(otherWorkspaceExport.status).toBe(200);
    const otherEmails = parseCsv(otherWorkspaceExport.text)
      .slice(1)
      .map((row) => row[1]);
    expect(otherEmails).toEqual(['export-b@example.test']);
  });

  it('returns the same not-found response for cross-workspace and absent lead IDs', async () => {
    const leadB = await seedLead({
      workspaceId: workspaceB.id,
      createdBy: adminB.id,
      assignedTo: salesB.id,
      name: 'Workspace B Lead',
    });
    const missingId = '0123456789abcdef01234567';

    const crossWorkspace = await api()
      .get(`/api/leads/${leadB.id}`)
      .set(bearer(adminA.token));
    const missing = await api()
      .get(`/api/leads/${missingId}`)
      .set(bearer(adminA.token));

    expect(crossWorkspace.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(crossWorkspace.body).toEqual(missing.body);
    expectErrorEnvelope(crossWorkspace.body, 'Lead not found');
  });
});
