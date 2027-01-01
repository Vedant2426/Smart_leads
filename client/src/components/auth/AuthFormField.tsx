import type { InputHTMLAttributes, ReactNode } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

interface AuthFormFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'aria-invalid' | 'aria-describedby'> {
  id: string;
  label: string;
  registration: UseFormRegisterReturn;
  error?: string;
  hint?: string;
  trailing?: ReactNode;
}

/** Labelled authentication input with associated validation feedback. */
export const AuthFormField: React.FC<AuthFormFieldProps> = ({
  id,
  label,
  registration,
  error,
  hint,
  trailing,
  className = '',
  ...inputProps
}) => {
  const errorId = `${id}-error`;
  const hintId = hint ? `${id}-hint` : undefined;
  const describedBy = [error ? errorId : null, hintId].filter(Boolean).join(' ') || undefined;

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-secondary mb-1.5">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={!!error}
          aria-describedby={describedBy}
          {...registration}
          {...inputProps}
          className={`input ${trailing ? 'pr-11' : ''} ${className}`.trim()}
        />
        {trailing}
      </div>
      {error && (
        <p id={errorId} className="field-error" role="alert">
          {error}
        </p>
      )}
      {hint && <p id={hintId} className="field-hint">{hint}</p>}
    </div>
  );
};
