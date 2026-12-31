import { InboxIcon } from 'lucide-react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <div className="feedback">
    {icon ?? <InboxIcon aria-hidden="true" />}
    <div className="text-center">
      <p className="font-medium text-sm mb-0.5" style={{ color: 'var(--text-2)' }}>
        {title}
      </p>
      {description && <p className="text-xs">{description}</p>}
    </div>
    {action}
  </div>
);
