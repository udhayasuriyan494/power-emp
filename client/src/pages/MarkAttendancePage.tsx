import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CalendarDays, Check, ChevronLeft, ChevronRight, Lock, Save, Trash2 } from 'lucide-react';
import {
  monthOf,
  todayISO,
  type AttendanceStatus,
  type DayAttendanceResponse,
  type EmployeeDto,
} from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';
import { useToast } from '../lib/toast';
import { Avatar, ConfirmDialog, EmptyState, ErrorState, LoadingRows, PageHeader, Spinner } from '../components/ui';
import { AttendanceTabs } from './MonthlyAttendancePage';

function shiftDate(iso: string, days: number) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const OPTIONS: Array<{ value: AttendanceStatus; label: string; short: string; active: string }> = [
  { value: 'PRESENT', label: 'Present', short: 'P', active: 'bg-present text-white' },
  { value: 'HALF_DAY', label: 'Half day', short: 'H', active: 'bg-half text-white' },
  { value: 'ABSENT', label: 'Absent', short: 'A', active: 'bg-absent text-white' },
];

export function MarkAttendancePage() {
  const toast = useToast();
  const { isSuperNova } = useAuth();
  const qc = useQueryClient();
  const today = todayISO();
  const [date, setDate] = useState(today);
  const [marks, setMarks] = useState<Record<number, AttendanceStatus | undefined>>({});
  const [dirty, setDirty] = useState(false);
  const [clearing, setClearing] = useState<EmployeeDto | null>(null);

  const employees = useQuery({
    queryKey: ['employees', { status: 'ACTIVE' }],
    queryFn: () => api.get<{ items: EmployeeDto[] }>('/employees', { status: 'ACTIVE' }),
  });
  const day = useQuery({
    queryKey: ['attendance', 'day', date],
    queryFn: () => api.get<DayAttendanceResponse>('/attendance', { date }),
  });

  // Load saved marks whenever the day (or fresh server data) arrives
  useEffect(() => {
    if (!day.data) return;
    setMarks(Object.fromEntries(day.data.records.map((r) => [r.employeeId, r.status])));
    setDirty(false);
  }, [day.data]);

  const locked = useMemo(() => new Set(day.data?.lockedEmployeeIds ?? []), [day.data]);
  const saved = useMemo(() => new Set(day.data?.records.map((r) => r.employeeId) ?? []), [day.data]);

  const clear = useMutation({
    mutationFn: (e: EmployeeDto) => api.delete(`/attendance/${e.id}/${date}`),
    onSuccess: (_d, e) => {
      toast.success(`Attendance record for ${e.name} deleted`);
      void qc.invalidateQueries({ queryKey: ['attendance'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setClearing(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete record');
      setClearing(null);
    },
  });
  const list = employees.data?.items ?? [];
  const editable = list.filter((e) => !locked.has(e.id));

  const counts = useMemo(() => {
    const c = { PRESENT: 0, HALF_DAY: 0, ABSENT: 0, unmarked: 0 };
    for (const e of list) {
      const s = marks[e.id];
      if (s) c[s]++;
      else c.unmarked++;
    }
    return c;
  }, [list, marks]);

  const save = useMutation({
    mutationFn: () =>
      api.post<{ saved: number }>('/attendance/bulk', {
        date,
        entries: editable.flatMap((e) => (marks[e.id] ? [{ employeeId: e.id, status: marks[e.id] }] : [])),
      }),
    onSuccess: (r) => {
      toast.success(`Attendance saved for ${r.saved} employee${r.saved === 1 ? '' : 's'}`);
      void qc.invalidateQueries({ queryKey: ['attendance'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setDirty(false);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Could not save attendance'),
  });

  const set = (id: number, status: AttendanceStatus) => {
    setMarks((m) => ({ ...m, [id]: status }));
    setDirty(true);
  };
  const markAllPresent = () => {
    setMarks((m) => ({ ...m, ...Object.fromEntries(editable.map((e) => [e.id, 'PRESENT' as const])) }));
    setDirty(true);
  };

  const isToday = date === today;
  const canSave = dirty && editable.some((e) => marks[e.id]) && !save.isPending;
  const month = monthOf(date);

  return (
    <>
      <PageHeader eyebrow="Attendance" title="Mark attendance" />
      <AttendanceTabs />

      <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 p-3 sm:p-4">
        <div className="flex items-center gap-1.5">
          <button className="btn btn-secondary px-3" onClick={() => setDate(shiftDate(date, -1))} aria-label="Previous day">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <label className="relative">
            <span className="sr-only">Attendance date</span>
            <input
              type="date"
              className="field w-auto min-w-[10.5rem] font-medium"
              value={date}
              max={today}
              onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)}
            />
          </label>
          <button className="btn btn-secondary px-3" onClick={() => setDate(shiftDate(date, 1))} disabled={isToday} aria-label="Next day">
            <ChevronRight className="h-4 w-4" />
          </button>
          {!isToday && (
            <button className="btn btn-ghost btn-sm" onClick={() => setDate(today)}>
              Today
            </button>
          )}
        </div>
        <button className="btn btn-secondary" onClick={markAllPresent} disabled={editable.length === 0}>
          <Check className="h-4 w-4" aria-hidden /> Mark all Present
        </button>
      </div>

      <p className="mb-3 text-sm text-muted" aria-live="polite">
        {formatDate(date)} · <span className="text-present">{counts.PRESENT} present</span> ·{' '}
        <span className="text-half">{counts.HALF_DAY} half day</span> · <span className="text-absent">{counts.ABSENT} absent</span>
        {counts.unmarked > 0 && ` · ${counts.unmarked} not marked`}
      </p>

      {employees.isLoading || day.isLoading ? (
        <LoadingRows label="Loading attendance" />
      ) : employees.isError || day.isError ? (
        <ErrorState error={employees.error ?? day.error} onRetry={() => { void employees.refetch(); void day.refetch(); }} />
      ) : list.length === 0 ? (
        <EmptyState
          title="No active employees"
          hint="Add or reactivate employees to mark their attendance."
          icon={<CalendarDays className="h-6 w-6" aria-hidden />}
          action={<Link className="btn btn-primary" to="/employees">Go to employees</Link>}
        />
      ) : (
        <ul className="card divide-y divide-line overflow-hidden">
          {list.map((e, i) => {
            const isLocked = locked.has(e.id);
            return (
              <li key={e.id} className="reveal flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4" style={{ ['--i' as string]: Math.min(i, 8) }}>
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={e.name} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{e.name}</p>
                    <p className="num text-xs text-muted">
                      {e.empCode} · {e.designation}
                    </p>
                  </div>
                  {isLocked && (
                    <span className="chip chip-brand ml-auto sm:ml-2" title="Payroll for this month is locked">
                      <Lock className="h-3 w-3" aria-hidden /> Locked
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                <div role="radiogroup" aria-label={`Attendance for ${e.name}`} className="grid flex-1 grid-cols-3 gap-1.5 sm:w-[19rem] sm:flex-none">
                  {OPTIONS.map((o) => {
                    const selected = marks[e.id] === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={isLocked}
                        onClick={() => set(e.id, o.value)}
                        className={`min-h-[44px] rounded-xl border text-sm font-semibold transition-colors duration-150 disabled:opacity-50 ${
                          selected ? `${o.active} border-transparent` : 'border-line bg-surface text-muted hover:bg-sunken hover:text-ink'
                        }`}
                      >
                        {o.label}
                      </button>
                    );
                  })}
                </div>
                {isSuperNova && (
                  <button
                    type="button"
                    className="btn btn-ghost min-h-[44px] shrink-0 px-3 text-absent disabled:opacity-30"
                    disabled={!saved.has(e.id)}
                    onClick={() => setClearing(e)}
                    aria-label={`Delete saved attendance for ${e.name}`}
                    title="Delete saved record"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {list.length > 0 && (
        <div className="no-print safe-bottom fixed inset-x-0 bottom-[calc(56px+max(0.5rem,env(safe-area-inset-bottom),var(--badge-offset,0px)))] z-30 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur md:static md:z-auto md:mt-5 md:border-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <p className="hidden text-sm text-muted sm:block">
              {dirty ? 'You have unsaved changes.' : 'All changes saved.'} <Link className="underline" to={`/attendance/monthly?month=${month.month}&year=${month.year}`}>View month</Link>
            </p>
            <button className="btn btn-primary w-full sm:w-auto" onClick={() => save.mutate()} disabled={!canSave}>
              {save.isPending ? <Spinner /> : <Save className="h-4 w-4" aria-hidden />} Save attendance
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={clearing !== null}
        title="Delete this attendance record?"
        message={
          <>
            The saved attendance for <strong className="text-ink">{clearing?.name}</strong> on {formatDate(date)} will be permanently removed,
            even if that month’s payroll is locked.
          </>
        }
        confirmLabel="Delete record"
        danger
        busy={clear.isPending}
        onConfirm={() => clearing && clear.mutate(clearing)}
        onClose={() => setClearing(null)}
      />
    </>
  );
}
