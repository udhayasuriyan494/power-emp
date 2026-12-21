import { useMemo, useState } from 'react';
import { NavLink, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarRange } from 'lucide-react';
import {
  ATTENDANCE_UNITS,
  monthOf,
  todayISO,
  toISODate,
  weekdayOf,
  type AttendanceStatus,
  type EmployeeDto,
  type MonthAttendanceResponse,
  type OrganizationDto,
} from '@ems/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDays } from '../lib/format';
import { Avatar, EmptyState, ErrorState, LoadingRows, MonthPicker, PageHeader } from '../components/ui';

export function AttendanceTabs() {
  const { isAdmin, isSuperNova } = useAuth();
  if (!isAdmin || isSuperNova) return null;
  const cls = ({ isActive }: { isActive: boolean }) =>
    `min-h-[40px] flex-1 rounded-lg px-4 py-2 text-center text-sm font-medium transition-colors sm:flex-none ${
      isActive ? 'bg-brand text-brand-on' : 'text-muted hover:text-ink'
    }`;
  return (
    <nav className="no-print mb-5 flex rounded-xl border border-line bg-surface p-1 sm:inline-flex" aria-label="Attendance views">
      <NavLink to="/attendance" end className={cls}>
        Mark attendance
      </NavLink>
      <NavLink to="/attendance/monthly" className={cls}>
        Monthly view
      </NavLink>
    </nav>
  );
}

const CELL: Record<AttendanceStatus, { letter: string; cls: string; label: string }> = {
  PRESENT: { letter: 'P', cls: 'bg-present-soft text-present', label: 'Present' },
  HALF_DAY: { letter: 'H', cls: 'bg-half-soft text-half', label: 'Half day' },
  ABSENT: { letter: 'A', cls: 'bg-absent-soft text-absent', label: 'Absent' },
};

export function MonthlyAttendancePage() {
  const { user, isAdmin, isSuperNova } = useAuth();
  const [params, setParams] = useSearchParams();
  const now = monthOf(todayISO());
  const month = Number(params.get('month')) || now.month;
  const year = Number(params.get('year')) || now.year;
  const today = todayISO();
  const [orgFilter, setOrgFilter] = useState('');
  const orgList = useQuery({ queryKey: ['organizations'], queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'), enabled: isSuperNova });

  const grid = useQuery({
    queryKey: ['attendance', 'month', year, month],
    queryFn: () => api.get<MonthAttendanceResponse>('/attendance', { month, year }),
  });
  const employees = useQuery({
    queryKey: ['employees', { status: 'ALL' }],
    queryFn: () => api.get<{ items: EmployeeDto[] }>('/employees'),
    enabled: isAdmin,
  });

  const rows = useMemo(() => {
    if (!grid.data) return [];
    const byEmp = new Map<number, Map<number, AttendanceStatus>>();
    for (const r of grid.data.records) {
      const m = byEmp.get(r.employeeId) ?? new Map<number, AttendanceStatus>();
      m.set(Number(r.date.slice(8, 10)), r.status);
      byEmp.set(r.employeeId, m);
    }
    const people: Array<{ id: number; name: string; code?: string; joinDate?: string }> = isAdmin
      ? (employees.data?.items ?? [])
          .filter((e) => (e.status === 'ACTIVE' || byEmp.has(e.id)) && (!orgFilter || String(e.organization?.id) === orgFilter))
          .map((e) => ({ id: e.id, name: e.name, joinDate: e.joinDate, code: `${e.empCode}${isSuperNova && e.organization ? ` · ${e.organization.name}` : ''}` }))
      : user?.employeeId
        ? [{ id: user.employeeId, name: user.name }]
        : [];
    return people.map((p) => {
      const days = byEmp.get(p.id) ?? new Map<number, AttendanceStatus>();
      let units = 0;
      for (const s of days.values()) units += ATTENDANCE_UNITS[s];
      return { ...p, days, total: units / 2 };
    });
  }, [grid.data, employees.data, isAdmin, isSuperNova, user, orgFilter]);

  const dayCount = grid.data?.daysInMonth ?? 0;
  const dayNumbers = Array.from({ length: dayCount }, (_, i) => i + 1);
  const loading = grid.isLoading || (isAdmin && employees.isLoading);
  const error = grid.error ?? employees.error;

  return (
    <>
      <PageHeader
        eyebrow="Attendance"
        title={isAdmin ? 'Monthly view' : 'My attendance'}
        actions={<MonthPicker month={month} year={year} onChange={(v) => setParams({ month: String(v.month), year: String(v.year) })} />}
      />
      <AttendanceTabs />
      {isSuperNova && (
        <select className="field mb-3 sm:w-56" aria-label="Filter by organization" value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}>
          <option value="">All organizations</option>
          {(orgList.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}

      <ul className="mb-3 flex flex-wrap gap-2 text-xs" aria-label="Legend">
        {(Object.keys(CELL) as AttendanceStatus[]).map((s) => (
          <li key={s} className={`chip ${CELL[s].cls}`}>
            {CELL[s].letter} · {CELL[s].label}
          </li>
        ))}
        <li className="chip chip-neutral">– · Not marked</li>
      </ul>

      {loading ? (
        <LoadingRows label="Loading attendance" />
      ) : error ? (
        <ErrorState error={error} onRetry={() => { void grid.refetch(); void employees.refetch(); }} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing to show" hint="No employees or attendance records for this month." icon={<CalendarRange className="h-6 w-6" aria-hidden />} />
      ) : (
        <div className="table-wrap max-h-[70dvh]" tabIndex={0} role="region" aria-labelledby="att-caption">
          <table className="data-table">
            <caption id="att-caption" className="sr-only">
              Attendance grid for the selected month
            </caption>
            <thead>
              <tr>
                <th scope="col" className="!left-0 !z-[2] min-w-[11rem]">Employee</th>
                {dayNumbers.map((d) => {
                  const iso = toISODate(year, month, d);
                  const sunday = weekdayOf(iso) === 0;
                  return (
                    <th key={d} scope="col" className={`!px-0 text-center ${iso === today ? '!text-brand-strong' : ''} ${sunday ? '!text-absent/80' : ''}`}>
                      <span className="block min-w-[2rem] num">{d}</span>
                    </th>
                  );
                })}
                <th scope="col" className="right sticky right-0 bg-sunken">Days</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row" className="!z-[2]">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={r.name} className="!h-8 !w-8" />
                      <div className="min-w-0 text-left">
                        <p className="max-w-[9rem] truncate">{r.name}</p>
                        {r.code && <p className="num text-xs font-normal text-muted">{r.code}</p>}
                      </div>
                    </div>
                  </th>
                  {dayNumbers.map((d) => {
                    const s = r.days.get(d);
                    const iso = toISODate(year, month, d);
                    if (!s && ((r.joinDate && iso < r.joinDate) || iso > today)) {
                      return <td key={d} className="!p-1 text-center" aria-hidden />;
                    }
                    return (
                      <td key={d} className="!p-1 text-center">
                        {s ? (
                          <span
                            className={`mx-auto grid h-7 w-7 place-items-center rounded-md text-xs font-bold ${CELL[s].cls}`}
                            title={`${d}: ${CELL[s].label}`}
                          >
                            <span aria-hidden>{CELL[s].letter}</span>
                            <span className="sr-only">{CELL[s].label}</span>
                          </span>
                        ) : (
                          <span className="text-muted/50" aria-label="Not marked">–</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="num right sticky right-0 bg-surface font-semibold">{formatDays(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
