import { useEffect, useId, type RefObject } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import type { Lead, LeadCreateRequest, LeadUpdateRequest, Member } from '../../types';

const leadFormSchema = z.object({
  assignedTo: z.string().optional(),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  status: z.enum(['new', 'contacted', 'qualified', 'won', 'lost']),
  source: z.enum(['website', 'referral', 'social', 'email', 'phone', 'other']),
});

type LeadFormValues = z.infer<typeof leadFormSchema>;

const STATUS_OPTIONS = [
  { value: 'new', label: 'New' },
  { value: 'contacted', label: 'Contacted' },
  { value: 'qualified', label: 'Qualified' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
];

const SOURCE_OPTIONS = [
  { value: 'website', label: 'Website' },
  { value: 'referral', label: 'Referral' },
  { value: 'social', label: 'Social' },
  { value: 'email', label: 'Email' },
  { value: 'phone', label: 'Phone' },
  { value: 'other', label: 'Other' },
];

export function formatLeadDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

interface LeadFormProps {
  mode: 'create' | 'edit';
  lead?: Lead | null;
  formId: string;
  canAssign: boolean;
  members?: Member[];
  membersLoading?: boolean;
  membersError?: boolean;
  onRetryMembers?: () => void;
  assigneeName?: string;
  onSubmit: (data: LeadCreateRequest | LeadUpdateRequest) => void;
  onDirtyChange?: (dirty: boolean) => void;
  initialFocusRef?: RefObject<HTMLInputElement | null>;
  emailPlaceholder?: string;
}

/** Shared RHF + Zod form for both the right-side lead panel and dashboard Add lead dialog. */
export const LeadForm: React.FC<LeadFormProps> = ({
  mode,
  lead,
  formId,
  canAssign,
  members,
  membersLoading,
  membersError,
  onRetryMembers,
  assigneeName,
  onSubmit,
  onDirtyChange,
  initialFocusRef,
  emailPlaceholder = 'jane@example.test',
}) => {
  const id = useId();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<LeadFormValues>({
    resolver: zodResolver(leadFormSchema),
    defaultValues:
      mode === 'edit' && lead
        ? {
            name: lead.name,
            email: lead.email,
            status: lead.status,
            source: lead.source,
            assignedTo: '',
          }
        : { status: 'new', source: 'website', assignedTo: '' },
  });

  useEffect(() => {
    if (mode === 'edit' && lead) {
      reset({
        name: lead.name,
        email: lead.email,
        status: lead.status,
        source: lead.source,
        assignedTo: '',
      });
    } else {
      reset({ status: 'new', source: 'website', assignedTo: '' });
    }
  }, [mode, lead, reset]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  const nameField = register('name');

  const submit = (values: LeadFormValues) => {
    const payload: LeadCreateRequest | LeadUpdateRequest = {
      name: values.name.trim(),
      email: values.email.trim(),
      status: values.status,
      source: values.source,
    };
    if (canAssign && values.assignedTo) {
      payload.assignedTo = values.assignedTo;
    }
    onSubmit(payload);
  };

  return (
    <form id={formId} onSubmit={handleSubmit(submit)} noValidate className="px-5 py-4 space-y-4">
      {mode === 'edit' && lead && (
        <dl className="grid grid-cols-2 gap-3 pb-4 border-b border-divider">
          <div className="min-w-0">
            <dt className="text-xs text-muted">Created</dt>
            <dd className="mt-0.5 text-sm text-ink tabular-nums">{formatLeadDate(lead.createdAt)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-muted">Assigned to</dt>
            <dd className="mt-0.5 text-sm text-ink truncate" title={assigneeName}>{assigneeName ?? lead.assignedTo}</dd>
          </div>
        </dl>
      )}

      <div>
        <label htmlFor={`${id}-name`} className="block text-sm font-medium text-secondary mb-1.5">Full Name</label>
        <input
          id={`${id}-name`}
          autoFocus={!initialFocusRef}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? `${id}-name-error` : undefined}
          {...nameField}
          ref={(element) => {
            nameField.ref(element);
            if (initialFocusRef) initialFocusRef.current = element;
          }}
          className="input"
          placeholder="Jane Smith"
          maxLength={100}
        />
        {errors.name && (
          <p id={`${id}-name-error`} className="field-error" role="alert">{errors.name.message}</p>
        )}
      </div>

      <div>
        <label htmlFor={`${id}-email`} className="block text-sm font-medium text-secondary mb-1.5">Email</label>
        <input
          id={`${id}-email`}
          type="email"
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? `${id}-email-error` : undefined}
          {...register('email')}
          className="input"
          placeholder={emailPlaceholder}
        />
        {errors.email && (
          <p id={`${id}-email-error`} className="field-error" role="alert">{errors.email.message}</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor={`${id}-status`} className="block text-sm font-medium text-secondary mb-1.5">Status</label>
          <select id={`${id}-status`} {...register('status')} className="input cursor-pointer">
            {STATUS_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-source`} className="block text-sm font-medium text-secondary mb-1.5">Source</label>
          <select
            id={`${id}-source`}
            aria-invalid={!!errors.source}
            aria-describedby={errors.source ? `${id}-source-error` : undefined}
            {...register('source')}
            className="input cursor-pointer"
          >
            {SOURCE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          {errors.source && (
            <p id={`${id}-source-error`} className="field-error" role="alert">{errors.source.message}</p>
          )}
        </div>
      </div>

      {canAssign && (
        <div>
          <label htmlFor={`${id}-assignedTo`} className="block text-sm font-medium text-secondary mb-1.5">Assigned to</label>
          <select
            id={`${id}-assignedTo`}
            className="input cursor-pointer"
            disabled={membersLoading || membersError}
            {...register('assignedTo', { setValueAs: (value) => value || undefined })}
          >
            <option value="">
              {membersLoading
                ? 'Loading members…'
                : membersError
                  ? 'Members unavailable'
                  : mode === 'create'
                    ? 'Myself (default)'
                    : 'Keep current assignment'}
            </option>
            {(members ?? []).map((member) => (
              <option key={member.id} value={member.id}>{member.name} ({member.email})</option>
            ))}
          </select>
          {membersLoading && <p className="field-hint">Loading workspace members…</p>}
          {membersError && (
            <p className="field-error" role="alert">
              Member list unavailable.{' '}
              <button type="button" className="underline font-medium" onClick={onRetryMembers}>Retry</button>
            </p>
          )}
        </div>
      )}
    </form>
  );
};
