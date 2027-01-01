import api from './api';
import type { ApiResponse } from '../types';
import type { DashboardOverview, DashboardRange } from '../types/dashboard.types';

export const dashboardService = {
  async getOverview(range: DashboardRange, signal?: AbortSignal): Promise<DashboardOverview> {
    const response = await api.get<ApiResponse<DashboardOverview>>('/dashboard/overview', {
      params: { range },
      signal,
    });
    return response.data.data;
  },
};
