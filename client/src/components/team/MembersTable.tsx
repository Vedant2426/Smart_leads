import { Loader2, RefreshCw } from 'lucide-react';
import type { Member } from '../../types';
import { formatDate } from '../../utils/dateUtils';
import { EmptyState } from '../shared';

interface MembersTableProps {
  members: Member[];
  currentUserId?: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

export const MembersTable: React.FC<MembersTableProps> = ({
  members,
  currentUserId,
  isLoading,
  isError,
  onRetry,
}) => {
  if (isError) {
    return (
      <div className="feedback border border-divider bg-white rounded-control">
        <p role="alert" className="inline-alert">Could not load members.</p>
        <button type="button" className="btn btn-secondary" onClick={onRetry}>
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Retry members
        </button>
      </div>
    );
  }

  if (isLoading && !members.length) {
    return (
      <div className="feedback border border-divider bg-white rounded-control" role="status">
        <Loader2 className="animate-spin text-primary" aria-hidden="true" />
        <p className="text-sm">Loading members…</p>
      </div>
    );
  }

  if (!members.length) {
    return (
      <div className="border border-divider rounded-control bg-white">
        <EmptyState title="No active members." />
      </div>
    );
  }

  return (
    <div className="border border-divider rounded-control bg-white overflow-hidden">
      <div className="table-scroll">
        <table className="data-table team-table" aria-label="Active members">
          <thead>
            <tr>
              <th scope="col" data-col="member">Member</th>
              <th scope="col" data-col="role">Role</th>
              <th scope="col" data-col="joined">Joined</th>
              <th scope="col" data-col="status">Membership</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.id}>
                <td data-col="member" className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-medium text-ink break-words" title={member.name}>{member.name}</span>
                    {member.id === currentUserId && (
                      <span className="text-xs font-medium text-muted">You</span>
                    )}
                  </div>
                  <p className="text-[13px] text-secondary break-all" title={member.email}>{member.email}</p>
                </td>
                <td data-col="role" className="capitalize text-secondary whitespace-nowrap">{member.role}</td>
                <td data-col="joined" className="text-[13px] text-secondary tabular-nums whitespace-nowrap">
                  {formatDate(member.joinedAt)}
                </td>
                <td data-col="status" className="text-success font-medium whitespace-nowrap">Active</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
