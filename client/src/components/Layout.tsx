import { NavLink, Outlet } from 'react-router-dom';
import { Banknote, CalendarCheck, LayoutDashboard, LogOut, Receipt, Sparkles, Users, Wallet, type LucideIcon } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Avatar } from './ui';
import { InstallBanner, InstallButton } from './InstallButton';

interface NavItem {
  to: string;
  label: string;
  /** Shorter label for the phone tab bar, where six tabs share the width */
  short?: string;
  icon: LucideIcon;
  end?: boolean;
}

const ADMIN_NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/employees', label: 'Employees', short: 'Staff', icon: Users },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/advances', label: 'Advances', icon: Banknote },
  { to: '/payroll', label: 'Payroll', icon: Receipt },
  { to: '/expenses', label: 'Expenses', icon: Wallet },
];

const EMPLOYEE_NAV: NavItem[] = [
  { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/advances', label: 'Advances', icon: Banknote },
  { to: '/payroll', label: 'Payslips', icon: Receipt },
];

const SUPERNOVA_ITEM: NavItem = { to: '/supernova', label: 'SuperNova', icon: Sparkles };

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className="h-8 w-8" width={32} height={32} />
      <span className="font-display text-2xl font-semibold tracking-tight">Ledger</span>
    </div>
  );
}

export function Layout() {
  const { user, isAdmin, isSuperNova, logout } = useAuth();
  const nav = isAdmin ? ADMIN_NAV : EMPLOYEE_NAV;
  // Desktop sidebar has room for the extra SuperNova entry; on phones it lives in the top bar
  const sidebarNav = isSuperNova ? [...nav, SUPERNOVA_ITEM] : nav;
  const roleLabel = isSuperNova ? 'SuperNova' : isAdmin ? 'Administrator' : 'Employee';

  return (
    <div className="min-h-[100dvh] md:grid md:grid-cols-[16rem_1fr] print:block">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-brand-on"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="no-print sticky top-0 hidden h-[100dvh] flex-col border-r border-line bg-surface px-4 py-6 md:flex">
        <div className="px-2">
          <Brand />
        </div>
        <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="Main">
          {sidebarNav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                  isActive ? 'bg-brand-soft text-brand-strong' : 'text-muted hover:bg-sunken hover:text-ink'
                }`
              }
            >
              <Icon className="h-5 w-5" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-3 border-t border-line pt-4">
          <InstallButton className="w-full" />
          <div className="flex items-center gap-3 px-1">
            <Avatar name={user?.name ?? '?'} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user?.name}</p>
              <p className="truncate text-xs text-muted">{roleLabel}</p>
            </div>
            <button className="btn btn-ghost min-h-0 p-2" onClick={() => void logout()} aria-label="Sign out" title="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* Mobile top bar */}
        <header className="no-print safe-top sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/90 px-4 py-2.5 backdrop-blur md:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            <InstallButton label="Install" unlessBanner />
            {isSuperNova && (
              <NavLink
                to="/supernova"
                aria-label="SuperNova control center"
                className={({ isActive }) => `btn btn-ghost min-h-[40px] p-2 ${isActive ? 'bg-brand-soft text-brand-strong' : ''}`}
              >
                <Sparkles className="h-5 w-5" />
              </NavLink>
            )}
            <button className="btn btn-ghost min-h-[40px] p-2" onClick={() => void logout()} aria-label="Sign out">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 pb-[calc(7rem+var(--badge-offset,0px))] pt-6 outline-none md:px-8 md:pb-12 md:pt-10">
          <InstallBanner className="mb-5 md:hidden" />
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom tab bar */}
      <nav
        className="no-print tabbar-pad fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur md:hidden"
        aria-label="Main"
      >
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
          {nav.map(({ to, label, short, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  `flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] font-medium leading-tight transition-colors min-[380px]:text-[11px] ${
                    isActive ? 'text-brand-strong' : 'text-muted'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${isActive ? 'bg-brand-soft' : ''}`}>
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="max-w-full truncate" aria-hidden>
                      {short ?? label}
                    </span>
                    <span className="sr-only">{label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
