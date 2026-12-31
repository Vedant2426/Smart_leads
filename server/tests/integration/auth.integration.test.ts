import jwt from 'jsonwebtoken';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { Lead, User, Workspace } from '../../src/models';
import { USER_ROLES } from '../../src/constants';
import { api, bearer, expectErrorEnvelope, expectSuccessEnvelope } from '../helpers/api';
import { TEST_JWT_SECRET, TEST_PASSWORD } from '../helpers/constants';
import { setupIntegrationDatabase } from '../helpers/database';
import {
  seedLead,
  seedUser,
  seedWorkspaceWithAdmin,
  uniqueEmail,
  uniqueWorkspaceName,
} from '../helpers/fixtures';
import { runNodeScript, SERVER_ROOT } from '../helpers/process';

const getDatabase = setupIntegrationDatabase();

describe('authentication and workspace registration', () => {
  beforeEach(() => {
    getDatabase();
  });

  it('registers a workspace and its administrator with normalized email and no password in the response', async () => {
    const password = 'SyntheticPass123';
    const workspaceName = uniqueWorkspaceName('Acme Isolation');
    const response = await api().post('/api/auth/register-workspace').send({
      name: '  Synthetic New Owner  ',
      email: 'New.Owner@Example.Test',
      password,
      workspaceName: `  ${workspaceName}  `,
    });

    expect(response.status).toBe(201);
    expectSuccessEnvelope(response.body);
    expect(response.body.message).toBe('Workspace registered successfully');
    expect(response.body.data.user).toMatchObject({
      name: 'Synthetic New Owner',
      email: 'new.owner@example.test',
      role: USER_ROLES.ADMIN,
    });
    expect(response.body.data.user.id).toEqual(expect.any(String));
    expect(response.body.data.user.workspaceId).toEqual(expect.any(String));
    expect(response.body.data.workspace).toEqual({
      id: response.body.data.user.workspaceId,
      name: workspaceName,
    });
    expect(response.body.data.token).toEqual(expect.any(String));
    expect(response.body.data.user).not.toHaveProperty('password');
    expect(JSON.stringify(response.body)).not.toContain(password);

    const persistedWorkspace = await Workspace.findOne({ name: workspaceName });
    expect(persistedWorkspace).not.toBeNull();
    expect(persistedWorkspace?.createdBy.toString()).toBe(response.body.data.user.id);
  });

  it('rejects duplicate registration case-insensitively without creating an orphan workspace', async () => {
    const { workspace } = await seedWorkspaceWithAdmin({
      adminEmail: 'existing@example.test',
    });
    const workspaceCountBefore = await Workspace.countDocuments({});
    const name = uniqueWorkspaceName('Duplicate Attempt');

    const response = await api().post('/api/auth/register-workspace').send({
      name: 'Duplicate User',
      email: 'EXISTING@EXAMPLE.TEST',
      password: TEST_PASSWORD,
      workspaceName: name,
    });

    expect(response.status).toBe(409);
    expectErrorEnvelope(response.body, 'User with this email already exists');
    expect(await Workspace.countDocuments({})).toBe(workspaceCountBefore);
    expect(await Workspace.findOne({ name })).toBeNull();
    expect(await User.findOne({ workspaceId: workspace.id })).not.toBeNull();
  });

  it('rejects invalid email addresses with field-level validation details', async () => {
    const response = await api().post('/api/auth/register-workspace').send({
      name: 'Invalid Email User',
      email: 'not-an-email',
      password: TEST_PASSWORD,
      workspaceName: uniqueWorkspaceName(),
    });

    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Validation failed');
    expect(response.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'body.email' })])
    );
  });

  it.each([
    ['too short', 'Short1'],
    ['without a number', 'OnlyLettersPass'],
    ['without a letter', '123456789'],
    ['longer than 72 characters', `A1${'a'.repeat(71)}`],
  ])('rejects a password that is %s', async (_label, password) => {
    const response = await api().post('/api/auth/register-workspace').send({
      name: 'Weak Password User',
      email: uniqueEmail('weak-password'),
      password,
      workspaceName: uniqueWorkspaceName(),
    });

    expect(response.status).toBe(400);
    expectErrorEnvelope(response.body, 'Validation failed');
    expect(response.body.data).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'body.password' })])
    );
  });

  it('creates a new admin workspace while ignoring client-selected role and workspace fields', async () => {
    const { workspace: existingWorkspace } = await seedWorkspaceWithAdmin();
    const workspaceName = uniqueWorkspaceName('Privilege Attempt');

    const response = await api().post('/api/auth/register-workspace').send({
      name: 'Privilege Attempt',
      email: uniqueEmail('privilege'),
      password: TEST_PASSWORD,
      workspaceName,
      role: USER_ROLES.SALES,
      isAdmin: true,
      workspaceId: existingWorkspace.id,
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user.role).toBe(USER_ROLES.ADMIN);
    expect(response.body.data.workspace.id).not.toBe(existingWorkspace.id);
    expect(response.body.data.workspace.name).toBe(workspaceName);

    const profile = await api()
      .get('/api/auth/profile')
      .set(bearer(response.body.data.token));
    expect(profile.status).toBe(200);
    expect(profile.body.data.user.role).toBe(USER_ROLES.ADMIN);
    expect(profile.body.data.user.workspaceId).toBe(response.body.data.workspace.id);
  });

  it('logs in a valid user and returns workspace-aware profile data for the issued token', async () => {
    const { workspace, admin } = await seedWorkspaceWithAdmin({
      adminName: 'Synthetic Login User',
    });

    const response = await api().post('/api/auth/login').send({
      email: admin.email,
      password: TEST_PASSWORD,
    });

    expect(response.status).toBe(200);
    expectSuccessEnvelope(response.body);
    expect(response.body.data.user).toMatchObject({
      id: admin.id,
      name: admin.name,
      email: admin.email,
      role: USER_ROLES.ADMIN,
      workspaceId: workspace.id,
    });
    expect(response.body.data.workspace).toEqual({
      id: workspace.id,
      name: workspace.name,
    });
    expect(response.body.data.user).not.toHaveProperty('password');

    const profile = await api()
      .get('/api/auth/profile')
      .set(bearer(response.body.data.token));
    expect(profile.status).toBe(200);
    expect(profile.body.data.user).toMatchObject({
      id: admin.id,
      email: admin.email,
      role: USER_ROLES.ADMIN,
      workspaceId: workspace.id,
    });
    expect(profile.body.data.workspace).toEqual({
      id: workspace.id,
      name: workspace.name,
    });
  });

  it('returns the same 401 response for wrong passwords and unknown emails', async () => {
    const { admin } = await seedWorkspaceWithAdmin();

    const wrongPassword = await api().post('/api/auth/login').send({
      email: admin.email,
      password: 'WrongSyntheticPass123',
    });
    expect(wrongPassword.status).toBe(401);
    expectErrorEnvelope(wrongPassword.body, 'Invalid email or password');

    const unknownEmail = await api().post('/api/auth/login').send({
      email: uniqueEmail('missing'),
      password: 'WrongSyntheticPass123',
    });
    expect(unknownEmail.status).toBe(401);
    expectErrorEnvelope(unknownEmail.body, 'Invalid email or password');
  });

  it('normalizes email case when logging in', async () => {
    const { admin } = await seedWorkspaceWithAdmin({
      adminEmail: 'case.check@example.test',
    });

    const response = await api().post('/api/auth/login').send({
      email: 'CASE.CHECK@EXAMPLE.TEST',
      password: TEST_PASSWORD,
    });

    expect(response.status).toBe(200);
    expect(response.body.data.user.email).toBe(admin.email);
  });

  it('rejects missing, invalid and expired authentication tokens', async () => {
    const { admin } = await seedWorkspaceWithAdmin();

    const missing = await api().get('/api/auth/profile');
    expect(missing.status).toBe(401);
    expectErrorEnvelope(missing.body, 'No token provided');

    const wrongSignature = jwt.sign(
      { id: admin.id, email: admin.email, role: admin.role },
      'synthetic-wrong-secret-0123456789abcdef0123456789',
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    const invalid = await api().get('/api/auth/profile').set(bearer(wrongSignature));
    expect(invalid.status).toBe(401);
    expectErrorEnvelope(invalid.body, 'Invalid or expired token');

    const expired = jwt.sign(
      { id: admin.id, email: admin.email, role: admin.role },
      TEST_JWT_SECRET,
      { algorithm: 'HS256', expiresIn: -10 }
    );
    const expiredResponse = await api().get('/api/auth/profile').set(bearer(expired));
    expect(expiredResponse.status).toBe(401);
    expectErrorEnvelope(expiredResponse.body, 'Invalid or expired token');
  });

  it('rejects tokens belonging to deleted users', async () => {
    const { admin } = await seedWorkspaceWithAdmin();
    await User.deleteOne({ _id: admin.id });

    const response = await api().get('/api/auth/profile').set(bearer(admin.token));

    expect(response.status).toBe(401);
    expectErrorEnvelope(response.body, 'Invalid or expired token');
  });

  it('disables legacy public sales registration without creating unscoped users', async () => {
    const response = await api().post('/api/auth/register').send({
      name: 'Legacy Sales User',
      email: uniqueEmail('legacy-register'),
      password: TEST_PASSWORD,
    });

    expect(response.status).toBe(410);
    expectErrorEnvelope(response.body);
    expect(await User.countDocuments({})).toBe(0);
    expect(await Workspace.countDocuments({})).toBe(0);
  });

  it('applies database role changes to already-issued tokens for authorization', async () => {
    const { workspace } = await seedWorkspaceWithAdmin();
    const user = await seedUser({ workspaceId: workspace.id, role: USER_ROLES.SALES });
    const lead = await seedLead({
      workspaceId: workspace.id,
      createdBy: user.id,
      assignedTo: user.id,
    });

    const salesDelete = await api()
      .delete(`/api/leads/${lead.id}`)
      .set(bearer(user.token));
    expect(salesDelete.status).toBe(403);
    expectErrorEnvelope(salesDelete.body);

    await User.updateOne({ _id: user.id }, { $set: { role: USER_ROLES.ADMIN } });
    const promotedDelete = await api()
      .delete(`/api/leads/${lead.id}`)
      .set(bearer(user.token));
    expect(promotedDelete.status).toBe(200);
    expect(promotedDelete.body.data).toBeNull();

    const secondLead = await seedLead({
      workspaceId: workspace.id,
      createdBy: user.id,
      assignedTo: user.id,
    });
    await User.updateOne({ _id: user.id }, { $set: { role: USER_ROLES.SALES } });
    const demotedDelete = await api()
      .delete(`/api/leads/${secondLead.id}`)
      .set(bearer(user.token));
    expect(demotedDelete.status).toBe(403);
    expect(await Lead.countDocuments({ _id: secondLead.id })).toBe(1);
  });
});

