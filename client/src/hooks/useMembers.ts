import { useQuery } from '@tanstack/react-query';
import { teamService } from '../services/teamService';
import { useAuthStore } from '../store/authStore';

export function useMembers() {
  const user = useAuthStore(state => state.user);
  return useQuery({
    queryKey: ['members', user?.workspaceId, user?.id],
    queryFn: ({ signal }) => teamService.members(signal),
    enabled: user?.role === 'admin',
  });
}
