import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useNavigate, Navigate } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { authService } from '../services/authService';
import { useAuthStore } from '../store/authStore';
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
  const { isAuthenticated, setAuth } = useAuthStore();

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

  return (
    <AuthLayout
      heading="Welcome back"
      description="Sign in to your workspace to continue managing leads."
      supporting={
        <p>
          Invited to a workspace? Use the invitation link sent to you instead of creating a new workspace.
        </p>
      }
    >
      <form
        onSubmit={handleSubmit((data) => loginMutation.mutate(data))}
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
          disabled={loginMutation.isPending}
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
