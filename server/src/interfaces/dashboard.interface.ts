import { LeadSource, LeadStatus } from '../constants';
import { DashboardRange } from '../validators/dashboard.validator';

export interface DashboardMetricComparison {
  current: number;
  previous: number | null;
  percentageChange: number | null;
}

export interface DashboardSummaryMetric {
  key: 'total' | 'new' | 'contacted' | 'converted';
  label: string;
  definition: string;
  value: number;
  comparison: DashboardMetricComparison | null;
}

export interface DashboardTrendPoint {
  date: string;
  label: string;
  count: number;
}

export interface DashboardSourcePoint {
  source: LeadSource | 'unknown';
  label: string;
  count: number;
  percentage: number;
}

export interface DashboardRecentLead {
  id: string;
  name: string;
  status: LeadStatus;
  source: LeadSource;
  assignedTo: string | null;
  createdAt: string;
}

export interface DashboardOverview {
  range: DashboardRange;
  timezone: 'UTC';
  generatedAt: string;
  boundaries: {
    current: { start: string | null; end: string };
    previous: { start: string; end: string } | null;
  };
  summary: {
    metrics: DashboardSummaryMetric[];
    totalCurrentLeads: number;
  };
  trend: {
    bucket: 'day' | 'week' | 'month' | 'quarter' | 'year';
    points: DashboardTrendPoint[];
  };
  sources: {
    total: number;
    items: DashboardSourcePoint[];
  };
  recentLeads: {
    items: DashboardRecentLead[];
  };
  definitions: {
    cohort: string;
    status: string;
    comparisons: string;
  };
}
