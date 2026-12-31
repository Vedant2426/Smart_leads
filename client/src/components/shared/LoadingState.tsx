import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  message?: string;
}

export const LoadingState: React.FC<LoadingStateProps> = ({
  message = 'Loading…',
}) => (
  <div className="feedback" role="status">
    <Loader2 aria-hidden="true" className="animate-spin text-primary" />
    <p className="text-sm">{message}</p>
  </div>
);
