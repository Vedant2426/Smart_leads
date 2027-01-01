import { useCallback, useState } from 'react';
import { Menu } from 'lucide-react';
import { Sidebar } from '../components/layout/Sidebar';
import { DemoIndicator } from '../components/demo/DemoIndicator';

interface DashboardLayoutProps {
  children: React.ReactNode;
  header?: React.ReactNode;
  aside?: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ children, header, aside }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  return (
    <div className="min-h-screen bg-white lg:flex">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:bg-white focus:px-3 focus:py-2 focus:border focus:border-primary focus:text-primary text-sm">
        Skip to content
      </a>
      <Sidebar isOpen={sidebarOpen} onClose={closeSidebar} />

      <div className="flex-1 min-w-0">
        <header className="lg:hidden h-14 px-4 flex items-center justify-between border-b border-divider bg-white">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Open navigation" aria-expanded={sidebarOpen} aria-haspopup="dialog"
              onClick={event => { event.currentTarget.focus(); setSidebarOpen(true); }} className="btn btn-ghost btn-icon -ml-2">
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold text-ink">Smart Leads</span>
          </div>
        </header>

        <div className="flex flex-col xl:flex-row">
          <main id="main-content" className="flex-1 min-w-0 flex flex-col">
            <DemoIndicator />
            {header && (
              <header className="px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 border-b border-divider bg-white">
                {header}
              </header>
            )}

            <div className="flex-1 px-4 sm:px-6 lg:px-8 py-3 sm:py-4">
              {children}
            </div>
          </main>
          {aside}
        </div>
      </div>
    </div>
  );
};
