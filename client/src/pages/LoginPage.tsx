import { useForm } from 'react-hook-form';
import { useState } from 'react';
import { DemoActions } from '../components/demo/DemoActions';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, Navigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authService } from '../services/authService';
import { hasStoredAccount, useAuthStore } from '../store/authStore';
import { extractErrorMessage } from '../utils/errorUtils';
import { AuthLayout } from '../components/auth/AuthLayout';
import { AuthFormField } from '../components/auth/AuthFormField';
import { PasswordField } from '../components/auth/PasswordField';
import type { LoginCredentials } from '../types';

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, setAuth, demoNotice } = useAuthStore();
  const [startingDemo, setStartingDemo] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginCredentials>({
    resolver: zodResolver(loginSchema),
  });

  const loginMutation = useMutation({
    mutationFn: authService.login,
    onSuccess: (data) => {
      if (useAuthStore.getState().isAuthenticated) return;
      setAuth(data.user, data.token, data.workspace);
      navigate('/dashboard');
    },
    onError: (error: unknown) => {
      toast.error(extractErrorMessage(error, 'Invalid credentials'), {
        ariaProps: { role: 'alert', 'aria-live': 'assertive' },
      });
    },
  });

  // Redirect if already authenticated
  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }
  if (demoNotice && hasStoredAccount()) {
    return <main className="mx-auto max-w-md px-5 py-12 space-y-5">
      <h1 className="text-section font-semibold">{demoNotice}</h1>
      <p className="text-sm text-secondary">You’re still signed in to your account in another tab.</p>
      <button className="btn btn-primary" onClick={() => void useAuthStore.persist.rehydrate()}>Continue to workspace</button>
    </main>;
  }

  return (
    <AuthLayout
      heading="Welcome back"
      description="Sign in to your workspace to continue managing leads."
      supporting={
        <>
          <DemoActions disabled={loginMutation.isPending} onBusy={setStartingDemo} />
          <p className="pt-2 text-support">Already invited? Use your invitation link to join your team.</p>
        </>
      }
    >
      {demoNotice && <p role="status" className="mb-4 text-sm font-medium text-primary">{demoNotice}</p>}
      <form
        onSubmit={handleSubmit((data) => { if (!startingDemo && !loginMutation.isPending) loginMutation.mutate(data); })}
        noValidate
        className="space-y-4"
      >
        <AuthFormField
          id="login-email"
          label="Email address"
          type="email"
          autoComplete="username"
          placeholder="you@company.com"
          registration={register('email')}
          error={errors.email?.message}
        />
        <PasswordField
          id="login-password"
          autoComplete="current-password"
          placeholder="Enter your password"
          registration={register('password')}
          error={errors.password?.message}
        />
        <button
          type="submit"
          disabled={loginMutation.isPending || startingDemo}
          aria-busy={loginMutation.isPending}
          className="btn btn-primary w-full mt-2"
        >
          {loginMutation.isPending ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default LoginPage;
