import { Link } from 'react-router-dom';
import type { DashboardRecentLead } from '../../types/dashboard.types';

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const statusLabels: Record<string, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  won: 'Won',
  lost: 'Lost',
};

const sourceLabels: Record<string, string> = {
  website: 'Website',
  referral: 'Referral',
  social: 'Social',
  email: 'Email',
  phone: 'Phone',
  other: 'Other',
};

interface Props {
  items: DashboardRecentLead[];
  loading?: boolean;
}

export function RecentLeads({ items, loading }: Props) {
  return (
    <section aria-labelledby="recent-leads-heading" className="pt-4 sm:pt-5">
      <div className="flex items-center justify-between gap-4 mb-2">
        <h2 id="recent-leads-heading" className="text-[20px] sm:text-[22px] font-semibold text-ink tracking-tight">Recent leads</h2>
        <Link to="/leads" className="text-sm font-medium text-primary hover:text-primary-hover shrink-0">
          View all <span aria-hidden="true">→</span>
        </Link>
      </div>

      <div className="border border-divider rounded-[2px] bg-white overflow-hidden">
        {loading ? (
          <div className="p-4 space-y-3" aria-label="Loading recent leads">
            {[1,2,3,4,5].map((i) => <div key={i} className="h-5 bg-subtle animate-pulse rounded-[2px]" />)}
          </div>
        ) : items.length === 0 ? (
          <div className="px-5 py-8 text-center">
            <p className="text-sm font-medium text-ink">No leads in this period</p>
            <p className="mt-1 text-xs text-secondary">Leads created in the selected range will appear here.</p>
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table" aria-label="Recent leads">
              <thead>
                <tr>
                  <th scope="col">Lead name</th>
                  <th scope="col">Source</th>
                  <th scope="col">Status</th>
                  <th scope="col">Assigned to</th>
                  <th scope="col" className="text-right">Created</th>
                </tr>
              </thead>
              <tbody>
                {items.map((lead) => (
                  <tr key={lead.id}>
                    <td className="font-medium text-ink">{lead.name}</td>
                    <td className="text-secondary">{sourceLabels[lead.source] ?? lead.source}</td>
                    <td className="text-secondary">{statusLabels[lead.status] ?? lead.status}</td>
                    <td className="text-secondary">{lead.assignedTo ?? <span className="text-muted">Unassigned</span>}</td>
                    <td className="text-secondary text-right tabular-nums whitespace-nowrap">{formatDate(lead.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
