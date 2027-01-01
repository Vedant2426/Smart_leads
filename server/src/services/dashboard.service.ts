import { PipelineStage, Types } from 'mongoose';
import { LeadSource } from '../constants';
import { Lead } from '../models';
import { LEAD_SOURCE, LEAD_STATUS } from '../constants';
import { IAuthenticatedUser } from '../interfaces';
import {
  DashboardOverview,
  DashboardSourcePoint,
  DashboardSummaryMetric,
  DashboardTrendPoint,
} from '../interfaces/dashboard.interface';
import { DashboardRange } from '../validators/dashboard.validator';
import { buildLeadAccessFilter } from '../utils';

type TrendBucket = 'day' | 'week' | 'month' | 'quarter' | 'year';

interface RangeWindow {
  range: DashboardRange;
  bucket: TrendBucket;
  currentStart: Date | null;
  currentEnd: Date;
  previousStart: Date | null;
  previousEnd: Date | null;
}

interface SummaryCounts {
  total: number;
  new: number;
  contacted: number;
  converted: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_TREND_POINTS = 520;
const RANGE_DAYS: Record<Exclude<DashboardRange, 'all'>, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

const SOURCE_LABELS: Record<string, string> = {
  [LEAD_SOURCE.WEBSITE]: 'Website',
  [LEAD_SOURCE.REFERRAL]: 'Referral',
  [LEAD_SOURCE.SOCIAL]: 'Social',
  [LEAD_SOURCE.EMAIL]: 'Email',
  [LEAD_SOURCE.PHONE]: 'Phone',
  [LEAD_SOURCE.OTHER]: 'Other',
  unknown: 'Unknown',
};

const KNOWN_SOURCES = new Set<string>(Object.values(LEAD_SOURCE));

function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

function addUtcDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function startOfUtcWeek(date: Date): Date {
  const dayStart = startOfUtcDay(date);
  const day = dayStart.getUTCDay(); // 0 Sun
  const diff = (day + 6) % 7; // Monday start
  return addUtcDays(dayStart, -diff);
}

function startOfUtcMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function startOfUtcQuarter(date: Date): Date {
  const month = Math.floor(date.getUTCMonth() / 3) * 3;
  return new Date(Date.UTC(date.getUTCFullYear(), month, 1));
}

function startOfUtcYear(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
}

function addUtcMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
}

function addUtcYears(date: Date, years: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear() + years, 0, 1));
}

function startOfBucket(date: Date, bucket: TrendBucket): Date {
  switch (bucket) {
    case 'day': return startOfUtcDay(date);
    case 'week': return startOfUtcWeek(date);
    case 'month': return startOfUtcMonth(date);
    case 'quarter': return startOfUtcQuarter(date);
    case 'year': return startOfUtcYear(date);
  }
}

function addBucket(date: Date, bucket: TrendBucket, count = 1): Date {
  switch (bucket) {
    case 'day': return addUtcDays(date, count);
    case 'week': return addUtcDays(date, count * 7);
    case 'month': return addUtcMonths(date, count);
    case 'quarter': return addUtcMonths(date, count * 3);
    case 'year': return addUtcYears(date, count);
  }
}

function formatDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatDayLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatMonthLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatBucketLabel(date: Date, bucket: TrendBucket): string {
  switch (bucket) {
    case 'day': return formatDayLabel(date);
    case 'week': return `Week of ${formatDayLabel(date)}`;
    case 'month': return formatMonthLabel(date);
    case 'quarter': return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`;
    case 'year': return String(date.getUTCFullYear());
  }
}

function countBuckets(start: Date, endInclusive: Date, bucket: TrendBucket, bucketSize = 1): number {
  let count = 0;
  let cursor = start;
  while (cursor.getTime() <= endInclusive.getTime()) {
    count += 1;
    cursor = addBucket(cursor, bucket, bucketSize);
    if (count > MAX_TREND_POINTS + 2) return count;
  }
  return count;
}

function chooseAllTimeBucket(earliest: Date, lastIncluded: Date): { bucket: TrendBucket; bucketSize: number } {
  const candidates: TrendBucket[] = ['week', 'month', 'quarter', 'year'];
  for (const candidate of candidates) {
    const start = startOfBucket(earliest, candidate);
    const end = startOfBucket(lastIncluded, candidate);
    if (countBuckets(start, end, candidate, 1) <= MAX_TREND_POINTS) return { bucket: candidate, bucketSize: 1 };
  }
  // Year buckets can exceed 520 for very long supported ranges; aggregate by N-year buckets.
  const start = startOfBucket(earliest, 'year');
  const end = startOfBucket(lastIncluded, 'year');
  const totalYears = countBuckets(start, end, 'year', 1);
  const bucketSize = Math.max(1, Math.ceil(totalYears / MAX_TREND_POINTS));
  return { bucket: 'year', bucketSize };
}

export function resolveRangeWindow(range: DashboardRange, now: Date): RangeWindow {
  // UTC calendar boundaries are preserved for range windows/comparisons.
  // currentEnd is the calendar-exclusive boundary (next UTC day start); record inclusion
  // is additionally capped by generatedAt (request timestamp) so future-dated records
  // later on the same UTC day are excluded.
  const currentEnd = addUtcDays(startOfUtcDay(now), 1);
  if (range === 'all') {
    return { range, bucket: 'week', currentStart: null, currentEnd, previousStart: null, previousEnd: null };
  }
  const days = RANGE_DAYS[range];
  const currentStart = addUtcDays(currentEnd, -days);
  const previousEnd = currentStart;
  const previousStart = addUtcDays(previousEnd, -days);
  const bucket: TrendBucket = range === '90d' ? 'week' : 'day';
  return { range, bucket, currentStart, currentEnd, previousStart, previousEnd };
}

function comparison(current: number, previous: number | null): DashboardSummaryMetric['comparison'] {
  if (previous === null) return null;
  if (previous === 0) {
    return { current, previous, percentageChange: current === 0 ? 0 : null };
  }
  const pct = Number((((current - previous) / previous) * 100).toFixed(1));
  return { current, previous, percentageChange: Object.is(pct, -0) ? 0 : pct };
}

function emptyCounts(): SummaryCounts {
  return { total: 0, new: 0, contacted: 0, converted: 0 };
}

function toSummaryCounts(row: Record<string, unknown> | undefined): SummaryCounts {
  if (!row) return emptyCounts();
  return {
    total: Number(row.total ?? 0),
    new: Number(row.new ?? 0),
    contacted: Number(row.contacted ?? 0),
    converted: Number(row.converted ?? 0),
  };
}

function buildSummary(current: SummaryCounts, previous: SummaryCounts | null): DashboardSummaryMetric[] {
  const defs = {
    total: 'Leads created in the selected period (creation cohort).',
    new: 'Leads created in the selected period whose current status is New.',
    contacted: 'Leads created in the selected period whose current status is Contacted.',
    converted: 'Leads created in the selected period whose current status is Won (converted). Current status only; no conversion timestamp is stored.',
  } as const;
  return ([
    ['total', 'Total leads', defs.total, current.total, previous?.total ?? null],
    ['new', 'New', defs.new, current.new, previous?.new ?? null],
    ['contacted', 'Contacted', defs.contacted, current.contacted, previous?.contacted ?? null],
    ['converted', 'Converted', defs.converted, current.converted, previous?.converted ?? null],
  ] as const).map(([key, label, definition, value, prev]) => ({
    key,
    label,
    definition,
    value,
    comparison: comparison(value, prev),
  }));
}

function lastIncludedInstant(generatedAt: Date): Date {
  // generatedAt is the request timestamp; records created after it are excluded.
  return generatedAt;
}

function resolveAllTimeBucket(earliest: Date | null, generatedAt: Date): { bucket: TrendBucket; bucketSize: number } {
  if (!earliest) return { bucket: 'week', bucketSize: 1 };
  const last = lastIncludedInstant(generatedAt);
  const earliestIncluded = earliest.getTime() <= last.getTime() ? earliest : last;
  return chooseAllTimeBucket(earliestIncluded, last);
}

function buildTrendPoints(
  window: RangeWindow,
  rows: Array<{ _id: string; count: number }>,
  bucket: TrendBucket,
  generatedAt: Date,
  bucketSize = 1
): DashboardTrendPoint[] {
  const counts = new Map(rows.map((r) => [r._id, r.count]));
  const points: DashboardTrendPoint[] = [];
  const last = lastIncludedInstant(generatedAt);

  let cursor: Date;
  let end: Date;
  if (window.range === 'all') {
    // rows may be empty only when no earliest lead; caller handles.
    const firstKey = rows.length > 0 ? rows[0]._id : null;
    if (!firstKey) return points;
    cursor = startOfBucket(new Date(`${firstKey}T00:00:00.000Z`), bucket);
    end = startOfBucket(last, bucket);
  } else {
    const rangeStart = window.currentStart as Date;
    cursor = startOfBucket(rangeStart, bucket);
    end = startOfBucket(last, bucket);
  }

  while (cursor.getTime() <= end.getTime()) {
    const key = formatDateKey(cursor);
    points.push({ date: key, label: formatBucketLabel(cursor, bucket), count: counts.get(key) ?? 0 });
    cursor = addBucket(cursor, bucket, bucketSize);
    if (points.length > MAX_TREND_POINTS) {
      // Defensive: bucket selection should guarantee <= MAX_TREND_POINTS.
      break;
    }
  }
  return points;
}

function normalizeSource(source: unknown): LeadSource | 'unknown' {
  return typeof source === 'string' && KNOWN_SOURCES.has(source) ? (source as LeadSource) : 'unknown';
}

export class DashboardService {
  static async getOverview(actor: IAuthenticatedUser, range: DashboardRange, now = new Date()): Promise<DashboardOverview> {
    const generatedAt = now;
    const window = resolveRangeWindow(range, generatedAt);
    const access = buildLeadAccessFilter(actor);

    // Consistent date contract: one request timestamp (generatedAt) caps record inclusion.
    // Records created after generatedAt are excluded (including later on the same UTC day).
    // Calendar windows/comparisons remain UTC day-aligned; the upper bound is min(calendar end, generatedAt).
    const upperBound = generatedAt.getTime() < window.currentEnd.getTime() ? generatedAt : window.currentEnd;
    const cohortMatch: Record<string, unknown> = {
      ...access,
      createdAt: { ...(window.currentStart ? { $gte: window.currentStart } : {}), $lte: upperBound },
    };
    const contextMatch: Record<string, unknown> = { ...access, createdAt: { $lte: upperBound } };

    const previousMatch: Record<string, unknown> | null = window.previousStart
      ? { ...access, createdAt: { $gte: window.previousStart, $lt: window.previousEnd as Date } }
      : null;

    const summaryGroup: PipelineStage = {
      $group: {
        _id: null,
        total: { $sum: 1 },
        new: { $sum: { $cond: [{ $eq: ['$status', LEAD_STATUS.NEW] }, 1, 0] } },
        contacted: { $sum: { $cond: [{ $eq: ['$status', LEAD_STATUS.CONTACTED] }, 1, 0] } },
        converted: { $sum: { $cond: [{ $eq: ['$status', LEAD_STATUS.WON] }, 1, 0] } },
      },
    };

    const trendDateFormat = '%Y-%m-%d';
    const dayTrendId = { $dateToString: { format: trendDateFormat, date: '$createdAt', timezone: 'UTC' } };
    const weekTrendId = {
      $dateToString: {
        format: trendDateFormat,
        date: { $dateTrunc: { date: '$createdAt', unit: 'week', startOfWeek: 'monday', timezone: 'UTC' } },
        timezone: 'UTC',
      },
    };

    // For all-time we adapt bucket granularity after learning the earliest included record.
    let allTimeBucket: TrendBucket = 'week';
    let allTimeBucketSize = 1;
    if (window.range === 'all') {
      const earliestRow = await Lead.findOne(cohortMatch).sort({ createdAt: 1, _id: 1 }).select({ _id: 0, createdAt: 1 }).lean();
      const earliest = (earliestRow?.createdAt as Date | undefined) ?? null;
      const resolved = resolveAllTimeBucket(earliest, generatedAt);
      allTimeBucket = resolved.bucket;
      allTimeBucketSize = resolved.bucketSize;
    }

    const bucket: TrendBucket = window.range === 'all' ? allTimeBucket : window.bucket;
    const bucketSize = window.range === 'all' ? allTimeBucketSize : 1;
    const baseTruncUnit = bucket;
    const trendGroupId = bucket === 'day'
      ? dayTrendId
      : bucket === 'week'
        ? weekTrendId
        : bucketSize === 1
          ? {
              $dateToString: {
                format: trendDateFormat,
                date: { $dateTrunc: { date: '$createdAt', unit: baseTruncUnit, timezone: 'UTC' } },
                timezone: 'UTC',
              },
            }
          : {
              // Multi-year buckets: truncate to year then floor to N-year boundary from epoch year 0.
              $dateToString: {
                format: trendDateFormat,
                date: {
                  $dateFromParts: {
                    year: {
                      $subtract: [
                        { $year: { date: '$createdAt', timezone: 'UTC' } },
                        { $mod: [{ $year: { date: '$createdAt', timezone: 'UTC' } }, bucketSize] },
                      ],
                    },
                    timezone: 'UTC',
                  },
                },
                timezone: 'UTC',
              },
            };

    // Normalize source before grouping so null/missing/unknown legacy values collapse into one bucket.
    const normalizedSourceStage: PipelineStage = {
      $addFields: {
        normalizedSource: {
          $switch: {
            branches: (Object.values(LEAD_SOURCE) as string[]).map((value) => ({ case: { $eq: ['$source', value] }, then: value })),
            default: 'unknown',
          },
        },
      },
    };

    const facet: Record<string, PipelineStage[]> = {
      currentSummary: [summaryGroup],
      trend: [
        { $group: { _id: trendGroupId, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ],
      sources: [
        normalizedSourceStage,
        { $group: { _id: '$normalizedSource', count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ],
      recentLeads: [
        { $sort: { createdAt: -1, _id: -1 } },
        { $limit: 5 },
        {
          $project: {
            _id: 1,
            name: 1,
            status: 1,
            source: 1,
            assignedTo: 1,
            createdAt: 1,
          },
        },
      ],
    };

    // Cohort facets are date-bounded (indexed by access+createdAt). Previous and contextual total are
    // separate bounded queries so current-cohort filtering does not hide the previous window.
    const [aggregateResult, totalCurrentLeads, previousRows] = await Promise.all([
      Lead.aggregate([{ $match: cohortMatch }, { $facet: facet }] as unknown as PipelineStage[]).allowDiskUse(false),
      Lead.countDocuments(contextMatch),
      previousMatch
        ? Lead.aggregate([{ $match: previousMatch }, summaryGroup] as unknown as PipelineStage[])
        : Promise.resolve([] as Record<string, unknown>[]),
    ]);
    const result = aggregateResult[0] as Record<string, unknown> | undefined;

    const current = toSummaryCounts((result?.currentSummary as Record<string, unknown>[] | undefined)?.[0]);
    const previous = previousMatch ? toSummaryCounts((previousRows as Record<string, unknown>[])[0]) : null;
    const trendRows = ((result?.trend ?? []) as Array<{ _id: string; count: number }>).filter((r) => typeof r._id === 'string');
    const trendPoints = buildTrendPoints(window, trendRows, bucket, generatedAt, bucketSize);

    const sourceRows = (result?.sources ?? []) as Array<{ _id: unknown; count: number }>;
    const sourceTotal = sourceRows.reduce((sum, row) => sum + Number(row.count ?? 0), 0);
    const sourceItems: DashboardSourcePoint[] = sourceRows.map((row) => {
      const source = normalizeSource(row._id);
      const count = Number(row.count ?? 0);
      return {
        source,
        label: SOURCE_LABELS[source] ?? 'Unknown',
        count,
        percentage: sourceTotal === 0 ? 0 : Number(((count / sourceTotal) * 100).toFixed(1)),
      };
    });

    const recentRows = (result?.recentLeads ?? []) as Array<{
      _id: Types.ObjectId;
      name: string;
      status: string;
      source: string;
      assignedTo: Types.ObjectId | null;
      createdAt: Date;
    }>;

    // Resolve assigned member names only for visible IDs; never expose internal fields.
    const assigneeIds = [...new Set(recentRows.map((r) => r.assignedTo?.toString()).filter((v): v is string => Boolean(v)))];
    const assigneeNameById = new Map<string, string>();
    if (assigneeIds.length > 0) {
      const users = await (await import('../models')).User.find({
        _id: { $in: assigneeIds.map((id) => new Types.ObjectId(id)) },
        workspaceId: new Types.ObjectId(actor.workspaceId),
      }).select({ _id: 1, name: 1 }).lean();
      for (const user of users as Array<{ _id: Types.ObjectId; name: string }>) {
        assigneeNameById.set(user._id.toString(), user.name);
      }
    }

    const recentLeads = recentRows.map((row) => ({
      id: row._id.toString(),
      name: row.name,
      status: (Object.values(LEAD_STATUS) as string[]).includes(row.status)
        ? (row.status as DashboardOverview['recentLeads']['items'][number]['status'])
        : LEAD_STATUS.NEW,
      source: (Object.values(LEAD_SOURCE) as string[]).includes(row.source)
        ? (row.source as DashboardOverview['recentLeads']['items'][number]['source'])
        : LEAD_SOURCE.OTHER,
      assignedTo: row.assignedTo ? (assigneeNameById.get(row.assignedTo.toString()) ?? null) : null,
      createdAt: new Date(row.createdAt).toISOString(),
    }));

    return {
      range,
      timezone: 'UTC',
      generatedAt: generatedAt.toISOString(),
      boundaries: {
        current: {
          start: window.currentStart ? window.currentStart.toISOString() : null,
          end: window.currentEnd.toISOString(),
        },
        previous: window.previousStart && window.previousEnd
          ? { start: window.previousStart.toISOString(), end: window.previousEnd.toISOString() }
          : null,
      },
      summary: {
        metrics: buildSummary(current, previous),
        totalCurrentLeads,
      },
      trend: {
        bucket,
        points: trendPoints,
      },
      sources: {
        total: sourceTotal,
        items: sourceItems,
      },
      recentLeads: {
        items: recentLeads,
      },
      definitions: {
        cohort: 'Summary, trend, sources, and recent leads are calculated from accessible leads created within the selected UTC window (createdAt >= current.start when present) and with createdAt <= generatedAt (request timestamp). The calendar upper boundary is current.end (exclusive, next UTC day start) and generatedAt also excludes records later on the same UTC day. All-time uses createdAt <= generatedAt.',
        status: 'Status counts reflect the current stored lead status of leads in that creation cohort. Smart Leads does not store status transition timestamps, so these are not historical conversion-time metrics.',
        comparisons: 'Comparisons compare the current creation cohort to the immediately preceding equal-length UTC calendar window ([previous.start, previous.end)). No comparison is returned for all-time. If the previous value is zero and current is non-zero, percentageChange is null; if both are zero, percentageChange is 0.',
      },
    };
  }
}
