import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Download, FileText, Lock, Receipt, RefreshCw, Trash2, Wallet } from 'lucide-react';
import { formatINR, monthLabel, monthOf, todayISO, type PayrollDto, type PayrollListResponse } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDays } from '../lib/format';
import { useToast } from '../lib/toast';
import { Avatar, ConfirmDialog, EmptyState, ErrorState, LoadingRows, MonthPicker, PageHeader, Spinner, StatusChip } from '../components/ui';

type Pending = null | 'generate' | 'lock' | 'pay';

export function PayrollPage() {
  const { isAdmin, isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const now = monthOf(todayISO());
  const month = Number(params.get('month')) || now.month;
  const year = Number(params.get('year')) || now.year;
  const [confirm, setConfirm] = useState<Pending>(null);
  const [removing, setRemoving] = useState<PayrollDto | 'month' | null>(null);

  const payroll = useQuery({
    queryKey: ['payroll', year, month],
    queryFn: () => api.get<PayrollListResponse>('/payroll', { month, year }),
  });

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['payroll'] });
    void qc.invalidateQueries({ queryKey: ['attendance'] });
    void qc.invalidateQueries({ queryKey: ['advances'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };
  const onError = (err: unknown) => toast.error(err instanceof ApiError ? err.message : 'Something went wrong');

  const generate = useMutation({
    mutationFn: () => api.post<{ generated: number; skipped: number }>('/payroll/generate', { month, year }),
    onSuccess: (r) => {
      toast.success(`Payroll generated for ${r.generated} employee${r.generated === 1 ? '' : 's'}${r.skipped ? ` (${r.skipped} locked, kept as is)` : ''}`);
      refresh();
      setConfirm(null);
    },
    onError: (e) => {
      onError(e);
      setConfirm(null);
    },
  });

  const bulk = useMutation({
    mutationFn: async (action: 'lock' | 'pay') => {
      const from = action === 'lock' ? 'DRAFT' : 'LOCKED';
      const rows = (payroll.data?.items ?? []).filter((p) => p.status === from);
      for (const p of rows) await api.patch(`/payroll/${p.id}/${action}`);
      return { action, count: rows.length };
    },
    onSuccess: ({ action, count }) => {
      toast.success(action === 'lock' ? `Locked ${count} payroll${count === 1 ? '' : 's'}` : `Marked ${count} as paid`);
      refresh();
      setConfirm(null);
    },
    onError: (e) => {
      onError(e);
      refresh();
      setConfirm(null);
    },
  });

  const single = useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'lock' | 'pay' }) => api.patch(`/payroll/${id}/${action}`),
    onSuccess: (_d, v) => {
      toast.success(v.action === 'lock' ? 'Payroll locked' : 'Marked as paid');
      refresh();
    },
    onError,
  });

  const remove = useMutation({
    mutationFn: (target: PayrollDto | 'month') =>
      target === 'month' ? api.delete(`/payroll/month?month=${month}&year=${year}`) : api.delete(`/payroll/${target.id}`),
    onSuccess: () => {
      toast.success('Payroll deleted');
      refresh();
      setRemoving(null);
    },
    onError: (e) => {
      onError(e);
      setRemoving(null);
    },
  });

  const exportCsv = useMutation({
    mutationFn: () => api.download('/payroll/export', { month, year }, `payroll-${year}-${String(month).padStart(2, '0')}.csv`),
    onError,
  });

  const data = payroll.data;
  const items = data?.items ?? [];
  const draftCount = items.filter((p) => p.status === 'DRAFT').length;
  const lockedCount = items.filter((p) => p.status === 'LOCKED').length;
  const label = monthLabel(year, month);

  const confirmCopy = useMemo(() => {
    if (confirm === 'generate') {
      return {
        title: items.length ? 'Regenerate payroll?' : 'Generate payroll?',
        body: items.length
          ? `Draft payrolls for ${label} are recalculated from the latest attendance, advances and rates. Locked or paid payrolls are not changed.`
          : `Payroll for ${label} is calculated for all active employees from attendance and advances.`,
        cta: items.length ? 'Regenerate' : 'Generate',
        danger: false,
      };
    }
    if (confirm === 'lock') {
      return { title: 'Lock payroll?', body: `Locking ${draftCount} draft payroll${draftCount === 1 ? '' : 's'} freezes attendance and advances for ${label}. This can’t be undone.`, cta: 'Lock payroll', danger: true };
    }
    return { title: 'Mark as paid?', body: `${lockedCount} locked payroll${lockedCount === 1 ? '' : 's'} for ${label} will be marked as paid.`, cta: 'Mark paid', danger: false };
  }, [confirm, items.length, label, draftCount, lockedCount]);

  const busy = generate.isPending || bulk.isPending;

  return (
    <>
      <PageHeader
        eyebrow={isAdmin ? 'Monthly settlement' : 'My payslips'}
        title="Payroll"
        actions={<MonthPicker month={month} year={year} onChange={(v) => setParams({ month: String(v.month), year: String(v.year) })} />}
      >
        {data && (
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            {label} <StatusChip status={data.status} />
          </p>
        )}
      </PageHeader>

      {isAdmin && (
        <div className="no-print mb-4 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => setConfirm('generate')} disabled={busy || (items.length > 0 && draftCount === 0)}>
            <RefreshCw className="h-4 w-4" aria-hidden /> {items.length ? 'Regenerate' : 'Generate payroll'}
          </button>
          {draftCount > 0 && (
            <button className="btn btn-secondary" onClick={() => setConfirm('lock')} disabled={busy}>
              <Lock className="h-4 w-4" aria-hidden /> Lock all
            </button>
          )}
          {lockedCount > 0 && (
            <button className="btn btn-secondary" onClick={() => setConfirm('pay')} disabled={busy}>
              <CheckCheck className="h-4 w-4" aria-hidden /> Mark all paid
            </button>
          )}
          {items.length > 0 && (
            <button className="btn btn-secondary" onClick={() => exportCsv.mutate()} disabled={exportCsv.isPending}>
              {exportCsv.isPending ? <Spinner /> : <Download className="h-4 w-4" aria-hidden />} Export CSV
            </button>
          )}
          {isSuperNova && items.length > 0 && (
            <button className="btn btn-secondary text-absent" onClick={() => setRemoving('month')} disabled={busy || remove.isPending}>
              <Trash2 className="h-4 w-4" aria-hidden /> Delete month
            </button>
          )}
        </div>
      )}

      {payroll.isLoading ? (
        <LoadingRows label="Loading payroll" />
      ) : payroll.isError ? (
        <ErrorState error={payroll.error} onRetry={() => void payroll.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title={isAdmin ? `No payroll for ${label}` : 'No payslips for this month'}
          hint={isAdmin ? 'Generate payroll to calculate pay for all active employees.' : 'Payslips appear here once your employer finalises the month.'}
          icon={<Receipt className="h-6 w-6" aria-hidden />}
          action={isAdmin ? <button className="btn btn-primary" onClick={() => setConfirm('generate')}><RefreshCw className="h-4 w-4" aria-hidden /> Generate payroll</button> : undefined}
        />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="pay-caption">
          <table className="data-table compact stack-table">
            <caption id="pay-caption" className="sr-only">Payroll for {label}</caption>
            <thead>
              <tr>
                <th scope="col">Employee</th>
                <th scope="col" className="right">Days</th>
                <th scope="col" className="right">Rate</th>
                <th scope="col" className="right">Gross</th>
                <th scope="col" className="right">Advances</th>
                <th scope="col" className="right">Carry fwd</th>
                <th scope="col" className="right">Net</th>
                <th scope="col" className="right">Payable</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <PayrollRow key={p.id} p={p} isAdmin={isAdmin} onAction={(action) => single.mutate({ id: p.id, action })} onDelete={isSuperNova ? () => setRemoving(p) : undefined} busy={single.isPending} />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total · {items.length}</th>
                <td data-label="Days" className="num right">{formatDays(data!.totals.presentDays)}</td>
                <td data-label="Rate" className="right" aria-hidden>—</td>
                <td data-label="Gross" className="num right">{formatINR(data!.totals.grossPaise)}</td>
                <td data-label="Advances" className="num right">{formatINR(data!.totals.advanceTotalPaise)}</td>
                <td data-label="Carry fwd" className="num right">{formatINR(data!.totals.carryForwardPaise)}</td>
                <td data-label="Net" className="num right">{formatINR(data!.totals.netPaise)}</td>
                <td data-label="Payable" className="num right">{formatINR(data!.totals.payablePaise)}</td>
                <td /><td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={confirm !== null}
        title={confirmCopy.title}
        message={confirmCopy.body}
        confirmLabel={confirmCopy.cta}
        danger={confirmCopy.danger}
        busy={busy}
        onConfirm={() => (confirm === 'generate' ? generate.mutate() : confirm && bulk.mutate(confirm))}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={removing !== null}
        title={removing === 'month' ? `Delete ${label} payroll?` : 'Delete this payroll?'}
        message={
          removing === 'month'
            ? `All ${items.length} payroll row${items.length === 1 ? '' : 's'} for ${label} will be permanently deleted, whatever their status. Attendance and advances are not affected.`
            : removing
              ? `${removing.employee.name}’s ${label} payroll (${removing.status.toLowerCase()}) will be permanently deleted. Attendance and advances are not affected.`
              : ''
        }
        confirmLabel="Delete permanently"
        danger
        busy={remove.isPending}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
    </>
  );
}

function PayrollRow({ p, isAdmin, onAction, onDelete, busy }: { p: PayrollDto; isAdmin: boolean; onAction: (a: 'lock' | 'pay') => void; onDelete?: () => void; busy: boolean }) {
  const negative = p.netPaise < 0;
  return (
    <tr>
      <th scope="row">
        <div className="flex items-center gap-3">
          <Avatar name={p.employee.name} />
          <div className="min-w-0 text-left">
            <p className="truncate font-medium">{p.employee.name}</p>
            <p className="num text-xs font-normal text-muted">{p.employee.empCode}</p>
          </div>
        </div>
      </th>
      <td data-label="Days" className="num right">{formatDays(p.presentDays)}</td>
      <td data-label="Rate" className="num right">{formatINR(p.dailyRateSnapshotPaise)}</td>
      <td data-label="Gross" className="num right">{formatINR(p.grossPaise)}</td>
      <td data-label="Advances" className="num right">{formatINR(p.advanceTotalPaise)}</td>
      <td data-label="Carry fwd" className="num right">{p.carryForwardPaise ? formatINR(p.carryForwardPaise) : '—'}</td>
      <td data-label="Net" className={`num right ${negative ? 'font-semibold text-absent' : ''}`}>
        {formatINR(p.netPaise)}
        {negative && <span className="block text-[11px] font-normal">carries forward</span>}
      </td>
      <td data-label="Payable" className="num right font-semibold">{formatINR(p.payablePaise)}</td>
      <td data-label="Status"><StatusChip status={p.status} /></td>
      <td>
        <div className="flex justify-end gap-1">
          <Link className="btn btn-ghost btn-sm" to={`/payroll/${p.id}/payslip`} aria-label={`Payslip for ${p.employee.name}`} title="Payslip">
            <FileText className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Payslip</span>
          </Link>
          {isAdmin && p.status === 'DRAFT' && (
            <button className="btn btn-ghost btn-sm" onClick={() => onAction('lock')} disabled={busy} aria-label={`Lock payroll for ${p.employee.name}`}>
              <Lock className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Lock</span>
            </button>
          )}
          {isAdmin && p.status === 'LOCKED' && (
            <button className="btn btn-ghost btn-sm" onClick={() => onAction('pay')} disabled={busy} aria-label={`Mark ${p.employee.name} as paid`}>
              <Wallet className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Paid</span>
            </button>
          )}
          {onDelete && (
            <button className="btn btn-ghost btn-sm text-absent" onClick={onDelete} aria-label={`Delete payroll for ${p.employee.name}`} title="Delete payroll">
              <Trash2 className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Delete</span>
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
