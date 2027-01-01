import { Dialog } from '../shared/Dialog';

interface DeleteConfirmationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  leadName: string;
  isDeleting?: boolean;
  errorMessage?: string | null;
}

export const DeleteConfirmationModal: React.FC<DeleteConfirmationModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  leadName,
  isDeleting = false,
  errorMessage,
}) => {
  if (!isOpen) return null;

  return (
    <Dialog labelledBy="delete-lead-title" onClose={onClose}>
      <div className="p-6">
        <h2 id="delete-lead-title" className="text-section font-semibold text-ink">
          Delete lead?
        </h2>

        <p className="mt-3 mb-5 text-sm text-secondary">
          Are you sure you want to delete{' '}
          <span className="font-semibold text-ink break-words">{leadName}</span>?
          This action cannot be undone.
        </p>

        {errorMessage && (
          <p role="alert" className="mb-4 text-sm text-danger">{errorMessage}</p>
        )}

        <div className="flex gap-3">
          <button
            type="button"
            autoFocus
            onClick={onClose}
            disabled={isDeleting}
            className="btn btn-secondary flex-1"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            aria-busy={isDeleting}
            className="btn btn-danger flex-1"
          >
            {isDeleting ? 'Deleting…' : 'Delete lead'}
          </button>
        </div>
      </div>
    </Dialog>
  );
};
