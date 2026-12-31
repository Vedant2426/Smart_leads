import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { User, WorkspaceSummary } from '../types';

interface AuthState {
  user: User | null;
  workspace: WorkspaceSummary | null;
  token: string | null;
  isAuthenticated: boolean;
  setAuth: (user: User, token: string, workspace?: WorkspaceSummary | null) => void;
  logout: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      workspace: null,
      token: null,
      isAuthenticated: false,
      setAuth: (user, token, workspace = null) => {
        set({ user, workspace, token, isAuthenticated: true });
      },
      logout: () => {
        set({ user: null, workspace: null, token: null, isAuthenticated: false });
      },
    }),
    {
      name: 'auth-storage',
    }
  )
);
