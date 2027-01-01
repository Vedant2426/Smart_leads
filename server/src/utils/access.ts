import { QueryFilter, Types } from 'mongoose';
import { USER_ROLES } from '../constants';
import { IAuthenticatedUser, ILeadDocument } from '../interfaces';

/**
 * Centralized database-level workspace and role scoping for lead operations.
 * Workspace identifiers always come from the authenticated database session, never from clients.
 */
export const buildLeadAccessFilter = (
  actor: IAuthenticatedUser
): QueryFilter<ILeadDocument> => {
  const filter: QueryFilter<ILeadDocument> = {
    workspaceId: new Types.ObjectId(actor.workspaceId),
    ...(actor.isDemo ? { isDemo: true, demoOwnerId: new Types.ObjectId(actor.workspaceId) } : {}),
  };

  if (actor.role === USER_ROLES.SALES) {
    filter.assignedTo = new Types.ObjectId(actor.id);
  }

  return filter;
};

export const withLeadAccessScope = (
  actor: IAuthenticatedUser,
  filter: QueryFilter<ILeadDocument> = {}
): QueryFilter<ILeadDocument> => ({
  ...filter,
  ...buildLeadAccessFilter(actor),
});

export const buildLeadResourceFilter = (
  actor: IAuthenticatedUser,
  leadId: string
): QueryFilter<ILeadDocument> => ({
  _id: leadId,
  ...buildLeadAccessFilter(actor),
});
