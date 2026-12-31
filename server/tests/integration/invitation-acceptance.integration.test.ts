import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Invitation, User } from '../../src/models';
import { USER_ROLES } from '../../src/constants';
import { api, bearer, expectErrorEnvelope, expectSuccessEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';
import {
  seedUser,
  seedWorkspaceWithAdmin,
  uniqueEmail,
  uniqueWorkspaceName,
} from '../helpers/fixtures';
import { TEST_PASSWORD } from '../helpers/constants';

setupIntegrationDatabase();

const createInvitation = (token: string, email: string) =>
  api().post('/api/invitations').set(bearer(token)).send({ email });

const extractToken = (link: string): string => new URL(link).searchParams.get('token') as string;

const acceptInvitation = (
  token: string,
  overrides: Record<string, unknown> = {}
) =>
  api()
    .post('/api/invitations/accept')
    .send({
      token,
      name: 'New Workspace Employee',
      password: TEST_PASSWORD,
      ...overrides,
    });

const inviteAndToken = async (adminToken: string, email: string) => {
  const created = await createInvitation(adminToken, email);
  expect(created.status).toBe(201);
  return {
    id: created.body.data.invitation.id as string,
    token: extractToken(created.body.data.invitationLink),
  };
};

describe('workspace invitation acceptance', () => {
  let workspaceA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let workspaceB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let salesA: Awaited<ReturnType<typeof seedUser>>;
  let salesA2: Awaited<ReturnType<typeof seedUser>>;
  let salesB: Awaited<ReturnType<typeof seedUser>>;

  beforeEach(async () => {
    const seededA = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Acceptance Alpha'),
    });
    const seededB = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Acceptance Beta'),
    });
    workspaceA = seededA.workspace;
    adminA = seededA.admin;
    workspaceB = seededB.workspace;
    adminB = seededB.admin;
    salesA = await seedUser({ workspaceId: workspaceA.id, role: USER_ROLES.SALES });
    salesA2 = await seedUser({ workspaceId: workspaceA.id, role: USER_ROLES.SALES });
    salesB = await seedUser({ workspaceId: workspaceB.id, role: USER_ROLES.SALES });
  });

  it('accepts an invitation as a sales employee and preserves the workspace-aware auth contract', async () => {
    const email = uniqueEmail('new-employee');
    const invitation = await inviteAndToken(adminA.token, email);

    const validation = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(validation.status).toBe(200);
    expect(validation.body.data).toMatchObject({
      email,
      workspaceName: workspaceA.name,
    });

    const response = await acceptInvitation(invitation.token, {
      name: '  New Employee  ',
      role: USER_ROLES.ADMIN,
      workspaceId: workspaceB.id,
      email: uniqueEmail('client-override'),
    });

    expect(response.status).toBe(201);
    expectSuccessEnvelope(response.body);
    expect(Object.keys(response.body.data).sort()).toEqual(['token', 'user', 'workspace']);
    expect(response.body.data.user).toMatchObject({
      name: 'New Employee',
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });
    expect(response.body.data.workspace).toEqual({
      id: workspaceA.id,
      name: workspaceA.name,
    });
    expect(typeof response.body.data.user.id).toBe('string');
    expect(response.body.data.user).not.toHaveProperty('password');
    expect(JSON.stringify(response.body)).not.toContain('password');
    expect(JSON.stringify(response.body)).not.toContain(
      (await Invitation.findById(invitation.id))?.tokenHash as string
    );

    const profile = await api()
      .get('/api/auth/profile')
      .set(bearer(response.body.data.token));
    expect(profile.status).toBe(200);
    expect(profile.body.data.user).toMatchObject({
      id: response.body.data.user.id,
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });
    expect(profile.body.data.workspace).toEqual({
      id: workspaceA.id,
      name: workspaceA.name,
    });

    const login = await api()
      .post('/api/auth/login')
      .send({ email, password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.user).toMatchObject({
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });
    expect(login.body.data.workspace).toEqual({
      id: workspaceA.id,
      name: workspaceA.name,
    });

    const storedUser = await User.findById(response.body.data.user.id);
    expect(storedUser?.role).toBe(USER_ROLES.SALES);
    expect(storedUser?.workspaceId.toString()).toBe(workspaceA.id);
    const storedInvitation = await Invitation.findById(invitation.id);
    expect(storedInvitation?.acceptedAt).toBeInstanceOf(Date);
    expect(storedInvitation?.revokedAt).toBeNull();

    const members = await api()
      .get('/api/workspace/members')
      .set(bearer(adminA.token));
    expect(members.status).toBe(200);
    expect(members.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: response.body.data.user.id,
          name: 'New Employee',
          email,
          role: USER_ROLES.SALES,
        }),
      ])
    );
  });

  it('rejects an invitation that has already been accepted', async () => {
    const email = uniqueEmail('reuse');
    const invitation = await inviteAndToken(adminA.token, email);
    const first = await acceptInvitation(invitation.token);
    expect(first.status).toBe(201);

    const second = await acceptInvitation(invitation.token, {
      name: 'Second Attempt',
      password: 'SecondPass123',
    });
    expect(second.status).toBe(410);
    expectErrorEnvelope(second.body, 'Invitation has already been accepted');

    const validation = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(validation.status).toBe(410);
    expectErrorEnvelope(validation.body, 'Invitation has already been accepted');

    expect(await User.countDocuments({ email })).toBe(1);
    expect(await User.countDocuments({ name: 'Second Attempt' })).toBe(0);
  });

  it('rejects duplicate accounts without transferring them or consuming the invitation', async () => {
    const email = uniqueEmail('existing-account');
    const invitation = await inviteAndToken(adminA.token, email);

    const registration = await api().post('/api/auth/register-workspace').send({
      name: 'Existing Account Owner',
      email,
      password: TEST_PASSWORD,
      workspaceName: uniqueWorkspaceName('Existing Account Workspace'),
    });
    expect(registration.status).toBe(201);
    const existingUserId = registration.body.data.user.id as string;
    const existingWorkspaceId = registration.body.data.workspace.id as string;

    const acceptance = await acceptInvitation(invitation.token, {
      name: 'Duplicate Attempt',
      password: 'DuplicatePass123',
    });
    expect(acceptance.status).toBe(409);
    expectErrorEnvelope(acceptance.body, 'An account with this email already exists');

    const existingUser = await User.findById(existingUserId);
    expect(existingUser?.workspaceId.toString()).toBe(existingWorkspaceId);
    expect(existingUser?.role).toBe(USER_ROLES.ADMIN);
    expect(existingUser?.name).toBe('Existing Account Owner');
    expect(await User.countDocuments({ email })).toBe(1);

    const invitationDoc = await Invitation.findById(invitation.id);
    expect(invitationDoc?.acceptedAt).toBeNull();
    expect(invitationDoc?.revokedAt).toBeNull();
    const stillValid = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(stillValid.status).toBe(200);
  });

  it('does not consume the invitation when account creation fails', async () => {
    const email = uniqueEmail('creation-failure');
    const invitation = await inviteAndToken(adminA.token, email);
    const createSpy = vi
      .spyOn(User, 'create')
      .mockRejectedValueOnce(new Error('Simulated user creation failure'));

    try {
      const failed = await acceptInvitation(invitation.token);
      expect(failed.status).toBe(500);
      expectErrorEnvelope(failed.body);
    } finally {
      createSpy.mockRestore();
    }

    expect(await User.countDocuments({ email })).toBe(0);
    const pending = await Invitation.findById(invitation.id);
    expect(pending?.acceptedAt).toBeNull();
    expect(pending?.revokedAt).toBeNull();

    const retry = await acceptInvitation(invitation.token);
    expect(retry.status).toBe(201);
    expect(retry.body.data.user).toMatchObject({
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('compensates a created account when claiming the invitation fails', async () => {
    const email = uniqueEmail('claim-failure');
    const invitation = await inviteAndToken(adminA.token, email);
    const claimSpy = vi
      .spyOn(Invitation, 'findOneAndUpdate')
      .mockRejectedValueOnce(new Error('Simulated invitation claim failure'));

    try {
      const failed = await acceptInvitation(invitation.token);
      expect(failed.status).toBe(500);
      expectErrorEnvelope(failed.body);
    } finally {
      claimSpy.mockRestore();
    }

    expect(await User.countDocuments({ email })).toBe(0);
    const pending = await Invitation.findById(invitation.id);
    expect(pending?.acceptedAt).toBeNull();
    expect(pending?.revokedAt).toBeNull();

    const retry = await acceptInvitation(invitation.token);
    expect(retry.status).toBe(201);
    expect(await User.countDocuments({ email })).toBe(1);
    expect((await Invitation.findById(invitation.id))?.acceptedAt).toBeInstanceOf(Date);
  });

  it('lists safe workspace members scoped to the authenticated workspace', async () => {
    const response = await api()
      .get('/api/workspace/members')
      .set(bearer(adminA.token));

    expect(response.status).toBe(200);
    expectSuccessEnvelope(response.body);
    expect(response.body.data).toHaveLength(3);
    const ids = new Set(
      (response.body.data as Array<{ id: string }>).map((member) => member.id)
    );
    expect(ids).toEqual(new Set([adminA.id, salesA.id, salesA2.id]));
    expect(ids.has(adminB.id)).toBe(false);
    expect(ids.has(salesB.id)).toBe(false);

    for (const member of response.body.data as Array<Record<string, unknown>>) {
      expect(Object.keys(member).sort()).toEqual([
        'email',
        'id',
        'joinedAt',
        'name',
        'role',
      ]);
      expect(typeof member.id).toBe('string');
      expect(typeof member.joinedAt).toBe('string');
      expect(member).not.toHaveProperty('password');
      expect(member).not.toHaveProperty('passwordHash');
      expect(member).not.toHaveProperty('workspaceId');
      expect(member).not.toHaveProperty('token');
    }
    const serialized = JSON.stringify(response.body);
    expect(serialized).not.toContain('password');
    expect(serialized).not.toContain('token');

    const workspaceBMembers = await api()
      .get('/api/workspace/members')
      .set(bearer(adminB.token));
    expect(workspaceBMembers.status).toBe(200);
    expect(
      (workspaceBMembers.body.data as Array<{ id: string }>).map((member) => member.id)
    ).toEqual([adminB.id, salesB.id]);

    const unauthenticated = await api().get('/api/workspace/members');
    expect(unauthenticated.status).toBe(401);
    expectErrorEnvelope(unauthenticated.body);
  });
});
