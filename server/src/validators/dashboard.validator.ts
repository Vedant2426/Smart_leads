import { z } from 'zod';

export const DASHBOARD_RANGES = ['7d', '30d', '90d', 'all'] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export const dashboardOverviewSchema = z.object({
  query: z.object({
    range: z.enum(DASHBOARD_RANGES).optional().default('30d'),
  }),
});

export type DashboardOverviewQuery = z.infer<typeof dashboardOverviewSchema>['query'];
