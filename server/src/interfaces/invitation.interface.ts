import { Document, Types } from 'mongoose';
import { UserRole } from '../constants';

export type InvitationStatus =
  | 'pending'
  | 'activation_pending'
  | 'accepted'
  | 'expired'
  | 'revoked';

export interface IInvitation {
  workspaceId: Types.ObjectId;
  invitedBy: Types.ObjectId;
  email: string;
  tokenHash: string;
  expiresAt: Date;
  claimedAt: Date | null;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IInvitationDocument extends IInvitation, Document {
  _id: Types.ObjectId;
}

export interface IInvitationSummary {
  id: string;
  email: string;
  role: UserRole;
  status: InvitationStatus;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export interface IInvitationValidation {
  email: string;
  workspaceName: string;
  expiresAt: Date;
}

export interface ICreateInvitationRequest {
  email: string;
}

export interface IValidateInvitationRequest {
  token: string;
}

export interface IAcceptInvitationRequest {
  token: string;
  name: string;
  password: string;
}
