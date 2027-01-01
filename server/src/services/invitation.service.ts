import { StatusCodes } from 'http-status-codes';
import { Types } from 'mongoose';
import { env } from '../config/env';
import { INVITATION, MEMBERSHIP_STATUS, USER_ROLES } from '../constants';
import { Invitation, User, Workspace } from '../models';
import {
  IAcceptInvitationRequest,
  IAuthResponse,
  IAuthenticatedUser,
  ICreateInvitationRequest,
  IInvitationDocument,
  IInvitationSummary,
  IInvitationValidation,
  IUserDocument,
  InvitationStatus,
  IWorkspaceSummary,
} from '../interfaces';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  generateInvitationToken,
  hashInvitationToken,
} from '../utils';
import { AuthService } from './auth.service';
import {
  cleanupAbandonedIncompleteRegistrations,
  cleanupIncompleteUsersForInvitation,
} from './invitationCleanup';

const isDuplicateKeyError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  return (error as { code?: unknown }).code === 11000;
};

const INVITATION_HOUR_MS = 60 * 60 * 1000;

export class InvitationService {
  static normalizeEmail(email: string): string {
    return AuthService.normalizeEmail(email);
  }

  static computeStatus(
    invitation: Pick<
      IInvitationDocument,
      'claimedAt' | 'acceptedAt' | 'revokedAt' | 'expiresAt'
    >,
    now: Date,
    hasActiveMembership = false
  ): InvitationStatus {
    if (invitation.acceptedAt && hasActiveMembership) {
      return 'accepted';
    }
    // Invitations retired during expiry cleanup receive revokedAt at or after expiresAt.
    if (invitation.revokedAt && invitation.revokedAt.getTime() < invitation.expiresAt.getTime()) {
      return 'revoked';
    }
    if (invitation.expiresAt.getTime() <= now.getTime()) {
      return 'expired';
    }
    if (invitation.revokedAt) {
      return 'revoked';
    }
    if (invitation.claimedAt || invitation.acceptedAt) {
      return 'activation_pending';
    }
    return 'pending';
  }

  static toSummary(
    invitation: IInvitationDocument,
    now: Date,
    hasActiveMembership = false
  ): IInvitationSummary {
    return {
      id: invitation._id.toString(),
      email: invitation.email,
      role: USER_ROLES.SALES,
      status: InvitationService.computeStatus(invitation, now, hasActiveMembership),
      expiresAt: invitation.expiresAt,
      acceptedAt: invitation.acceptedAt,
      revokedAt: invitation.revokedAt,
      createdAt: invitation.createdAt,
    };
  }

  private static buildInvitationLink(token: string): string {
    return `${env.FRONTEND_URL}/accept-invitation?token=${encodeURIComponent(token)}`;
  }

  private static async hasActiveMembership(
    invitation: Pick<IInvitationDocument, 'email' | 'workspaceId'>
  ): Promise<boolean> {
    const activeUser = await User.exists({
      email: invitation.email,
      workspaceId: invitation.workspaceId,
      membershipStatus: { $ne: MEMBERSHIP_STATUS.PENDING },
    });
    return Boolean(activeUser);
  }

  private static async cleanupPendingForInvitation(
    invitation: Pick<IInvitationDocument, '_id' | 'workspaceId'>
  ): Promise<void> {
    await cleanupIncompleteUsersForInvitation(invitation._id, invitation.workspaceId);
  }

  private static async findInvitationByToken(
    token: string
  ): Promise<IInvitationDocument> {
    const invitation = await Invitation.findOne({
      tokenHash: hashInvitationToken(token),
    });
    if (!invitation) {
      throw new NotFoundError('Invitation');
    }
    return invitation;
  }

  private static throwTerminalStatus(status: InvitationStatus): void {
    if (status === 'accepted') {
      throw new AppError('Invitation has already been accepted', StatusCodes.GONE);
    }
    if (status === 'revoked') {
      throw new AppError('Invitation has been revoked', StatusCodes.GONE);
    }
    if (status === 'expired') {
      throw new AppError('Invitation has expired', StatusCodes.GONE);
    }
  }

  private static async evaluateInvitation(
    invitation: IInvitationDocument,
    now: Date
  ): Promise<{ status: InvitationStatus; hasActiveMembership: boolean }> {
    const hasActiveMembership = await InvitationService.hasActiveMembership(invitation);
    const status = InvitationService.computeStatus(invitation, now, hasActiveMembership);
    return { status, hasActiveMembership };
  }

  private static async resolveUsableInvitation(
    token: string,
    now: Date
  ): Promise<{ invitation: IInvitationDocument; status: InvitationStatus }> {
    const invitation = await InvitationService.findInvitationByToken(token);
    const { status } = await InvitationService.evaluateInvitation(invitation, now);

    if (status === 'accepted') {
      InvitationService.throwTerminalStatus(status);
    }
    if (status === 'revoked' || status === 'expired') {
      await InvitationService.cleanupPendingForInvitation(invitation);
      InvitationService.throwTerminalStatus(status);
    }

    return { invitation, status };
  }

