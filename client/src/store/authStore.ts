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

// A session change in another tab owns this tab's cached workspace data, too.
window.addEventListener('storage', event => {
  if (event.storageArea !== localStorage || (event.key !== null && event.key !== 'auth-storage')) return;
  if (localStorage.getItem('auth-storage')) {
    void useAuthStore.persist.rehydrate();
  } else if (useAuthStore.getState().isAuthenticated) {
    useAuthStore.getState().logout();
  }
});
