import { useCallback, useEffect, useState } from 'react';
import { Dialog } from '../shared/Dialog';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { useMembers } from '../../hooks/useMembers';
import { useAuthStore } from '../../store/authStore';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { Plus } from 'lucide-react';
import type { Lead, LeadCreateRequest, LeadUpdateRequest } from '../../types';
import { useLeads, useLeadMutations, useLeadExport } from '../../hooks/useLeads';
import { usePermissions } from '../../utils/permissions';
import { CSV_EXPORT_LIMIT } from '../../utils/constants';
import { extractErrorMessage } from '../../utils/errorUtils';
import { PageHeader } from './PageHeader';
import { LeadsFilters } from './LeadsFilters';
import { LeadTableHeader } from './LeadTableHeader';
import { LeadRow } from './LeadRow';
import { LeadPanel } from './LeadPanel';
import { DeleteConfirmationModal } from './DeleteConfirmationModal';
import { LoadingState, ErrorState, EmptyState, Pagination } from '../shared';

const TABLE_COLUMNS = [
  { label: 'Lead', dataCol: 'lead' },
  { label: 'Status', dataCol: 'status' },
  { label: 'Source', dataCol: 'source', className: 'hidden lg:table-cell' },
  { label: 'Assigned to', dataCol: 'assigned', className: 'hidden lg:table-cell' },
  { label: 'Created', dataCol: 'created', className: 'hidden xl:table-cell' },
  { label: 'Actions', dataCol: 'actions', className: 'text-right' },
];

type PanelState = { mode: 'create' } | { mode: 'edit'; lead: Lead } | null;

