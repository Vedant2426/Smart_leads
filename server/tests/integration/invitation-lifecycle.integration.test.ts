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

const interruptActivation = async (
  token: string,
  name = 'Interrupted Employee',
  password = TEST_PASSWORD
) => {
  const activationSpy = vi
    .spyOn(User, 'findOneAndUpdate')
    .mockImplementationOnce(async () => {
      throw new Error('Simulated activation interruption');
    });
  try {
    const response = await acceptInvitation(token, name, password);
    expect(response.status).toBe(500);
    expectErrorEnvelope(response.body);
  } finally {
    activationSpy.mockRestore();
  }
};

describe('invitation lifecycle correction', () => {
  let workspaceA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let adminB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];

  beforeEach(async () => {
    const seededA = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Lifecycle Alpha'),
    });
    const seededB = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Lifecycle Beta'),
    });
    workspaceA = seededA.workspace;
    adminA = seededA.admin;
    adminB = seededB.admin;
  });

  it('lets administrators cancel an activation-pending invitation after the token is lost', async () => {
    const email = uniqueEmail('lost-token-cancel');
    const invitation = await createInvitation(adminA.token, email);
    await interruptActivation(invitation.token);

    const stored = await Invitation.findById(invitation.id);
    expect(stored?.claimedAt).toBeInstanceOf(Date);
    expect(stored?.acceptedAt).toBeNull();

    const list = await api().get('/api/invitations').set(bearer(adminA.token));
    expect(list.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: invitation.id, status: 'activation_pending' }),
      ])
    );

    const cancel = await api()
      .delete(`/api/invitations/${invitation.id}`)
      .set(bearer(adminA.token));
    expect(cancel.status).toBe(200);
    expect(cancel.body.data).toMatchObject({ id: invitation.id, status: 'revoked' });
    expect(await User.countDocuments({ email })).toBe(0);

    const oldToken = await api()
      .post('/api/invitations/validate')
      .send({ token: invitation.token });
    expect(oldToken.status).toBe(410);
    expectErrorEnvelope(oldToken.body, 'Invitation has been revoked');
  });

  it('allows successful reinvitation and acceptance after cancellation', async () => {
    const email = uniqueEmail('reinvite-after-cancel');
    const oldInvitation = await createInvitation(adminA.token, email);
    await interruptActivation(oldInvitation.token);

    const cancel = await api()
      .delete(`/api/invitations/${oldInvitation.id}`)
      .set(bearer(adminA.token));
    expect(cancel.status).toBe(200);

    const newInvitation = await createInvitation(adminA.token, email);
    expect(newInvitation.id).not.toBe(oldInvitation.id);

    const oldToken = await api()
      .post('/api/invitations/validate')
      .send({ token: oldInvitation.token });
    expect(oldToken.status).toBe(410);
    expectErrorEnvelope(oldToken.body, 'Invitation has been revoked');

    const accepted = await acceptInvitation(newInvitation.token, 'Reinvited Employee');
    expect(accepted.status).toBe(201);
    expectSuccessEnvelope(accepted.body);
    expect(accepted.body.data.user).toMatchObject({
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('recovers a claimed invitation that has no pending membership', async () => {
    const email = uniqueEmail('claimed-no-user');
    const invitation = await createInvitation(adminA.token, email);
    await Invitation.updateOne(
      { _id: invitation.id },
      { $set: { claimedAt: new Date() } }
    );
    expect(await User.countDocuments({ email })).toBe(0);

    const listed = await api().get('/api/invitations').set(bearer(adminA.token));
    expect(listed.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: invitation.id, status: 'activation_pending' }),
      ])
    );

    const recovered = await acceptInvitation(invitation.token, 'Claimed Recovery');
    expect(recovered.status).toBe(201);
    expectSuccessEnvelope(recovered.body);
    expect(recovered.body.data.user).toMatchObject({
      email,
      role: USER_ROLES.SALES,
      workspaceId: workspaceA.id,
    });

    const storedUser = await User.findOne({ email });
    expect(storedUser?.membershipStatus).toBe(MEMBERSHIP_STATUS.ACTIVE);
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('rejects an interrupted registration after cancellation and clears incomplete data', async () => {
    const email = uniqueEmail('revoked-interrupted');
    const invitation = await createInvitation(adminA.token, email);
    await interruptActivation(invitation.token);

    const cancel = await api()
      .delete(`/api/invitations/${invitation.id}`)
      .set(bearer(adminA.token));
    expect(cancel.status).toBe(200);

    const rejected = await acceptInvitation(invitation.token, 'Revoked Recovery');
    expect(rejected.status).toBe(410);
    expectErrorEnvelope(rejected.body, 'Invitation has been revoked');
    expect(await User.countDocuments({ email })).toBe(0);
  });

  it('rejects mismatched recovery credentials without replacing the stored password', async () => {
    const email = uniqueEmail('mismatched-recovery');
    const invitation = await createInvitation(adminA.token, email);
    await interruptActivation(invitation.token, 'Original Employee', TEST_PASSWORD);

    const pendingBefore = await User.findOne({ email }).select('+password');
    expect(pendingBefore).not.toBeNull();
    expect(await pendingBefore!.comparePassword(TEST_PASSWORD)).toBe(true);

    const mismatched = await acceptInvitation(
      invitation.token,
      'Retry Employee',
      'DifferentPass456'
    );
    expect(mismatched.status).toBe(401);
    expectErrorEnvelope(mismatched.body, 'Invalid invitation credentials');
    expect(mismatched.body.data).toBeNull();

    const pendingAfter = await User.findOne({ email }).select('+password');
    expect(pendingAfter?.name).toBe('Original Employee');
    expect(await pendingAfter!.comparePassword(TEST_PASSWORD)).toBe(true);
    expect(await pendingAfter!.comparePassword('DifferentPass456')).toBe(false);
    expect(pendingAfter?.membershipStatus).toBe(MEMBERSHIP_STATUS.PENDING);

    const invitationAfter = await Invitation.findById(invitation.id);
    expect(invitationAfter?.claimedAt).toBeInstanceOf(Date);
    expect(invitationAfter?.acceptedAt).toBeNull();
    expect(invitationAfter?.revokedAt).toBeNull();
  });

  it('lets activation win safely when cancellation races after membership activation', async () => {
    const email = uniqueEmail('activation-wins-race');
    const invitation = await createInvitation(adminA.token, email);
    const originalUpdate = User.findOneAndUpdate.bind(User);
    let cancelStatus: number | undefined;
    let cancelBody: Record<string, unknown> | undefined;

    const activationSpy = vi
      .spyOn(User, 'findOneAndUpdate')
      .mockImplementationOnce((async (...args: unknown[]) => {
        const result = await (
          originalUpdate as (...fnArgs: unknown[]) => Promise<unknown>
        )(...args);
        const cancel = await api()
          .delete(`/api/invitations/${invitation.id}`)
          .set(bearer(adminA.token));
        cancelStatus = cancel.status;
        cancelBody = cancel.body as Record<string, unknown>;
        return result;
      }) as unknown as typeof User.findOneAndUpdate);

    let accepted;
    try {
      accepted = await acceptInvitation(invitation.token, 'Race Winner');
    } finally {
      activationSpy.mockRestore();
    }

    expect(accepted.status).toBe(201);
    expect(cancelStatus).toBe(400);
    expect(cancelBody).toMatchObject({
      success: false,
      message: 'Accepted invitations cannot be revoked',
      data: null,
    });

    const storedInvitation = await Invitation.findById(invitation.id);
    expect(storedInvitation?.revokedAt).toBeNull();
    expect(storedInvitation?.acceptedAt).toBeInstanceOf(Date);
    const storedUser = await User.findOne({ email });
    expect(storedUser?.membershipStatus).toBe(MEMBERSHIP_STATUS.ACTIVE);
    expect(await User.countDocuments({ email })).toBe(1);
  });

  it('rejects cross-workspace cancellation of an activation-pending invitation', async () => {
    const email = uniqueEmail('cross-workspace-cancel');
    const invitation = await createInvitation(adminA.token, email);
    await interruptActivation(invitation.token);

    const crossCancel = await api()
      .delete(`/api/invitations/${invitation.id}`)
      .set(bearer(adminB.token));
    expect(crossCancel.status).toBe(404);
    expectErrorEnvelope(crossCancel.body, 'Invitation not found');

    const stored = await Invitation.findById(invitation.id);
    expect(stored?.revokedAt).toBeNull();
    expect(stored?.claimedAt).toBeInstanceOf(Date);
    expect(await User.countDocuments({ email, membershipStatus: MEMBERSHIP_STATUS.PENDING })).toBe(1);

    const ownerCancel = await api()
      .delete(`/api/invitations/${invitation.id}`)
      .set(bearer(adminA.token));
    expect(ownerCancel.status).toBe(200);
    expect(await User.countDocuments({ email })).toBe(0);
  });
});
