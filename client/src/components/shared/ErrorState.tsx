import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorStateProps {
  message?: string;
  onRetry?: () => void;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  message = 'Something went wrong',
  onRetry,
}) => (
  <div className="feedback">
    <AlertCircle className="text-danger" aria-hidden="true" />
    <p className="inline-alert" role="alert">{message}</p>
    {onRetry && (
      <button onClick={onRetry} className="btn btn-secondary text-xs mt-1">
        <RefreshCw className="w-3.5 h-3.5" />
        Retry
      </button>
    )}
  </div>
);
