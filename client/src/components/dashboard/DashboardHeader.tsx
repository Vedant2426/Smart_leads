import { Plus } from 'lucide-react';
import type { DashboardRange } from '../../types/dashboard.types';

const ranges: { value: DashboardRange; label: string }[] = [
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
  { value: 'all', label: 'All time' },
];

interface Props {
  range: DashboardRange;
  onRangeChange: (range: DashboardRange) => void;
  onAddLead: () => void;
  canCreate: boolean;
}

export function DashboardHeader({ range, onRangeChange, onAddLead, canCreate }: Props) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <h1 className="text-[30px] sm:text-[32px] leading-tight font-semibold text-ink tracking-tight">Overview</h1>
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <label className="block">
          <span className="sr-only">Date range</span>
          <select
            className="input min-w-[150px] sm:min-w-[160px]"
            value={range}
            onChange={(e) => onRangeChange(e.target.value as DashboardRange)}
            aria-label="Date range"
          >
            {ranges.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={onAddLead}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add lead</span>
          </button>
        )}
      </div>
    </div>
  );
}
