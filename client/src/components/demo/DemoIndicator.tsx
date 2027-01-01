import { useEffect, useState } from 'react';
import { demoRemaining, useAuthStore } from '../../store/authStore';
import { EndDemo } from './EndDemo';

export function DemoIndicator() {
  const { user, token, workspace, clockOffset, finishDemo } = useAuthStore();
  const [seconds, setSeconds] = useState(() => Math.ceil(demoRemaining(useAuthStore.getState()) / 1000));
  useEffect(() => {
    if (!token || !workspace?.isDemo) return;
    const tick = () => {
      const state = useAuthStore.getState();
      if (token !== state.token) return;
      const remaining = Math.ceil(demoRemaining(state) / 1000);
      if (!remaining) finishDemo(token);
      else setSeconds(remaining);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    window.addEventListener('focus', tick);
    window.addEventListener('pageshow', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      window.removeEventListener('pageshow', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [token, workspace, clockOffset, finishDemo]);

  if (!workspace?.isDemo) return null;
  const time = [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
  const warning = seconds <= 60 ? 'One minute or less remaining.' : seconds <= 300 ? 'Five minutes or less remaining.' : '';
  return (
    <section aria-label="Demo workspace" className="grid grid-cols-[1fr_auto] sm:flex items-center gap-x-4 border-b border-divider bg-subtle px-4 sm:px-6 lg:px-8 py-2 sm:py-1 text-support text-secondary">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
        <strong className="font-semibold text-primary">Demo workspace · {user?.role === 'admin' ? 'Admin' : 'Sales'}</strong>
        <span role="timer" className={`tabular-nums font-medium ${warning ? 'text-warning' : 'text-ink'}`}>{time} remaining</span>
        <span role="status" className="sr-only">{warning}</span>
      </div>
      <span className="col-span-2 text-xs">Changes are temporary. Use fictional data only.</span>
      <div className="row-start-1 col-start-2 ml-auto"><EndDemo /></div>
    </section>
  );
}
