export type DashboardRange = '7d' | '30d' | '90d' | 'all';
export type DashboardBucket = 'day' | 'week' | 'month' | 'quarter' | 'year';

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
  source: string;
  label: string;
  count: number;
  percentage: number;
}

export interface DashboardRecentLead {
  id: string;
  name: string;
  status: 'new' | 'contacted' | 'qualified' | 'won' | 'lost';
  source: 'website' | 'referral' | 'social' | 'email' | 'phone' | 'other';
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
    bucket: DashboardBucket;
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
