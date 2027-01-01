import { useRef, type KeyboardEvent } from 'react';

export type TeamTab = 'members' | 'invitations';

interface TeamTabsProps {
  active: TeamTab;
  onChange: (tab: TeamTab) => void;
  memberCount?: number;
  invitationCount?: number;
}

const TABS: { id: TeamTab; label: string }[] = [
  { id: 'members', label: 'Members' },
  { id: 'invitations', label: 'Invitations' },
];

export const TeamTabs: React.FC<TeamTabsProps> = ({
  active,
  onChange,
  memberCount,
  invitationCount,
}) => {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    else return;
    event.preventDefault();
    onChange(TABS[next].id);
    refs.current[next]?.focus();
  };

  const countFor = (id: TeamTab) => (id === 'members' ? memberCount : invitationCount);

  return (
    <div role="tablist" aria-label="Team sections" className="flex items-center gap-6 border-b border-divider">
      {TABS.map((tab, index) => {
        const selected = active === tab.id;
        const count = countFor(tab.id);
        return (
          <button
            key={tab.id}
            ref={(element) => { refs.current[index] = element; }}
            type="button"
            role="tab"
            id={`team-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`team-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`relative -mb-px px-0.5 py-3 text-sm font-medium border-b-2 transition-colors duration-150 ${
              selected
                ? 'border-primary text-ink'
                : 'border-transparent text-secondary hover:text-ink'
            }`}
          >
            {tab.label}
            {count !== undefined && (
              <span className="ml-1.5 text-xs text-muted tabular-nums">{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};
