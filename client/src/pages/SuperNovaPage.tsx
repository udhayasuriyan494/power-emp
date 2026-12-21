import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Sparkles, Trash2 } from 'lucide-react';
import { WIPE_CONFIRMATION, type DataStats } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useToast } from '../lib/toast';
import { ErrorState, Modal, PageHeader, Skeleton, Spinner } from '../components/ui';
import { AdminManagement } from './AdminManagement';
import { SitesManagement } from './SitesManagement';

const LABELS: Array<{ key: keyof DataStats; label: string }> = [
  { key: 'employees', label: 'Employees' },
  { key: 'attendance', label: 'Attendance records' },
  { key: 'advances', label: 'Advances' },
  { key: 'payrolls', label: 'Payroll rows' },
  { key: 'employeeLogins', label: 'Employee logins' },
];

export function SuperNovaPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const stats = useQuery({ queryKey: ['supernova', 'stats'], queryFn: () => api.get<DataStats>('/supernova/stats') });
  const total = stats.data ? stats.data.employees + stats.data.attendance + stats.data.advances + stats.data.payrolls : 0;

  return (
    <>
      <PageHeader eyebrow="SuperNova" title="Control center">
        <p className="mt-2 max-w-xl text-sm text-muted">
          Only SuperNova can manage Admin accounts and permanently delete records. Use the trash buttons on the Employees, Attendance, Advances and Payroll pages
          to remove individual records, or wipe everything here.
        </p>
      </PageHeader>

      {stats.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" role="status">
          <span className="sr-only">Loading…</span>
          {LABELS.map((l) => (
            <Skeleton key={l.key} className="h-28" />
          ))}
        </div>
      ) : stats.isError ? (
        <ErrorState error={stats.error} onRetry={() => void stats.refetch()} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {LABELS.map(({ key, label }, i) => (
            <div key={key} className="card reveal p-5" style={{ ['--i' as string]: i }}>
              <p className="eyebrow">{label}</p>
              <p className="num mt-3 font-display text-4xl font-semibold">{stats.data![key].toLocaleString('en-IN')}</p>
            </div>
          ))}
        </div>
      )}

      <AdminManagement />
      <SitesManagement />

      <section className="mt-8 rounded-2xl border border-absent/40 bg-absent-soft/40 p-5 sm:p-6" aria-labelledby="danger-title">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-absent-soft text-absent">
            <AlertTriangle className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="danger-title" className="text-xl font-semibold text-absent">
              Danger zone
            </h2>
            <p className="mt-1 text-sm text-muted">
              Permanently deletes <strong className="text-ink">all employees, attendance, advances, payrolls and employee logins</strong>. Admin
              and SuperNova accounts are kept. This cannot be undone.
            </p>
            <button className="btn btn-danger mt-4" onClick={() => setOpen(true)} disabled={!stats.data || total + (stats.data?.employeeLogins ?? 0) === 0}>
              <Trash2 className="h-4 w-4" aria-hidden /> Wipe all data
            </button>
            {stats.data && total + stats.data.employeeLogins === 0 && <p className="mt-2 text-xs text-muted">There is nothing to delete.</p>}
          </div>
        </div>
      </section>

      <Modal open={open} onClose={() => setOpen(false)} title="Wipe all data?" description="This permanently deletes every employee and all of their records.">
        {open && (
          <WipeForm
            counts={stats.data}
            onDone={() => {
              setOpen(false);
              qc.clear();
              window.setTimeout(() => window.location.reload(), 900);
            }}
            onCancel={() => setOpen(false)}
            onSuccess={() => toast.success('All data deleted. Refreshing…')}
            onError={(m) => toast.error(m)}
          />
        )}
      </Modal>

      <p className="mt-8 flex items-center gap-2 text-xs text-muted">
        <Sparkles className="h-3.5 w-3.5" aria-hidden /> Signed in with full SuperNova access.
      </p>
    </>
  );
}

function WipeForm({
  counts,
  onDone,
  onCancel,
  onSuccess,
  onError,
}: {
  counts?: DataStats;
  onDone: () => void;
  onCancel: () => void;
  onSuccess: () => void;
  onError: (m: string) => void;
}) {
  const [text, setText] = useState('');
  const wipe = useMutation({
    mutationFn: () => api.post('/supernova/wipe', { confirm: text }),
    onSuccess: () => {
      onSuccess();
      onDone();
    },
    onError: (e) => onError(e instanceof ApiError ? e.message : 'Could not wipe data'),
  });
  const ready = text === WIPE_CONFIRMATION;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) wipe.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {counts && (
        <ul className="rounded-xl bg-sunken p-3 text-sm">
          {LABELS.map(({ key, label }) => (
            <li key={key} className="flex justify-between py-0.5">
              <span className="text-muted">{label}</span>
              <span className="num font-semibold">{counts[key].toLocaleString('en-IN')}</span>
            </li>
          ))}
        </ul>
      )}
      <div>
        <label htmlFor="wipe-confirm" className="field-label">
          Type <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[13px]">{WIPE_CONFIRMATION}</code> to confirm
        </label>
        <input
          id="wipe-confirm"
          className="field"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-danger" disabled={!ready || wipe.isPending}>
          {wipe.isPending ? <Spinner /> : <Trash2 className="h-4 w-4" aria-hidden />} Delete everything
        </button>
      </div>
    </form>
  );
}
