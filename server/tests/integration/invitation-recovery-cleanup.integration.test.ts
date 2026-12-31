import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Invitation, User } from '../../src/models';
import { MEMBERSHIP_STATUS, USER_ROLES } from '../../src/constants';
import { api, bearer, expectErrorEnvelope, expectSuccessEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';
import {
  seedWorkspaceWithAdmin,
  uniqueEmail,
  uniqueWorkspaceName,
} from '../helpers/fixtures';
import { TEST_PASSWORD } from '../helpers/constants';

setupIntegrationDatabase();

const createInvitation = async (adminToken: string, email: string) => {
  const response = await api()
    .post('/api/invitations')
    .set(bearer(adminToken))
    .send({ email });
  expect(response.status).toBe(201);
  return {
    id: response.body.data.invitation.id as string,
    token: new URL(response.body.data.invitationLink).searchParams.get('token') as string,
  };
};

const acceptInvitation = (
  token: string,
  name = 'Recovered Employee',
  password = TEST_PASSWORD
) =>
  api().post('/api/invitations/accept').send({
    token,
    name,
    password,
  });

const interruptActivation = async (token: string) => {
  const activationSpy = vi
    .spyOn(User, 'findOneAndUpdate')
    .mockImplementationOnce(async () => {
      throw new Error('Simulated activation interruption');
    });
  try {
    const response = await acceptInvitation(token, 'Interrupted Employee');
    expect(response.status).toBe(500);
    expectErrorEnvelope(response.body);
  } finally {
    activationSpy.mockRestore();
  }
};

const expireInvitation = async (invitationId: string) => {
  await Invitation.updateOne(
    { _id: invitationId },
    { $set: { expiresAt: new Date(Date.now() - 1000) } }
  );
};

describe('invitation recovery, cleanup and expiry', () => {
  let workspaceA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];

  beforeEach(async () => {
    const seeded = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Recovery Alpha'),
    });
    workspaceA = seeded.workspace;
    adminA = seeded.admin;
  });

  it('rejects an expired interrupted registration and removes its pending membership', async () => {
    const email = uniqueEmail('expired-interrupted');
    const invitation = await createInvitation(adminA.token, email);
    await interruptActivation(invitation.token);
    await expireInvitation(invitation.id);

    const listed = await api().get('/api/invitations').set(bearer(adminA.token));
    expect(listed.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: invitation.id, status: 'expired' }),
      ])
    );

    const validation = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(validation.status).toBe(410);
    expectErrorEnvelope(validation.body, 'Invitation has expired');

    const rejected = await acceptInvitation(invitation.token, 'Expired Recovery');
    expect(rejected.status).toBe(410);
    expectErrorEnvelope(rejected.body, 'Invitation has expired');
    expect(rejected.body.data).toBeNull();
    expect(await User.countDocuments({ email })).toBe(0);
  });

  it('cleans up abandoned pending membership and allows reinvitation after expiry', async () => {
    const email = uniqueEmail('abandoned-reinvite');
    const oldInvitation = await createInvitation(adminA.token, email);
    await interruptActivation(oldInvitation.token);
    await expireInvitation(oldInvitation.id);
    expect(await User.countDocuments({ email })).toBe(1);

    const newInvitation = await createInvitation(adminA.token, email);
    expect(newInvitation.id).not.toBe(oldInvitation.id);
    expect(await User.countDocuments({ email })).toBe(0);

    const oldToken = await api()
      .post('/api/invitations/validate')
      .send({ token: oldInvitation.token });
    expect(oldToken.status).toBe(410);
    expectErrorEnvelope(oldToken.body, 'Invitation has expired');

    const accepted = await acceptInvitation(newInvitation.token, 'Fresh Invitee');
    expect(accepted.status).toBe(201);
    expectSuccessEnvelope(accepted.body);
    expect(accepted.body.data.user).toMatchObject({
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('invalidates an interrupted invitation when a replacement is issued', async () => {
    const email = uniqueEmail('replacement-invalidates');
    const oldInvitation = await createInvitation(adminA.token, email);
    await interruptActivation(oldInvitation.token);

    const cancel = await api()
      .delete(`/api/invitations/${oldInvitation.id}`)
      .set(bearer(adminA.token));
    expect(cancel.status).toBe(200);

    const newInvitation = await createInvitation(adminA.token, email);
    expect(newInvitation.id).not.toBe(oldInvitation.id);

    const oldRecovery = await acceptInvitation(oldInvitation.token, 'Old Recovery');
    expect(oldRecovery.status).toBe(410);
    expectErrorEnvelope(oldRecovery.body, 'Invitation has been revoked');

    const accepted = await acceptInvitation(newInvitation.token, 'New Recovery');
    expect(accepted.status).toBe(201);
    expectSuccessEnvelope(accepted.body);
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('cleans abandoned incomplete membership before workspace registration', async () => {
    const email = uniqueEmail('abandoned-register');
    const invitation = await createInvitation(adminA.token, email);
    await interruptActivation(invitation.token);
    await expireInvitation(invitation.id);
    expect(await User.countDocuments({ email })).toBe(1);

    const registration = await api().post('/api/auth/register-workspace').send({
      name: 'Recovered Account Owner',
      email,
      password: TEST_PASSWORD,
      workspaceName: uniqueWorkspaceName('Recovered Workspace'),
    });
    expect(registration.status).toBe(201);
    expectSuccessEnvelope(registration.body);
    expect(registration.body.data.user).toMatchObject({
      email,
      role: USER_ROLES.ADMIN,
    });

    const storedUsers = await User.find({ email });
    expect(storedUsers).toHaveLength(1);
    expect(storedUsers[0].membershipStatus).not.toBe(MEMBERSHIP_STATUS.PENDING);

    const oldToken = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(oldToken.status).toBe(410);
    expectErrorEnvelope(oldToken.body, 'Invitation has expired');
  });

  it('keeps completed memberships active and accepted after invitation expiry', async () => {
    const email = uniqueEmail('completed-expiry');
    const invitation = await createInvitation(adminA.token, email);
    const accepted = await acceptInvitation(invitation.token, 'Completed Employee');
    expect(accepted.status).toBe(201);
    const userId = accepted.body.data.user.id as string;

    await expireInvitation(invitation.id);

    const listed = await api().get('/api/invitations').set(bearer(adminA.token));
    expect(listed.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: invitation.id, status: 'accepted' }),
      ])
    );

    const login = await api()
      .post('/api/auth/login')
      .send({ email, password: TEST_PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.data.user).toMatchObject({
      id: userId,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });

    const profile = await api()
      .get('/api/auth/profile')
      .set(bearer(accepted.body.data.token));
    expect(profile.status).toBe(200);

    const members = await api()
      .get('/api/workspace/members')
      .set(bearer(adminA.token));
    expect(
      (members.body.data as Array<{ id: string }>).some((member) => member.id === userId)
    ).toBe(true);

    const assignedLead = await api()
      .post('/api/leads')
      .set(bearer(adminA.token))
      .send({
        name: 'Completed Membership Lead',
        email: 'completed-membership@example.test',
        source: 'website',
        assignedTo: userId,
      });
    expect(assignedLead.status).toBe(201);
    expect(assignedLead.body.data.assignedTo).toBe(userId);
  });

  it('safely resolves cancellation winning the race against activation', async () => {
    const email = uniqueEmail('cancel-wins-race');
    const invitation = await createInvitation(adminA.token, email);
    const originalUpdate = User.findOneAndUpdate.bind(User);
    let cancelStatus: number | undefined;

    const activationSpy = vi
      .spyOn(User, 'findOneAndUpdate')
      .mockImplementationOnce((async (...args: unknown[]) => {
        const cancel = await api()
          .delete(`/api/invitations/${invitation.id}`)
          .set(bearer(adminA.token));
        cancelStatus = cancel.status;
        return (
          originalUpdate as (...fnArgs: unknown[]) => Promise<unknown>
        )(...args);
      }) as unknown as typeof User.findOneAndUpdate);

    let accepted;
    try {
      accepted = await acceptInvitation(invitation.token, 'Race Loser');
    } finally {
      activationSpy.mockRestore();
    }

    expect(cancelStatus).toBe(200);
    expect(accepted.status).toBe(410);
    expectErrorEnvelope(accepted.body, 'Invitation has been revoked');
    expect(await User.countDocuments({ email })).toBe(0);

    const storedInvitation = await Invitation.findById(invitation.id);
    expect(storedInvitation?.revokedAt).toBeInstanceOf(Date);
    expect(storedInvitation?.acceptedAt).toBeNull();
  });
});
