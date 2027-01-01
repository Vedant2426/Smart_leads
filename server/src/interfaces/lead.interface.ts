import { Document, Types } from 'mongoose';
import { LeadSource, LeadStatus, SortOrder } from '../constants';

export interface ILead {
  isDemo?: boolean;
  demoOwnerId?: Types.ObjectId;
  demoSlot?: number;
  workspaceId: Types.ObjectId;
  createdBy: Types.ObjectId;
  assignedTo: Types.ObjectId;
  name: string;
  email: string;
  status: LeadStatus;
  source: LeadSource;
  createdAt: Date;
  updatedAt: Date;
}

export interface ILeadDocument extends ILead, Document {
  _id: Types.ObjectId;
}

export interface ILeadQuery {
  status?: LeadStatus;
  source?: LeadSource;
  search?: string;
  sort?: SortOrder;
  page?: number;
  limit?: number;
}

export interface ILeadCreateRequest {
  name: string;
  email: string;
  status?: LeadStatus;
  source: LeadSource;
  assignedTo?: string;
}

export interface ILeadUpdateRequest {
  name?: string;
  email?: string;
  status?: LeadStatus;
  source?: LeadSource;
  assignedTo?: string;
}
