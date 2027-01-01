import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Users, UserCog, LogOut, X } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { queryClient } from '../../queryClient';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

const navItemBase = 'flex items-center gap-3 px-3 py-2 text-sm font-medium border-l-2 transition-colors duration-150';

export const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, workspace, logout } = useAuthStore();
  const closeRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const drawer = drawerRef.current;
    if (!drawer) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeOnDesktop = () => { if (desktop.matches) onClose(); };
    desktop.addEventListener('change', closeOnDesktop);
    drawer.showModal();
    closeRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
      if (e.key !== 'Tab') return;
      const focusable = drawer.querySelectorAll<HTMLElement>('a[href],button:not([disabled])');
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    drawer.addEventListener('keydown', onKeyDown);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      drawer.removeEventListener('keydown', onKeyDown);
      drawer.close();
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [isOpen, onClose]);

  const handleLogout = () => {
    queryClient.clear();
    logout();
    onClose();
    navigate('/login', { replace: true });
  };

  const isActive = (href: string) => location.pathname === href;
  const itemClass = (active: boolean) =>
    `${navItemBase} ${active ? 'border-primary text-primary bg-subtle' : 'border-transparent text-secondary hover:bg-subtle hover:text-ink'}`;

  const nav = (mobile: boolean) => (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 flex items-center justify-between border-b border-divider shrink-0">
        <Link to="/dashboard" onClick={onClose} className="flex items-center gap-2.5 min-w-0" aria-label="Smart Leads home">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
            <rect x="2" y="2" width="9" height="9" rx="1" fill="#4F46E5" />
            <rect x="13" y="2" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.35" />
            <rect x="2" y="13" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.35" />
            <rect x="13" y="13" width="9" height="9" rx="1" fill="#4F46E5" opacity="0.15" />
          </svg>
          <span className="text-[16px] font-semibold tracking-tight text-ink">Smart Leads</span>
        </Link>
        {mobile && <button ref={closeRef} type="button" aria-label="Close navigation" onClick={onClose}
          className="btn btn-ghost btn-icon lg:hidden -mr-2">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>}
      </div>

      <div className="px-5 py-4 border-b border-divider shrink-0">
        <p className="text-xs text-muted">Workspace</p>
        <p className="mt-1 text-sm font-medium text-ink truncate" title={workspace?.name ?? undefined}>
          {workspace?.name ?? 'Workspace'}
        </p>
      </div>

      <nav aria-label="Primary" className="flex-1 py-4 overflow-y-auto">
        <div className="space-y-0.5">
          <Link to="/dashboard" onClick={onClose} aria-current={isActive('/dashboard') ? 'page' : undefined} className={itemClass(isActive('/dashboard'))}>
            <LayoutDashboard className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span>Overview</span>
          </Link>
          <Link to="/leads" onClick={onClose} aria-current={isActive('/leads') ? 'page' : undefined} className={itemClass(isActive('/leads'))}>
            <Users className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
            <span>Leads</span>
          </Link>
          {user?.role === 'admin' && (
            <Link to="/team" onClick={onClose} aria-current={isActive('/team') ? 'page' : undefined} className={itemClass(isActive('/team'))}>
              <UserCog className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
              <span>Team</span>
            </Link>
          )}
        </div>
      </nav>

      <div className="border-t border-divider p-4 shrink-0">
        <div className="flex items-center gap-3 px-1 mb-3 min-w-0">
          <div className="w-8 h-8 rounded-[4px] bg-subtle border border-divider flex items-center justify-center text-xs font-semibold text-secondary shrink-0" aria-hidden="true">
            {(user?.name?.trim().charAt(0) || 'U').toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink truncate" title={user?.name}>{user?.name ?? 'User'}</p>
            <p className="text-xs text-muted capitalize">{user?.role ?? 'member'}</p>
          </div>
        </div>
        {!workspace?.isDemo && <button type="button" onClick={handleLogout} className="flex w-full items-center gap-3 px-3 py-2 text-sm font-medium text-secondary hover:bg-subtle hover:text-ink rounded-[2px] transition-colors duration-150">
          <LogOut className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
          <span>Sign out</span>
        </button>}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex lg:w-[232px] lg:flex-col lg:shrink-0 bg-white border-r border-divider">
        {nav(false)}
      </aside>

      {isOpen && (
        <dialog id="mobile-nav" ref={drawerRef} aria-label="Main navigation"
          className="fixed inset-0 m-0 h-dvh max-h-none w-[280px] max-w-[85vw] bg-white border-r border-divider shadow-overlay backdrop:bg-ink/20"
          onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
          <aside aria-label="Navigation menu" className="h-full">
            {nav(true)}
          </aside>
        </dialog>
      )}
    </>
  );
};
