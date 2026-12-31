import { beforeEach, describe, expect, it } from 'vitest';
import { Invitation, User } from '../../src/models';
import { USER_ROLES } from '../../src/constants';
import { api, bearer, expectSuccessEnvelope } from '../helpers/api';
import { setupIntegrationDatabase } from '../helpers/database';
import {
  seedWorkspaceWithAdmin,
  uniqueEmail,
  uniqueWorkspaceName,
} from '../helpers/fixtures';
import { TEST_PASSWORD } from '../helpers/constants';

setupIntegrationDatabase();

describe('concurrent invitation acceptance', () => {
  let workspaceId: string;
  let adminToken: string;

  beforeEach(async () => {
    const seeded = await seedWorkspaceWithAdmin({
      workspaceName: uniqueWorkspaceName('Concurrent Invite Workspace'),
    });
    workspaceId = seeded.workspace.id;
    adminToken = seeded.admin.token;
  });

  it('creates exactly one account and consumes the invitation once under concurrent accepts', async () => {
    const email = uniqueEmail('concurrent-accept');
    const created = await api()
      .post('/api/invitations')
      .set(bearer(adminToken))
      .send({ email });
    expect(created.status).toBe(201);
    const invitationId = created.body.data.invitation.id as string;
    const token = new URL(created.body.data.invitationLink).searchParams.get(
      'token'
    ) as string;

    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        api()
          .post('/api/invitations/accept')
          .send({
            token,
            name: `Concurrent Employee ${index + 1}`,
            password: TEST_PASSWORD,
          })
      )
    );

    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses.filter((status) => status === 201)).toHaveLength(1);
    expect(statuses.filter((status) => status >= 400 && status < 500)).toHaveLength(4);
    expect(statuses.every((status) => status < 500)).toBe(true);

    const winner = responses.find((response) => response.status === 201);
    expect(winner).toBeDefined();
    expectSuccessEnvelope(winner?.body);
    expect(winner?.body.data.user).toMatchObject({
      email,
      role: USER_ROLES.SALES,
      workspaceId,
    });

    expect(await User.countDocuments({ email })).toBe(1);
    const storedUser = await User.findOne({ email });
    expect(storedUser?.role).toBe(USER_ROLES.SALES);
    expect(storedUser?.workspaceId.toString()).toBe(workspaceId);

    const storedInvitation = await Invitation.findById(invitationId);
    expect(storedInvitation?.acceptedAt).toBeInstanceOf(Date);
    expect(storedInvitation?.revokedAt).toBeNull();
  });
});
