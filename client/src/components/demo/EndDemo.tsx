import { useRef, useState } from 'react';
import axios from 'axios';
import { useAuthStore } from '../../store/authStore';
import { demoService } from '../../services/demoService';
import { ConfirmationDialog } from '../team/ConfirmationDialog';

export function EndDemo() {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const token = useAuthStore(s => s.token);

  async function end() {
    if (locked.current || !token || token !== useAuthStore.getState().token) return;
    locked.current = true;
    setBusy(true);
    let notice;
    try {
      await demoService.end(token);
    } catch (error) {
      if (!axios.isAxiosError(error) || error.response?.status !== 401) {
        notice = 'You left the demo. We couldn’t confirm removal. The temporary workspace will expire automatically.';
      }
    } finally {
      useAuthStore.getState().finishDemo(token, notice);
      locked.current = false;
      setBusy(false);
      setConfirming(false);
    }
  }

  return <>
    <button type="button" className="btn btn-ghost px-2 text-primary whitespace-nowrap" onClick={() => setConfirming(true)}>End demo</button>
    {confirming && <ConfirmationDialog titleId="end-demo-title" title="End demo?"
      description="Your temporary workspace and its changes will be removed."
      confirmLabel="End demo" isBusy={busy} onCancel={() => { if (!locked.current) setConfirming(false); }}
      onConfirm={() => void end()} />}
  </>;
}
