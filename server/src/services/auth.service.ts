import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { User, Workspace } from '../models';
import { env } from '../config/env';
import { MEMBERSHIP_STATUS, USER_ROLES, UserRole } from '../constants';
import {
  IAuthContext,
  IUserPayload,
  IAuthResponse,
  ILoginRequest,
  IRegisterWorkspaceRequest,
  IWorkspaceSummary,
} from '../interfaces';
import { ConflictError, UnauthorizedError } from '../utils';
import { cleanupAbandonedIncompleteRegistrations } from './invitationCleanup';

const isDuplicateKeyError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  return (error as { code?: unknown }).code === 11000;
};

export class AuthService {
  static normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  static generateToken(payload: IUserPayload, expiresAt?: Date): string {
    if (expiresAt) {
      return jwt.sign({ ...payload, exp: Math.floor(expiresAt.getTime() / 1000) },
        env.JWT_SECRET, { algorithm: 'HS256' });
    }
    return jwt.sign(payload, env.JWT_SECRET, {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'],
    } as jwt.SignOptions);
  }

  static verifyToken(token: string): IUserPayload {
    const decoded = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    });

    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      typeof decoded.id !== 'string' ||
      typeof decoded.email !== 'string' ||
      (decoded.role !== USER_ROLES.ADMIN && decoded.role !== USER_ROLES.SALES)
    ) {
      throw new UnauthorizedError('Invalid or expired token');
    }

    return {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role as UserRole,
      ...(typeof decoded.demoWorkspaceId === 'string' ? { demoWorkspaceId: decoded.demoWorkspaceId } : {}),
    };
  }

  private static async resolveWorkspace(
    workspaceId: Types.ObjectId | undefined | null,
    demoUserId?: string
  ): Promise<IWorkspaceSummary | null> {
    if (!workspaceId || !mongoose.isValidObjectId(workspaceId)) {
      return null;
    }

    const workspace = await Workspace.findById(workspaceId)
      .select('_id name isDemo demoState demoExpiresAt demoUserId');
    if (!workspace) {
      return null;
    }

    if (workspace.isDemo || demoUserId) {
      if (!workspace.isDemo || !demoUserId || workspace.demoUserId?.toString() !== demoUserId ||
          workspace.demoState !== 'active' || !workspace.demoExpiresAt ||
          !(workspace.demoExpiresAt.getTime() > Date.now())) return null;
    }
    return {
      id: workspace._id.toString(),
      name: workspace.name,
      ...(workspace.isDemo ? { isDemo: true, demoExpiresAt: workspace.demoExpiresAt } : {}),
    };
  }

  static async findAuthenticatedContext(id: string, demoWorkspaceId?: string): Promise<IAuthContext | null> {
    if (!mongoose.isValidObjectId(id)) {
      return null;
    }

    const user = await User.findById(id).select(
      '_id name email role workspaceId membershipStatus isDemo demoOwnerId'
    );
    if (!user || user.membershipStatus === MEMBERSHIP_STATUS.PENDING) {
      return null;
    }

    if (user.isDemo || user.demoOwnerId || demoWorkspaceId) {
      if (!user.isDemo || !demoWorkspaceId || user.$isDefault('membershipStatus') ||
          user.membershipStatus !== MEMBERSHIP_STATUS.ACTIVE ||
          user.demoOwnerId?.toString() !== demoWorkspaceId ||
          user.workspaceId?.toString() !== demoWorkspaceId) return null;
    }
    const workspace = await AuthService.resolveWorkspace(user.workspaceId, user.isDemo ? id : undefined);
    if (!workspace) {
      throw new UnauthorizedError('Workspace membership is unavailable');
    }

    return {
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        workspaceId: workspace.id,
        ...(user.isDemo ? { isDemo: true } : {}),
      },
      workspace,
    };
  }

  static async registerWorkspace(data: IRegisterWorkspaceRequest): Promise<IAuthResponse> {
    const email = AuthService.normalizeEmail(data.email);

    await cleanupAbandonedIncompleteRegistrations(email, new Date());

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new ConflictError('User with this email already exists');
    }

    const workspaceId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    let workspaceCreated = false;
    let userCreated = false;

    try {
      const workspace = await Workspace.create({
        _id: workspaceId,
        name: data.workspaceName.trim(),
        createdBy: userId,
      });
      workspaceCreated = true;

      const user = await User.create({
        _id: userId,
        workspaceId: workspace._id,
        name: data.name.trim(),
        email,
        password: data.password,
        role: USER_ROLES.ADMIN,
        membershipStatus: MEMBERSHIP_STATUS.ACTIVE,
        pendingInvitationId: null,
      });
      userCreated = true;

      const tokenPayload: IUserPayload = {
        id: user._id.toString(),
        email: user.email,
        role: user.role,
      };
      const token = AuthService.generateToken(tokenPayload);

      return {
        user: {
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          role: user.role,
          workspaceId: workspace._id.toString(),
        },
        workspace: {
          id: workspace._id.toString(),
          name: workspace.name,
        },
        token,
      };
    } catch (error) {
      if (userCreated) {
        await User.deleteOne({ _id: userId }).catch(() => undefined);
      }
      if (workspaceCreated) {
        await Workspace.deleteOne({ _id: workspaceId }).catch(() => undefined);
      }

      if (isDuplicateKeyError(error)) {
        throw new ConflictError('User with this email already exists');
      }
      throw error;
    }
  }

  static async login(data: ILoginRequest): Promise<IAuthResponse> {
    const email = AuthService.normalizeEmail(data.email);
    const user = await User.findOne({ email }).select('+password');

    if (!user || user.isDemo || user.demoOwnerId) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const isMatch = await user.comparePassword(data.password);
    if (!isMatch || user.membershipStatus === MEMBERSHIP_STATUS.PENDING) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const workspace = await AuthService.resolveWorkspace(user.workspaceId);
    if (!workspace) {
      throw new UnauthorizedError('Workspace membership is unavailable');
    }

    const tokenPayload: IUserPayload = {
      id: user._id.toString(),
      email: user.email,
      role: user.role,
    };

    const token = AuthService.generateToken(tokenPayload);

    return {
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        workspaceId: workspace.id,
      },
      workspace,
      token,
    };
  }
}
