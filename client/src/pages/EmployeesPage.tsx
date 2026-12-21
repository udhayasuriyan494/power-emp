import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Pencil, Plus, Power, Search, UserPlus } from 'lucide-react';
import {
  employeeAccountSchema,
  employeeCreateSchema,
  employeeInputSchema,
  formatINR,
  PAY_CYCLE_DAYS,
  todayISO,
  type EmployeeDto,
  type EmployeeStatus,
  type OrganizationDto,
} from '@ems/shared';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../lib/api';
import { formatDate } from '../lib/format';
import { useDebounced } from '../lib/useDebounced';
import { useToast } from '../lib/toast';
import { useAuth } from '../lib/auth';
import {
  Avatar,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingRows,
  Modal,
  MoneyField,
  PageHeader,
  SelectField,
  Spinner,
  StatusChip,
  TextField,
} from '../components/ui';

type StatusFilter = 'ALL' | EmployeeStatus;

export function EmployeesPage() {
  const { isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ALL');
  const [editing, setEditing] = useState<EmployeeDto | 'new' | null>(null);
  const [accountFor, setAccountFor] = useState<EmployeeDto | null>(null);
  const [toggling, setToggling] = useState<EmployeeDto | null>(null);
  const [deleting, setDeleting] = useState<EmployeeDto | null>(null);
  const [deletingLogin, setDeletingLogin] = useState<EmployeeDto | null>(null);
  const [orgFilter, setOrgFilter] = useState('');
  const debounced = useDebounced(search);

  const list = useQuery({
    queryKey: ['employees', { search: debounced, status }],
    queryFn: () =>
      api.get<{ items: EmployeeDto[] }>('/employees', {
        search: debounced,
        status: status === 'ALL' ? undefined : status,
      }),
    placeholderData: (prev) => prev,
  });

  const toggle = useMutation({
    mutationFn: (e: EmployeeDto) =>
      api.patch(`/employees/${e.id}/status`, { status: e.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
    onSuccess: (_d, e) => {
      void qc.invalidateQueries({ queryKey: ['employees'] });
      toast.success(`${e.name} ${e.status === 'ACTIVE' ? 'deactivated' : 'reactivated'}`);
      setToggling(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Update failed'),
  });

  const orgList = useQuery({ queryKey: ['organizations'], queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'), enabled: isSuperNova });
  const allItems = list.data?.items ?? [];
  const items = orgFilter ? allItems.filter((e) => String(e.organization?.id) === orgFilter) : allItems;
  const remove = useMutation({
    mutationFn: ({ employee, account }: { employee: EmployeeDto; account: boolean }) =>
      api.delete(`/employees/${employee.id}${account ? '/account' : ''}`),
    onSuccess: () => {
      void qc.invalidateQueries();
      toast.success('Deleted');
      setDeleting(null);
      setDeletingLogin(null);
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Delete failed'),
  });

  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Employees"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus className="h-4 w-4" aria-hidden /> Add employee
          </button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            className="field pl-10"
            placeholder="Search name, code, phone…"
            aria-label="Search employees"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {isSuperNova && (
          <select className="field sm:w-56" aria-label="Filter by organization" value={orgFilter} onChange={(e) => setOrgFilter(e.target.value)}>
            <option value="">All organizations</option>
            {(orgList.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        )}
        <div className="inline-flex rounded-xl border border-line bg-surface p-1" role="group" aria-label="Filter by status">
          {(['ALL', 'ACTIVE', 'INACTIVE'] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={`min-h-[38px] rounded-lg px-4 text-sm font-medium transition-colors ${
                status === s ? 'bg-brand text-brand-on' : 'text-muted hover:text-ink'
              }`}
            >
              {s === 'ALL' ? 'All' : s.charAt(0) + s.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {list.isLoading ? (
        <LoadingRows label="Loading employees" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title={debounced || status !== 'ALL' || orgFilter ? 'No matching employees' : 'No employees yet'}
          hint={debounced || status !== 'ALL' || orgFilter ? 'Try a different search or filter.' : 'Add your first employee to start marking attendance.'}
          icon={<UserPlus className="h-6 w-6" aria-hidden />}
          action={
            !debounced && status === 'ALL' && !orgFilter ? (
              <button className="btn btn-primary" onClick={() => setEditing('new')}>
                <Plus className="h-4 w-4" aria-hidden /> Add employee
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="emp-caption">
          <table className="data-table stack-table">
            <caption id="emp-caption" className="sr-only">
              Employee directory
            </caption>
            <thead>
              <tr>
                <th scope="col">Employee</th>
                <th scope="col">Phone</th>
                <th scope="col">Place</th>
                <th scope="col">Joined</th>
                <th scope="col" className="right">
                  Daily rate
                </th>
                <th scope="col">Status</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr key={e.id}>
                  <th scope="row">
                    <div className="flex items-center gap-3">
                      <Avatar name={e.name} />
                      <div className="min-w-0 text-left">
                        <Link to={`/advances/ledger/${e.id}`} className="block truncate font-medium hover:underline">
                          {e.name}
                        </Link>
                        <span className="num text-xs text-muted">{e.empCode}{isSuperNova && e.organization ? ` · ${e.organization.name}` : ''}</span>
                        {e.loginEmail && <span className="block text-xs text-muted">{e.loginEmail}</span>}
                      </div>
                    </div>
                  </th>
                  <td data-label="Phone" className="num">
                    {e.phone}
                  </td>
                  <td data-label="Place">{e.designation}</td>
                  <td data-label="Joined">{formatDate(e.joinDate)}</td>
                  <td data-label="Daily rate" className="num right">
                    {formatINR(e.dailyRatePaise)}
                    {e.payCycleDays ? <span className="block text-xs font-normal text-muted">paid every {e.payCycleDays} days</span> : null}
                  </td>
                  <td data-label="Status">
                    <StatusChip status={e.status} />
                  </td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing(e)} aria-label={`Edit ${e.name}`}>
                        <Pencil className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Edit</span>
                      </button>
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => setAccountFor(e)}
                        aria-label={`${e.hasLogin ? 'Reset login' : 'Create login'} for ${e.name}`}
                        title={e.hasLogin ? 'Reset login' : 'Create login'}
                      >
                        <KeyRound className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Login</span>
                      </button>
                      {isSuperNova && e.hasLogin && <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeletingLogin(e)}>Delete login</button>}
                      {isSuperNova && <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeleting(e)}>Delete</button>}
                      <button
                        className="btn btn-ghost btn-sm"
                        onClick={() => (e.status === 'ACTIVE' ? setToggling(e) : toggle.mutate(e))}
                        aria-label={`${e.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'} ${e.name}`}
                      >
                        <Power className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">{e.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <EmployeeFormModal employee={editing} onClose={() => setEditing(null)} />
      <AccountModal employee={accountFor} onClose={() => setAccountFor(null)} />
      <ConfirmDialog open={deleting !== null} title="Delete employee permanently?" message={`This removes ${deleting?.name} and their login, attendance, advances and payroll, including locked records. This cannot be undone.`} confirmLabel="Delete employee" danger busy={remove.isPending} onConfirm={() => deleting && remove.mutate({ employee: deleting, account: false })} onClose={() => setDeleting(null)} />
      <ConfirmDialog open={deletingLogin !== null} title="Delete employee login?" message={`The login for ${deletingLogin?.name} will be removed; employee records will remain.`} confirmLabel="Delete login" danger busy={remove.isPending} onConfirm={() => deletingLogin && remove.mutate({ employee: deletingLogin, account: true })} onClose={() => setDeletingLogin(null)} />
      <ConfirmDialog
        open={toggling !== null}
        title="Deactivate employee?"
        message={
          <>
            <strong className="text-ink">{toggling?.name}</strong> will no longer appear in attendance or payroll generation. Past
            records are kept and you can reactivate at any time.
          </>
        }
        confirmLabel="Deactivate"
        danger
        busy={toggle.isPending}
        onConfirm={() => toggling && toggle.mutate(toggling)}
        onClose={() => setToggling(null)}
      />
    </>
  );
}

function EmployeeFormModal({ employee, onClose }: { employee: EmployeeDto | 'new' | null; onClose: () => void }) {
  const open = employee !== null;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={employee === 'new' ? 'Add employee' : 'Edit employee'}
      description={employee === 'new' ? 'An employee code is generated automatically.' : 'Rate changes apply to future payrolls only.'}
    >
      {open && <EmployeeForm employee={employee === 'new' ? null : employee} onDone={onClose} />}
    </Modal>
  );
}

function EmployeeForm({ employee, onDone }: { employee: EmployeeDto | null; onDone: () => void }) {
  const { isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState(employee?.name ?? '');
  const [phone, setPhone] = useState(employee?.phone ?? '');
  const [designation, setDesignation] = useState(employee?.designation ?? '');
  const [joinDate, setJoinDate] = useState(employee?.joinDate ?? todayISO());
  const [rate, setRate] = useState<number | null>(employee?.dailyRatePaise ?? null);
  const [payCycle, setPayCycle] = useState(employee?.payCycleDays ? String(employee.payCycleDays) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [organizationId, setOrganizationId] = useState('');
  const organizations = useQuery({ queryKey: ['organizations'], queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'), enabled: isSuperNova && !employee });

  const save = useMutation({
    mutationFn: (body: unknown) => (employee ? api.put(`/employees/${employee.id}`, body) : api.post('/employees', body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['employees'] });
      toast.success(employee ? 'Employee updated' : 'Employee added');
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save employee');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const payload = { name, phone, designation, joinDate, dailyRatePaise: rate ?? 0, payCycleDays: payCycle ? Number(payCycle) : null, ...(isSuperNova && !employee ? { organizationId: organizationId ? Number(organizationId) : undefined } : {}) };
    if (isSuperNova && !employee && !organizationId) {
      setErrors({ organizationId: 'Choose an organization' });
      return;
    }
    const parsed = (employee ? employeeInputSchema : employeeCreateSchema).safeParse(payload);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {isSuperNova && !employee && <SelectField label="Organization" value={organizationId} onChange={(e) => setOrganizationId(e.target.value)} error={errors.organizationId} required>
        <option value="">Select organization…</option>
        {(organizations.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </SelectField>}
      {organizations.isError && <ErrorState error={organizations.error} onRetry={() => void organizations.refetch()} />}
      <TextField label="Full name" name="name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} required autoFocus />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Phone" name="phone" type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} required />
        <TextField label="Place" name="designation" autoComplete="off" value={designation} onChange={(e) => setDesignation(e.target.value)} error={errors.designation} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Join date" name="joinDate" type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} error={errors.joinDate} required />
        <MoneyField label="Daily rate" valuePaise={rate} onChange={setRate} error={errors.dailyRatePaise} required />
      </div>
      <SelectField label="Payment cycle" value={payCycle} onChange={(e) => setPayCycle(e.target.value)} error={errors.payCycleDays} hint="How often payroll is generated and paid for this employee.">
        <option value="">Monthly</option>
        {PAY_CYCLE_DAYS.map((d) => <option key={d} value={d}>Every {d} days</option>)}
      </SelectField>
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} {employee ? 'Save changes' : 'Add employee'}
        </button>
      </div>
    </form>
  );
}

function AccountModal({ employee, onClose }: { employee: EmployeeDto | null; onClose: () => void }) {
  return (
    <Modal
      open={employee !== null}
      onClose={onClose}
      title={employee?.hasLogin ? 'Reset employee login' : 'Create employee login'}
      description={`${employee?.name ?? ''} can view their own attendance, advances and payslips.`}
    >
      {employee && <AccountForm employee={employee} onDone={onClose} />}
    </Modal>
  );
}

function AccountForm({ employee, onDone }: { employee: EmployeeDto; onDone: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [email, setEmail] = useState(employee.loginEmail ?? '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) => api.put(`/employees/${employee.id}/account`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['employees'] });
      toast.success('Login saved');
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save login');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = employeeAccountSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label="Email" type="email" name="email" autoComplete="off" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} required autoFocus />
      <TextField label="Password" type="password" name="new-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 8 characters." required />
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} Save login
        </button>
      </div>
    </form>
  );
}
