import { QueryFilter, SortOrder as MongoSortOrder, Types } from 'mongoose';
import { Lead, User, Workspace } from '../models';
import { env } from '../config/env';
import { insertInDemoSlot } from './demoSlots';
import {
  IAuthenticatedUser,
  ILeadDocument,
  ILeadQuery,
  ILeadCreateRequest,
  ILeadUpdateRequest,
  PaginationMeta,
} from '../interfaces';
import { MEMBERSHIP_STATUS, PAGINATION, SEARCH, SORT_ORDER, USER_ROLES } from '../constants';
import {
  BadRequestError,
  AppError,
  UnauthorizedError,
  NotFoundError,
  buildLeadResourceFilter,
  withLeadAccessScope,
} from '../utils';

interface LeadListResult {
  leads: ILeadDocument[];
  pagination: PaginationMeta;
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class LeadService {
  static buildFilterQuery(
    actor: IAuthenticatedUser,
    query: ILeadQuery
  ): QueryFilter<ILeadDocument> {
    const filter: QueryFilter<ILeadDocument> = {};

    if (query.status) {
      filter.status = query.status;
    }

    if (query.source) {
      filter.source = query.source;
    }

    if (query.search) {
      const searchTerm = query.search.trim().slice(0, SEARCH.MAX_LENGTH);
      if (searchTerm.length > 0) {
        const searchRegex = new RegExp(escapeRegExp(searchTerm), 'i');
        filter.$or = [{ name: searchRegex }, { email: searchRegex }];
      }
    }

    return withLeadAccessScope(actor, filter);
  }

  static buildSortQuery(sort?: string): Record<string, MongoSortOrder> {
    if (sort === SORT_ORDER.OLDEST) {
      return { createdAt: 1 };
    }
    return { createdAt: -1 }; // default latest
  }

  private static async resolveAssignee(
    actor: IAuthenticatedUser,
    assigneeId: string
  ): Promise<Types.ObjectId> {
    const assignee = await User.findOne({
      _id: assigneeId,
      ...(actor.isDemo ? { isDemo: true, demoOwnerId: actor.workspaceId } : {}),
      workspaceId: new Types.ObjectId(actor.workspaceId),
      membershipStatus: { $ne: MEMBERSHIP_STATUS.PENDING },
    }).select('_id');

    if (!assignee) {
      throw new BadRequestError('Assignee must belong to this workspace');
    }

    return assignee._id;
  }

  static async getAll(
    actor: IAuthenticatedUser,
    query: ILeadQuery
  ): Promise<LeadListResult> {
    const requestedPage = Number.isFinite(query.page)
      ? Math.floor(query.page as number)
      : PAGINATION.DEFAULT_PAGE;
    const requestedLimit = Number.isFinite(query.limit)
      ? Math.floor(query.limit as number)
      : PAGINATION.DEFAULT_LIMIT;
    const page = Math.max(requestedPage, 1);
    const limit = Math.min(Math.max(requestedLimit, 1), PAGINATION.MAX_LIMIT);
    const skip = (page - 1) * limit;

    const filter = LeadService.buildFilterQuery(actor, query);
    const sortQuery = LeadService.buildSortQuery(query.sort);

    const [leads, total] = await Promise.all([
      Lead.find(filter).sort(sortQuery).skip(skip).limit(limit),
      Lead.countDocuments(filter),
    ]);

    const pages = Math.ceil(total / limit);

    return {
      leads,
      pagination: { total, page, pages, limit },
    };
  }

  static async getById(actor: IAuthenticatedUser, id: string): Promise<ILeadDocument> {
    const lead = await Lead.findOne(buildLeadResourceFilter(actor, id));
    if (!lead) {
      throw new NotFoundError('Lead');
    }
    return lead;
  }

  static async create(
    actor: IAuthenticatedUser,
    data: ILeadCreateRequest
  ): Promise<ILeadDocument> {
    const assignedTo =
      actor.role === USER_ROLES.ADMIN && data.assignedTo !== undefined
        ? await LeadService.resolveAssignee(actor, data.assignedTo)
        : new Types.ObjectId(actor.id);

    const fields = {
      workspaceId: new Types.ObjectId(actor.workspaceId),
      createdBy: new Types.ObjectId(actor.id),
      assignedTo,
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      ...(data.status !== undefined ? { status: data.status } : {}),
      source: data.source,
    };
    if (!actor.isDemo) return Lead.create(fields);

    const workspaceId = fields.workspaceId;
    const owned = { workspaceId, isDemo: true, demoOwnerId: workspaceId };
    await Lead.init();
    const lead = await insertInDemoSlot(
      env.DEMO_MAX_LEADS_PER_WORKSPACE,
      () => Lead.distinct('demoSlot', { workspaceId, isDemo: true }).exec(),
      demoSlot => Lead.create({ ...fields, ...owned, demoSlot }),
      new AppError('Demo lead limit reached. Delete a lead to create another.', 429)
    );
    // End/expiry may have raced the insert after request authentication.
    if (!await Workspace.exists({
      _id: workspaceId, isDemo: true, demoUserId: actor.id,
      demoState: 'active', demoExpiresAt: { $gt: new Date() },
    })) {
      await Lead.deleteOne({ _id: lead._id, ...owned });
      throw new UnauthorizedError('Demo session unavailable');
    }
    return lead;
  }

  static async update(
    actor: IAuthenticatedUser,
    id: string,
    data: ILeadUpdateRequest
  ): Promise<ILeadDocument> {
    const allowedUpdates: Record<string, unknown> = {};
    if (data.name !== undefined) {
      allowedUpdates['name'] = data.name.trim();
    }
    if (data.email !== undefined) {
      allowedUpdates['email'] = data.email.trim().toLowerCase();
    }
    if (data.status !== undefined) {
      allowedUpdates['status'] = data.status;
    }
    if (data.source !== undefined) {
      allowedUpdates['source'] = data.source;
    }
    if (actor.role === USER_ROLES.ADMIN && data.assignedTo !== undefined) {
      allowedUpdates['assignedTo'] = await LeadService.resolveAssignee(
        actor,
        data.assignedTo
      );
    }

    if (Object.keys(allowedUpdates).length === 0) {
      throw new BadRequestError('No valid fields to update');
    }

    const lead = await Lead.findOneAndUpdate(
      buildLeadResourceFilter(actor, id),
      { $set: allowedUpdates },
      {
        returnDocument: 'after',
        runValidators: true,
      }
    );
    if (!lead) {
      throw new NotFoundError('Lead');
    }
    return lead;
  }

  static async delete(actor: IAuthenticatedUser, id: string): Promise<void> {
    const lead = await Lead.findOneAndDelete(buildLeadResourceFilter(actor, id));
    if (!lead) {
      throw new NotFoundError('Lead');
    }
  }

  static async getFilteredForExport(
    actor: IAuthenticatedUser,
    query: ILeadQuery
  ): Promise<ILeadDocument[]> {
    const filter = LeadService.buildFilterQuery(actor, query);
    const sortQuery = LeadService.buildSortQuery(query.sort);
    return Lead.find(filter).sort(sortQuery).limit(PAGINATION.MAX_EXPORT_ROWS);
  }
}
