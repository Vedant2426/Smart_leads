import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import axios from 'axios';
import { teamService } from '../services/teamService';
import { useAuthStore } from '../store/authStore';
import { formatDateTime } from '../utils/dateUtils';
import type { AuthResponse, InvitationDetails } from '../types';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter at least 2 characters.').max(100),
  password: z.string().min(8, 'Use at least 8 characters.').max(72, 'Use at most 72 characters.')
    .regex(/[A-Za-z]/, 'Include a letter.').regex(/[0-9]/, 'Include a number.'),
});

function failure(error: unknown) {
  const response = axios.isAxiosError(error) ? error.response : undefined;
  switch (response?.status) {
    case 410: {
      const messages = ['Invitation has expired', 'Invitation has been revoked', 'Invitation has already been accepted'];
      return { terminal: true, text: messages.find(message => message === response.data?.message) ?? 'Invitation is no longer available.' };
    }
    case 404: return { terminal: true, text: 'Invalid invitation link.' };
    case 401: return { terminal: false, text: 'Use the original password to resume this registration.' };
    case 409: return { terminal: false, text: 'An account with this email already exists. Sign in or contact your administrator.' };
    case 429: return { terminal: false, text: 'Too many attempts. Wait before trying again.' };
    case 400: return { terminal: false, text: 'The request could not be validated. Check your details or reopen the original link.' };
    default: return { terminal: false, text: 'Could not reach the service or confirm the result. Check your connection and retry.' };
  }
}

function Branding() {
  return (
    <div className="flex items-center gap-2.5" aria-label="Smart Leads">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="9" height="9" rx="1" fill="#4F46E5" />
        <rect x="13" y="2" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.35" />
        <rect x="2" y="13" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.35" />
        <rect x="13" y="13" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.15" />
      </svg>
      <span className="text-[16px] font-semibold tracking-tight text-ink">Smart Leads</span>
    </div>
  );
}

