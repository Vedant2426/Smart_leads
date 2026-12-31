import type { LeadSource } from '../../types';

export const SourceBadge = ({ source }: { source: LeadSource }) => (
  <span className="capitalize text-secondary">{source}</span>
);
