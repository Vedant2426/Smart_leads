export interface WorkspaceSummary {
  id: string;
  name: string;
  isDemo?: boolean;
  demoExpiresAt?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'sales';
  workspaceId: string;
}

export interface AuthResponse {
  user: User;
  workspace: WorkspaceSummary;
  token: string;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials {
  name: string;
  email: string;
  password: string;
  workspaceName: string;
}

export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'won' | 'lost';
export type LeadSource = 'website' | 'referral' | 'social' | 'email' | 'phone' | 'other';

export interface Lead {
  _id: string;
  workspaceId: string;
  createdBy: string;
  assignedTo: string;
  name: string;
  email: string;
  status: LeadStatus;
  source: LeadSource;
  createdAt: string;
  updatedAt: string;
}

export interface LeadCreateRequest {
  assignedTo?: string;
  name: string;
  email: string;
  status?: LeadStatus;
  source: LeadSource;
}

export interface LeadUpdateRequest {
  assignedTo?: string;
  name?: string;
  email?: string;
  status?: LeadStatus;
  source?: LeadSource;
}

export interface LeadQuery {
  status?: LeadStatus;
  source?: LeadSource;
  search?: string;
  sort?: 'latest' | 'oldest';
  page?: number;
  limit?: number;
}

export interface PaginationMeta {
  total: number;
  page: number;
  pages: number;
  limit: number;
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  pagination: PaginationMeta;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message: string;
}

export interface Member extends Omit<User, 'workspaceId'> {
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: User['role'];
  status: 'pending' | 'activation_pending' | 'accepted' | 'expired' | 'revoked';
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  acceptedAt: string | null;
}

export interface InvitationDetails {
  email: string;
  workspaceName: string;
  expiresAt: string;
}
