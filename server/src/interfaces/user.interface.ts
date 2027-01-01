import { Document, Types } from 'mongoose';
import { MembershipStatus, UserRole } from '../constants';
import { IWorkspaceSummary } from './workspace.interface';

export interface IUser {
  isDemo?: boolean;
  demoOwnerId?: Types.ObjectId;
  workspaceId: Types.ObjectId;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  membershipStatus: MembershipStatus;
  pendingInvitationId: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IUserDocument extends IUser, Document {
  comparePassword(candidatePassword: string): Promise<boolean>;
}

export interface IUserPayload {
  demoWorkspaceId?: string;
  id: string;
  email: string;
  role: UserRole;
}

export interface IAuthenticatedUser {
  isDemo?: boolean;
  id: string;
  name: string;
  email: string;
  role: UserRole;
  workspaceId: string;
}

export interface IAuthContext {
  user: IAuthenticatedUser;
  workspace: IWorkspaceSummary;
}

export interface ILoginRequest {
  email: string;
  password: string;
}

export interface IRegisterWorkspaceRequest {
  name: string;
  email: string;
  password: string;
  workspaceName: string;
}

export interface IAuthResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    workspaceId: string;
  };
  workspace: IWorkspaceSummary;
  token: string;
}
