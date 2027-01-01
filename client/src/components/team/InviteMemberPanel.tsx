import { useEffect, useLayoutEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Copy, X } from 'lucide-react';
import type { Invitation } from '../../types';
import { formatDateTime } from '../../utils/dateUtils';

const emailSchema = z.object({
  email: z.string().trim().min(1, 'Enter a recipient email.').max(254, 'Email address is too long').email('Invalid email address'),
});

type EmailFormValues = z.infer<typeof emailSchema>;

export interface CreatedInvitation {
  invitation: Invitation;
  invitationLink: string;
}

interface InviteMemberPanelProps {
  isSplit: boolean;
  created: CreatedInvitation | null;
  initialEmail: string;
  isBusy: boolean;
  error: string | null;
  copyFeedback: string | null;
  onSubmit: (email: string) => void;
  onCopy: () => void;
  onDismissLink: () => void;
  onClose: () => void;
}

/** Right-side invite panel following the Leads 5C panel conventions. */
export const InviteMemberPanel: React.FC<InviteMemberPanelProps> = ({
  isSplit,
  created,
  initialEmail,
  isBusy,
  error,
  copyFeedback,
  onSubmit,
  onCopy,
  onDismissLink,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const linkRef = useRef<HTMLInputElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<EmailFormValues>({
    resolver: zodResolver(emailSchema),
    defaultValues: { email: initialEmail },
  });

  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    return () => {
      if (previouslyFocused.current?.isConnected) previouslyFocused.current.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (isSplit) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [isSplit]);

  useEffect(() => {
    const target = created ? linkRef.current : emailRef.current;
    target?.focus();
    target?.select();
  }, [created, isSplit]);

  useEffect(() => {
    if (!isSplit) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isSplit, onClose]);

  const emailField = register('email');

  const content = (
    <div className="flex flex-col h-full min-h-0 bg-white">
      <div className={`flex items-start justify-between gap-3 px-5 py-4 border-b border-divider shrink-0 ${isSplit ? 'xl:min-h-[73px]' : ''}`}>
        <div className="min-w-0">
          <h2 id="invite-member-title" className="text-[20px] sm:text-[22px] font-semibold text-ink tracking-tight">
            Invite member
          </h2>
          <p className="mt-0.5 text-sm text-secondary">
            {created ? 'One-time invitation link' : 'Generate a one-time invitation link'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          disabled={isBusy}
          className="btn btn-ghost btn-icon -mr-2 shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-4">
        {error && (
          <p role="alert" className="mb-4 px-3 py-2 text-sm border border-divider bg-subtle text-danger">
            {error}
          </p>
        )}

        {created ? (
          <div className="space-y-4">
            <div>
              <label htmlFor="invite-link" className="block text-sm font-medium text-secondary mb-1.5">
                Invitation link for {created.invitation.email}
              </label>
              <input
                id="invite-link"
                ref={linkRef}
                className="input font-mono text-xs"
                readOnly
                value={created.invitationLink}
                onFocus={(event) => event.target.select()}
              />
            </div>

            <p className="text-sm text-ink font-medium">Copy this link now. It cannot be retrieved later.</p>
            <p className="text-sm text-secondary">
              Expires <span className="tabular-nums">{formatDateTime(created.invitation.expiresAt)}</span>.
            </p>
            <p className="text-xs text-muted">
              Share this link manually with the invitee. No email is sent automatically.
            </p>

            {copyFeedback && (
              <p role="status" className="text-sm text-secondary">{copyFeedback}</p>
            )}
          </div>
        ) : (
          <form id="invite-member-form" onSubmit={handleSubmit((values) => onSubmit(values.email))} noValidate className="space-y-4">
            <div>
              <label htmlFor="invite-email" className="block text-sm font-medium text-secondary mb-1.5">
                Recipient email
              </label>
              <input
                id="invite-email"
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="teammate@example.test"
                aria-invalid={!!errors.email}
                aria-describedby={errors.email ? 'invite-email-error' : undefined}
                {...emailField}
                ref={(element) => {
                  emailField.ref(element);
                  emailRef.current = element;
                }}
                className="input"
              />
              {errors.email && (
                <p id="invite-email-error" className="field-error" role="alert">{errors.email.message}</p>
              )}
            </div>

            <dl className="grid gap-3 pt-3 border-t border-divider">
              <div>
                <dt className="text-xs text-muted">Assigned role</dt>
                <dd className="mt-0.5 text-sm text-ink">Sales</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Expiration</dt>
                <dd className="mt-0.5 text-sm text-ink">Links expire 48 hours after generation.</dd>
              </div>
            </dl>
          </form>
        )}
      </div>

      <div className="px-5 py-3 border-t border-divider bg-white flex items-center gap-3 shrink-0">
        {created ? (
          <>
            <button
              type="button"
              className="btn btn-primary flex-1"
              onClick={onCopy}
              disabled={isBusy}
            >
              <Copy className="w-4 h-4" aria-hidden="true" />
              Copy link
            </button>
            <button
              type="button"
              className="btn btn-secondary flex-1"
              onClick={onDismissLink}
              disabled={isBusy}
            >
              Dismiss link
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-secondary flex-1"
              onClick={onClose}
              disabled={isBusy}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="invite-member-form"
              className="btn btn-primary flex-1"
              disabled={isBusy}
              aria-busy={isBusy}
            >
              {isBusy ? 'Generating…' : 'Generate invitation link'}
            </button>
          </>
        )}
      </div>
    </div>
  );

  if (isSplit) {
    return (
      <aside
        aria-labelledby="invite-member-title"
        className="hidden xl:flex xl:flex-col xl:w-[390px] xl:shrink-0 xl:sticky xl:top-0 xl:h-screen xl:border-l xl:border-divider xl:bg-white"
      >
        {content}
      </aside>
    );
  }

  return (
    <dialog
      ref={dialogRef}
      className="lead-panel-dialog"
      aria-labelledby="invite-member-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {content}
    </dialog>
  );
};
