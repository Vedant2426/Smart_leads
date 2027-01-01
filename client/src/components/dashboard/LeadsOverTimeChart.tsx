import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DashboardTrendPoint, DashboardBucket } from '../../types/dashboard.types';

interface Props {
  points: DashboardTrendPoint[];
  bucket: DashboardBucket;
  loading?: boolean;
}

function formatTick(point: DashboardTrendPoint, bucket: DashboardBucket, total: number): string {
  const d = new Date(`${point.date}T00:00:00Z`);
  if (bucket === 'day' || bucket === 'week') {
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

const plotSize = 'w-full aspect-[720/220] min-h-[170px]';

export function LeadsOverTimeChart({ points, bucket, loading }: Props) {
  if (loading) {
    return <div className={`${plotSize} bg-subtle animate-pulse rounded-[2px]`} role="status" aria-label="Loading chart" />;
  }
  if (!points.length) {
    return (
      <div className="min-h-[180px] sm:min-h-[200px] flex flex-col items-center justify-center text-center border border-divider rounded-[2px] px-4 py-6">
        <p className="text-sm font-medium text-ink">No leads in this period</p>
        <p className="mt-1 text-xs text-secondary max-w-xs">Try a different date range to see trend activity.</p>
      </div>
    );
  }
  return <TrendPlot key={`${bucket}-${points[0].date}-${points.length}`} points={points} bucket={bucket} />;
}

function TrendPlot({ points, bucket }: Props) {
  const plot = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 720, height: 220 });
  const [hovered, setHovered] = useState<number | null>(null);

  // Match the SVG coordinate system to CSS pixels, even when the sidebar changes width.
  useLayoutEffect(() => {
    const element = plot.current!;
    if (typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (width && height) setSize({ width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { max, ticks } = useMemo(() => {
    const maxVal = Math.max(0, ...points.map((p) => p.count));
    const niceMax = maxVal <= 4 ? 4 : Math.ceil(maxVal / 4) * 4;
    const t = [0, 1, 2, 3, 4].map((i) => Math.round((niceMax / 4) * i));
    return { max: niceMax, ticks: t };
  }, [points]);

  const margin = { top: 10, right: 12, bottom: 30, left: Math.max(34, String(max).length * 8 + 10) };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;
  const barGap = Math.min(innerW / points.length / 3, points.length > 60 ? 1 : points.length > 20 ? 3 : 6);
  const barW = (innerW - barGap * (points.length - 1)) / points.length;
  // Distribute date labels between endpoints without dropping data buckets.
  const tickCount = Math.min(points.length, 7, Math.max(2, Math.floor(innerW / 66)));
  const labels = new Set(Array.from({ length: tickCount }, (_, i) =>
    Math.round(i * (points.length - 1) / Math.max(1, tickCount - 1))));

  const total = points.reduce((s, p) => s + p.count, 0);

  return (
    <div>
      <div className="sr-only">
        <p>Bar chart showing {points.length} {bucket} buckets. Total {total} leads.</p>
        <table>
          <caption>Leads over time data</caption>
          <thead><tr><th>Period</th><th>Count</th></tr></thead>
          <tbody>{points.map((p) => <tr key={p.date}><td>{p.label}</td><td>{p.count}</td></tr>)}</tbody>
        </table>
      </div>
      <div ref={plot} className={`relative ${plotSize} focus-within:outline-2 focus-within:outline-primary`}>
        <svg viewBox={`0 0 ${width} ${height}`} className="absolute inset-0 size-full" aria-hidden="true">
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
                {labels.has(i) && (
                  <text x={Math.min(width - 30, x + barW / 2)} y={height - 8} textAnchor="middle" fontSize="11" fill="#4B5563">
                    {formatTick(p, bucket, points.length)}
                  </text>
                )}
              </g>
            );
          })}
          {/* axis line */}
          <line x1={margin.left} x2={width - margin.right} y1={margin.top + innerH} y2={margin.top + innerH} stroke="#D1D5DB" strokeWidth="1" />
        </svg>
        {points.length > 1 && (
          <input className="sr-only" type="range" min={0} max={points.length - 1}
            aria-label="Trend details" value={hovered ?? 0}
            aria-valuetext={`${points[hovered ?? 0].label}: ${points[hovered ?? 0].count}`}
            onFocus={() => setHovered(0)} onBlur={() => setHovered(null)}
            onChange={event => setHovered(event.currentTarget.valueAsNumber)} />
        )}
        {hovered !== null && points[hovered] && (
          <div className="pointer-events-none absolute top-2 right-2 bg-white border border-divider px-3 py-2 text-xs text-ink shadow-[0_4px_16px_rgba(17,24,39,0.08)] rounded-[4px]" role="status" aria-live="polite">
            <p className="font-medium text-secondary">{points[hovered].label}</p>
            <p className="mt-0.5 tabular-nums"><span className="font-semibold text-ink">{points[hovered].count}</span> lead{points[hovered].count === 1 ? '' : 's'}</p>
          </div>
        )}
      </div>
    </div>
  );
}
