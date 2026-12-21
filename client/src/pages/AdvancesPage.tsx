import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, Banknote, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  advanceInputSchema,
  formatINR,
  todayISO,
  PAYMENT_MODES,
  type AdvanceDto,
  type AdvanceListResponse,
  type EmployeeDto,
  type PaymentMode,
} from '@ems/shared';
import { OrgFilter } from '../components/OrgFilter';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';
import { useToast } from '../lib/toast';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingRows,
  Modal,
  MoneyField,
  PageHeader,
  SelectField,
  Spinner,
  TextAreaField,
  TextField,
} from '../components/ui';

const MODE_LABEL: Record<PaymentMode, string> = { CASH: 'Cash', UPI: 'UPI', BANK: 'Bank' };

export function AdvancesPage() {
  const { isAdmin, isSuperNova, user } = useAuth();
  const today = todayISO();
  const toast = useToast();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [employeeId, setEmployeeId] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [editing, setEditing] = useState<AdvanceDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdvanceDto | null>(null);

  // ?new=1 comes from the dashboard quick link / app shortcut
  useEffect(() => {
    if (isAdmin && params.get('new')) {
      setEditing('new');
      params.delete('new');
      setParams(params, { replace: true });
    }
  }, [isAdmin, params, setParams]);

  const employees = useQuery({
    queryKey: ['employees', { status: 'ALL' }],
    queryFn: () => api.get<{ items: EmployeeDto[] }>('/employees'),
    enabled: isAdmin,
  });
  const list = useQuery({
    queryKey: ['advances', { employeeId, from, to, orgFilter }],
    queryFn: () => api.get<AdvanceListResponse>('/advances', { employeeId, from, to, organizationId: orgFilter }),
    placeholderData: (prev) => prev,
  });

  const remove = useMutation({
    mutationFn: (a: AdvanceDto) => api.delete(`/advances/${a.id}`),
    onSuccess: () => {
      toast.success('Advance deleted');
      void qc.invalidateQueries({ queryKey: ['advances'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete advance');
      setDeleting(null);
    },
  });

  const items = list.data?.items ?? [];
  const filtered = Boolean(employeeId || from || to || orgFilter);
  const rangeInvalid = Boolean(from && to && from > to);

  return (
    <>
      <PageHeader
        eyebrow="Payments"
        title={isAdmin ? 'Advances' : 'My advances'}
        actions={
          isAdmin ? (
            <>
              <button className="btn btn-primary" onClick={() => setEditing('new')}>
                <Plus className="h-4 w-4" aria-hidden /> Add advance
              </button>
            </>
          ) : user?.employeeId ? (
            <Link className="btn btn-secondary" to={`/advances/ledger/${user.employeeId}`}>
              <BookOpen className="h-4 w-4" aria-hidden /> Ledger
            </Link>
          ) : undefined
        }
      />

      <OrgFilter className="mb-3" value={orgFilter} onChange={(v) => { setOrgFilter(v); setEmployeeId(''); }} />
      <div className="card mb-4 grid grid-cols-2 gap-3 p-3 sm:p-4 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end">
        {isAdmin && (
          <div className="col-span-2 md:col-span-1">
            <SelectField label="Employee" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
              <option value="">All employees</option>
              {(employees.data?.items ?? []).filter((e) => !orgFilter || String(e.organization?.id) === orgFilter).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.empCode}{isSuperNova && e.organization ? ` · ${e.organization.name}` : ''})
                </option>
              ))}
            </SelectField>
          </div>
        )}
        <TextField label="From" type="date" value={from} max={to && to < today ? to : today} onChange={(e) => setFrom(e.target.value > today ? today : e.target.value)} />
        <TextField label="To" type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value > today ? today : e.target.value)} />
        {filtered && (
          <button
            className="btn btn-ghost col-span-2 md:col-span-1"
            onClick={() => {
              setEmployeeId('');
              setOrgFilter('');
              setFrom('');
              setTo('');
            }}
          >
            Clear
          </button>
        )}
      </div>

      <div className="mb-4 flex items-baseline justify-between rounded-2xl border border-line bg-brand-soft px-5 py-4">
        <span className="eyebrow !text-brand-strong">{filtered ? 'Total (filtered)' : 'Total advances'}</span>
        <span className="num font-display text-3xl font-semibold text-brand-strong" aria-live="polite">
          {formatINR(list.data?.totalPaise ?? 0)}
        </span>
      </div>

      {rangeInvalid ? (
        <ErrorState error={new ApiError(400, '“From” date must not be after “To” date')} />
      ) : list.isLoading ? (
        <LoadingRows label="Loading advances" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title={filtered ? 'No advances match these filters' : 'No advances yet'}
          hint={filtered ? 'Try widening the date range or choosing another employee.' : isAdmin ? 'Record an advance paid to an employee.' : 'You have no advances on record.'}
          icon={<Banknote className="h-6 w-6" aria-hidden />}
          action={
            isAdmin && !filtered ? (
              <button className="btn btn-primary" onClick={() => setEditing('new')}>
                <Plus className="h-4 w-4" aria-hidden /> Add advance
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="adv-caption">
          <table className="data-table stack-table">
            <caption id="adv-caption" className="sr-only">
              Advances paid
            </caption>
            <thead>
              <tr>
                <th scope="col">Paid on</th>
                {isAdmin && <th scope="col">Employee</th>}
                <th scope="col">Mode</th>
                <th scope="col">Note</th>
                <th scope="col" className="right">Amount</th>
                {isAdmin && (
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <th scope="row" className="num whitespace-nowrap">{formatDate(a.paidOn)}</th>
                  {isAdmin && (
                    <td data-label="Employee">
                      <Link to={`/advances/ledger/${a.employeeId}`} className="font-medium hover:underline">
                        {a.employee.name}
                      </Link>
                      <span className="num ml-2 text-xs text-muted">{a.employee.empCode}{isSuperNova && a.employee.organization ? ` · ${a.employee.organization.name}` : ''}</span>
                    </td>
                  )}
                  <td data-label="Mode">
                    <span className="chip chip-neutral">{MODE_LABEL[a.mode]}</span>
                  </td>
                  <td data-label="Note" className="max-w-[16rem] truncate text-muted" title={a.note ?? undefined}>
                    {a.note ?? '—'}
                  </td>
                  <td data-label="Amount" className="num right font-semibold">{formatINR(a.amountPaise)}</td>
                  {isAdmin && (
                    <td>
                      <div className="flex justify-end gap-1">
                        {a.locked && (
                          <span className="chip chip-brand" title="Payroll locked for this month">
                            <Lock className="h-3 w-3" aria-hidden /> Locked
                          </span>
                        )}
                        {(!a.locked || isSuperNova) && (
                          <button className="btn btn-ghost btn-sm" onClick={() => setEditing(a)} aria-label={`Edit advance of ${formatINR(a.amountPaise)} to ${a.employee.name}`}>
                            <Pencil className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Edit</span>
                          </button>
                        )}
                        {(!a.locked || isSuperNova) && (
                          <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeleting(a)} aria-label={`Delete advance of ${formatINR(a.amountPaise)} to ${a.employee.name}`}>
                            <Trash2 className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add advance' : 'Edit advance'} description="Advances are deducted from that month’s payroll.">
        {editing !== null && <AdvanceForm advance={editing === 'new' ? null : editing} employees={employees.data?.items ?? []} onDone={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this advance?"
        message={
          deleting && (
            <>
              <strong className="text-ink">{formatINR(deleting.amountPaise)}</strong> paid to <strong className="text-ink">{deleting.employee.name}</strong> on {formatDate(deleting.paidOn)} will be removed. {deleting.locked && 'The locked payroll snapshot will not be recalculated.'}
            </>
          )
        }
        confirmLabel="Delete"
        danger
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    </>
  );
}

function AdvanceForm({ advance, employees, onDone }: { advance: AdvanceDto | null; employees: EmployeeDto[]; onDone: () => void }) {
  const { isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const options = useMemo(
    () => employees.filter((e) => isSuperNova || e.status === 'ACTIVE' || e.id === advance?.employeeId),
    [employees, advance, isSuperNova],
  );
  const [employeeId, setEmployeeId] = useState(advance ? String(advance.employeeId) : '');
  const [amount, setAmount] = useState<number | null>(advance?.amountPaise ?? null);
  const [paidOn, setPaidOn] = useState(advance?.paidOn ?? todayISO());
  const [mode, setMode] = useState<PaymentMode>(advance?.mode ?? 'CASH');
  const [note, setNote] = useState(advance?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) => (advance ? api.put(`/advances/${advance.id}`, body) : api.post('/advances', body)),
    onSuccess: () => {
      toast.success(advance ? 'Advance updated' : 'Advance recorded');
      void qc.invalidateQueries({ queryKey: ['advances'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save advance');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = advanceInputSchema.safeParse({
      employeeId: employeeId ? Number(employeeId) : undefined,
      amountPaise: amount ?? 0,
      paidOn,
      mode,
      note,
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <SelectField label="Employee" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} error={errors.employeeId} required>
        <option value="">Select employee…</option>
        {options.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name} ({e.empCode}{isSuperNova && e.organization ? ` · ${e.organization.name}` : ''})
          </option>
        ))}
      </SelectField>
      {isSuperNova && <p className="text-sm text-muted">Changes to locked months do not recalculate existing payroll snapshots.</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField label="Amount" valuePaise={amount} onChange={setAmount} error={errors.amountPaise} required autoFocus={!advance} />
        <TextField label="Paid on" type="date" value={paidOn} max={todayISO()} onChange={(e) => setPaidOn(e.target.value > todayISO() ? todayISO() : e.target.value)} error={errors.paidOn} required />
      </div>
      <SelectField label="Mode" value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} error={errors.mode}>
        {PAYMENT_MODES.map((m) => (
          <option key={m} value={m}>
            {MODE_LABEL[m]}
          </option>
        ))}
      </SelectField>
      <TextAreaField label="Note (optional)" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} error={errors.note} />
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} {advance ? 'Save changes' : 'Add advance'}
        </button>
      </div>
    </form>
  );
}