describe('local administrator provisioning script', () => {
  const scriptPath = path.join(SERVER_ROOT, 'scripts', 'create-admin.cjs');

  const scriptEnv = (overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv => ({
    ...process.env,
    NODE_ENV: 'test',
    MONGODB_URI: getDatabase().uri,
    ADMIN_NAME: 'Synthetic Script Admin',
    ADMIN_EMAIL: uniqueEmail('script-admin'),
    ADMIN_WORKSPACE_NAME: uniqueWorkspaceName('Script Workspace'),
    ADMIN_PASSWORD: 'SyntheticAdminPass123',
    ...overrides,
  });

  it('refuses to run in production mode without printing the password', async () => {
    const password = 'SyntheticAdminPass123';
    const result = await runNodeScript(
      scriptPath,
      scriptEnv({ NODE_ENV: 'production', ADMIN_PASSWORD: password })
    );

    expect(result.code).toBe(1);
    expect(result.output).toContain('NODE_ENV=production');
    expect(result.output).not.toContain(password);
  });

  it('refuses non-local MongoDB hosts', async () => {
    const password = 'SyntheticAdminPass123';
    const result = await runNodeScript(
      scriptPath,
      scriptEnv({
        MONGODB_URI: 'mongodb://db.example.invalid:27017/smart-leads',
        ADMIN_PASSWORD: password,
      })
    );

    expect(result.code).toBe(1);
    expect(result.output).toContain('local MongoDB host');
    expect(result.output).not.toContain(password);
  });

  it('refuses weak administrator passwords', async () => {
    const email = uniqueEmail('weak-admin');
    const result = await runNodeScript(
      scriptPath,
      scriptEnv({ ADMIN_EMAIL: email, ADMIN_PASSWORD: 'weak' })
    );

    expect(result.code).toBe(1);
    expect(result.output).toContain('between 8 and 72 characters');
    expect(await User.countDocuments({ email })).toBe(0);
  });

  it('creates a workspace-backed admin account and rejects duplicates', async () => {
    const password = 'SyntheticAdminPass123';
    const email = uniqueEmail('created-admin');
    const workspaceName = uniqueWorkspaceName('Provisioned Workspace');
    const env = scriptEnv({
      ADMIN_EMAIL: email,
      ADMIN_PASSWORD: password,
      ADMIN_WORKSPACE_NAME: workspaceName,
    });

    const created = await runNodeScript(scriptPath, env);
    expect(created.code).toBe(0);
    expect(created.output).toContain(email);
    expect(created.output).not.toContain(password);

    const login = await api().post('/api/auth/login').send({ email, password });
    expect(login.status).toBe(200);
    expect(login.body.data.user.role).toBe(USER_ROLES.ADMIN);
    expect(login.body.data.workspace.name).toBe(workspaceName);
    expect(login.body.data.user.workspaceId).toBe(login.body.data.workspace.id);
    expect(await Workspace.countDocuments({ name: workspaceName })).toBe(1);

    const duplicate = await runNodeScript(scriptPath, env);
    expect(duplicate.code).toBe(1);
    expect(duplicate.output).toContain('already exists');
    expect(duplicate.output).not.toContain(password);
    expect(await User.countDocuments({ email })).toBe(1);
    expect(await Workspace.countDocuments({ name: workspaceName })).toBe(1);
  });
});
