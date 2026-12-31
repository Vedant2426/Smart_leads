import { Document, Types } from 'mongoose';

export interface IWorkspace {
  name: string;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export interface IWorkspaceDocument extends IWorkspace, Document {
  _id: Types.ObjectId;
}

export interface IWorkspaceSummary {
  id: string;
  name: string;
}

export interface IWorkspaceMember {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'sales';
  joinedAt: Date;
}