  private static async resolveWorkspace(
    invitation: IInvitationDocument
  ): Promise<IWorkspaceSummary> {
    const workspace = await Workspace.findOne({ _id: invitation.workspaceId, isDemo: { $ne: true } }).select('_id name');
    if (!workspace) {
      await InvitationService.cleanupPendingForInvitation(invitation);
      throw new AppError('Invitation is no longer available', StatusCodes.GONE);
    }
    return {
      id: workspace._id.toString(),
      name: workspace.name,
    };
  }

  private static buildAuthResponse(
    user: IUserDocument,
    workspace: IWorkspaceSummary
  ): IAuthResponse {
    const token = AuthService.generateToken({
      id: user._id.toString(),
      email: user.email,
      role: user.role,
    });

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

  private static findLinkedPendingUser(
    invitation: Pick<IInvitationDocument, '_id' | 'workspaceId' | 'email'>
  ): Promise<IUserDocument | null> {
    return User.findOne({
      email: invitation.email,
      workspaceId: invitation.workspaceId,
      membershipStatus: MEMBERSHIP_STATUS.PENDING,
      pendingInvitationId: invitation._id,
    }).select('+password');
  }

  private static async verifyRecoveryCredentials(
    user: IUserDocument,
    password: string
  ): Promise<void> {
    const matches = await user.comparePassword(password);
    if (!matches) {
      throw new UnauthorizedError('Invalid invitation credentials');
    }
  }

  private static async releaseClaim(invitation: IInvitationDocument): Promise<void> {
    await Invitation.updateOne(
      {
        _id: invitation._id,
        claimedAt: invitation.claimedAt,
        acceptedAt: null,
        revokedAt: null,
      },
      { $set: { claimedAt: null } }
    ).catch(() => undefined);
  }

  private static async completeActivation(
    invitation: IInvitationDocument,
    workspace: IWorkspaceSummary,
    data: IAcceptInvitationRequest
  ): Promise<IAuthResponse> {
    let pendingUser = await InvitationService.findLinkedPendingUser(invitation);

    if (!pendingUser) {
      await cleanupAbandonedIncompleteRegistrations(invitation.email, new Date());

      if (await InvitationService.hasActiveMembership(invitation)) {
        throw new AppError('Invitation has already been accepted', StatusCodes.GONE);
      }

      const existingUser = await User.findOne({ email: invitation.email }).select(
        '_id pendingInvitationId membershipStatus'
      );
      if (existingUser) {
        throw new ConflictError('An account with this email already exists');
      }

      try {
        pendingUser = await User.create({
          workspaceId: invitation.workspaceId,
          name: data.name.trim(),
          email: invitation.email,
          password: data.password,
          role: USER_ROLES.SALES,
          membershipStatus: MEMBERSHIP_STATUS.PENDING,
          pendingInvitationId: invitation._id,
        });
      } catch (error) {
        if (isDuplicateKeyError(error)) {
          const racedPendingUser = await InvitationService.findLinkedPendingUser(invitation);
          if (racedPendingUser) {
            pendingUser = racedPendingUser;
          } else {
            await InvitationService.releaseClaim(invitation);
            if (await InvitationService.hasActiveMembership(invitation)) {
              throw new AppError('Invitation has already been accepted', StatusCodes.GONE);
            }
            throw new ConflictError('An account with this email already exists');
          }
        } else {
          await InvitationService.releaseClaim(invitation);
          throw error;
        }
      }
    }

    if (!pendingUser) {
      throw new ConflictError('An account with this email already exists');
    }

    await InvitationService.verifyRecoveryCredentials(pendingUser, data.password);

    const activationNow = new Date();
    const finalized = await Invitation.findOneAndUpdate(
      {
        _id: invitation._id,
        tokenHash: invitation.tokenHash,
        revokedAt: null,
        expiresAt: { $gt: activationNow },
        $or: [{ claimedAt: { $ne: null } }, { acceptedAt: { $ne: null } }],
      },
      { $set: { acceptedAt: activationNow } },
      { returnDocument: 'after' }
    );

    if (!finalized) {
      const latest = await Invitation.findById(invitation._id);
      if (!latest) {
        await InvitationService.cleanupPendingForInvitation(invitation);
        throw new AppError('Invitation is no longer available', StatusCodes.GONE);
      }
      const { status: latestStatus } = await InvitationService.evaluateInvitation(
        latest,
        new Date()
      );
      if (latestStatus === 'revoked' || latestStatus === 'expired') {
        await InvitationService.cleanupPendingForInvitation(latest);
        InvitationService.throwTerminalStatus(latestStatus);
      }
      if (latestStatus === 'accepted') {
        InvitationService.throwTerminalStatus(latestStatus);
      }
      throw new AppError('Invitation is no longer available', StatusCodes.GONE);
    }

    let activated: IUserDocument | null;
    try {
      activated = await User.findOneAndUpdate(
        {
          _id: pendingUser._id,
          membershipStatus: MEMBERSHIP_STATUS.PENDING,
          pendingInvitationId: invitation._id,
        },
        {
          $set: {
            membershipStatus: MEMBERSHIP_STATUS.ACTIVE,
            pendingInvitationId: null,
          },
        },
        { returnDocument: 'after' }
      );
    } catch (error) {
      await Invitation.updateOne(
        { _id: finalized._id, acceptedAt: activationNow, revokedAt: null },
        { $set: { acceptedAt: null } }
      ).catch(() => undefined);
      throw error;
    }

    if (!activated) {
      if (await InvitationService.hasActiveMembership(finalized)) {
        throw new AppError('Invitation has already been accepted', StatusCodes.GONE);
      }

      const latest = await Invitation.findById(finalized._id);
      if (latest) {
        const { status: latestStatus } = await InvitationService.evaluateInvitation(
          latest,
          new Date()
        );
        if (latestStatus === 'revoked' || latestStatus === 'expired') {
          await InvitationService.cleanupPendingForInvitation(latest);
          InvitationService.throwTerminalStatus(latestStatus);
        }
        await Invitation.updateOne(
          { _id: latest._id, acceptedAt: activationNow, revokedAt: null },
          { $set: { acceptedAt: null } }
        ).catch(() => undefined);
      }

      throw new AppError('Invitation is no longer available', StatusCodes.GONE);
    }

    return InvitationService.buildAuthResponse(activated, workspace);
  }

  static async create(
    actor: IAuthenticatedUser,
    data: ICreateInvitationRequest
  ): Promise<{ invitation: IInvitationSummary; invitationLink: string }> {
    const email = InvitationService.normalizeEmail(data.email);
    const now = new Date();
    if (actor.isDemo) throw new ForbiddenError('Invitations are unavailable in demo workspaces');
    const workspaceId = new Types.ObjectId(actor.workspaceId);

    // Remove expired/revoked incomplete memberships before deciding whether the email is taken.
    await cleanupAbandonedIncompleteRegistrations(email, now);

    const existingUser = await User.exists({ email });
    if (existingUser) {
      throw new ConflictError('An account with this email already exists');
    }

    // Retire expired invitations so the active workspace/email unique index permits a replacement.
    const expiredInvitations = await Invitation.find({
      workspaceId,
      email,
      revokedAt: null,
      expiresAt: { $lte: now },
    }).select('_id');

    if (expiredInvitations.length > 0) {
      const expiredIds = expiredInvitations.map((item) => item._id);
      await Invitation.updateMany(
        { _id: { $in: expiredIds }, revokedAt: null },
        { $set: { revokedAt: now, acceptedAt: null } }
      );
    }

    const activeInvitation = await Invitation.exists({
      workspaceId,
      email,
      revokedAt: null,
      expiresAt: { $gt: now },
    });
    if (activeInvitation) {
      throw new ConflictError('An active invitation already exists for this email');
    }

    const token = generateInvitationToken();
    const tokenHash = hashInvitationToken(token);
    const expiresAt = new Date(now.getTime() + INVITATION.EXPIRY_HOURS * INVITATION_HOUR_MS);

    let invitation: IInvitationDocument;
    try {
      invitation = await Invitation.create({
        workspaceId,
        invitedBy: new Types.ObjectId(actor.id),
        email,
        tokenHash,
        expiresAt,
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictError('An active invitation already exists for this email');
      }
      throw error;
    }

    return {
      invitation: InvitationService.toSummary(invitation, now),
      invitationLink: InvitationService.buildInvitationLink(token),
    };
  }

  static async list(actor: IAuthenticatedUser): Promise<IInvitationSummary[]> {
    const now = new Date();
    const workspaceId = new Types.ObjectId(actor.workspaceId);
    const invitations = await Invitation.find({ workspaceId })
      .select('-tokenHash')
      .sort({ createdAt: -1, _id: -1 });

    const emails = Array.from(new Set(invitations.map((invitation) => invitation.email)));
    const activeUsers =
      emails.length > 0
        ? await User.find({
            workspaceId,
            email: { $in: emails },
            membershipStatus: { $ne: MEMBERSHIP_STATUS.PENDING },
          }).select('email')
        : [];
    const activeEmails = new Set(activeUsers.map((user) => user.email));

    return invitations.map((invitation) =>
      InvitationService.toSummary(invitation, now, activeEmails.has(invitation.email))
    );
  }

  static async revoke(
    actor: IAuthenticatedUser,
    id: string
  ): Promise<IInvitationSummary> {
    if (actor.isDemo) throw new ForbiddenError('Invitations are unavailable in demo workspaces');
    const now = new Date();
    const workspaceId = new Types.ObjectId(actor.workspaceId);
    const invitation = await Invitation.findOne({ _id: id, workspaceId });

    if (!invitation) {
      throw new NotFoundError('Invitation');
    }

    const previousActive = await InvitationService.hasActiveMembership(invitation);
    const status = InvitationService.computeStatus(invitation, now, previousActive);
    if (status === 'accepted' || previousActive) {
      throw new BadRequestError('Accepted invitations cannot be revoked');
    }
    if (status === 'revoked') {
      throw new BadRequestError('Invitation is already revoked');
    }
    if (status === 'expired') {
      await InvitationService.cleanupPendingForInvitation(invitation);
      throw new BadRequestError('Invitation has already expired');
    }

    const revokedAt = new Date();
    const revoked = await Invitation.findOneAndUpdate(
      {
        _id: invitation._id,
        workspaceId,
        revokedAt: null,
        expiresAt: { $gt: revokedAt },
      },
      { $set: { revokedAt, acceptedAt: null } },
      { returnDocument: 'after' }
    );

    if (!revoked) {
      const latest = await Invitation.findById(invitation._id);
      if (latest && (await InvitationService.hasActiveMembership(latest))) {
        throw new BadRequestError('Invitation has already been accepted');
      }
      if (latest) {
        const { status: latestStatus } = await InvitationService.evaluateInvitation(
          latest,
          new Date()
        );
        if (latestStatus === 'revoked') {
          throw new BadRequestError('Invitation is already revoked');
        }
        if (latestStatus === 'expired') {
          throw new BadRequestError('Invitation has already expired');
        }
      }
      throw new BadRequestError('Invitation is no longer pending');
    }

    await InvitationService.cleanupPendingForInvitation(revoked);

    // An activation racing the cancellation may have completed first. Never revoke or delete
    // a successfully activated membership; roll back the cancellation instead.
    if (await InvitationService.hasActiveMembership(revoked)) {
      await Invitation.updateOne(
        { _id: revoked._id, workspaceId, revokedAt },
        {
          $set: {
            revokedAt: null,
            acceptedAt: invitation.acceptedAt ?? revokedAt,
          },
        }
      ).catch(() => undefined);
      throw new BadRequestError('Invitation has already been accepted');
    }

    return InvitationService.toSummary(revoked, revokedAt, false);
  }

  static async validate(token: string): Promise<IInvitationValidation> {
    const now = new Date();
    const { invitation } = await InvitationService.resolveUsableInvitation(token, now);
    const workspace = await InvitationService.resolveWorkspace(invitation);

    return {
      email: invitation.email,
      workspaceName: workspace.name,
      expiresAt: invitation.expiresAt,
    };
  }

  static async accept(data: IAcceptInvitationRequest): Promise<IAuthResponse> {
    const now = new Date();
    const resolved = await InvitationService.resolveUsableInvitation(data.token, now);
    let invitation = resolved.invitation;
    const status = resolved.status;

    if (status === 'pending') {
      await cleanupAbandonedIncompleteRegistrations(invitation.email, now);

      const existingUser = await User.exists({ email: invitation.email });
      if (existingUser) {
        throw new ConflictError('An account with this email already exists');
      }

      const claimAt = new Date();
      const claimed = await Invitation.findOneAndUpdate(
        {
          _id: invitation._id,
          tokenHash: invitation.tokenHash,
          claimedAt: null,
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { $gt: claimAt },
        },
        { $set: { claimedAt: claimAt } },
        { returnDocument: 'after' }
      );

      if (!claimed) {
        const latest = await Invitation.findById(invitation._id);
        if (!latest) {
          throw new AppError('Invitation is no longer available', StatusCodes.GONE);
        }
        const evaluation = await InvitationService.evaluateInvitation(latest, new Date());
        if (evaluation.status === 'revoked' || evaluation.status === 'expired') {
          await InvitationService.cleanupPendingForInvitation(latest);
          InvitationService.throwTerminalStatus(evaluation.status);
        }
        if (evaluation.status === 'accepted') {
          InvitationService.throwTerminalStatus(evaluation.status);
        }
        if (evaluation.status !== 'activation_pending') {
          if (await User.exists({ email: latest.email })) {
            throw new ConflictError('An account with this email already exists');
          }
          throw new AppError('Invitation is no longer available', StatusCodes.GONE);
        }
        invitation = latest;
      } else {
        invitation = claimed;
      }
    }

    const workspace = await InvitationService.resolveWorkspace(invitation);
    return InvitationService.completeActivation(invitation, workspace, data);
  }
}
