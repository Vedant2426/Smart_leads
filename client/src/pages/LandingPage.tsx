import { useRef, useState } from 'react';
import { ChartNoAxesColumn, ContactRound, ExternalLink, Menu, Users, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { DemoActions } from '../components/demo/DemoActions';
import { DemoIndicator } from '../components/demo/DemoIndicator';
import { Brand } from '../components/shared/Brand';
import { ProductShowcase } from '../components/shared/ProductShowcase';
import { useAuthStore } from '../store/authStore';

const container = 'mx-auto w-full max-w-[1360px] px-5 sm:px-10 lg:px-12 xl:px-16';
const dashboardLink = <Link className="btn btn-primary hover:bg-primary-hover" to="/dashboard">Open dashboard</Link>;
const github = (
  <a className="inline-flex items-center gap-1.5 min-h-11 hover:text-primary"
    href="https://github.com/Vedant2426/Smart_leads" target="_blank" rel="noopener noreferrer">
    GitHub <ExternalLink size={14} aria-hidden="true" />
  </a>
);
const features = [
  [ContactRound, 'Manage leads', 'Organize, search and assign leads across your team.'],
  [ChartNoAxesColumn, 'Track progress', 'Monitor lead activity, sources and conversions.'],
  [Users, 'Work as a team', 'Collaborate through isolated workspaces and role-based access.'],
] as const;
const steps = [
  ['Create a workspace', "Set up your team's shared environment."],
  ['Add and assign leads', 'Organize incoming leads and assign ownership.'],
  ['Track progress', 'Follow lead activity through your dashboard.'],
];

function Navigation({ authenticated }: { authenticated: boolean }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header className="border-b border-divider">
      <div className={`${container} flex min-h-16 flex-wrap items-center justify-between md:min-h-[76px]`}
        onKeyDown={event => {
          if (event.key === 'Escape' && open) {
            setOpen(false);
            toggle.current?.focus();
          }
        }}>
        <Brand />
        <button ref={toggle} className="btn btn-icon btn-ghost md:hidden" aria-controls="main-nav"
          aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          {open ? <X /> : <Menu />}
        </button>
        <nav id="main-nav" aria-label="Main"
          className={`${open ? 'flex' : 'hidden'} w-full flex-col pb-4 text-sm font-medium text-secondary md:flex md:w-auto md:flex-row md:items-center md:gap-7 md:pb-0`}>
          <a className="py-3 hover:text-primary" href="#features" onClick={() => setOpen(false)}>Features</a>
          {github}
          {authenticated ? dashboardLink : <>
            <Link className="py-3 text-ink hover:text-primary" to="/login">Sign in</Link>
            <Link className="btn btn-primary hover:bg-primary-hover" to="/register">Create workspace</Link>
          </>}
        </nav>
      </div>
    </header>
  );
}

export default function LandingPage() {
  const { isAuthenticated, workspace, demoNotice } = useAuthStore();
  return (
    <>
      <Navigation authenticated={isAuthenticated} />
      {workspace?.isDemo && <DemoIndicator />}
      <main className={container}>
        <section className="grid items-center gap-8 py-10 sm:py-12 lg:grid-cols-[2fr_3fr] lg:gap-10 lg:py-16 xl:gap-14">
          <div className="sm:max-lg:mx-auto sm:max-lg:text-center lg:pb-10">
            <h1 className="text-[clamp(2.5rem,4.5vw,3.875rem)] leading-[1.09] font-semibold tracking-[-0.045em]">
              Every lead has<br /> an <span className="text-primary">owner.</span>
            </h1>
            <p className="mt-5 max-w-[24rem] text-base leading-relaxed text-secondary xl:text-lg">
              Assign leads, track progress and see what your sales team is working on.
            </p>
            <div className="mt-7 max-w-[22rem] sm:max-lg:mx-auto">
              {demoNotice && <p role="status" className="mb-3 text-sm text-secondary">{demoNotice}</p>}
              {isAuthenticated ? dashboardLink : <DemoActions hero />}
            </div>
          </div>
          <ProductShowcase />
        </section>
        <section id="features" aria-label="Features" className="grid border-y border-divider divide-divider divide-y md:grid-cols-3 md:divide-x md:divide-y-0 md:py-10">
          {features.map(([Icon, title, text]) => (
            <div key={title} className="py-6 md:px-7 md:py-0 md:first:pl-0 md:last:pr-0 xl:px-12">
              <Icon className="mb-3 text-primary" size={24} aria-hidden="true" />
              <h2 className="font-semibold tracking-tight text-lg">{title}</h2>
              <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-secondary">{text}</p>
            </div>
          ))}
        </section>
        <section className="py-10 lg:py-14">
          <h2 className="text-2xl font-semibold tracking-tight">How it works</h2>
          <ol className="mt-6 grid gap-6 md:grid-cols-3">
            {steps.map(([title, text], i) => (
              <li key={title} className="flex gap-3">
                <span className="font-semibold text-primary">0{i + 1}</span>
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-secondary">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="border-t border-divider">
        <div className={`${container} flex flex-wrap items-center gap-x-6 gap-y-2 py-6 text-sm text-secondary`}>
          <Brand className="w-full md:mr-auto md:w-auto" />
          {github}
          <a className="py-3 hover:text-primary" href="https://vedantawachar.vercel.app">Portfolio</a>
          <p>Built by <a className="py-3 font-medium text-ink hover:text-primary" href="https://www.linkedin.com/in/vedantawachar/">Vedant Awachar</a></p>
        </div>
      </footer>
    </>
  );
}