export const LeadsTable: React.FC = () => {
  const user = useAuthStore((state) => state.user);
  const members = useMembers();
  const isSplit = useMediaQuery('(min-width: 1280px)');

  const [panel, setPanel] = useState<PanelState>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [panelError, setPanelError] = useState<unknown>(null);
  const [pendingDiscard, setPendingDiscard] = useState<(() => void) | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Lead | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [exportLimitOpen, setExportLimitOpen] = useState(false);

  const { canCreateLeads, canEditLeads, canDeleteLeads, canExportLeads } = usePermissions();
  const { leads, pagination, query, setQuery, setPage, isLoading, isFetching, error, refetch } = useLeads();
  const {
    createLead,
    updateLead,
    deleteLead,
    isCreating,
    isUpdating,
    isDeleting,
    resetDeleteError,
  } = useLeadMutations();
  const { exportCsv, isExporting } = useLeadExport();

  const hasActiveFilters = Boolean(
    query.search || query.status || query.source || (query.sort && query.sort !== 'latest')
  );
  const exceedsExportLimit = (pagination?.total ?? 0) > CSV_EXPORT_LIMIT;

  // Keep the requested page inside server-provided bounds after deletions or filtering.
  useEffect(() => {
    if (pagination && pagination.pages > 0 && query.page && query.page > pagination.pages) {
      setPage(pagination.pages);
    }
  }, [pagination, query.page, setPage]);

  const closePanel = useCallback(() => {
    setHasUnsavedChanges(false);
    setPanelError(null);
    setPanel(null);
  }, []);

  const requestClosePanel = useCallback(
    (action?: () => void) => {
      const perform = action ?? closePanel;
      if (hasUnsavedChanges && panel) {
        setPendingDiscard(() => perform);
      } else {
        perform();
      }
    },
    [closePanel, hasUnsavedChanges, panel]
  );

  const openCreate = useCallback(() => {
    requestClosePanel(() => {
      setPanelError(null);
      setPanel({ mode: 'create' });
    });
  }, [requestClosePanel]);

  const openEdit = useCallback(
    (lead: Lead) => {
      if (panel?.mode === 'edit' && panel.lead._id === lead._id) return;
      requestClosePanel(() => {
        setPanelError(null);
        setPanel({ mode: 'edit', lead });
      });
    },
    [panel, requestClosePanel]
  );

  const handlePanelSubmit = useCallback(
    (data: LeadCreateRequest | LeadUpdateRequest) => {
      if (!panel) return;
      const onSuccess = () => {
        setPanelError(null);
        setHasUnsavedChanges(false);
        setPanel(null);
      };
      const onError = (submitError: unknown) => setPanelError(submitError);
      if (panel.mode === 'create') {
        createLead(data as LeadCreateRequest, { onSuccess, onError });
      } else {
        updateLead({ id: panel.lead._id, data: data as LeadUpdateRequest }, { onSuccess, onError });
      }
    },
    [panel, createLead, updateLead]
  );

  const handleDeleteRequest = useCallback((lead: Lead) => {
    setDeleteError(null);
    resetDeleteError();
    setDeleteTarget(lead);
  }, [resetDeleteError]);

  const closeDeleteModal = useCallback(() => {
    setDeleteError(null);
    resetDeleteError();
    setDeleteTarget(null);
  }, [resetDeleteError]);

  const handleDeleteConfirm = useCallback(() => {
    if (!deleteTarget) return;
    deleteLead(deleteTarget._id, {
      onSuccess: () => {
        setDeleteTarget(null);
        if (leads.length === 1 && pagination && pagination.page > 1) {
          setPage(pagination.page - 1);
        }
      },
      onError: (err: unknown) => {
        setDeleteError(extractErrorMessage(err, 'Failed to delete lead'));
      },
    });
  }, [deleteTarget, deleteLead, leads.length, pagination, setPage]);

  const handleExportClick = useCallback(() => {
    if (exceedsExportLimit) {
      setExportLimitOpen(true);
      return;
    }
    void exportCsv(query, pagination?.total);
  }, [exceedsExportLimit, exportCsv, query, pagination?.total]);

  const resolveAssignee = (lead: Lead): string => {
    if (lead.assignedTo === user?.id) return user?.name ?? lead.assignedTo;
    return members.data?.find((member) => member.id === lead.assignedTo)?.name ?? lead.assignedTo;
  };

  const selectedLeadId = panel?.mode === 'edit' ? panel.lead._id : null;
  const isSubmitting = isCreating || isUpdating;
  const panelAssignments = user?.role === 'admin' ? members : undefined;

  const panelElement = panel && (
    <LeadPanel
      key={panel.mode === 'edit' ? `edit-${panel.lead._id}` : 'create'}
      mode={panel.mode}
      lead={panel.mode === 'edit' ? panel.lead : null}
      isSplit={isSplit}
      canAssign={!!panelAssignments}
      members={panelAssignments?.data}
      membersLoading={panelAssignments?.isLoading}
      membersError={panelAssignments?.isError}
      onRetryMembers={() => panelAssignments?.refetch()}
      assigneeName={panel.mode === 'edit' ? resolveAssignee(panel.lead) : undefined}
      isSubmitting={isSubmitting}
      submitError={panelError}
      onSubmit={handlePanelSubmit}
      onClose={() => requestClosePanel()}
      onDirtyChange={setHasUnsavedChanges}
    />
  );

  return (
    <DashboardLayout
      header={
        <PageHeader
          pagination={pagination}
          canCreate={canCreateLeads}
          canExport={canExportLeads}
          isExporting={isExporting}
          isAddingDisabled={isLoading && !pagination}
          onCreateClick={openCreate}
          onExportClick={handleExportClick}
        />
      }
      aside={isSplit ? panelElement : undefined}
    >
      {exceedsExportLimit && (
        <div role="status" className="mb-3 px-4 py-2.5 border border-divider bg-subtle text-sm text-secondary">
          CSV exports include at most {CSV_EXPORT_LIMIT.toLocaleString()} leads.{' '}
          {pagination?.total.toLocaleString()} leads match your filters — narrow your filters for a complete export.
        </div>
      )}

      <LeadsFilters query={query} onQueryChange={setQuery} />

      {members.isError && (
        <p role="alert" className="mb-3 text-sm text-danger">
          Member names and assignment choices are unavailable.{' '}
          <button type="button" className="underline font-medium" onClick={() => members.refetch()}>Retry members</button>
        </p>
      )}

      {isFetching && !isLoading && (
        <p role="status" className="text-xs text-muted pb-2">Refreshing…</p>
      )}

      <div className="border border-divider rounded-[2px] bg-white overflow-hidden">
        {isLoading ? (
          <LoadingState message="Loading leads…" />
        ) : error ? (
          <ErrorState message="Failed to load leads" onRetry={() => refetch()} />
        ) : leads.length === 0 ? (
          hasActiveFilters ? (
            <EmptyState
              title="No matching leads"
              description="No leads match the current search or filters."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                  <button type="button" className="btn btn-secondary" onClick={() => setQuery({ page: 1, limit: 10 })}>
                    Clear filters
                  </button>
                  {canCreateLeads && (
                    <button type="button" className="btn btn-primary" onClick={openCreate}>
                      <Plus className="w-4 h-4" aria-hidden="true" /> Add Lead
                    </button>
                  )}
                </div>
              }
            />
          ) : (
            <EmptyState
              title="No leads yet"
              description='Click "Add Lead" to create your first lead'
              action={
                canCreateLeads ? (
                  <button type="button" className="btn btn-primary mt-1" onClick={openCreate}>
                    <Plus className="w-4 h-4" aria-hidden="true" /> Add Lead
                  </button>
                ) : undefined
              }
            />
          )
        ) : (
          <div className="table-scroll">
            <table
              className="data-table leads-table"
              aria-label="Leads"
              data-panel-open={panel && isSplit ? 'true' : undefined}
            >
              <LeadTableHeader columns={TABLE_COLUMNS} />
              <tbody>
                {leads.map((lead) => (
                  <LeadRow
                    key={lead._id}
                    lead={lead}
                    assignee={resolveAssignee(lead)}
                    canEdit={canEditLeads}
                    canDelete={canDeleteLeads}
                    selected={selectedLeadId === lead._id}
                    onEdit={openEdit}
                    onDelete={handleDeleteRequest}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination && <Pagination pagination={pagination} onPageChange={setPage} />}
      </div>

      {!isSplit && panelElement}

      <DeleteConfirmationModal
        isOpen={!!deleteTarget}
        onClose={closeDeleteModal}
        onConfirm={handleDeleteConfirm}
        leadName={deleteTarget?.name ?? ''}
        isDeleting={isDeleting}
        errorMessage={deleteError}
      />

      {pendingDiscard && (
        <Dialog labelledBy="discard-changes-title" onClose={() => setPendingDiscard(null)}>
          <div className="p-6">
            <h2 id="discard-changes-title" className="text-section font-semibold text-ink">
              Discard unsaved changes?
            </h2>
            <p className="mt-3 mb-5 text-sm text-secondary">
              This lead has unsaved edits. Discard them and continue?
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                autoFocus
                className="btn btn-secondary flex-1"
                onClick={() => setPendingDiscard(null)}
              >
                Keep editing
              </button>
              <button
                type="button"
                className="btn btn-danger flex-1"
                onClick={() => {
                  const action = pendingDiscard;
                  setPendingDiscard(null);
                  setHasUnsavedChanges(false);
                  setPanelError(null);
                  action();
                }}
              >
                Discard changes
              </button>
            </div>
          </div>
        </Dialog>
      )}

      {exportLimitOpen && (
        <Dialog labelledBy="export-limit-title" onClose={() => setExportLimitOpen(false)}>
          <div className="p-6">
            <h2 id="export-limit-title" className="text-section font-semibold text-ink">
              CSV export limit
            </h2>
            <p className="mt-3 mb-5 text-sm text-secondary">
              {pagination?.total.toLocaleString()} leads match your filters, but exports are limited to the first{' '}
              {CSV_EXPORT_LIMIT.toLocaleString()} leads. Narrow your filters for a complete export.
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                autoFocus
                className="btn btn-secondary flex-1"
                onClick={() => setExportLimitOpen(false)}
                disabled={isExporting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary flex-1"
                disabled={isExporting}
                aria-busy={isExporting}
                onClick={() => {
                  setExportLimitOpen(false);
                  void exportCsv(query, pagination?.total);
                }}
              >
                {isExporting ? 'Exporting…' : 'Export first 10,000'}
              </button>
            </div>
          </div>
        </Dialog>
      )}
    </DashboardLayout>
  );
};
