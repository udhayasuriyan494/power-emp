import { useState, type CSSProperties, type ReactNode } from 'react';
import { OrgFilter } from '../components/OrgFilter';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Banknote, CalendarCheck, Receipt, Users, type LucideIcon } from 'lucide-react';
import { formatINR, monthLabel, type AdminDashboard, type DashboardResponse, type EmployeeDashboard } from '@ems/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate, formatDays, subscriptionSummary } from '../lib/format';
import { ErrorState, PageHeader, Skeleton, StatusChip } from '../components/ui';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

interface StatCardProps {
  label: string;
  icon: LucideIcon;
  to?: string;
  index: number;
  children: ReactNode;
  hint?: ReactNode;
}

function StatCard({ label, icon: Icon, to, index, children, hint }: StatCardProps) {
  const body = (
    <>
      <div className="mb-5 flex items-center justify-between">
        <span className="eyebrow">{label}</span>
        <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-soft text-brand-strong">
          <Icon className="h-[18px] w-[18px]" aria-hidden />
        </span>
      </div>
      <div className="num font-display text-4xl font-semibold leading-none sm:text-[2.6rem]">{children}</div>
      {hint && <div className="mt-3 text-sm text-muted">{hint}</div>}
      {to && (
        <ArrowUpRight
          className="absolute bottom-4 right-4 h-4 w-4 text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          aria-hidden
        />
      )}
    </>
  );
  const cls = 'card reveal group relative block p-5';
  const style = { ['--i' as string]: index } as CSSProperties;
  return to ? (
    <Link to={to} className={`${cls} transition-transform duration-200 hover:-translate-y-0.5`} style={style}>
      {body}
    </Link>
  ) : (
    <div className={cls} style={style}>
      {body}
    </div>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const [orgFilter, setOrgFilter] = useState('');
  const dash = useQuery({ queryKey: ['dashboard', orgFilter], queryFn: () => api.get<DashboardResponse>('/dashboard', { organizationId: orgFilter }) });
  const first = user?.name.split(' ')[0] ?? '';
  const data = dash.data;

  return (
    <>
      <PageHeader eyebrow={data ? formatDate(data.today) : 'Overview'} title={`${greeting()}, ${first}`} actions={<OrgFilter value={orgFilter} onChange={setOrgFilter} />} />

      {dash.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" role="status" aria-live="polite">
          <span className="sr-only">Loading dashboard…</span>
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : dash.isError || !data ? (
        <ErrorState error={dash.error} onRetry={() => void dash.refetch()} />
      ) : data.role === 'ADMIN' ? (
        <AdminView data={data} />
      ) : (
        <EmployeeView data={data} />
      )}
    </>
  );
}

function AdminView({ data }: { data: AdminDashboard }) {
  const { user } = useAuth();
  const monthName = monthLabel(data.year, data.month);
  return (
    <>
      {user?.organization?.subscriptionEndsAt && <p className="mb-3 text-sm text-muted">{subscriptionSummary(user.organization)}</p>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard index={0} label="Active employees" icon={Users} to="/employees">
          {data.activeEmployees}
        </StatCard>
        <StatCard
          index={1}
          label="Present today"
          icon={CalendarCheck}
          to="/attendance"
          hint={data.attendanceMarkedToday === 0 ? 'Attendance not marked yet' : `${data.attendanceMarkedToday} of ${data.activeEmployees} marked`}
        >
          {data.presentToday}
          <span className="ml-1 text-xl text-muted">/ {data.activeEmployees}</span>
        </StatCard>
        <StatCard index={2} label="Advances this month" icon={Banknote} to="/advances" hint={monthName}>
          {formatINR(data.advancesThisMonthPaise)}
        </StatCard>
        <StatCard index={3} label="Payroll status" icon={Receipt} to={`/payroll?month=${data.month}&year=${data.year}`} hint={monthName}>
          <StatusChip status={data.payrollStatus} />
        </StatCard>
      </div>

      <section className="mt-8" aria-labelledby="quick-title">
        <h2 id="quick-title" className="mb-3 text-xl font-semibold">
          Quick actions
        </h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <Link to="/attendance" className="btn btn-primary min-h-[56px] justify-start gap-3 text-base">
            <CalendarCheck className="h-5 w-5" aria-hidden /> Mark attendance
          </Link>
          <Link to="/advances?new=1" className="btn btn-secondary min-h-[56px] justify-start gap-3 text-base">
            <Banknote className="h-5 w-5" aria-hidden /> Add advance
          </Link>
          <Link to="/payroll" className="btn btn-secondary min-h-[56px] justify-start gap-3 text-base">
            <Receipt className="h-5 w-5" aria-hidden /> Payroll
          </Link>
        </div>
      </section>
    </>
  );
}

function EmployeeView({ data }: { data: EmployeeDashboard }) {
  const monthName = monthLabel(data.year, data.month);
  const slip = data.latestPayslip;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard index={0} label="Days worked" icon={CalendarCheck} to="/attendance" hint={monthName}>
          {formatDays(data.presentDaysThisMonth)}
        </StatCard>
        <StatCard index={1} label="Advances taken" icon={Banknote} to="/advances" hint={monthName}>
          {formatINR(data.advancesThisMonthPaise)}
        </StatCard>
        <StatCard
          index={2}
          label="Latest payslip"
          icon={Receipt}
          to={slip ? `/payroll/${slip.id}/payslip` : '/payroll'}
          hint={
            slip ? (
              <span className="inline-flex items-center gap-2">
                {monthLabel(slip.year, slip.month)} <StatusChip status={slip.status} />
              </span>
            ) : (
              'Not available yet'
            )
          }
        >
          {slip ? formatINR(slip.payablePaise) : '—'}
        </StatCard>
      </div>
      {!data.employee && (
        <p className="mt-4 text-sm text-muted">Your login isn’t linked to an employee record yet. Please contact your administrator.</p>
      )}
    </>
  );
}
