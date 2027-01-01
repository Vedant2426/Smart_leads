import { useEffect, useLayoutEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { LeadForm } from './LeadForm';
import { extractErrorMessage } from '../../utils/errorUtils';
import type { Lead, LeadCreateRequest, LeadUpdateRequest, Member } from '../../types';

const FORM_ID = 'lead-panel-form';

interface LeadPanelProps {
  mode: 'create' | 'edit';
  lead: Lead | null;
  isSplit: boolean;
  canAssign: boolean;
  members?: Member[];
  membersLoading?: boolean;
  membersError?: boolean;
  onRetryMembers?: () => void;
  assigneeName?: string;
  isSubmitting: boolean;
  submitError?: unknown;
  onSubmit: (data: LeadCreateRequest | LeadUpdateRequest) => void;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

export const LeadPanel: React.FC<LeadPanelProps> = ({
  mode,
  lead,
  isSplit,
  canAssign,
  members,
  membersLoading,
  membersError,
  onRetryMembers,
  assigneeName,
  isSubmitting,
  submitError,
  onSubmit,
  onClose,
  onDirtyChange,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const initialFocusRef = useRef<HTMLInputElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);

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
    initialFocusRef.current?.focus();
  }, [isSplit]);

  useEffect(() => {
    if (!isSplit) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Let any top-layer confirmation dialog handle its own Escape.
      if (document.querySelector('dialog[open]')) return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isSplit, onClose]);

  const errorMessage = submitError
    ? extractErrorMessage(submitError, mode === 'create' ? 'Failed to create lead' : 'Failed to update lead')
    : null;

  const content = (
    <div className="flex flex-col h-full min-h-0 bg-white">
      <div className={`flex items-start justify-between gap-3 px-5 py-4 border-b border-divider shrink-0 ${isSplit ? 'xl:min-h-[73px]' : ''}`}>
        <div className="min-w-0">
          <h2 id="lead-panel-title" className="text-[20px] sm:text-[22px] font-semibold text-ink tracking-tight">
            {mode === 'create' ? 'Create New Lead' : 'Edit Lead'}
          </h2>
          {mode === 'edit' && lead && (
            <p className="mt-0.5 text-sm text-secondary truncate" title={lead.name}>{lead.name}</p>
          )}
        </div>
        <button
          type="button"
          aria-label="Close panel"
          onClick={onClose}
          disabled={isSubmitting}
          className="btn btn-ghost btn-icon -mr-2 shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
        {errorMessage && (
          <p role="alert" className="mx-5 mt-4 px-3 py-2 text-sm border border-divider bg-subtle text-danger">
            {errorMessage}
          </p>
        )}
        <LeadForm
          mode={mode}
          lead={lead}
          formId={FORM_ID}
          canAssign={canAssign}
          members={members}
          membersLoading={membersLoading}
          membersError={membersError}
          onRetryMembers={onRetryMembers}
          assigneeName={assigneeName}
          onSubmit={onSubmit}
          onDirtyChange={onDirtyChange}
          initialFocusRef={initialFocusRef}
        />
      </div>

      <div className="px-5 py-3 border-t border-divider bg-white flex items-center gap-3 shrink-0">
        <button
          type="button"
          className="btn btn-secondary flex-1"
          onClick={onClose}
          disabled={isSubmitting}
        >
          Cancel
        </button>
        <button
          type="submit"
          form={FORM_ID}
          className="btn btn-primary flex-1"
          disabled={isSubmitting}
          aria-busy={isSubmitting}
        >
          {isSubmitting
            ? mode === 'create' ? 'Creating…' : 'Saving…'
            : mode === 'create' ? 'Create Lead' : 'Save Changes'}
        </button>
      </div>
    </div>
  );

  if (isSplit) {
    return (
      <aside
        aria-labelledby="lead-panel-title"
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
      aria-labelledby="lead-panel-title"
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
