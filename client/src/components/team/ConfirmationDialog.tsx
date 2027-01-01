import { Dialog } from '../shared/Dialog';

interface ConfirmationDialogProps {
  titleId: string;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  isBusy?: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  titleId,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  isBusy = false,
  errorMessage,
  onCancel,
  onConfirm,
}) => (
  <Dialog labelledBy={titleId} onClose={onCancel}>
    <div className="p-6">
      <h2 id={titleId} className="text-[20px] font-semibold text-ink tracking-tight">{title}</h2>
      <div className="mt-3 mb-5 text-sm text-secondary leading-relaxed">{description}</div>
      {errorMessage && (
        <p role="alert" className="mb-4 text-sm text-danger">{errorMessage}</p>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          disabled={isBusy}
          className="btn btn-secondary flex-1"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isBusy}
          aria-busy={isBusy}
          className="btn btn-danger flex-1"
        >
          {isBusy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </div>
  </Dialog>
);
