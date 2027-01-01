import { Plus } from 'lucide-react';

interface TeamHeaderProps {
  activeCount: number | undefined;
  isLoading: boolean;
  onInvite?: () => void;
}

export const TeamHeader: React.FC<TeamHeaderProps> = ({ activeCount, isLoading, onInvite }) => (
  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
    <div className="min-w-0">
      <h1 className="text-[30px] sm:text-[32px] leading-tight font-semibold text-ink tracking-tight">Team</h1>
      <p className="mt-1 min-h-[20px] text-sm text-secondary tabular-nums">
        {isLoading && activeCount === undefined
          ? 'Loading members…'
          : activeCount !== undefined
            ? `${activeCount} active member${activeCount === 1 ? '' : 's'}`
            : ''}
      </p>
    </div>

    {onInvite && <div className="flex items-center gap-2 sm:gap-3 shrink-0">
      <button type="button" onClick={onInvite} className="btn btn-primary">
        <Plus className="w-4 h-4" aria-hidden="true" />
        Invite member
      </button>
    </div>}
  </div>
);