function Acceptance({ token }: { token: string }) {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [details, setDetails] = useState<InvitationDetails>();
  const [error, setError] = useState<ReturnType<typeof failure>>();
  const [attempt, setAttempt] = useState(0);
  const [completed, setCompleted] = useState<AuthResponse>();
  const locked = useRef(false);
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema) });
  const valid = /^[a-f0-9]{64}$/i.test(token);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    teamService.validate(token, controller.signal).then(result => {
      if (!controller.signal.aborted) setDetails(result);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(failure(cause));
    });
    return () => controller.abort();
  }, [token, valid, attempt]);

  const submit = async (credentials: z.infer<typeof schema>) => {
    if (locked.current || useAuthStore.getState().isAuthenticated) return;
    locked.current = true;
    setError(undefined);
    try {
      const account = await teamService.accept(token, credentials);
      reset();
      setCompleted(account);
    } catch (cause) {
      setError(failure(cause));
    } finally {
      locked.current = false;
    }
  };

  if (completed) return (
    <div className="space-y-4">
      <h2 className="text-section font-semibold text-ink tracking-tight">Registration complete</h2>
      <p className="text-sm text-secondary">Your membership in <span className="font-medium text-ink">{completed.workspace.name}</span> is active.</p>
      {user ? (
        <Link to="/dashboard" className="text-sm font-medium text-primary underline inline-block">Keep current session</Link>
      ) : (
        <button className="btn btn-primary w-full" onClick={() => {
          const session = useAuthStore.getState();
          if (session.isAuthenticated) return;
          session.setAuth(completed.user, completed.token, completed.workspace);
          navigate('/dashboard', { replace: true });
        }}>Continue to workspace</button>
      )}
    </div>
  );

  if (!valid || error?.terminal) return (
    <div className="space-y-4">
      <p role="alert" className="inline-alert text-sm">{error?.text ?? 'Invalid invitation link.'}</p>
      <p className="text-sm text-secondary">
        Already registered? <Link to="/login" className="text-primary underline font-medium">Sign in</Link>.
        Otherwise, ask your administrator for a new invitation.
      </p>
    </div>
  );

  if (!details) return error ? (
    <div className="space-y-4">
      <p role="alert" className="inline-alert text-sm">{error.text}</p>
      <button type="button" className="btn btn-secondary" onClick={() => { setError(undefined); setAttempt(value => value + 1); }}>
        Retry validation
      </button>
    </div>
  ) : (
    <p role="status" className="text-sm text-secondary">Checking invitation…</p>
  );

  return (
    <div className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-section font-semibold text-ink tracking-tight">
          Join <span className="break-words">{details.workspaceName}</span>
        </h2>
        <p className="text-sm text-secondary">
          Invited as <span className="font-medium text-ink break-all">{details.email}</span>
        </p>
        <p className="text-xs text-muted tabular-nums">Expires {formatDateTime(details.expiresAt)}</p>
      </div>

      {user ? (
        <section className="space-y-3 pt-4 border-t border-divider">
          <p className="text-sm text-secondary">
            You are signed in as <span className="font-medium text-ink break-all">{user.email}</span>. Sign out to accept this invitation.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="btn btn-primary" onClick={logout}>Sign out and continue</button>
            <Link to="/dashboard" className="text-sm font-medium text-primary underline">Keep current session</Link>
          </div>
        </section>
      ) : (
        <section className="space-y-4 pt-4 border-t border-divider">
          <p className="text-xs text-muted leading-relaxed">
            If registration was interrupted, enter your original password. Your saved name and password will be kept.
          </p>
          <form onSubmit={event => void handleSubmit(submit)(event)} noValidate className="space-y-4">
            <div>
              <label htmlFor="acceptinvitation-name" className="block text-sm font-medium text-secondary mb-1.5">Full name</label>
              <input
                id="acceptinvitation-name"
                className="input"
                autoComplete="name"
                aria-invalid={!!errors.name}
                aria-describedby={errors.name ? 'acceptinvitation-name-error' : undefined}
                {...register('name')}
              />
              {errors.name && <p id="acceptinvitation-name-error" className="field-error" role="alert">{errors.name.message}</p>}
            </div>
            <div>
              <label htmlFor="acceptinvitation-password" className="block text-sm font-medium text-secondary mb-1.5">Password</label>
              <input
                id="acceptinvitation-password"
                className="input"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.password}
                aria-describedby={errors.password ? 'acceptinvitation-password-error' : undefined}
                {...register('password')}
              />
              {errors.password && <p id="acceptinvitation-password-error" className="field-error" role="alert">{errors.password.message}</p>}
            </div>
            <button type="submit" className="btn btn-primary w-full" disabled={isSubmitting} aria-busy={isSubmitting}>
              {isSubmitting ? 'Joining…' : 'Accept invitation'}
            </button>
          </form>
          {error && <p role="alert" className="inline-alert text-sm">{error.text}</p>}
        </section>
      )}
    </div>
  );
}

export default function AcceptInvitationPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const incoming = new URLSearchParams(location.search).get('token');
  const [token, setToken] = useState(incoming ?? '');
  if (incoming !== null && incoming !== token) setToken(incoming);
  useEffect(() => {
    if (!location.search) return;
    navigate('/accept-invitation', { replace: true });
  }, [location.search, navigate]);

  return (
    <main className="min-h-screen bg-canvas px-4 py-10 sm:py-16">
      <div className="mx-auto w-full max-w-[28rem]">
        <header className="mb-8"><Branding /></header>
        <div className="border border-divider rounded-control bg-white px-6 py-6 sm:px-8 sm:py-8">
          <h1 className="text-[30px] sm:text-[32px] leading-tight font-semibold text-ink tracking-tight mb-6">Workspace invitation</h1>
          <Acceptance key={token} token={token} />
        </div>
      </div>
    </main>
  );
}
