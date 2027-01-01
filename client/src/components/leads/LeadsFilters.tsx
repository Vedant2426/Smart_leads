import { useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import type { LeadQuery } from '../../types';

interface LeadsFiltersProps {
  query: LeadQuery;
  onQueryChange: (query: LeadQuery) => void;
}

export const LeadsFilters: React.FC<LeadsFiltersProps> = ({ query, onQueryChange }) => {
  const [filtersOpen, setFiltersOpen] = useState(false);

  const hasActiveFilters =
    query.search || query.status || query.source || (query.sort && query.sort !== 'latest');
  const activeCount = [query.status, query.source, query.sort && query.sort !== 'latest' ? query.sort : null].filter(Boolean).length;

  return (
    <div className="pt-3 sm:pt-4 pb-3">
      <div className="flex flex-col md:flex-row md:flex-wrap md:items-center gap-2">
        <div className="relative flex-1 min-w-0 md:min-w-[220px]">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            aria-label="Search leads"
            maxLength={100}
            placeholder="Search by name or email…"
            value={query.search ?? ''}
            onChange={(e) => onQueryChange({ ...query, search: e.target.value, page: 1 })}
            className="input pl-9 pr-9"
          />
          {query.search && (
            <button
              type="button"
              aria-label="Remove search"
              onClick={() => onQueryChange({ ...query, search: '', page: 1 })}
              className="btn btn-ghost btn-icon absolute right-0 top-1/2 -translate-y-1/2 text-muted"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          className="btn btn-secondary md:hidden shrink-0"
          aria-expanded={filtersOpen}
          aria-controls="lead-filter-controls"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
          Filters{activeCount > 0 ? ` (${activeCount})` : ''}
        </button>

        <div
          id="lead-filter-controls"
          className={`${filtersOpen ? 'flex' : 'hidden'} md:flex flex-col md:flex-row items-stretch md:items-center gap-2`}
        >
          <select
            aria-label="Filter status"
            value={query.status ?? ''}
            onChange={(e) =>
              onQueryChange({
                ...query,
                status: (e.target.value as LeadQuery['status']) || undefined,
                page: 1,
              })
            }
            className="input cursor-pointer md:w-[144px]"
          >
            <option value="">All Status</option>
            <option value="new">New</option>
            <option value="contacted">Contacted</option>
            <option value="qualified">Qualified</option>
            <option value="won">Won</option>
            <option value="lost">Lost</option>
          </select>

          <select
            aria-label="Filter source"
            value={query.source ?? ''}
            onChange={(e) =>
              onQueryChange({
                ...query,
                source: (e.target.value as LeadQuery['source']) || undefined,
                page: 1,
              })
            }
            className="input cursor-pointer md:w-[144px]"
          >
            <option value="">All Sources</option>
            <option value="website">Website</option>
            <option value="referral">Referral</option>
            <option value="social">Social</option>
            <option value="email">Email</option>
            <option value="phone">Phone</option>
            <option value="other">Other</option>
          </select>

          <select
            aria-label="Sort leads"
            value={query.sort ?? 'latest'}
            onChange={(e) =>
              onQueryChange({
                ...query,
                sort: e.target.value as LeadQuery['sort'],
                page: 1,
              })
            }
            className="input cursor-pointer md:w-[132px]"
          >
            <option value="latest">↓ Latest</option>
            <option value="oldest">↑ Oldest</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              aria-label="Clear filters"
              onClick={() => onQueryChange({ page: 1, limit: 10 })}
              className="btn btn-secondary whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Clear filters
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
