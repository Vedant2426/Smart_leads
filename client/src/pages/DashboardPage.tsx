import { useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { DashboardHeader } from '../components/dashboard/DashboardHeader';
import { SummaryMetrics } from '../components/dashboard/SummaryMetrics';
import { LeadsOverTimeChart } from '../components/dashboard/LeadsOverTimeChart';
import { LeadsBySourceChart } from '../components/dashboard/LeadsBySourceChart';
import { RecentLeads } from '../components/dashboard/RecentLeads';
import { CreateLeadModal } from '../components/leads/CreateLeadModal';
import { useDashboardOverview } from '../hooks/useDashboard';
import { useMembers } from '../hooks/useMembers';
import { useAuthStore } from '../store/authStore';
import { usePermissions } from '../utils/permissions';
import { ErrorState } from '../components/shared';
import type { DashboardRange } from '../types/dashboard.types';

const defaultMetrics = [
  { key: 'total', label: 'Total leads', definition: '', value: 0, comparison: null },
  { key: 'new', label: 'New', definition: '', value: 0, comparison: null },
  { key: 'contacted', label: 'Contacted', definition: '', value: 0, comparison: null },
  { key: 'converted', label: 'Converted', definition: '', value: 0, comparison: null },
] as const;

export default function DashboardPage() {
  const [range, setRange] = useState<DashboardRange>('30d');
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const { canCreateLeads } = usePermissions();
  const user = useAuthStore((s) => s.user);
  const members = useMembers();
  const { data, isLoading, isError, error, refetch, isFetching } = useDashboardOverview(range);

  const metrics = data?.summary.metrics ?? [...defaultMetrics];
  const totalInPeriod = data?.summary.metrics.find((m) => m.key === 'total')?.value ?? 0;
  const isEmptyWorkspace = !isLoading && !isError && (data?.summary.totalCurrentLeads ?? 0) === 0 && totalInPeriod === 0;
  const isEmptyPeriod = !isLoading && !isError && !isEmptyWorkspace && totalInPeriod === 0;

  return (
    <DashboardLayout
      header={
        <DashboardHeader
          range={range}
          onRangeChange={setRange}
          onAddLead={() => setIsCreateOpen(true)}
          canCreate={canCreateLeads}
        />
      }
    >
      {isError ? (
        <div className="border border-divider rounded-[2px] bg-white">
          <ErrorState
            message={(error as { message?: string })?.message || 'Failed to load dashboard analytics'}
            onRetry={() => refetch()}
          />
        </div>
      ) : isEmptyWorkspace ? (
        <div className="border border-divider rounded-[2px] bg-white">
          <div className="px-6 py-12 text-center max-w-md mx-auto">
            <p className="text-base font-semibold text-ink">No leads yet</p>
            <p className="mt-2 text-sm text-secondary">Create your first lead to start tracking pipeline activity.</p>
            {canCreateLeads && (
              <button type="button" className="btn btn-primary mt-5" onClick={() => setIsCreateOpen(true)}>
                Add your first lead
              </button>
            )}
          </div>
        </div>
      ) : (
        <div aria-busy={isLoading || isFetching}>
          <SummaryMetrics metrics={metrics} range={range} loading={isLoading && !data} />

          {isEmptyPeriod ? (
            <div className="border-b border-divider py-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-ink">No leads in this period</p>
                <p className="text-xs text-secondary mt-0.5">Your workspace has leads, but none were created in the selected range.</p>
              </div>
              {range !== 'all' && (
                <button type="button" className="btn btn-secondary shrink-0" onClick={() => setRange('all')}>
                  View all time
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] border-b border-divider">
                <section aria-labelledby="leads-over-time-heading" className="py-3 sm:py-4 xl:pr-6 xl:border-r xl:border-divider min-w-0">
                  <div className="mb-2">
                    <h2 id="leads-over-time-heading" className="text-[20px] sm:text-[22px] font-semibold text-ink tracking-tight">Leads over time</h2>
                  </div>
                  <LeadsOverTimeChart
                    points={data?.trend.points ?? []}
                    bucket={data?.trend.bucket ?? (range === '90d' ? 'week' : range === 'all' ? 'month' : 'day')}
                    loading={isLoading && !data}
                  />
                </section>

                <section aria-labelledby="leads-by-source-heading" className="py-3 sm:py-4 xl:pl-6 border-t border-divider xl:border-t-0 min-w-0">
                  <div className="mb-2">
                    <h2 id="leads-by-source-heading" className="text-[20px] sm:text-[22px] font-semibold text-ink tracking-tight">Leads by source</h2>
                  </div>
                  <LeadsBySourceChart items={data?.sources.items ?? []} total={data?.sources.total ?? 0} loading={isLoading && !data} />
                </section>
              </div>

              <RecentLeads items={data?.recentLeads.items ?? []} loading={isLoading && !data} />
            </>
          )}
        </div>
      )}

      <CreateLeadModal
        members={user?.role === 'admin' ? members.data : undefined}
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
      />
    </DashboardLayout>
  );
}
