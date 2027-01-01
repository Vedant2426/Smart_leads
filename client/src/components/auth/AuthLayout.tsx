import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Brand } from '../shared/Brand';
import { ProductShowcase } from '../shared/ProductShowcase';
import { useMediaQuery } from '../../hooks/useMediaQuery';

interface AuthLayoutProps {
  heading: string;
  description: string;
  children: ReactNode;
  supporting?: ReactNode;
}

export const AuthLayout: React.FC<AuthLayoutProps> = ({
  heading,
  description,
  children,
  supporting,
}) => {
  const desktop = useMediaQuery('(min-width: 64rem)');
  const navClass = ({ isActive }: { isActive: boolean }) =>
    `relative -mb-px py-3 text-sm font-medium border-b-2 transition-colors duration-150 ${
      isActive ? 'border-primary text-ink' : 'border-transparent text-secondary hover:text-ink'
    }`;

  return (
    <div className="min-h-screen bg-canvas flex">
      <main className="w-full lg:w-[min(560px,50%)] shrink-0 px-5 py-8 sm:px-10 lg:px-14 xl:px-16 flex flex-col items-center">
        <header className="w-full max-w-[26rem]">
          <Link to="/" className="inline-block"><Brand /></Link>
          <nav aria-label="Authentication" className="mt-6 flex items-center gap-6 border-b border-divider">
            <NavLink to="/login" className={navClass}>
              Sign in
            </NavLink>
            <NavLink to="/register" className={navClass}>
              Create workspace
            </NavLink>
          </nav>
        </header>

        <div className="w-full max-w-[26rem] mt-8">
          <h1 className="text-title font-semibold text-ink tracking-tight">{heading}</h1>
          <p className="mt-2 text-sm text-secondary leading-relaxed">{description}</p>
          <div className="mt-6">{children}</div>
          {supporting && (
            <div className="mt-6 pt-5 border-t border-divider text-sm text-secondary leading-relaxed space-y-2">
              {supporting}
            </div>
          )}
        </div>
      </main>

      {desktop && (
        <aside className="flex min-w-0 flex-1 items-center justify-center border-l border-divider bg-subtle px-8 xl:px-12 py-12">
          <div className="w-full max-w-4xl"><ProductShowcase /></div>
        </aside>
      )}
    </div>
  );
};
