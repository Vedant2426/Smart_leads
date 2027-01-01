import api from './api';
import { decodeBlobError } from '../utils/errorUtils';
import type {
  ApiResponse,
  Lead,
  LeadCreateRequest,
  LeadUpdateRequest,
  LeadQuery,
  PaginatedResponse,
} from '../types';

export const leadService = {
  async getAll(query?: LeadQuery, signal?: AbortSignal): Promise<PaginatedResponse<Lead>> {
    const params = new URLSearchParams();
    if (query?.status) params.append('status', query.status);
    if (query?.source) params.append('source', query.source);
    if (query?.search) params.append('search', query.search);
    if (query?.sort) params.append('sort', query.sort);
    if (query?.page) params.append('page', query.page.toString());
    if (query?.limit) params.append('limit', query.limit.toString());

    const response = await api.get<PaginatedResponse<Lead>>(`/leads?${params.toString()}`, { signal });
    return response.data;
  },

  async getById(id: string): Promise<Lead> {
    const response = await api.get<ApiResponse<Lead>>(`/leads/${id}`);
    return response.data.data;
  },

  async create(data: LeadCreateRequest): Promise<Lead> {
    const response = await api.post<ApiResponse<Lead>>('/leads', data);
    return response.data.data;
  },

  async update(id: string, data: LeadUpdateRequest): Promise<Lead> {
    const response = await api.put<ApiResponse<Lead>>(`/leads/${id}`, data);
    return response.data.data;
  },

  async delete(id: string): Promise<void> {
    await api.delete(`/leads/${id}`);
  },

  async exportCsv(query?: LeadQuery): Promise<Blob> {
    const params = new URLSearchParams();
    if (query?.status) params.append('status', query.status);
    if (query?.source) params.append('source', query.source);
    if (query?.search) params.append('search', query.search);
    if (query?.sort) params.append('sort', query.sort);

    try {
      const response = await api.get(`/leads/export/csv?${params.toString()}`, {
        responseType: 'blob',
      });
      return response.data;
    } catch (error: unknown) {
      throw new Error(await decodeBlobError(error, 'Failed to export CSV'));
    }
  },
};
