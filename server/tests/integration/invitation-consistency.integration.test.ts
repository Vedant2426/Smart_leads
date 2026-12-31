import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Invitation, User } from '../../src/models';
import { MEMBERSHIP_STATUS, USER_ROLES } from '../../src/constants';
import { AuthService } from '../../src/services';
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

const acceptInvitation = (token: string, name = 'Recovered Employee') =>
  api().post('/api/invitations/accept').send({
    token,
    name,
    password: TEST_PASSWORD,
  });

describe('invitation acceptance consistency and recovery', () => {
  let workspaceA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let workspaceB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];

  beforeEach(async () => {
    const seededA = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Consistency Alpha'),
    });
    const seededB = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Consistency Beta'),
    });
    workspaceA = seededA.workspace;
    adminA = seededA.admin;
    workspaceB = seededB.workspace;
    adminB = seededB.admin;
  });

  it('keeps interrupted pending memberships unusable until token recovery completes finalization', async () => {
    const email = uniqueEmail('interrupted-activation');
    const invitation = await createInvitation(adminA.token, email);
    const activationSpy = vi
      .spyOn(User, 'findOneAndUpdate')
      .mockImplementationOnce(async () => {
        throw new Error('Simulated interruption before activation');
      });

    try {
      const interrupted = await acceptInvitation(invitation.token, 'Interrupted Employee');
      expect(interrupted.status).toBe(500);
      expectErrorEnvelope(interrupted.body);
    } finally {
      activationSpy.mockRestore();
    }

    const pendingUser = await User.findOne({ email });
    expect(pendingUser).not.toBeNull();
    expect(pendingUser?.membershipStatus).toBe(MEMBERSHIP_STATUS.PENDING);
    expect(pendingUser?.pendingInvitationId?.toString()).toBe(invitation.id);
    expect(pendingUser?.role).toBe(USER_ROLES.SALES);
    expect(pendingUser?.workspaceId.toString()).toBe(workspaceA.id);
    const interruptedInvitation = await Invitation.findById(invitation.id);
    expect(interruptedInvitation?.claimedAt).toBeInstanceOf(Date);
    expect(interruptedInvitation?.acceptedAt).toBeNull();

    const activationPendingList = await api()
      .get('/api/invitations')
      .set(bearer(adminA.token));
    expect(activationPendingList.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: invitation.id, status: 'activation_pending' }),
      ])
    );

    const login = await api()
      .post('/api/auth/login')
      .send({ email, password: TEST_PASSWORD });
    expect(login.status).toBe(401);
    expectErrorEnvelope(login.body, 'Invalid email or password');

    const pendingToken = AuthService.generateToken({
      id: pendingUser!._id.toString(),
      email,
      role: USER_ROLES.SALES,
    });
    const profile = await api()
      .get('/api/auth/profile')
      .set(bearer(pendingToken));
    expect(profile.status).toBe(401);
    expectErrorEnvelope(profile.body);

    const members = await api()
      .get('/api/workspace/members')
      .set(bearer(adminA.token));
    expect(members.status).toBe(200);
    expect(
      (members.body.data as Array<{ id: string }>).some(
        (member) => member.id === pendingUser!._id.toString()
      )
    ).toBe(false);

    const assignment = await api()
      .post('/api/leads')
      .set(bearer(adminA.token))
      .send({
        name: 'Pending Assignee Attempt',
        email: 'pending-assignee@example.test',
        source: 'website',
        assignedTo: pendingUser!._id.toString(),
      });
    expect(assignment.status).toBe(400);
    expectErrorEnvelope(assignment.body, 'Assignee must belong to this workspace');

    const validation = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(validation.status).toBe(200);

    const recovered = await acceptInvitation(invitation.token, 'Recovered Employee');
    expect(recovered.status).toBe(201);
    expectSuccessEnvelope(recovered.body);
    expect(recovered.body.data.user).toMatchObject({
      id: pendingUser!._id.toString(),
      name: 'Interrupted Employee',
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });
    expect(await User.countDocuments({ email })).toBe(1);

    const activeUser = await User.findById(pendingUser!._id);
    expect(activeUser?.membershipStatus).toBe(MEMBERSHIP_STATUS.ACTIVE);
    expect(activeUser?.pendingInvitationId).toBeNull();

    const activeLogin = await api()
      .post('/api/auth/login')
      .send({ email, password: TEST_PASSWORD });
    expect(activeLogin.status).toBe(200);
    expect(activeLogin.body.data.workspace).toEqual({
      id: workspaceA.id,
      name: workspaceA.name,
    });

    const activeProfile = await api()
      .get('/api/auth/profile')
      .set(bearer(recovered.body.data.token));
    expect(activeProfile.status).toBe(200);

    const activeMembers = await api()
      .get('/api/workspace/members')
      .set(bearer(adminA.token));
    expect(
      (activeMembers.body.data as Array<{ id: string }>).some(
        (member) => member.id === pendingUser!._id.toString()
      )
    ).toBe(true);

    const activeAssignment = await api()
      .post('/api/leads')
      .set(bearer(adminA.token))
      .send({
        name: 'Recovered Assignee Lead',
        email: 'recovered-assignee@example.test',
        source: 'website',
        assignedTo: pendingUser!._id.toString(),
      });
    expect(activeAssignment.status).toBe(201);
    expect(activeAssignment.body.data.assignedTo).toBe(pendingUser!._id.toString());
  });

  it('rejects an expired interrupted registration before any membership is created', async () => {
    const email = uniqueEmail('interrupted-claim-expired');
    const invitation = await createInvitation(adminA.token, email);
    await Invitation.updateOne(
      { _id: invitation.id },
      {
        $set: {
          claimedAt: new Date(),
          acceptedAt: new Date(),
          expiresAt: new Date(Date.now() - 1000),
        },
      }
    );

    expect(await User.countDocuments({ email })).toBe(0);

    const validation = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(validation.status).toBe(410);
    expectErrorEnvelope(validation.body, 'Invitation has expired');

    const recovery = await acceptInvitation(invitation.token, 'Expired Recovery');
    expect(recovery.status).toBe(410);
    expectErrorEnvelope(recovery.body, 'Invitation has expired');
    expect(await User.countDocuments({ email })).toBe(0);
  });

  it('rejects revocation racing before the atomic claim without creating any membership', async () => {
    const email = uniqueEmail('revoked-during-accept');
    const invitation = await createInvitation(adminA.token, email);
    const originalClaim = Invitation.findOneAndUpdate.bind(Invitation);
    const claimSpy = vi
      .spyOn(Invitation, 'findOneAndUpdate')
      .mockImplementationOnce((async (...args: unknown[]) => {
        await Invitation.updateOne(
          { _id: invitation.id },
          { $set: { revokedAt: new Date() } }
        );
        return (originalClaim as (...fnArgs: unknown[]) => unknown)(...args);
      }) as unknown as typeof Invitation.findOneAndUpdate);

    try {
      const response = await acceptInvitation(invitation.token);
      expect(response.status).toBe(410);
      expectErrorEnvelope(response.body, 'Invitation has been revoked');
    } finally {
      claimSpy.mockRestore();
    }

    expect(await User.countDocuments({ email })).toBe(0);
    expect(
      await User.countDocuments({
        email,
        membershipStatus: MEMBERSHIP_STATUS.PENDING,
      })
    ).toBe(0);
    const storedInvitation = await Invitation.findById(invitation.id);
    expect(storedInvitation?.acceptedAt).toBeNull();
    expect(storedInvitation?.revokedAt).toBeInstanceOf(Date);

    const retry = await acceptInvitation(invitation.token);
    expect(retry.status).toBe(410);
    expectErrorEnvelope(retry.body, 'Invitation has been revoked');
    expect(await User.countDocuments({ email })).toBe(0);
  });

  it('rejects expiration racing before the atomic claim without creating any membership', async () => {
    const email = uniqueEmail('expired-during-accept');
    const invitation = await createInvitation(adminA.token, email);
    const originalClaim = Invitation.findOneAndUpdate.bind(Invitation);
    const claimSpy = vi
      .spyOn(Invitation, 'findOneAndUpdate')
      .mockImplementationOnce((async (...args: unknown[]) => {
        await Invitation.updateOne(
          { _id: invitation.id },
          { $set: { expiresAt: new Date(Date.now() - 1000) } }
        );
        return (originalClaim as (...fnArgs: unknown[]) => unknown)(...args);
      }) as unknown as typeof Invitation.findOneAndUpdate);

    try {
      const response = await acceptInvitation(invitation.token);
      expect(response.status).toBe(410);
      expectErrorEnvelope(response.body, 'Invitation has expired');
    } finally {
      claimSpy.mockRestore();
    }

    expect(await User.countDocuments({ email })).toBe(0);
    expect(
      await User.countDocuments({
        email,
        membershipStatus: MEMBERSHIP_STATUS.PENDING,
      })
    ).toBe(0);
    const storedInvitation = await Invitation.findById(invitation.id);
    expect(storedInvitation?.acceptedAt).toBeNull();

    const validation = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(validation.status).toBe(410);
    expectErrorEnvelope(validation.body, 'Invitation has expired');
  });

  it('leaves no pending membership when the invitation claim fails and allows a clean retry', async () => {
    const email = uniqueEmail('claim-failure-cleanup');
    const invitation = await createInvitation(adminA.token, email);
    const claimSpy = vi
      .spyOn(Invitation, 'findOneAndUpdate')
      .mockRejectedValueOnce(new Error('Simulated claim failure'));

    try {
      const failed = await acceptInvitation(invitation.token);
      expect(failed.status).toBe(500);
      expectErrorEnvelope(failed.body);
    } finally {
      claimSpy.mockRestore();
    }

    expect(await User.countDocuments({ email })).toBe(0);
    expect(
      await User.countDocuments({ membershipStatus: MEMBERSHIP_STATUS.PENDING })
    ).toBe(0);
    const pendingInvitation = await Invitation.findById(invitation.id);
    expect(pendingInvitation?.acceptedAt).toBeNull();
    expect(pendingInvitation?.revokedAt).toBeNull();

    const retry = await acceptInvitation(invitation.token);
    expect(retry.status).toBe(201);
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('keeps existing active workspace administrators and sales users fully functional', async () => {
    const salesA = await seedUser({
      workspaceId: workspaceA.id,
      role: USER_ROLES.SALES,
    });

    const adminLogin = await api()
      .post('/api/auth/login')
      .send({ email: adminA.email, password: TEST_PASSWORD });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.user.workspaceId).toBe(workspaceA.id);

    const salesLogin = await api()
      .post('/api/auth/login')
      .send({ email: salesA.email, password: TEST_PASSWORD });
    expect(salesLogin.status).toBe(200);
    expect(salesLogin.body.data.user).toMatchObject({
      id: salesA.id,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });

    const adminProfile = await api()
      .get('/api/auth/profile')
      .set(bearer(adminA.token));
    expect(adminProfile.status).toBe(200);
    const salesProfile = await api()
      .get('/api/auth/profile')
      .set(bearer(salesA.token));
    expect(salesProfile.status).toBe(200);

    const members = await api()
      .get('/api/workspace/members')
      .set(bearer(adminA.token));
    expect(members.status).toBe(200);
    expect(
      new Set((members.body.data as Array<{ id: string }>).map((member) => member.id))
    ).toEqual(new Set([adminA.id, salesA.id]));

    const assignedLead = await api()
      .post('/api/leads')
      .set(bearer(adminA.token))
      .send({
        name: 'Existing Sales Assignment',
        email: 'existing-sales-assignment@example.test',
        source: 'website',
        assignedTo: salesA.id,
      });
    expect(assignedLead.status).toBe(201);
    expect(assignedLead.body.data).toMatchObject({
      workspaceId: workspaceA.id,
      assignedTo: salesA.id,
    });

    const crossWorkspaceMembers = await api()
      .get('/api/workspace/members')
      .set(bearer(adminB.token));
    expect(crossWorkspaceMembers.status).toBe(200);
    expect(
      (crossWorkspaceMembers.body.data as Array<{ id: string }>).map(
        (member) => member.id
      )
    ).toEqual([adminB.id]);
    expect(workspaceB.id).not.toBe(workspaceA.id);
  });
});
