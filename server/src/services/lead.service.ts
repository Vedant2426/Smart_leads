import { QueryFilter, SortOrder as MongoSortOrder } from 'mongoose';
import { Lead } from '../models';
import { ILeadDocument, ILeadQuery, ILeadCreateRequest, ILeadUpdateRequest, PaginationMeta } from '../interfaces';
import { PAGINATION, SEARCH, SORT_ORDER } from '../constants';
import { BadRequestError, NotFoundError } from '../utils';

interface LeadListResult {
  leads: ILeadDocument[];
  pagination: PaginationMeta;
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class LeadService {
  static buildFilterQuery(query: ILeadQuery): QueryFilter<ILeadDocument> {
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

    return filter;
  }

  static buildSortQuery(sort?: string): Record<string, MongoSortOrder> {
    if (sort === SORT_ORDER.OLDEST) {
      return { createdAt: 1 };
    }
    return { createdAt: -1 }; // default latest
  }

  static async getAll(query: ILeadQuery): Promise<LeadListResult> {
    const requestedPage = Number.isFinite(query.page)
      ? Math.floor(query.page as number)
      : PAGINATION.DEFAULT_PAGE;
    const requestedLimit = Number.isFinite(query.limit)
      ? Math.floor(query.limit as number)
      : PAGINATION.DEFAULT_LIMIT;
    const page = Math.max(requestedPage, 1);
    const limit = Math.min(Math.max(requestedLimit, 1), PAGINATION.MAX_LIMIT);
    const skip = (page - 1) * limit;

    const filter = LeadService.buildFilterQuery(query);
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

  static async getById(id: string): Promise<ILeadDocument> {
    const lead = await Lead.findById(id);
    if (!lead) {
      throw new NotFoundError('Lead');
    }
    return lead;
  }

  static async create(data: ILeadCreateRequest): Promise<ILeadDocument> {
    return Lead.create({
      name: data.name.trim(),
      email: data.email.trim().toLowerCase(),
      ...(data.status !== undefined ? { status: data.status } : {}),
      source: data.source,
    });
  }

  static async update(id: string, data: ILeadUpdateRequest): Promise<ILeadDocument> {
    const allowedUpdates: ILeadUpdateRequest = {};
    if (data.name !== undefined) {
      allowedUpdates.name = data.name.trim();
    }
    if (data.email !== undefined) {
      allowedUpdates.email = data.email.trim().toLowerCase();
    }
    if (data.status !== undefined) {
      allowedUpdates.status = data.status;
    }
    if (data.source !== undefined) {
      allowedUpdates.source = data.source;
    }

    if (Object.keys(allowedUpdates).length === 0) {
      throw new BadRequestError('No valid fields to update');
    }

    const lead = await Lead.findByIdAndUpdate(
      id,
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

  static async delete(id: string): Promise<void> {
    const lead = await Lead.findByIdAndDelete(id);
    if (!lead) {
      throw new NotFoundError('Lead');
    }
  }

  static async getFilteredForExport(query: ILeadQuery): Promise<ILeadDocument[]> {
    const filter = LeadService.buildFilterQuery(query);
    const sortQuery = LeadService.buildSortQuery(query.sort);
    return Lead.find(filter).sort(sortQuery).limit(PAGINATION.MAX_EXPORT_ROWS);
  }
}
