import { Types } from 'mongoose';
import { env } from '../config/env';
import { UserRole } from '../constants';
import { IAuthenticatedUser, IAuthResponse } from '../interfaces';
import { Lead, User, Workspace } from '../models';
import { AppError, ForbiddenError, UnauthorizedError } from '../utils';
import { AuthService } from './auth.service';
import { cleanupDemos, closeDemo } from './demoCleanup';
import { demoLeads, demoTeam } from './demoSeed';
import { insertInDemoSlot } from './demoSlots';

export class DemoService {
  static async start(role: UserRole): Promise<IAuthResponse> {
    const workspaceId = new Types.ObjectId();
    const team = demoTeam(workspaceId);
    const identity = team.find(member => member.role === role)!;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + env.DEMO_DURATION_MINUTES * 60_000);
    const owner = { demoUserId: identity._id };
    const unavailable = new AppError('Demo temporarily unavailable. Please retry later.', 503);
    let reserved = false;
    try {
      await Promise.all([Workspace.init(), Lead.init(), User.init()]);
      await cleanupDemos(now, false);
      const workspace = await insertInDemoSlot(
        env.DEMO_MAX_ACTIVE_WORKSPACES,
        () => Workspace.distinct('demoSlot', { isDemo: true }).exec(),
        demoSlot => Workspace.create({
          _id: workspaceId, name: 'Northstar Studio', createdBy: team[0]._id,
          isDemo: true, demoSlot, ...owner, demoExpiresAt: expiresAt, demoState: 'provisioning',
        }),
        unavailable
      );
      reserved = true;
      await User.insertMany(team);
      await Lead.insertMany(demoLeads(team, env.DEMO_MAX_LEADS_PER_WORKSPACE, now));
      const id = identity._id.toString();
      const token = AuthService.generateToken({
        id, email: identity.email, role, demoWorkspaceId: workspaceId.toString(),
      }, expiresAt);
      const activation = await Workspace.updateOne({
        _id: workspaceId, isDemo: true, ...owner, demoState: 'provisioning',
        demoExpiresAt: { $gt: new Date() },
      }, { $set: { demoState: 'active' } });
      if (!activation.matchedCount || Math.floor(expiresAt.getTime() / 1000) * 1000 <= Date.now()) {
        throw unavailable;
      }
      return {
        token,
        user: { id, name: identity.name, email: identity.email, role, workspaceId: String(workspaceId) },
        workspace: { id: String(workspaceId), name: workspace.name, isDemo: true, demoExpiresAt: expiresAt },
      };
    } catch (error) {
      if (reserved) {
        await closeDemo(workspaceId, owner).catch(() => console.warn('Demo rollback deferred'));
      }
      if (error !== unavailable) console.warn('Demo provisioning unavailable');
      throw unavailable;
    }
  }

  static async end(actor: IAuthenticatedUser): Promise<void> {
    if (!actor.isDemo) throw new ForbiddenError('Demo session required');
    const closed = await closeDemo(new Types.ObjectId(actor.workspaceId), {
      demoUserId: new Types.ObjectId(actor.id),
    });
    if (!closed) throw new UnauthorizedError('Demo session unavailable');
  }
}
