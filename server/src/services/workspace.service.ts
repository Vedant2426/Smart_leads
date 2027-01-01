import { Types } from 'mongoose';
import { User } from '../models';
import { MEMBERSHIP_STATUS } from '../constants';
import { IAuthenticatedUser, IWorkspaceMember } from '../interfaces';

export class WorkspaceService {
  static async listMembers(actor: IAuthenticatedUser): Promise<IWorkspaceMember[]> {
    const users = await User.find({
      workspaceId: new Types.ObjectId(actor.workspaceId),
      ...(actor.isDemo ? { isDemo: true, demoOwnerId: actor.workspaceId } : {}),
      membershipStatus: { $ne: MEMBERSHIP_STATUS.PENDING },
    })
      .select('_id name email role createdAt')
      .sort({ createdAt: 1, _id: 1 });

    return users.map((user) => ({
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      joinedAt: user.createdAt,
    }));
  }
}
