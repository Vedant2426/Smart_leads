import type { DashboardOverview, DashboardRange } from '../../src/types/dashboard.types';

export function makeDashboardOverview(overrides: Partial<DashboardOverview> = {}): DashboardOverview {
  const base: DashboardOverview = {
    range: '30d',
    timezone: 'UTC',
    generatedAt: '2026-04-15T12:00:00.000Z',
    boundaries: {
      current: { start: '2026-03-17T00:00:00.000Z', end: '2026-04-16T00:00:00.000Z' },
      previous: { start: '2026-02-15T00:00:00.000Z', end: '2026-03-17T00:00:00.000Z' },
    },
    summary: {
      metrics: [
        { key: 'total', label: 'Total leads', definition: 'Leads created in the selected period (creation cohort).', value: 120, comparison: { current: 120, previous: 100, percentageChange: 20 } },
        { key: 'new', label: 'New', definition: 'Current status New in cohort.', value: 40, comparison: { current: 40, previous: 50, percentageChange: -20 } },
        { key: 'contacted', label: 'Contacted', definition: 'Current status Contacted in cohort.', value: 30, comparison: { current: 30, previous: 0, percentageChange: null } },
        { key: 'converted', label: 'Converted', definition: 'Current status Won in cohort.', value: 10, comparison: { current: 10, previous: 10, percentageChange: 0 } },
      ],
      totalCurrentLeads: 200,
    },
    trend: {
      bucket: 'day',
      points: [
        { date: '2026-04-13', label: 'Apr 13', count: 3 },
        { date: '2026-04-14', label: 'Apr 14', count: 5 },
        { date: '2026-04-15', label: 'Apr 15', count: 2 },
      ],
    },
    sources: {
      total: 120,
      items: [
        { source: 'website', label: 'Website', count: 60, percentage: 50 },
        { source: 'referral', label: 'Referral', count: 30, percentage: 25 },
        { source: 'social', label: 'Social', count: 20, percentage: 16.7 },
        { source: 'unknown', label: 'Unknown', count: 10, percentage: 8.3 },
      ],
    },
    recentLeads: {
      items: [
        { id: 'l1', name: 'Jane Smith', status: 'new', source: 'website', assignedTo: 'Alex Admin', createdAt: '2026-04-15T10:00:00.000Z' },
        { id: 'l2', name: 'Bob Lee', status: 'contacted', source: 'referral', assignedTo: null, createdAt: '2026-04-14T10:00:00.000Z' },
      ],
    },
    definitions: {
      cohort: 'cohort def',
      status: 'status def',
      comparisons: 'comparison def',
    },
  };
  return { ...base, ...overrides } as DashboardOverview;
}

export function makeDashboardForRange(range: DashboardRange): DashboardOverview {
  if (range === 'all') {
    return makeDashboardOverview({
      range,
      boundaries: { current: { start: null, end: '2026-04-16T00:00:00.000Z' }, previous: null },
      summary: {
        metrics: [
          { key: 'total', label: 'Total leads', definition: '', value: 200, comparison: null },
          { key: 'new', label: 'New', definition: '', value: 70, comparison: null },
          { key: 'contacted', label: 'Contacted', definition: '', value: 50, comparison: null },
          { key: 'converted', label: 'Converted', definition: '', value: 20, comparison: null },
        ],
        totalCurrentLeads: 200,
      },
      trend: { bucket: 'month', points: [{ date: '2026-04-01', label: 'Apr 2026', count: 200 }] },
    });
  }
  if (range === '7d') return makeDashboardOverview({ range, trend: { bucket: 'day', points: [{ date: '2026-04-15', label: 'Apr 15', count: 7 }] } });
  if (range === '90d') return makeDashboardOverview({ range, trend: { bucket: 'week', points: [{ date: '2026-04-13', label: 'Week of Apr 13', count: 90 }] } });
  return makeDashboardOverview({ range: '30d' });
}
