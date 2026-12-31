import type { LeadStatus } from '../../types';

export const StatusBadge = ({ status }: { status: LeadStatus }) => (
  <span className={`font-medium capitalize ${status === 'won' ? 'text-success' : status === 'lost' ? 'text-danger' : 'text-ink'}`}>
    {status}
  </span>
);
