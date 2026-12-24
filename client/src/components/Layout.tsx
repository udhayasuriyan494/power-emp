import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Banknote, CalendarCheck, LayoutDashboard, LogOut, MoreHorizontal, Receipt, RotateCw, Settings, Sparkles, Tractor, Users, Wallet, type LucideIcon } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Avatar, ConfirmDialog, Modal } from './ui';
import { AccountForm } from './AccountForm';
import { InstallBanner, InstallButton } from './InstallButton';
import { SubscriptionBanner } from './SubscriptionBanner';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const ADMIN_NAV: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/employees', label: 'Employees', icon: Users },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { to: '/advances', label: 'Advances', icon: Banknote },
  { to: '/payroll', label: 'Payroll', icon: Receipt },
  { to: '/expenses', label: 'Expenses', icon: Wallet },
  { to: '/machinery', label: 'Machinery Rental', icon: Tractor },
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
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [exiting, setExiting] = useState(false);

  // On phones, pressing Back from the home screen asks before leaving instead of exiting silently
  useEffect(() => {
    if (pathname !== '/' || !window.matchMedia('(pointer: coarse)').matches) return;
    const guard = () => window.history.pushState({ ...(window.history.state as object | null), exitGuard: true }, '');
    if (!(window.history.state as { exitGuard?: boolean } | null)?.exitGuard) guard();
    const onPop = () => {
      if (window.location.pathname === '/' && !(window.history.state as { exitGuard?: boolean } | null)?.exitGuard) {
        guard();
        setExitOpen(true);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [pathname]);

  const exitApp = async () => {
    setExiting(true);
    await logout();
    // Inside the Android app (see mobile/) the native plugin quits for real
    const native = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean; Plugins?: { App?: { exitApp: () => void } } } }).Capacitor;
    if (native?.isNativePlatform?.() && native.Plugins?.App) {
      native.Plugins.App.exitApp();
      return;
    }
    // Web pages can't force-quit: close() works in installed apps, otherwise walk back out of the app's history
    window.close();
    window.setTimeout(() => window.history.go(-window.history.length), 250);
    window.setTimeout(() => window.location.replace('/login'), 1500);
  };
  const sidebarNav = isSuperNova ? [...ADMIN_NAV, SUPERNOVA_ITEM] : isAdmin ? ADMIN_NAV : EMPLOYEE_NAV;
  // Phones: first four destinations stay in the tab bar, anything beyond goes under "More"
  const [primaryNav, overflowNav] = [sidebarNav.slice(0, 4), sidebarNav.slice(4)];
  const moreActive = overflowNav.some((i) => (i.end ? pathname === i.to : pathname === i.to || pathname.startsWith(`${i.to}/`)));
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
              <p className="truncate text-xs text-muted">{user?.organization?.name ?? roleLabel}</p>
            </div>
            {(isAdmin || isSuperNova) && (
              <button className="btn btn-ghost min-h-0 p-2" onClick={() => setAccountOpen(true)} aria-label="Account settings" title="Account settings">
                <Settings className="h-4 w-4" />
              </button>
            )}
            <button className="btn btn-ghost min-h-0 p-2" onClick={() => void logout()} aria-label="Sign out" title="Sign out">
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        {/* Mobile top bar */}
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/90 px-4 pb-3 pt-[calc(0.875rem+env(safe-area-inset-top))] backdrop-blur md:hidden">
          <Brand />
          <div className="flex items-center gap-1">
            {/* Phones narrower than a Samsung S24+ (412px) get a manual refresh */}
            <button type="button" className="btn btn-ghost min-h-0 p-2 min-[413px]:hidden" onClick={() => window.location.reload()} aria-label="Refresh" title="Refresh">
              <RotateCw className="h-5 w-5" aria-hidden />
            </button>
            <InstallButton label="Install" unlessBanner />
          </div>
        </header>

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl px-4 pb-[calc(7rem+var(--badge-offset,0px))] pt-6 outline-none md:px-8 md:pb-12 md:pt-10">
          <InstallBanner className="mb-5 md:hidden" />
          {user?.organization && <p className="mb-3 text-sm text-muted md:hidden print:hidden">{user.organization.name}</p>}
          <SubscriptionBanner />
          <Outlet />
        </main>
      </div>

      {/* Mobile bottom tab bar: four main tabs, the rest under "More" */}
      <nav
        className="no-print tabbar-pad fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur md:hidden"
        aria-label="Main"
      >
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${primaryNav.length + 1}, minmax(0, 1fr))` }}>
          {primaryNav.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink to={to} end={end} className={({ isActive }) => `${TAB_CLASS} ${isActive ? 'text-brand-strong' : 'text-muted'}`}>
                {({ isActive }) => <TabContent icon={Icon} label={label} active={isActive} />}
              </NavLink>
            </li>
          ))}
          {/* "More" always exists on phones: it holds Sign out */}
          <li>
            <button
              type="button"
              className={`${TAB_CLASS} w-full ${moreActive || moreOpen ? 'text-brand-strong' : 'text-muted'}`}
              onClick={() => setMoreOpen(true)}
              aria-haspopup="dialog"
            >
              <TabContent icon={MoreHorizontal} label="More" active={moreActive || moreOpen} />
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={moreOpen} onClose={() => setMoreOpen(false)} title="More">
        <ul className="space-y-1">
          {overflowNav.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  `flex min-h-[48px] items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors ${
                    isActive ? 'bg-brand-soft text-brand-strong' : 'hover:bg-sunken'
                  }`
                }
              >
                <Icon className="h-5 w-5" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
          {(isAdmin || isSuperNova) && (
            <li>
              <button
                type="button"
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors hover:bg-sunken"
                onClick={() => {
                  setMoreOpen(false);
                  setAccountOpen(true);
                }}
              >
                <Settings className="h-5 w-5" aria-hidden />
                Account settings
              </button>
            </li>
          )}
          <li>
            <button
              type="button"
              className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted transition-colors hover:bg-sunken"
              onClick={() => void logout()}
            >
              <LogOut className="h-5 w-5" aria-hidden />
              Sign out
            </button>
          </li>
        </ul>
      </Modal>
      <Modal open={accountOpen} onClose={() => setAccountOpen(false)} title="Account settings" description="Change your sign-in email or password.">
        {accountOpen && <AccountForm onDone={() => setAccountOpen(false)} />}
      </Modal>
      <ConfirmDialog
        open={exitOpen}
        title="Exit the app?"
        message="You will be signed out and the app will close."
        confirmLabel="Yes, exit"
        danger
        busy={exiting}
        onConfirm={() => void exitApp()}
        onClose={() => setExitOpen(false)}
      />
    </div>
  );
}

const TAB_CLASS =
  'flex min-h-[56px] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] font-medium leading-tight transition-colors';

function TabContent({ icon: Icon, label, active }: { icon: LucideIcon; label: string; active: boolean }) {
  return (
    <>
      <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${active ? 'bg-brand-soft' : ''}`}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="max-w-full truncate">{label}</span>
    </>
  );
}
