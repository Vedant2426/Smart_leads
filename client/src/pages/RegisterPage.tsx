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
import type { RegisterCredentials } from '../types';

const registerSchema = z.object({
  workspaceName: z
    .string()
    .trim()
    .min(2, 'Workspace name must be at least 2 characters')
    .max(100, 'Workspace name must be at most 100 characters'),
  name: z
    .string()
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name must be at most 100 characters'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, 'Email address is too long')
    .email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(72, 'Password must be at most 72 characters')
    .regex(/[A-Za-z]/, 'Password must include at least one letter')
    .regex(/[0-9]/, 'Password must include at least one number'),
});

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, setAuth } = useAuthStore();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterCredentials>({
    resolver: zodResolver(registerSchema),
  });

  const registerMutation = useMutation({
    mutationFn: authService.register,
    onSuccess: (data) => {
      if (useAuthStore.getState().isAuthenticated) return;
      setAuth(data.user, data.token, data.workspace);
      toast.success('Workspace created!');
      navigate('/dashboard');
    },
    onError: (error: unknown) => {
      toast.error(extractErrorMessage(error, 'Registration failed'), {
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
      heading="Create an account"
      description="Creating a workspace makes you its administrator."
      supporting={<p>Already invited? Use your invitation link to join your team.</p>}
    >
      <form
        onSubmit={handleSubmit((data) => registerMutation.mutate(data))}
        noValidate
        className="space-y-4"
      >
        <AuthFormField
          id="reg-workspace"
          label="Workspace name"
          autoComplete="organization"
          placeholder="Acme Inc."
          registration={register('workspaceName')}
          error={errors.workspaceName?.message}
        />
        <AuthFormField
          id="reg-name"
          label="Full name"
          autoComplete="name"
          placeholder="Jane Smith"
          registration={register('name')}
          error={errors.name?.message}
        />
        <AuthFormField
          id="reg-email"
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          registration={register('email')}
          error={errors.email?.message}
        />
        <PasswordField
          id="reg-password"
          autoComplete="new-password"
          placeholder="Create a password"
          registration={register('password')}
          error={errors.password?.message}
          hint="8–72 characters, at least one letter and one number."
        />
        <button
          type="submit"
          disabled={registerMutation.isPending}
          aria-busy={registerMutation.isPending}
          className="btn btn-primary w-full mt-2"
        >
          {registerMutation.isPending ? 'Creating workspace…' : 'Create workspace'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default RegisterPage;
