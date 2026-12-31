import { z } from 'zod';
import { PASSWORD } from '../constants';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email address is too long')
  .email('Invalid email address');

const invitationTokenSchema = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{64}$/i, 'Invalid invitation token');

const objectIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid invitation ID');

const employeeNameSchema = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name too long');

const passwordSchema = z
  .string()
  .min(PASSWORD.MIN_LENGTH, `Password must be at least ${PASSWORD.MIN_LENGTH} characters`)
  .max(PASSWORD.MAX_LENGTH, `Password must be at most ${PASSWORD.MAX_LENGTH} characters`)
  .regex(/[A-Za-z]/, 'Password must include at least one letter')
  .regex(/[0-9]/, 'Password must include at least one number');

export const createInvitationSchema = z.object({
  body: z.object({
    email: emailSchema,
  }),
});

export const invitationIdSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
});

export const validateInvitationSchema = z.object({
  body: z.object({
    token: invitationTokenSchema,
  }),
});

export const acceptInvitationSchema = z.object({
  body: z.object({
    token: invitationTokenSchema,
    name: employeeNameSchema,
    password: passwordSchema,
  }),
});

export type CreateInvitationBody = z.infer<typeof createInvitationSchema>['body'];
export type InvitationIdParams = z.infer<typeof invitationIdSchema>['params'];
export type ValidateInvitationBody = z.infer<typeof validateInvitationSchema>['body'];
export type AcceptInvitationBody = z.infer<typeof acceptInvitationSchema>['body'];
