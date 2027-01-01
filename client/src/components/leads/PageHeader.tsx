import { Plus, Download } from 'lucide-react';
import type { PaginationMeta } from '../../types';

interface PageHeaderProps {
  pagination: PaginationMeta | undefined;
  canCreate: boolean;
  canExport: boolean;
  isExporting: boolean;
  isAddingDisabled: boolean;
  onCreateClick: () => void;
  onExportClick: () => void;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  pagination,
  canCreate,
  canExport,
  isExporting,
  isAddingDisabled,
  onCreateClick,
  onExportClick,
}) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <h1 className="text-[30px] sm:text-[32px] leading-tight font-semibold text-ink tracking-tight">Leads</h1>
      <p className="mt-1 min-h-[20px] text-sm text-secondary tabular-nums">
        {pagination ? `${pagination.total.toLocaleString()} total leads` : ''}
      </p>
    </div>

    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      {canExport && (
        <button
          type="button"
          onClick={onExportClick}
          disabled={isExporting}
          aria-busy={isExporting}
          className="btn btn-secondary"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          {isExporting ? 'Exporting…' : 'Export CSV'}
        </button>
      )}
      {canCreate && (
        <button
          type="button"
          onClick={onCreateClick}
          disabled={isAddingDisabled}
          className="btn btn-primary"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Lead
        </button>
      )}
    </div>
  </div>
);
