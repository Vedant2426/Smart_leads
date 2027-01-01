interface BrandProps {
  className?: string;
}

/** Shared Smart Leads mark and wordmark used across public and authenticated screens. */
export const Brand: React.FC<BrandProps> = ({ className = '' }) => (
  <div className={`flex items-center gap-2.5 ${className}`} aria-label="Smart Leads">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="9" height="9" rx="1" fill="#4F46E5" />
      <rect x="13" y="2" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.35" />
      <rect x="2" y="13" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.35" />
      <rect x="13" y="13" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.15" />
    </svg>
    <span className="text-[16px] font-semibold tracking-tight text-ink">Smart Leads</span>
  </div>
);
