import bcrypt from 'bcryptjs';
import { Lead, User } from '../../src/models';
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

export function uniqueEmail(prefix = 'synthetic'): string {
  sequence += 1;
  return `${prefix}-${sequence}@example.test`;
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

export interface SeededUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  password: string;
  token: string;
}

export async function seedUser(
  options: {
    role?: UserRole;
    name?: string;
    email?: string;
    password?: string;
  } = {}
): Promise<SeededUser> {
  const role = options.role ?? USER_ROLES.SALES;
  const password = options.password ?? TEST_PASSWORD;
  const email = (options.email ?? uniqueEmail(role)).trim().toLowerCase();
  const name = options.name ?? `Synthetic ${role} user`;
  const passwordHash = await getPasswordHash(password);
  const now = new Date();

  const result = await User.collection.insertOne({
    name,
    email,
    password: passwordHash,
    role,
    createdAt: now,
    updatedAt: now,
  });
  const id = result.insertedId.toString();

  return {
    id,
    name,
    email,
    role,
    password,
    token: AuthService.generateToken({ id, email, role }),
  };
}

export interface LeadSeedOptions {
  name?: string;
  email?: string;
  status?: LeadStatus;
  source?: LeadSource;
  createdAt?: Date;
}

export interface SeededLead {
  id: string;
  name: string;
  email: string;
  status: LeadStatus;
  source: LeadSource;
  createdAt: Date;
}

export async function seedLead(options: LeadSeedOptions = {}): Promise<SeededLead> {
  const name = options.name ?? 'Synthetic Lead';
  const email = (options.email ?? uniqueEmail('lead')).trim().toLowerCase();
  const status = options.status ?? LEAD_STATUS.NEW;
  const source = options.source ?? LEAD_SOURCE.WEBSITE;
  const createdAt = options.createdAt ?? new Date();

  const lead = await Lead.create({ name, email, status, source });
  await Lead.collection.updateOne({ _id: lead._id }, { $set: { createdAt } });

  return {
    id: lead._id.toString(),
    name,
    email,
    status,
    source,
    createdAt,
  };
}
