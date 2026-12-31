import { z } from 'zod';
import { LEAD_STATUS, LEAD_SOURCE, SORT_ORDER, PAGINATION, SEARCH } from '../constants';

const leadStatusSchema = z.enum([
  LEAD_STATUS.NEW,
  LEAD_STATUS.CONTACTED,
  LEAD_STATUS.QUALIFIED,
  LEAD_STATUS.WON,
  LEAD_STATUS.LOST,
]);

const leadSourceSchema = z.enum([
  LEAD_SOURCE.WEBSITE,
  LEAD_SOURCE.REFERRAL,
  LEAD_SOURCE.SOCIAL,
  LEAD_SOURCE.EMAIL,
  LEAD_SOURCE.PHONE,
  LEAD_SOURCE.OTHER,
]);

const sortOrderSchema = z.enum([SORT_ORDER.LATEST, SORT_ORDER.OLDEST]);

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email address is too long')
  .email('Invalid email address');

const idSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid lead ID');

const assigneeIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid assignee ID');

const integerQuerySchema = (label: string, max: number) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, `${label} must be a positive integer`)
    .transform((value) => Number(value))
    .pipe(
      z
        .number()
        .int(`${label} must be an integer`)
        .min(1, `${label} must be at least 1`)
        .max(max, `${label} must be at most ${max}`)
    );

export const createLeadSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1, 'Name is required').max(100, 'Name too long'),
    email: emailSchema,
    status: leadStatusSchema.optional().default(LEAD_STATUS.NEW),
    source: leadSourceSchema,
    assignedTo: assigneeIdSchema.optional(),
  }),
});

export const updateLeadSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(1, 'Name is required').max(100, 'Name too long').optional(),
      email: emailSchema.optional(),
      status: leadStatusSchema.optional(),
      source: leadSourceSchema.optional(),
      assignedTo: assigneeIdSchema.optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided',
    }),
  params: z.object({
    id: idSchema,
  }),
});

export const leadQuerySchema = z.object({
  query: z.object({
    status: leadStatusSchema.optional(),
    source: leadSourceSchema.optional(),
    search: z
      .string()
      .trim()
      .max(SEARCH.MAX_LENGTH, `Search term must be at most ${SEARCH.MAX_LENGTH} characters`)
      .optional()
      .transform((value) => (value && value.length > 0 ? value : undefined)),
    sort: sortOrderSchema.optional(),
    page: integerQuerySchema('Page', 1_000_000).optional(),
    limit: integerQuerySchema('Limit', PAGINATION.MAX_LIMIT).optional(),
  }),
});

export const leadIdSchema = z.object({
  params: z.object({
    id: idSchema,
  }),
});

export type CreateLeadBody = z.infer<typeof createLeadSchema>['body'];
export type UpdateLeadBody = z.infer<typeof updateLeadSchema>['body'];
export type LeadQueryParams = z.infer<typeof leadQuerySchema>['query'];
export type LeadIdParams = z.infer<typeof leadIdSchema>['params'];
