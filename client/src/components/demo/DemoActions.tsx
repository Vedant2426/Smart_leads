import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { demoError, demoService } from '../../services/demoService';
import { demoRemaining, hasStoredAccount, useAuthStore } from '../../store/authStore';
import type { User } from '../../types';
import { EndDemo } from './EndDemo';

const minutes = Number(import.meta.env.VITE_DEMO_DURATION_MINUTES);

export function DemoActions({ disabled, onBusy, hero }: { disabled?: boolean; onBusy?: (busy: boolean) => void; hero?: boolean }) {
  const navigate = useNavigate();
  const { workspace, isAuthenticated, demoNotice } = useAuthStore();
  const [pending, setPending] = useState<User['role']>();
  const [failure, setFailure] = useState<ReturnType<typeof demoError>>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!failure?.retryMs) return;
    const timeout = window.setTimeout(() => setFailure(undefined), failure.retryMs);
    return () => window.clearTimeout(timeout);
  }, [failure]);

  async function start(role: User['role']) {
    if (request.current || disabled || failure?.retryMs || useAuthStore.getState().isAuthenticated) return;
    if (hasStoredAccount()) return void useAuthStore.persist.rehydrate();
    const controller = new AbortController();
    request.current = controller;
    setPending(role);
    onBusy?.(true);
    setFailure(undefined);
    try {
      const result = await demoService.start(role, controller.signal);
      const session = useAuthStore.getState();
      if (controller.signal.aborted || session.isAuthenticated) return;
      if (hasStoredAccount()) return void useAuthStore.persist.rehydrate();
      if (!demoRemaining(result)) {
        setFailure({ message: 'Your demo session has ended.', retryMs: 0 });
        return;
      }
      session.setAuth(result.user, result.token, result.workspace, result.clockOffset);
      navigate('/dashboard', { replace: true });
    } catch (error) {
      if (!controller.signal.aborted) setFailure(demoError(error));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) {
        setPending(undefined);
        onBusy?.(false);
      }
    }
  }

  if (isAuthenticated) return (
    <div className="flex items-center gap-3">
      <Link className="btn btn-primary" to="/dashboard">{workspace?.isDemo ? 'Continue demo' : 'Continue to workspace'}</Link>
      {workspace?.isDemo && <EndDemo />}
    </div>
  );
  return (
    <section aria-label="Try a demo" className="space-y-3 text-sm text-secondary">
      {!hero && <div>
        <p className="font-medium text-ink">{demoNotice ? 'Start another demo' : 'Explore Smart Leads without creating an account.'}</p>
        <p className="mt-1 text-support">Demo data is temporary. Use fictional data only.</p>
      </div>}
      <div className="grid grid-cols-2 gap-2">
        {(['admin', 'sales'] as const).map(role => (
          <button key={role} type="button" aria-busy={pending === role}
            disabled={disabled || !!pending || !!failure?.retryMs} onClick={() => void start(role)}
            className={`btn px-2 ${hero ? 'min-h-11' : ''} ${role === 'admin' ? 'btn-primary' : 'btn-secondary'}`}>
            {pending === role ? 'Starting…' : `Try ${role} demo`}
          </button>
        ))}
      </div>
      {hero && <p className="text-support">No sign-up required. {Number.isInteger(minutes) && minutes > 0
        ? `Each demo lasts ${minutes} minute${minutes === 1 ? '' : 's'}.`
        : 'Demo data is temporary.'}</p>}
      {failure && <p role="alert" className="text-danger">{failure.message}</p>}
    </section>
  );
}
