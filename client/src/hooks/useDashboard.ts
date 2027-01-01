import { useQuery } from '@tanstack/react-query';
import { dashboardService } from '../services/dashboardService';
import { useAuthStore } from '../store/authStore';
import type { DashboardRange } from '../types/dashboard.types';

export const dashboardKeys = {
  all: ['dashboard'] as const,
  overview: (workspaceId: string | undefined, userId: string | undefined, range: DashboardRange) =>
    ['dashboard', 'overview', workspaceId, userId, range] as const,
};

export function useDashboardOverview(range: DashboardRange) {
  const user = useAuthStore((state) => state.user);
  return useQuery({
    queryKey: dashboardKeys.overview(user?.workspaceId, user?.id, range),
    queryFn: ({ signal }) => dashboardService.getOverview(range, signal),
    staleTime: 30_000,
    placeholderData: (prev, previous) => {
      const prevKey = previous?.queryKey as unknown[] | undefined;
      // Keep previous data only for same workspace/user (range changes) to avoid cross-account flash.
      return prevKey?.[2] === user?.workspaceId && prevKey?.[3] === user?.id ? prev : undefined;
    },
  });
}
