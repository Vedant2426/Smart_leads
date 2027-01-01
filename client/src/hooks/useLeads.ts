import { useAuthStore } from '../store/authStore';
import { useCallback, useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { dashboardKeys } from './useDashboard';
import toast from 'react-hot-toast';
import { leadService } from '../services/leadService';
import { useDebounce } from './useDebounce';
import { extractErrorMessage } from '../utils/errorUtils';
import { CSV_EXPORT_LIMIT } from '../utils/constants';
import type { LeadCreateRequest, LeadQuery, LeadUpdateRequest } from '../types';

/** Centralized query key factory for leads */
export const leadKeys = {
  all: ['leads'] as const,
  list: (workspaceId: string | undefined, userId: string | undefined, query: LeadQuery) => ['leads', workspaceId, userId, query] as const,
};

/** Hook for fetching paginated leads with debounced filtering */
export const useLeads = (initialQuery?: Partial<LeadQuery>) => {
  const [query, setQuery] = useState<LeadQuery>({
    page: 1,
    limit: 10,
    ...initialQuery,
  });

  const debouncedQuery = useDebounce(query, 300);

  const user = useAuthStore((state) => state.user);
  const result = useQuery({
    queryKey: leadKeys.list(user?.workspaceId, user?.id, debouncedQuery),
    queryFn: ({ signal }) => leadService.getAll(debouncedQuery, signal),
    staleTime: 30_000,
    placeholderData: (prev, previous) => previous?.queryKey[1] === user?.workspaceId &&
      previous?.queryKey[2] === user?.id ? prev : undefined,
  });

  const setPage = useCallback(
    (page: number) => setQuery((prev) => ({ ...prev, page })),
    []
  );

  const updateFilters = useCallback(
    (filters: Partial<LeadQuery>) => setQuery((prev) => ({ ...prev, ...filters, page: 1 })),
    []
  );

  const resetFilters = useCallback(
    () => setQuery({ page: 1, limit: 10 }),
    []
  );

  return {
    ...result,
    query,
    setQuery,
    setPage,
    updateFilters,
    resetFilters,
    leads: result.data?.data ?? [],
    pagination: result.data?.pagination,
  };
};

/** Hook for lead CRUD mutations */
export const useLeadMutations = () => {
  const queryClient = useQueryClient();
  const token = useAuthStore(state => state.token);
  // Never queue offline demo mutations for a subsequent authenticated session.
  const networkMode = useAuthStore(state => state.workspace?.isDemo) ? 'always' : 'online';
  const current = () => token === useAuthStore.getState().token;

  const invalidateLeads = () => {
    queryClient.invalidateQueries({ queryKey: leadKeys.all });
    queryClient.invalidateQueries({ queryKey: dashboardKeys.all });
  };

  const createMutation = useMutation({
    networkMode,
    mutationFn: (data: LeadCreateRequest) =>
      current() ? leadService.create(data) : Promise.reject(new Error('Session changed')),
    onSuccess: () => {
      if (!current()) return;
      toast.success('Lead created successfully');
      invalidateLeads();
    },
    onError: (error: unknown) => {
      if (current()) toast.error(extractErrorMessage(error, 'Failed to create lead'));
    },
  });

  const updateMutation = useMutation({
    networkMode,
    mutationFn: ({ id, data }: { id: string; data: LeadUpdateRequest }) =>
      current() ? leadService.update(id, data) : Promise.reject(new Error('Session changed')),
    onSuccess: () => {
      if (!current()) return;
      toast.success('Lead updated successfully');
      invalidateLeads();
    },
    onError: (error: unknown) => {
      if (current()) toast.error(extractErrorMessage(error, 'Failed to update lead'));
    },
  });

  const deleteMutation = useMutation({
    networkMode,
    mutationFn: (id: string) => current() ? leadService.delete(id) : Promise.reject(new Error('Session changed')),
    onSuccess: () => {
      if (!current()) return;
      toast.success('Lead deleted successfully');
      invalidateLeads();
    },
    onError: (error: unknown) => {
      if (current()) toast.error(extractErrorMessage(error, 'Failed to delete lead'));
    },
  });

  return {
    createLead: createMutation.mutate,
    updateLead: updateMutation.mutate,
    deleteLead: deleteMutation.mutate,
    isCreating: createMutation.isPending,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
    createError: createMutation.error,
    updateError: updateMutation.error,
    deleteError: deleteMutation.error,
    resetDeleteError: deleteMutation.reset,
  };
};

/** Hook for CSV export */
export const useLeadExport = () => {
  const [isExporting, setIsExporting] = useState(false);
  const exportingRef = useRef(false);

  const exportCsv = useCallback(async (query: LeadQuery, totalMatching?: number) => {
    if (exportingRef.current) return;
    exportingRef.current = true;
    const token = useAuthStore.getState().token;
    setIsExporting(true);
    try {
      const blob = await leadService.exportCsv(query);
      if (token !== useAuthStore.getState().token) return;
      const url = window.URL.createObjectURL(blob);
      try {
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `leads-${new Date().toISOString().slice(0, 10)}.csv`;
        anchor.click();
      } finally {
        window.URL.revokeObjectURL(url);
      }
      const truncated = totalMatching !== undefined && totalMatching > CSV_EXPORT_LIMIT;
      toast.success(
        truncated
          ? `Exported the first ${CSV_EXPORT_LIMIT.toLocaleString()} of ${totalMatching.toLocaleString()} matching leads`
          : 'CSV exported successfully'
      );
    } catch (error: unknown) {
      if (token === useAuthStore.getState().token) toast.error(extractErrorMessage(error, 'Failed to export CSV'));
    } finally {
      exportingRef.current = false;
      setIsExporting(false);
    }
  }, []);

  return { exportCsv, isExporting };
};
