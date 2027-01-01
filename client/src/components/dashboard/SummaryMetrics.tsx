import { Info } from 'lucide-react';
import { useId, useState } from 'react';
import type { DashboardSummaryMetric, DashboardRange } from '../../types/dashboard.types';

function formatChange(metric: DashboardSummaryMetric, range: DashboardRange): { text: string; tone: string } | null {
  if (range === 'all' || !metric.comparison || metric.comparison.previous === null) return null;
  const { previous, percentageChange, current } = metric.comparison;
  if (previous === 0 && current === 0) return { text: 'No change', tone: 'text-muted' };
  if (previous === 0 && current > 0) return { text: 'New vs prior period', tone: 'text-secondary' };
  if (percentageChange === null) return null;
  if (percentageChange === 0) return { text: '0% vs prior period', tone: 'text-muted' };
  const sign = percentageChange > 0 ? '+' : '';
  const tone = percentageChange > 0 ? 'text-success' : 'text-danger';
  return { text: `${sign}${percentageChange}% vs prior period`, tone };
}

interface Props {
  metrics: DashboardSummaryMetric[];
  range: DashboardRange;
  loading?: boolean;
}

export function SummaryMetrics({ metrics, range, loading }: Props) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <section aria-labelledby="summary-metrics-heading" className="border-b border-divider">
      <div className="py-3 flex items-center gap-2">
        <h2 id="summary-metrics-heading" className="text-[15px] font-medium text-secondary">Key metrics</h2>
        <button
          type="button"
          className="inline-flex items-center justify-center w-7 h-7 rounded-[2px] text-muted hover:text-ink hover:bg-subtle border border-transparent hover:border-divider"
          aria-label={open ? 'Hide metric definitions' : 'Show metric definitions'}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((v) => !v)}
        >
          <Info className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
      {open && (
        <div id={panelId} className="pb-4 -mt-1 max-w-3xl">
          <p className="text-xs text-secondary leading-5">
            Counts show leads created in the selected period. Status metrics reflect each lead&apos;s current status (Converted = Won), not historical conversion events.
          </p>
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 border-t border-divider">
        {metrics.map((metric, index) => {
          const change = formatChange(metric, range);
          return (
            <div
              key={metric.key}
              className={`px-3 sm:px-5 py-4 sm:py-5 ${index % 2 === 1 ? 'border-l border-divider' : ''} ${index >= 2 ? 'border-t border-divider lg:border-t-0' : ''} ${index > 0 ? 'lg:border-l lg:border-divider' : ''}`}
            >
              <p className="text-[13px] sm:text-sm font-medium text-secondary">{metric.label}</p>
              <p className="mt-1.5 sm:mt-2 text-[28px] sm:text-[38px] leading-none font-semibold text-ink tabular-nums tracking-tight">
                {loading ? <span className="inline-block h-7 sm:h-9 w-16 bg-subtle animate-pulse rounded-[2px]" aria-label="Loading value" /> : metric.value.toLocaleString()}
              </p>
              {loading ? (
                <p className="mt-2 text-xs text-muted"><span className="inline-block h-3.5 w-24 bg-subtle animate-pulse rounded-[2px]" /></p>
              ) : change ? (
                <p className={`mt-2 text-xs ${change.tone}`} aria-label={`${metric.label} comparison`}>
                  {change.text}
                </p>
              ) : (
                <p className="mt-2 text-xs text-transparent select-none" aria-hidden="true">—</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
