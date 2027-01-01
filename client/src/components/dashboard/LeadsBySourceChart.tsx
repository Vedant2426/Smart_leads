import { useId } from 'react';
import type { DashboardSourcePoint } from '../../types/dashboard.types';

interface Props {
  items: DashboardSourcePoint[];
  total: number;
  loading?: boolean;
}

export function LeadsBySourceChart({ items, total, loading }: Props) {
  const titleId = useId();
  const descId = useId();
  const max = Math.max(1, ...items.map((i) => i.count));

  if (loading) {
    return <div className="space-y-3" aria-label="Loading source chart">{[1,2,3,4].map((i) => <div key={i} className="h-8 bg-subtle animate-pulse rounded-[2px]" />)}</div>;
  }
  if (items.length === 0) {
    return <div className="min-h-[120px] flex items-center justify-center text-sm text-muted border border-divider rounded-[2px]">No source data for this period.</div>;
  }

  return (
    <div>
      <div className="sr-only" aria-labelledby={titleId} aria-describedby={descId}>
        <p id={titleId}>Leads by source</p>
        <p id={descId}>Horizontal bar chart showing lead counts by source. Total {total} leads.</p>
        <ul>{items.map((i) => <li key={i.source}>{i.label}: {i.count} ({i.percentage}%)</li>)}</ul>
      </div>
      <div className="space-y-3" aria-hidden="true">
        {items.map((item) => (
          <div key={item.source} className="grid grid-cols-[96px_minmax(0,1fr)_88px] sm:grid-cols-[110px_minmax(0,1fr)_96px] items-center gap-3">
            <p className="text-sm text-secondary truncate" title={item.label}>{item.label}</p>
            <div className="h-7 bg-subtle border border-divider rounded-[2px] overflow-hidden">
              <div
                className="h-full bg-primary"
                style={{ width: `${(item.count / max) * 100}%`, minWidth: item.count > 0 ? '2px' : undefined }}
              />
            </div>
            <p className="text-sm text-ink tabular-nums text-right">
              <span className="font-medium">{item.count}</span>
              <span className="text-muted ml-1.5">{item.percentage.toFixed(1)}%</span>
            </p>
          </div>
        ))}
      </div>
      {total === 0 && <p className="mt-3 text-xs text-muted">No leads in this period.</p>}
    </div>
  );
}
