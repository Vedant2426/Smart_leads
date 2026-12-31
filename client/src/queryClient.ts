import { QueryClient } from '@tanstack/react-query';
import { useAuthStore } from './store/authStore';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
    mutations: {
      retry: 0,
    },
  },
});

useAuthStore.subscribe((next, previous) => {
  if (next.token !== previous.token || next.user?.id !== previous.user?.id ||
      next.user?.workspaceId !== previous.user?.workspaceId || next.user?.role !== previous.user?.role) {
    queryClient.clear();
  }
});
