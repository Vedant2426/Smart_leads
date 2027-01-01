import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { UseFormRegisterReturn } from 'react-hook-form';
import { AuthFormField } from './AuthFormField';

interface PasswordFieldProps {
  id: string;
  autoComplete: 'current-password' | 'new-password';
  registration: UseFormRegisterReturn;
  error?: string;
  hint?: string;
  placeholder?: string;
}

export const PasswordField: React.FC<PasswordFieldProps> = ({
  id,
  autoComplete,
  registration,
  error,
  hint,
  placeholder,
}) => {
  const [visible, setVisible] = useState(false);

  return (
    <AuthFormField
      id={id}
      label="Password"
      type={visible ? 'text' : 'password'}
      autoComplete={autoComplete}
      placeholder={placeholder}
      registration={registration}
      error={error}
      hint={hint}
      trailing={
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="btn btn-ghost btn-icon absolute right-1 top-1/2 -translate-y-1/2"
        >
          {visible ? (
            <EyeOff className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Eye className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      }
    />
  );
};
