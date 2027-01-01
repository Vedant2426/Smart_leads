import { create } from 'zustand';
import { persist, type PersistStorage } from 'zustand/middleware';
import type { User, WorkspaceSummary } from '../types';

interface Session {
  user: User | null;
  workspace: WorkspaceSummary | null;
  token: string | null;
  isAuthenticated: boolean;
  clockOffset?: number;
  demoNotice?: string;
}

interface AuthState extends Session {
  restoringDemo: boolean;
  finishDemo: (token: string, notice?: string) => void;
  setAuth: (user: User, token: string, workspace?: WorkspaceSummary | null, clockOffset?: number) => void;
  logout: () => void;
}

const demoKey = 'demo-session';
const accountKey = 'auth-storage';
const empty = { user: null, workspace: null, token: null, isAuthenticated: false };

function readStored(storage: Storage, key: string) {
  const raw = storage.getItem(key);
  try {
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function hasStoredAccount() {
  return readStored(localStorage, accountKey)?.state?.isAuthenticated === true;
}

// Never serialize a demo into the shared account key, including on logout.
const storage: PersistStorage<Session> = {
  getItem(name) {
    const demo = readStored(sessionStorage, demoKey);
    if (demo?.state?.workspace?.isDemo === true && demo.state.token) return demo;
    sessionStorage.removeItem(demoKey);
    return readStored(localStorage, name);
  },
  setItem(name, value) {
    if (value.state.workspace?.isDemo) {
      sessionStorage.setItem(demoKey, JSON.stringify(value));
    } else if (value.state.demoNotice || (sessionStorage.getItem(demoKey) && !value.state.isAuthenticated)) {
      sessionStorage.removeItem(demoKey);
    } else {
      sessionStorage.removeItem(demoKey);
      localStorage.setItem(name, JSON.stringify(value));
    }
  },
  removeItem(name) {
    if (sessionStorage.getItem(demoKey)) sessionStorage.removeItem(demoKey);
    else localStorage.removeItem(name);
  },
};

export function demoRemaining({ workspace, clockOffset = 0 }: Pick<Session, 'workspace' | 'clockOffset'>, now = Date.now()) {
  const deadline = Date.parse(workspace?.demoExpiresAt ?? '');
  return Number.isFinite(deadline) ? Math.max(0, deadline - now - clockOffset) : 0;
}

export const useAuthStore = create<AuthState>()(
  persist<AuthState, [], [], Session>(
    (set, get) => ({
      ...empty,
      restoringDemo: false,
      setAuth: (user, token, workspace = null, clockOffset = 0) => {
        set({ user, workspace, token, isAuthenticated: true, clockOffset, restoringDemo: false, demoNotice: undefined });
      },
      finishDemo: (token, notice = 'Your demo session has ended.') => {
        if (!get().workspace?.isDemo || get().token !== token) return;
        set({ ...empty, restoringDemo: false, clockOffset: 0, demoNotice: notice });
      },
      logout: () => {
        set({ ...empty, restoringDemo: false, clockOffset: 0, demoNotice: undefined });
      },
    }),
    {
      name: accountKey,
      storage,
      partialize: ({ user, workspace, token, isAuthenticated, clockOffset, demoNotice }) =>
        ({ user, workspace, token, isAuthenticated, clockOffset, demoNotice }),
      merge: (saved, current) => {
        const session = (saved ?? empty) as Session;
        return { ...current, ...session, demoNotice: undefined, restoringDemo: session.workspace?.isDemo === true };
      },
    }
  )
);

// A session change in another tab owns this tab's cached workspace data, too.
window.addEventListener('storage', event => {
  if (event.storageArea !== localStorage || (event.key !== null && event.key !== accountKey)) return;
  if (!useAuthStore.getState().workspace?.isDemo) void useAuthStore.persist.rehydrate();
});
