import { useEffect, useState, type ReactNode } from 'react';
import axios from 'axios';
import { demoService } from '../../services/demoService';
import { demoRemaining, useAuthStore } from '../../store/authStore';
import { LoadingState } from '../shared/LoadingState';
import { EndDemo } from './EndDemo';

export function DemoRestore({ children }: { children: ReactNode }) {
  const token = useAuthStore(s => s.restoringDemo ? s.token : null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!token || offline) return;
    const controller = new AbortController();
    demoService.restore(token, controller.signal).then(result => {
      const state = useAuthStore.getState();
      if (controller.signal.aborted || state.token !== token) return;
      if (state.workspace?.id !== result.workspace.id || state.user?.id !== result.user.id ||
          !demoRemaining(result)) {
        state.finishDemo(token);
        return;
      }
      state.setAuth(result.user, token, result.workspace, result.clockOffset);
    }).catch(error => {
      if (controller.signal.aborted || useAuthStore.getState().token !== token) return;
      if (axios.isAxiosError(error) && (!error.response || error.response.status >= 500)) setOffline(true);
      else useAuthStore.getState().finishDemo(token);
    });
    return () => controller.abort();
  }, [token, offline]);

  useEffect(() => {
    if (!token || !offline) return;
    const retry = () => setOffline(false);
    const timeout = window.setTimeout(() => useAuthStore.getState().finishDemo(token), demoRemaining(useAuthStore.getState()));
    window.addEventListener('online', retry);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('online', retry);
    };
  }, [offline, token]);

  if (!token) return children;
  if (!offline) return <LoadingState message="Checking demo session…" />;
  return <main className="mx-auto max-w-md p-6 space-y-4">
    <p role="alert">Unable to connect. Please try again.</p>
    <button className="btn btn-secondary" onClick={() => setOffline(false)}>Retry</button>
    <EndDemo />
  </main>;
}
