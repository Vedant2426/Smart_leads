import { useId, useMemo, useState } from 'react';
import type { DashboardTrendPoint, DashboardBucket } from '../../types/dashboard.types';

interface Props {
  points: DashboardTrendPoint[];
  bucket: DashboardBucket;
  loading?: boolean;
}

function formatTick(point: DashboardTrendPoint, bucket: DashboardBucket, index: number, total: number): string {
  const d = new Date(`${point.date}T00:00:00Z`);
  if (bucket === 'day') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  if (bucket === 'week') {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  }
  if (bucket === 'month') {
    return d.toLocaleDateString('en-US', { month: 'short', year: total > 12 ? '2-digit' : 'numeric', timeZone: 'UTC' });
  }
  if (bucket === 'quarter') {
    const q = Math.floor(d.getUTCMonth() / 3) + 1;
    return `Q${q} ${String(d.getUTCFullYear()).slice(-2)}`;
  }
  // year / multi-year: show year
  return String(d.getUTCFullYear());
}

export function LeadsOverTimeChart({ points, bucket, loading }: Props) {
  const titleId = useId();
  const descId = useId();
  const [hovered, setHovered] = useState<number | null>(null);

  const { max, ticks } = useMemo(() => {
    const maxVal = Math.max(0, ...points.map((p) => p.count));
    const niceMax = maxVal <= 4 ? 4 : Math.ceil(maxVal / 4) * 4;
    const t = [0, 1, 2, 3, 4].map((i) => Math.round((niceMax / 4) * i));
    return { max: niceMax, ticks: t };
  }, [points]);

  const width = 720;
  const height = 220;
  const margin = { top: 10, right: 12, bottom: 30, left: 34 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const barGap = points.length > 60 ? 1 : points.length > 20 ? 3 : 6;
  const barW = points.length > 0 ? Math.max(2, (innerW - barGap * (points.length - 1)) / points.length) : innerW;
  const tickEvery = points.length <= 12 ? 1 : points.length <= 31 ? Math.ceil(points.length / 7) : Math.ceil(points.length / 6);

  if (loading) {
    return <div className="h-[200px] sm:h-[220px] bg-subtle animate-pulse rounded-[2px]" aria-label="Loading chart" />;
  }
  if (points.length === 0) {
    return (
      <div className="min-h-[180px] sm:min-h-[200px] flex flex-col items-center justify-center text-center border border-divider rounded-[2px] px-4 py-6">
        <p className="text-sm font-medium text-ink">No leads in this period</p>
        <p className="mt-1 text-xs text-secondary max-w-xs">Try a different date range to see trend activity.</p>
      </div>
    );
  }

  const total = points.reduce((s, p) => s + p.count, 0);

  return (
    <div>
      <div className="sr-only" role="img" aria-labelledby={titleId} aria-describedby={descId}>
        <p id={titleId}>Leads over time</p>
        <p id={descId}>Bar chart showing {points.length} {bucket} buckets. Total {total} leads.</p>
        <table>
          <caption>Leads over time data</caption>
          <thead><tr><th>Period</th><th>Count</th></tr></thead>
          <tbody>{points.map((p) => <tr key={p.date}><td>{p.label}</td><td>{p.count}</td></tr>)}</tbody>
        </table>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" aria-hidden="true">
          {/* gridlines */}
          {ticks.map((t) => {
            const y = margin.top + innerH - (t / max) * innerH;
            return (
              <g key={t}>
                <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} stroke="#E5E7EB" strokeWidth="1" />
                <text x={margin.left - 8} y={y + 4} textAnchor="end" fontSize="12" fill="#4B5563" style={{ fontVariantNumeric: 'tabular-nums' }}>{t}</text>
              </g>
            );
          })}
          {/* bars */}
          {points.map((p, i) => {
            const x = margin.left + i * (barW + barGap);
            const h = max === 0 ? 0 : (p.count / max) * innerH;
            const y = margin.top + innerH - h;
            const isHovered = hovered === i;
            return (
              <g key={p.date} onMouseEnter={() => setHovered(i)} onMouseLeave={() => setHovered(null)}>
                <rect x={x} y={margin.top} width={barW} height={innerH} fill="transparent" />
                <rect x={x} y={y} width={barW} height={Math.max(0, h)} fill={isHovered ? '#4338CA' : '#4F46E5'} rx="1" />
                {(i % tickEvery === 0 || i === points.length - 1) && (
                  <text x={x + barW / 2} y={height - 8} textAnchor="middle" fontSize="11" fill="#4B5563">
                    {formatTick(p, bucket, i, points.length)}
                  </text>
                )}
              </g>
            );
          })}
          {/* axis line */}
          <line x1={margin.left} x2={width - margin.right} y1={margin.top + innerH} y2={margin.top + innerH} stroke="#D1D5DB" strokeWidth="1" />
        </svg>
        {hovered !== null && points[hovered] && (
          <div className="pointer-events-none absolute top-2 right-2 bg-white border border-divider px-3 py-2 text-xs text-ink shadow-[0_4px_16px_rgba(17,24,39,0.08)] rounded-[4px]" role="status" aria-live="polite">
            <p className="font-medium text-secondary">{points[hovered].label}</p>
            <p className="mt-0.5 tabular-nums"><span className="font-semibold text-ink">{points[hovered].count}</span> lead{points[hovered].count === 1 ? '' : 's'}</p>
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2" aria-label="Trend details">
        {points.length <= 12 && points.map((p, i) => (
          <button key={p.date} type="button" className="sr-only focus:not-sr-only focus:text-xs focus:px-2 focus:py-1 focus:border focus:border-divider"
            onFocus={() => setHovered(i)} onBlur={() => setHovered(null)} onMouseEnter={() => setHovered(i)}>
            {p.label}: {p.count}
          </button>
        ))}
      </div>
    </div>
  );
}
