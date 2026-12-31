import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { Lead, User, Workspace } from '../../src/models';
import { AuthService } from '../../src/services';
import {
  LEAD_SOURCE,
  LEAD_STATUS,
  USER_ROLES,
  LeadSource,
  LeadStatus,
  UserRole,
} from '../../src/constants';
import { TEST_PASSWORD } from './constants';

let sequence = 0;
let workspaceSequence = 0;

export function uniqueEmail(prefix = 'synthetic'): string {
  sequence += 1;
  return `${prefix}-${sequence}@example.test`;
}

export function uniqueWorkspaceName(prefix = 'Synthetic Workspace'): string {
  workspaceSequence += 1;
  return `${prefix} ${workspaceSequence}`;
}

const passwordHashCache = new Map<string, Promise<string>>();

function getPasswordHash(password: string): Promise<string> {
  let cached = passwordHashCache.get(password);
  if (!cached) {
    cached = bcrypt.hash(password, 12);
    passwordHashCache.set(password, cached);
  }
  return cached;
}

export interface UserInput {
  name: string;
  email: string;
  password: string;
}

export function makeUserInput(overrides: Partial<UserInput> = {}): UserInput {
  return {
    name: 'Synthetic User',
    email: uniqueEmail('user'),
    password: TEST_PASSWORD,
    ...overrides,
  };
}

export interface SeededWorkspace {
  id: string;
  name: string;
}

export interface SeededUser {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  role: UserRole;
  password: string;
  token: string;
}

function buildSeededUser(input: {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  role: UserRole;
  password: string;
}): SeededUser {
  return {
    ...input,
    token: AuthService.generateToken({
      id: input.id,
      email: input.email,
      role: input.role,
    }),
  };
}

export async function seedWorkspaceWithAdmin(
  options: {
    workspaceName?: string;
    adminName?: string;
    adminEmail?: string;
    adminPassword?: string;
  } = {}
): Promise<{ workspace: SeededWorkspace; admin: SeededUser }> {
  const workspaceId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const workspaceName = options.workspaceName ?? uniqueWorkspaceName();
  const adminName = options.adminName ?? 'Synthetic Workspace Admin';
  const adminEmail = (options.adminEmail ?? uniqueEmail('workspace-admin')).trim().toLowerCase();
  const adminPassword = options.adminPassword ?? TEST_PASSWORD;
  const passwordHash = await getPasswordHash(adminPassword);
  const now = new Date();

  await Workspace.collection.insertOne({
    _id: workspaceId,
    name: workspaceName,
    createdBy: adminId,
    createdAt: now,
    updatedAt: now,
  });
  await User.collection.insertOne({
    _id: adminId,
    workspaceId,
    name: adminName,
    email: adminEmail,
    password: passwordHash,
    role: USER_ROLES.ADMIN,
    createdAt: now,
    updatedAt: now,
  });

  return {
    workspace: { id: workspaceId.toString(), name: workspaceName },
    admin: buildSeededUser({
      id: adminId.toString(),
      workspaceId: workspaceId.toString(),
      name: adminName,
      email: adminEmail,
      role: USER_ROLES.ADMIN,
      password: adminPassword,
    }),
  };
}

export async function seedUser(
  options: {
    workspaceId: string;
    role?: UserRole;
    name?: string;
    email?: string;
    password?: string;
  }
): Promise<SeededUser> {
  const workspaceId = new mongoose.Types.ObjectId(options.workspaceId);
  const role = options.role ?? USER_ROLES.SALES;
  const password = options.password ?? TEST_PASSWORD;
  const email = (options.email ?? uniqueEmail(role)).trim().toLowerCase();
  const name = options.name ?? `Synthetic ${role} user`;
  const passwordHash = await getPasswordHash(password);
  const now = new Date();

  const result = await User.collection.insertOne({
    workspaceId,
    name,
    email,
    password: passwordHash,
    role,
    createdAt: now,
    updatedAt: now,
  });

  return buildSeededUser({
    id: result.insertedId.toString(),
    workspaceId: workspaceId.toString(),
    name,
    email,
    role,
    password,
  });
}

export interface LeadSeedOptions {
  workspaceId: string;
  createdBy: string;
  assignedTo?: string;
  name?: string;
  email?: string;
  status?: LeadStatus;
  source?: LeadSource;
  createdAt?: Date;
}

export interface SeededLead {
  id: string;
  workspaceId: string;
  createdBy: string;
  assignedTo: string;
  name: string;
  email: string;
  status: LeadStatus;
  source: LeadSource;
  createdAt: Date;
}

export async function seedLead(options: LeadSeedOptions): Promise<SeededLead> {
  const workspaceId = options.workspaceId;
  const createdBy = options.createdBy;
  const assignedTo = options.assignedTo ?? createdBy;
  const name = options.name ?? 'Synthetic Lead';
  const email = (options.email ?? uniqueEmail('lead')).trim().toLowerCase();
  const status = options.status ?? LEAD_STATUS.NEW;
  const source = options.source ?? LEAD_SOURCE.WEBSITE;
  const createdAt = options.createdAt ?? new Date();

  const lead = await Lead.create({
    workspaceId,
    createdBy,
    assignedTo,
    name,
    email,
    status,
    source,
  });
  await Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt } });

  return {
    id: lead._id.toString(),
    workspaceId,
    createdBy,
    assignedTo,
    name,
    email,
    status,
    source,
    createdAt,
  };
}
