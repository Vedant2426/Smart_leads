import { Edit2, Trash2 } from 'lucide-react';
import type { Lead } from '../../types';
import { StatusBadge } from '../shared/StatusBadge';
import { SourceBadge } from '../shared/SourceBadge';
import { formatDate } from '../../utils/dateUtils';

interface LeadRowProps {
  lead: Lead;
  assignee?: string;
  canEdit: boolean;
  canDelete: boolean;
  selected?: boolean;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
}

export const LeadRow: React.FC<LeadRowProps> = ({
  lead,
  assignee,
  canEdit,
  canDelete,
  selected,
  onEdit,
  onDelete,
}) => (
  <tr data-selected={selected ? 'true' : undefined} className={selected ? 'bg-subtle' : undefined}>
    <td data-col="lead" className={`min-w-0 ${selected ? 'border-l-2 border-primary' : ''}`}>
      <p className="font-medium text-ink break-words" title={lead.name}>{lead.name}</p>
      <p className="text-[13px] text-secondary break-all" title={lead.email}>{lead.email}</p>
    </td>

    <td data-col="status" className="whitespace-nowrap">
      <StatusBadge status={lead.status} />
    </td>

    <td data-col="source" className="hidden lg:table-cell whitespace-nowrap">
      <SourceBadge source={lead.source} />
    </td>

    <td data-col="assigned" className="hidden lg:table-cell text-secondary truncate max-w-[160px]" title={assignee}>
      {assignee}
    </td>

    <td data-col="created" className="hidden xl:table-cell text-[13px] text-secondary tabular-nums whitespace-nowrap">
      {formatDate(lead.createdAt)}
    </td>

    <td data-col="actions" className="text-right whitespace-nowrap">
      <div className="flex items-center justify-end gap-1">
        {canEdit && (
          <button
            type="button"
            title="Edit"
            aria-label={`Edit ${lead.name}`}
            onClick={() => onEdit(lead)}
            className="btn btn-ghost btn-icon"
          >
            <Edit2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
        {canDelete && (
          <button
            type="button"
            title="Delete"
            aria-label={`Delete ${lead.name}`}
            onClick={() => onDelete(lead)}
            className="btn btn-ghost btn-icon"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </td>
  </tr>
);
