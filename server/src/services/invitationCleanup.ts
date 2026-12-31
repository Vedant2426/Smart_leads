import { Types } from 'mongoose';
import { MEMBERSHIP_STATUS } from '../constants';
import { Invitation, User } from '../models';

const MAX_CLEANUP_INVITATIONS = 100;

export async function cleanupIncompleteUsersForInvitation(
  invitationId: Types.ObjectId | string,
  workspaceId?: Types.ObjectId | string
): Promise<void> {
  const filter: Record<string, unknown> = {
    pendingInvitationId: invitationId,
    membershipStatus: MEMBERSHIP_STATUS.PENDING,
  };
  if (workspaceId) {
    filter.workspaceId = workspaceId;
  }
  await User.deleteMany(filter).catch(() => undefined);
}

export async function cleanupAbandonedIncompleteRegistrations(
  email: string,
  now = new Date()
): Promise<void> {
  const abandonedInvitations = await Invitation.find({
    email,
    $or: [{ expiresAt: { $lte: now } }, { revokedAt: { $ne: null } }],
  })
    .select('_id')
    .limit(MAX_CLEANUP_INVITATIONS);

  if (abandonedInvitations.length === 0) {
    return;
  }

  const invitationIds = abandonedInvitations.map((invitation) => invitation._id);
  await User.deleteMany({
    email,
    membershipStatus: MEMBERSHIP_STATUS.PENDING,
    pendingInvitationId: { $in: invitationIds },
  }).catch(() => undefined);
}
