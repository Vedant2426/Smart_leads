import { Dialog } from '../shared/Dialog';
import { X } from 'lucide-react';
import { useLeadMutations } from '../../hooks/useLeads';
import { LeadForm } from './LeadForm';
import type { Member, LeadCreateRequest, LeadUpdateRequest } from '../../types';

const FORM_ID = 'dashboard-create-lead-form';

interface CreateLeadModalProps {
  members?: Member[];
  isOpen: boolean;
  onClose: () => void;
}

export const CreateLeadModal: React.FC<CreateLeadModalProps> = ({ members, isOpen, onClose }) => {
  const { createLead, isCreating } = useLeadMutations();

  if (!isOpen) return null;

  const handleSubmit = (data: LeadCreateRequest | LeadUpdateRequest) => {
    createLead(data as LeadCreateRequest, { onSuccess: onClose });
  };

  return (
    <Dialog labelledBy="create-lead-title" onClose={onClose}>
      <div className="flex items-center justify-between px-6 py-4 border-b border-divider">
        <div>
          <h2 id="create-lead-title" className="text-base font-semibold text-ink">Create New Lead</h2>
          <p className="text-xs mt-0.5 text-muted">Add a new lead to the pipeline</p>
        </div>
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
          disabled={isCreating}
          className="btn btn-ghost btn-icon"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <LeadForm
        mode="create"
        formId={FORM_ID}
        canAssign={!!members}
        members={members}
        emailPlaceholder="jane@company.com"
        onSubmit={handleSubmit}
      />

      <div className="flex gap-3 px-6 pb-6 pt-2">
        <button type="button" onClick={onClose} className="btn btn-secondary flex-1" disabled={isCreating}>
          Cancel
        </button>
        <button
          type="submit"
          form={FORM_ID}
          className="btn btn-primary flex-1"
          disabled={isCreating}
          aria-busy={isCreating}
        >
          {isCreating ? 'Creating…' : 'Create Lead'}
        </button>
      </div>
    </Dialog>
  );
};
