import { z } from 'zod';
import { PASSWORD, WORKSPACE_NAME } from '../constants';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email address is too long')
  .email('Invalid email address');

const passwordSchema = z
  .string()
  .min(PASSWORD.MIN_LENGTH, `Password must be at least ${PASSWORD.MIN_LENGTH} characters`)
  .max(PASSWORD.MAX_LENGTH, `Password must be at most ${PASSWORD.MAX_LENGTH} characters`)
  .regex(/[A-Za-z]/, 'Password must include at least one letter')
  .regex(/[0-9]/, 'Password must include at least one number');

export const registerWorkspaceSchema = z.object({
  body: z.object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters')
      .max(100, 'Name too long'),
    email: emailSchema,
    password: passwordSchema,
    workspaceName: z
      .string()
      .trim()
      .min(
        WORKSPACE_NAME.MIN_LENGTH,
        `Workspace name must be at least ${WORKSPACE_NAME.MIN_LENGTH} characters`
      )
      .max(
        WORKSPACE_NAME.MAX_LENGTH,
        `Workspace name must be at most ${WORKSPACE_NAME.MAX_LENGTH} characters`
      ),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: emailSchema,
    password: z
      .string()
      .min(1, 'Password is required')
      .max(200, 'Password is too long'),
  }),
});

export type RegisterWorkspaceBody = z.infer<typeof registerWorkspaceSchema>['body'];
export type LoginBody = z.infer<typeof loginSchema>['body'];
