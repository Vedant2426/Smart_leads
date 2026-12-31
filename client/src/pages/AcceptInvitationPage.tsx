import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import axios from 'axios';
import { teamService } from '../services/teamService';
import { useAuthStore } from '../store/authStore';
import type { AuthResponse, InvitationDetails } from '../types';
import './team.css';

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

  if (completed) return <>
    <h2>Registration complete</h2>
    <p>Your membership in {completed.workspace.name} is active.</p>
    {user ? <Link to="/dashboard">Keep current session</Link> : <button className="btn btn-primary" onClick={() => {
      const session = useAuthStore.getState();
      if (session.isAuthenticated) return;
      session.setAuth(completed.user, completed.token, completed.workspace);
      navigate('/dashboard', { replace: true });
    }}>Continue to workspace</button>}
  </>;
  if (!valid || error?.terminal) return <><p role="alert" className="inline-alert">{error?.text ?? 'Invalid invitation link.'}</p><p>Already registered? <Link to="/login">Sign in</Link>. Otherwise, ask your administrator for a new invitation.</p></>;
  if (!details) return error ? <><p role="alert" className="inline-alert">{error.text}</p><button className="btn btn-secondary" onClick={() => { setError(undefined); setAttempt(value => value + 1); }}>Retry validation</button></> : <p role="status">Checking invitation…</p>;
  return <><p>Join <strong>{details.workspaceName}</strong> as {details.email}.</p><p>Expires {new Date(details.expiresAt).toLocaleString()}.</p>
    {user ? <section><p>You are signed in as {user.email}. Sign out to accept this invitation.</p><button className="btn btn-secondary" onClick={logout}>Sign out and continue</button> <Link to="/dashboard">Keep current session</Link></section> : <section>
      <p>If registration was interrupted, enter your original password. Your saved name and password will be kept.</p>
      <form onSubmit={event => void handleSubmit(submit)(event)}>
        <label>Full name<input className="input" autoComplete="name" aria-invalid={!!errors.name} aria-describedby={errors.name ? 'acceptinvitation-name-error' : undefined} {...register('name')} /></label>
        {errors.name && <p id="acceptinvitation-name-error" className="field-error" role="alert">{errors.name.message}</p>}
        <label>Password<input className="input" type="password" autoComplete="new-password" aria-invalid={!!errors.password} aria-describedby={errors.password ? 'acceptinvitation-password-error' : undefined} {...register('password')} /></label>
        {errors.password && <p id="acceptinvitation-password-error" className="field-error" role="alert">{errors.password.message}</p>}
        <button className="btn btn-primary" disabled={isSubmitting} aria-busy={isSubmitting}>Accept invitation</button>
      </form>{error && <p role="alert" className="inline-alert">{error.text}</p>}
    </section>}
  </>;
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
  return <main className="team-screen acceptance"><h1>Workspace invitation</h1><Acceptance key={token} token={token} /></main>;
}
