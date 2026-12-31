import { Edit2, Trash2 } from 'lucide-react';
import type { Lead } from '../../types';
import { StatusBadge } from '../shared/StatusBadge';
import { SourceBadge } from '../shared/SourceBadge';

interface LeadRowProps {
  lead: Lead;
  assignee?: string;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: (lead: Lead) => void;
  onDelete: (lead: Lead) => void;
}

export const LeadRow: React.FC<LeadRowProps> = ({
  lead,
  assignee,
  canEdit,
  canDelete,
  onEdit,
  onDelete,
}) => (
  <tr>
    {/* Name */}
    <td>
      <span className="font-medium" style={{ color: 'var(--text)' }}>
        {lead.name}
      </span>
    </td>

    {/* Email */}
    <td className="hidden sm:table-cell" style={{ color: 'var(--text-2)' }}>
      {lead.email}
    </td>

    {/* Status */}
    <td>
      <StatusBadge status={lead.status} />
    </td>

    {/* Source */}
    <td className="hidden md:table-cell">
      <SourceBadge source={lead.source} />
    </td>

    <td>{assignee}</td>

    {/* Date */}
    <td className="text-xs tabular-nums hidden lg:table-cell" style={{ color: 'var(--text-3)' }}>
      {new Date(lead.createdAt).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })}
    </td>

    {/* Actions */}
    <td>
      <div className="flex items-center justify-end gap-1">
        {canEdit && (
          <button
            onClick={() => onEdit(lead)}
            className="btn btn-ghost btn-icon"
            title="Edit"
          >
            <Edit2 className="w-4 h-4" />
          </button>
        )}
        {canDelete && (
          <button
            onClick={() => onDelete(lead)}
            className="btn btn-ghost btn-icon"
            title="Delete"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>
    </td>
  </tr>
);
