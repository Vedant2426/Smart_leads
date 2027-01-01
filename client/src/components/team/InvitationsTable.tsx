import { Loader2, RefreshCw } from 'lucide-react';
import type { Invitation } from '../../types';
import { formatDate } from '../../utils/dateUtils';
import { EmptyState } from '../shared';

const STATUS_LABELS: Record<Invitation['status'], string> = {
  pending: 'Pending',
  activation_pending: 'Activation pending',
  accepted: 'Accepted',
  expired: 'Expired',
  revoked: 'Revoked',
};

const STATUS_CLASSES: Record<Invitation['status'], string> = {
  pending: 'text-ink',
  activation_pending: 'text-warning',
  accepted: 'text-success',
  expired: 'text-muted',
  revoked: 'text-danger',
};

interface InvitationsTableProps {
  invitations: Invitation[];
  occupiedEmails: Set<string>;
  memberEmails: Set<string>;
  isLoading: boolean;
  isError: boolean;
  busyInvitationId: string | null;
  onRetry: () => void;
  onRevokeRequest: (invitation: Invitation) => void;
  onReissue: (invitation: Invitation) => void;
}

export const InvitationsTable: React.FC<InvitationsTableProps> = ({
  invitations,
  occupiedEmails,
  memberEmails,
  isLoading,
  isError,
  busyInvitationId,
  onRetry,
  onRevokeRequest,
  onReissue,
}) => {
  if (isError) {
    return (
      <div className="feedback border border-divider bg-white rounded-control">
        <p role="alert" className="inline-alert">Could not load invitations.</p>
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Retry invitations
        </button>
      </div>
    );
  }

  if (isLoading && !invitations.length) {
    return (
      <div className="feedback border border-divider bg-white rounded-control" role="status">
        <Loader2 className="animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm">Loading invitations…</p>
      </div>
    );
  }

  if (!invitations.length) {
    return (
      <div className="border border-divider rounded-control bg-white">
        <EmptyState title="No invitations yet." />
      </div>
    );
  }

  return (
    <div className="border border-divider rounded-control bg-white overflow-hidden">
      <div className="table-scroll">
        <table className="data-table team-table invite-table" aria-label="Invitations">
          <thead>
            <tr>
              <th scope="col" data-col="invitee">Invitee</th>
              <th scope="col" data-col="status">Status</th>
              <th scope="col" data-col="created">Created</th>
              <th scope="col" data-col="expires">Expires</th>
              <th scope="col" data-col="actions" className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {invitations.map((row) => {
              const busy = busyInvitationId === row.id;
              const canReissue =
                (row.status === 'expired' || row.status === 'revoked') &&
                !occupiedEmails.has(row.email) &&
                !memberEmails.has(row.email);
              return (
                <tr key={row.id}>
                  <td data-col="invitee" className="min-w-0">
                    <p className="text-ink break-all" title={row.email}>{row.email}</p>
                  </td>
                  <td data-col="status" className={`font-medium whitespace-nowrap ${STATUS_CLASSES[row.status]}`}>
                    {STATUS_LABELS[row.status]}
                  </td>
                  <td data-col="created" className="text-[13px] text-secondary tabular-nums whitespace-nowrap">
                    {formatDate(row.createdAt)}
                  </td>
                  <td data-col="expires" className="text-[13px] text-secondary tabular-nums whitespace-nowrap">
                    {formatDate(row.expiresAt)}
                  </td>
                  <td data-col="actions" className="text-right whitespace-nowrap">
                    {(row.status === 'pending' || row.status === 'activation_pending') && (
                      <button
                        type="button"
                        className="btn btn-secondary py-1.5 px-3 text-xs"
                        disabled={busy}
                        aria-busy={busy}
                        onClick={() => onRevokeRequest(row)}
                      >
                        {busy
                          ? 'Working…'
                          : row.status === 'pending'
                            ? 'Revoke'
                            : 'Cancel onboarding'}
                      </button>
                    )}
                    {canReissue && (
                      <button
                        type="button"
                        className="btn btn-secondary py-1.5 px-3 text-xs"
                        disabled={busy}
                        aria-busy={busy}
                        onClick={() => onReissue(row)}
                      >
                        Reissue
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
