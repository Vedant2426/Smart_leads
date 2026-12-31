import { beforeEach, describe, expect, it } from 'vitest';
import { Invitation } from '../../src/models';
import { INVITATION, USER_ROLES } from '../../src/constants';
import { hashInvitationToken } from '../../src/utils';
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

const createInvitation = (
  token: string,
  email: string
) =>
  api()
    .post('/api/invitations')
    .set(bearer(token))
    .send({ email });

const extractToken = (link: string): string => {
  const url = new URL(link);
  expect(url.pathname).toBe('/accept-invitation');
  const token = url.searchParams.get('token');
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  return token as string;
};

const validateInvitation = (token: string) =>
  api().post('/api/invitations/validate').send({ token });

const acceptInvitation = (token: string, email: string) =>
  api().post('/api/invitations/accept').send({
    token,
    name: 'Synthetic Invitee',
    password: TEST_PASSWORD,
    email,
  });

describe('workspace invitation administration', () => {
  let workspaceA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminA: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let workspaceB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['workspace'];
  let adminB: Awaited<ReturnType<typeof seedWorkspaceWithAdmin>>['admin'];
  let salesA: Awaited<ReturnType<typeof seedUser>>;

  beforeEach(async () => {
    const seededA = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Invitation Alpha'),
    });
    const seededB = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Invitation Beta'),
    });
    workspaceA = seededA.workspace;
    adminA = seededA.admin;
    workspaceB = seededB.workspace;
    adminB = seededB.admin;
    salesA = await seedUser({ workspaceId: workspaceA.id, role: USER_ROLES.SALES });
  });

  it('creates an invitation with a complete link, hash-only storage and scoped listing', async () => {
    const email = uniqueEmail('invitee');
    const response = await createInvitation(
      adminA.token,
      `  ${email.toUpperCase()}  `
    );

    expect(response.status).toBe(201);
    expectSuccessEnvelope(response.body);
    expect(response.body.data.invitation).toMatchObject({
      email,
      role: USER_ROLES.SALES,
      status: 'pending',
      acceptedAt: null,
      revokedAt: null,
    });
    expect(response.body.data.invitation).not.toHaveProperty('token');
    expect(response.body.data.invitation).not.toHaveProperty('tokenHash');

    const link: string = response.body.data.invitationLink;
    expect(link.startsWith(`${process.env.FRONTEND_URL}/accept-invitation?token=`)).toBe(true);
    const rawToken = extractToken(link);
    expect(response.body.data.invitationLink).toContain(rawToken);
    expect(JSON.stringify(response.body.data.invitation)).not.toContain(rawToken);

    const stored = await Invitation.findById(response.body.data.invitation.id);
    expect(stored).not.toBeNull();
    expect(stored?.workspaceId.toString()).toBe(workspaceA.id);
    expect(stored?.invitedBy.toString()).toBe(adminA.id);
    expect(stored?.email).toBe(email);
    expect(stored?.tokenHash).toBe(hashInvitationToken(rawToken));
    expect(stored?.tokenHash).not.toBe(rawToken);
    expect(stored?.acceptedAt).toBeNull();
    expect(stored?.revokedAt).toBeNull();
    const expiryMs =
      (stored?.expiresAt as Date).getTime() - (stored?.createdAt as Date).getTime();
    expect(expiryMs).toBeGreaterThanOrEqual(
      INVITATION.EXPIRY_HOURS * 60 * 60 * 1000 - 1000
    );
    expect(expiryMs).toBeLessThanOrEqual(
      INVITATION.EXPIRY_HOURS * 60 * 60 * 1000 + 1000
    );

    const validation = await validateInvitation(rawToken);
    expect(validation.status).toBe(200);
    expectSuccessEnvelope(validation.body);
    expect(validation.body.data).toEqual({
      email,
      workspaceName: workspaceA.name,
      expiresAt: stored?.expiresAt.toISOString(),
    });
    expect(JSON.stringify(validation.body)).not.toContain(stored?.tokenHash as string);

    const listA = await api()
      .get('/api/invitations')
      .set(bearer(adminA.token));
    expect(listA.status).toBe(200);
    expect(listA.body.data).toHaveLength(1);
    expect(listA.body.data[0]).toMatchObject({
      id: response.body.data.invitation.id,
      email,
      role: USER_ROLES.SALES,
      status: 'pending',
    });
    expect(listA.body.data[0]).not.toHaveProperty('tokenHash');
    expect(listA.body.data[0]).not.toHaveProperty('invitationLink');
    expect(JSON.stringify(listA.body)).not.toContain(rawToken);
    expect(JSON.stringify(listA.body)).not.toContain(stored?.tokenHash as string);

    const listB = await api()
      .get('/api/invitations')
      .set(bearer(adminB.token));
    expect(listB.status).toBe(200);
    expect(listB.body.data).toEqual([]);

    const crossRevoke = await api()
      .delete(`/api/invitations/${response.body.data.invitation.id}`)
      .set(bearer(adminB.token));
    expect(crossRevoke.status).toBe(404);
    expectErrorEnvelope(crossRevoke.body, 'Invitation not found');
    expect((await Invitation.findById(response.body.data.invitation.id))?.revokedAt).toBeNull();
  });

  it('restricts invitation administration and member listing to workspace administrators', async () => {
    const email = uniqueEmail('admin-only');
    const created = await createInvitation(adminA.token, email);
    const invitationId = created.body.data.invitation.id as string;

    const salesCreate = await createInvitation(salesA.token, uniqueEmail('sales-create'));
    expect(salesCreate.status).toBe(403);
    expectErrorEnvelope(salesCreate.body);

    const salesList = await api().get('/api/invitations').set(bearer(salesA.token));
    expect(salesList.status).toBe(403);
    expectErrorEnvelope(salesList.body);

    const salesRevoke = await api()
      .delete(`/api/invitations/${invitationId}`)
      .set(bearer(salesA.token));
    expect(salesRevoke.status).toBe(403);
    expectErrorEnvelope(salesRevoke.body);

    const salesMembers = await api()
      .get('/api/workspace/members')
      .set(bearer(salesA.token));
    expect(salesMembers.status).toBe(403);
    expectErrorEnvelope(salesMembers.body);

    const adminBCreate = await createInvitation(adminB.token, email);
    expect(adminBCreate.status).toBe(201);
    expect(adminBCreate.body.data.invitation.id).not.toBe(invitationId);
    expect(
      await Invitation.countDocuments({ workspaceId: workspaceB.id, email })
    ).toBe(1);

    const unauthenticated = await api().get('/api/invitations');
    expect(unauthenticated.status).toBe(401);
    expectErrorEnvelope(unauthenticated.body);
  });

  it('prevents duplicate active invitations per workspace and email even under races', async () => {
    const email = uniqueEmail('duplicate');
    const emailTaken = adminB.email;

    const existingAccount = await createInvitation(adminA.token, emailTaken);
    expect(existingAccount.status).toBe(409);
    expectErrorEnvelope(existingAccount.body, 'An account with this email already exists');
    expect(await Invitation.countDocuments({ workspaceId: workspaceA.id, email: emailTaken })).toBe(0);

    const attempts = await Promise.all([
      createInvitation(adminA.token, email),
      createInvitation(adminA.token, email.toUpperCase()),
      createInvitation(adminA.token, email),
    ]);
    const statuses = attempts.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409]);
    expect(await Invitation.countDocuments({ workspaceId: workspaceA.id, email })).toBe(1);

    const duplicate = await createInvitation(adminA.token, email);
    expect(duplicate.status).toBe(409);
    expectErrorEnvelope(duplicate.body, 'An active invitation already exists for this email');

    const otherWorkspace = await createInvitation(adminB.token, email);
    expect(otherWorkspace.status).toBe(201);
    expect(await Invitation.countDocuments({ workspaceId: workspaceB.id, email })).toBe(1);

    const invalidEmail = await createInvitation(adminA.token, 'not-an-email');
    expect(invalidEmail.status).toBe(400);
    expectErrorEnvelope(invalidEmail.body, 'Validation failed');
    expect(invalidEmail.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'body.email' })])
    );
  });

  it('revokes a pending invitation and rejects subsequent validation and acceptance', async () => {
    const email = uniqueEmail('revoked');
    const created = await createInvitation(adminA.token, email);
    const invitationId = created.body.data.invitation.id as string;
    const rawToken = extractToken(created.body.data.invitationLink);

    const revoked = await api()
      .delete(`/api/invitations/${invitationId}`)
      .set(bearer(adminA.token));
    expect(revoked.status).toBe(200);
    expect(revoked.body.data).toMatchObject({
      id: invitationId,
      status: 'revoked',
    });
    expect(revoked.body.data.revokedAt).toBeTruthy();

    const secondRevoke = await api()
      .delete(`/api/invitations/${invitationId}`)
      .set(bearer(adminA.token));
    expect(secondRevoke.status).toBe(400);
    expectErrorEnvelope(secondRevoke.body, 'Invitation is already revoked');

    const validation = await validateInvitation(rawToken);
    expect(validation.status).toBe(410);
    expectErrorEnvelope(validation.body, 'Invitation has been revoked');

    const acceptance = await acceptInvitation(rawToken, email);
    expect(acceptance.status).toBe(410);
    expectErrorEnvelope(acceptance.body, 'Invitation has been revoked');

    const listed = await api().get('/api/invitations').set(bearer(adminA.token));
    expect(listed.body.data[0]).toMatchObject({ id: invitationId, status: 'revoked' });

    const missing = await api()
      .delete('/api/invitations/0123456789abcdef01234567')
      .set(bearer(adminA.token));
    expect(missing.status).toBe(404);
    expectErrorEnvelope(missing.body, 'Invitation not found');

    const invalidId = await api()
      .delete('/api/invitations/not-an-id')
      .set(bearer(adminA.token));
    expect(invalidId.status).toBe(400);
    expectErrorEnvelope(invalidId.body, 'Validation failed');
  });

  it('rejects expired invitations and allows a fresh invitation for the same email', async () => {
    const email = uniqueEmail('expired');
    const created = await createInvitation(adminA.token, email);
    const oldId = created.body.data.invitation.id as string;
    const oldToken = extractToken(created.body.data.invitationLink);
    const past = new Date(Date.now() - 1000);
    await Invitation.updateOne({ _id: oldId }, { $set: { expiresAt: past } });

    const listed = await api().get('/api/invitations').set(bearer(adminA.token));
    expect(listed.body.data[0]).toMatchObject({ id: oldId, status: 'expired' });

    const validation = await validateInvitation(oldToken);
    expect(validation.status).toBe(410);
    expectErrorEnvelope(validation.body, 'Invitation has expired');

    const acceptance = await acceptInvitation(oldToken, email);
    expect(acceptance.status).toBe(410);
    expectErrorEnvelope(acceptance.body, 'Invitation has expired');

    const revokeExpired = await api()
      .delete(`/api/invitations/${oldId}`)
      .set(bearer(adminA.token));
    expect(revokeExpired.status).toBe(400);
    expectErrorEnvelope(revokeExpired.body, 'Invitation has already expired');

    const fresh = await createInvitation(adminA.token, email);
    expect(fresh.status).toBe(201);
    const freshToken = extractToken(fresh.body.data.invitationLink);
    expect(freshToken).not.toBe(oldToken);

    const oldStatus = await validateInvitation(oldToken);
    expect(oldStatus.status).toBe(410);
    expectErrorEnvelope(oldStatus.body, 'Invitation has expired');

    const freshStatus = await validateInvitation(freshToken);
    expect(freshStatus.status).toBe(200);

    const all = await api().get('/api/invitations').set(bearer(adminA.token));
    expect(all.body.data).toHaveLength(2);
    const byId = new Map(
      (all.body.data as Array<{ id: string; status: string }>).map((item) => [item.id, item])
    );
    expect(byId.get(oldId)?.status).toBe('expired');
    expect(byId.get(fresh.body.data.invitation.id)?.status).toBe('pending');
  });

  it('rejects invalid invitation tokens and malformed public payloads consistently', async () => {
    const unknownToken = 'a'.repeat(64);
    const unknownValidate = await validateInvitation(unknownToken);
    expect(unknownValidate.status).toBe(404);
    expectErrorEnvelope(unknownValidate.body, 'Invitation not found');

    const unknownAccept = await acceptInvitation(unknownToken, uniqueEmail('unknown'));
    expect(unknownAccept.status).toBe(404);
    expectErrorEnvelope(unknownAccept.body, 'Invitation not found');

    const malformedValidate = await api()
      .post('/api/invitations/validate')
      .send({ token: 'not-a-token' });
    expect(malformedValidate.status).toBe(400);
    expectErrorEnvelope(malformedValidate.body, 'Validation failed');
    expect(malformedValidate.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'body.token' })])
    );

    const malformedAccept = await api().post('/api/invitations/accept').send({
      token: 'not-a-token',
      name: 'Invalid Token User',
      password: TEST_PASSWORD,
    });
    expect(malformedAccept.status).toBe(400);
    expectErrorEnvelope(malformedAccept.body, 'Validation failed');
  });
});
