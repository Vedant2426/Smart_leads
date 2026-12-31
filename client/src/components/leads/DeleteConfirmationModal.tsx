import { Dialog } from '../shared/Dialog';
import { AlertTriangle } from 'lucide-react';

interface DeleteConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  leadName: string;
  isDeleting?: boolean;
}

export const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  leadName,
  isDeleting = false,
}) => {
  if (!isOpen) return null;

  return (
    <Dialog labelledBy="delete-lead-title" onClose={onClose}>
      <div className="p-6">
        <div className="flex items-center gap-3 mb-4">
          <AlertTriangle className="size-6 text-danger" aria-hidden="true" />
          <h2 id="delete-lead-title" className="text-section font-semibold" style={{ color: 'var(--text)' }}>
            Delete Lead
          </h2>
        </div>

        <p className="mb-6" style={{ color: 'var(--text-2)' }}>
          Are you sure you want to delete{' '}
          <span className="font-semibold" style={{ color: 'var(--text)' }}>
            {leadName}
          </span>
          ? This action cannot be undone.
        </p>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            disabled={isDeleting}
            className="btn btn-secondary flex-1"
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            disabled={isDeleting}
            aria-busy={isDeleting}
            className="btn btn-danger flex-1"
          >
            {isDeleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>
    </Dialog>
  );
};
