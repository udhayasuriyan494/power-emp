import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Pencil, Plus, Search, Trash2, Wallet } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  expenseInputSchema,
  formatINR,
  siteInputSchema,
  todayISO,
  type ExpenseCategory,
  type ExpenseDto,
  type ExpenseListResponse,
  type SiteDto,
  type OrganizationDto,
} from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';
import { useDebounced } from '../lib/useDebounced';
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
  TextField,
} from '../components/ui';

const CATEGORY_LABEL: Record<ExpenseCategory, string> = {
  MATERIALS: 'Materials',
  TRANSPORT: 'Transport',
  FUEL: 'Fuel',
  UTILITIES: 'Utilities',
  RENT: 'Rent',
  MAINTENANCE: 'Maintenance',
  FOOD: 'Food',
  OFFICE: 'Office',
  OTHER: 'Other',
};

const ALL_SITES = 'all';
const SITE_KEY = 'ledger:expenseSite';

const readStoredSite = () => {
  try {
    return localStorage.getItem(SITE_KEY) ?? '';
  } catch {
    return '';
  }
};

export function ExpensesPage() {
  const { isSuperNova } = useAuth();
  const today = todayISO();
  const toast = useToast();
  const qc = useQueryClient();
  // '' until the site list arrives and a current site is picked
  const [siteId, setSiteId] = useState('');
  const [category, setCategory] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<ExpenseDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<ExpenseDto | null>(null);
  const [addingSite, setAddingSite] = useState(false);
  const [editingSite, setEditingSite] = useState<SiteDto | null>(null);
  const [deletingSite, setDeletingSite] = useState<SiteDto | null>(null);
  const debouncedSearch = useDebounced(search);

  const sites = useQuery({ queryKey: ['sites'], queryFn: () => api.get<{ items: SiteDto[] }>('/sites') });
  const siteList = sites.data?.items ?? [];

  // Current site: the last one used on this device, otherwise the first site
  useEffect(() => {
    if (!sites.data || siteId) return;
    const stored = readStoredSite();
    const valid = stored === ALL_SITES || siteList.some((s) => String(s.id) === stored);
    setSiteId(isSuperNova ? ALL_SITES : valid ? stored : siteList[0] ? String(siteList[0].id) : '');
  }, [sites.data, siteList, siteId, isSuperNova]);

  const chooseSite = (value: string) => {
    setSiteId(value);
    try {
      localStorage.setItem(SITE_KEY, value);
    } catch {
      // preference just isn't remembered
    }
  };

  const rangeInvalid = Boolean(from && to && from > to);
  const list = useQuery({
    queryKey: ['expenses', { siteId, category, from, to, search: debouncedSearch }],
    queryFn: () =>
      api.get<ExpenseListResponse>('/expenses', {
        siteId: siteId === ALL_SITES ? undefined : siteId,
        category,
        from,
        to,
        search: debouncedSearch,
      }),
    enabled: Boolean(siteId) && !rangeInvalid,
    placeholderData: (prev) => prev,
  });

  const remove = useMutation({
    mutationFn: (x: ExpenseDto) => api.delete(`/expenses/${x.id}`),
    onSuccess: () => {
      toast.success('Expense deleted');
      void qc.invalidateQueries({ queryKey: ['expenses'] });
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete expense');
      setDeleting(null);
    },
  });
  const removeSite = useMutation({
    mutationFn: (s: SiteDto) => api.delete(`/sites/${s.id}`),
    onSuccess: () => {
      setSiteId('');
      setDeletingSite(null);
      void qc.invalidateQueries();
      toast.success('Site deleted');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Could not delete site'),
  });

  const items = list.data?.items ?? [];
  const extraFilters = Boolean(category || from || to || debouncedSearch);
  const currentSite = siteList.find((s) => String(s.id) === siteId);
  const scopeLabel = siteId === ALL_SITES ? 'all sites' : (currentSite?.name ?? '');
  const filtered = extraFilters || siteId === ALL_SITES;
  const noSites = sites.isSuccess && siteList.length === 0;

  const clearFilters = () => {
    setCategory('');
    setFrom('');
    setTo('');
    setSearch('');
  };

  return (
    <>
      <PageHeader
        eyebrow="Company"
        title="Company expense"
        actions={
          <>
            <button className="btn btn-secondary" onClick={() => setAddingSite(true)}>
              <MapPin className="h-4 w-4" aria-hidden /> New site
            </button>
            {isSuperNova && currentSite && <button className="btn btn-secondary" onClick={() => setEditingSite(currentSite)}>Edit site</button>}
            {isSuperNova && currentSite && <button className="btn btn-secondary" onClick={() => setDeletingSite(currentSite)}>Delete site</button>}
            <button className="btn btn-primary" onClick={() => setEditing('new')} disabled={noSites || !sites.isSuccess}>
              <Plus className="h-4 w-4" aria-hidden /> Add expense
            </button>
          </>
        }
      />

      {sites.isLoading ? (
        <LoadingRows label="Loading sites" />
      ) : sites.isError ? (
        <ErrorState error={sites.error} onRetry={() => void sites.refetch()} />
      ) : noSites ? (
        <EmptyState
          title="Add your first site"
          hint="Expenses are logged against a site. Create one to start recording."
          icon={<MapPin className="h-6 w-6" aria-hidden />}
          action={
            <button className="btn btn-primary" onClick={() => setAddingSite(true)}>
              <Plus className="h-4 w-4" aria-hidden /> New site
            </button>
          }
        />
      ) : (
        <>
          <div className="card mb-4 grid grid-cols-2 gap-3 p-3 sm:p-4 lg:grid-cols-[1fr_1fr_1fr_1fr_1.2fr_auto] lg:items-end">
            <div className="col-span-2 lg:col-span-1">
              <SelectField label="Site" value={siteId} onChange={(e) => chooseSite(e.target.value)}>
                <option value={ALL_SITES}>All sites</option>
                {siteList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}{isSuperNova && s.organization ? ` · ${s.organization.name}` : ''}
                  </option>
                ))}
              </SelectField>
            </div>
            <div className="col-span-2 lg:col-span-1">
              <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All categories</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </SelectField>
            </div>
            <TextField label="From" type="date" value={from} max={to && to < today ? to : today} onChange={(e) => setFrom(e.target.value > today ? today : e.target.value)} />
            <TextField label="To" type="date" value={to} min={from || undefined} max={today} onChange={(e) => setTo(e.target.value > today ? today : e.target.value)} />
            <div className="col-span-2 lg:col-span-1">
              <label htmlFor="expense-search" className="field-label">
                Search
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  id="expense-search"
                  type="search"
                  className="field pl-10"
                  placeholder="Description…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            {extraFilters && (
              <button className="btn btn-ghost col-span-2 lg:col-span-1" onClick={clearFilters}>
                Clear
              </button>
            )}
          </div>

          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-2xl border border-line bg-brand-soft px-5 py-4">
            <div>
              <span className="eyebrow !text-brand-strong">{filtered ? 'Total (filtered)' : 'Total expenses'}</span>
              <p className="text-xs text-brand-strong/80">
                {scopeLabel && <>{scopeLabel} · </>}
                {items.length} {items.length === 1 ? 'expense' : 'expenses'}
              </p>
            </div>
            <span className="num font-display text-3xl font-semibold text-brand-strong" aria-live="polite">
              {formatINR(list.data?.totalPaise ?? 0)}
            </span>
          </div>

          {rangeInvalid ? (
            <ErrorState error={new ApiError(400, '“From” date must not be after “To” date')} />
          ) : !siteId || list.isLoading ? (
            <LoadingRows label="Loading expenses" />
          ) : list.isError ? (
            <ErrorState error={list.error} onRetry={() => void list.refetch()} />
          ) : items.length === 0 ? (
            <EmptyState
              title={extraFilters ? 'No expenses match these filters' : 'No expenses yet'}
              hint={extraFilters ? 'Try widening the date range or clearing the search.' : `Nothing has been logged for ${scopeLabel} yet.`}
              icon={<Wallet className="h-6 w-6" aria-hidden />}
              action={
                !extraFilters ? (
                  <button className="btn btn-primary" onClick={() => setEditing('new')}>
                    <Plus className="h-4 w-4" aria-hidden /> Add expense
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="exp-caption">
              <table className="data-table stack-table">
                <caption id="exp-caption" className="sr-only">
                  Company expenses
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Date</th>
                    <th scope="col">Site</th>
                    <th scope="col">Category</th>
                    <th scope="col">Description</th>
                    <th scope="col" className="right">
                      Amount
                    </th>
                    <th scope="col">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((x) => (
                    <tr key={x.id}>
                      <th scope="row" className="num whitespace-nowrap">
                        {formatDate(x.spentOn)}
                      </th>
                      <td data-label="Site">{x.site.name}{isSuperNova && x.site.organization ? ` · ${x.site.organization.name}` : ''}</td>
                      <td data-label="Category">
                        <span className="chip chip-neutral">{CATEGORY_LABEL[x.category]}</span>
                      </td>
                      <td data-label="Description" className="max-w-[20rem] truncate" title={x.description}>
                        {x.description}
                      </td>
                      <td data-label="Amount" className="num right font-semibold">
                        {formatINR(x.amountPaise)}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1">
                          <button className="btn btn-ghost btn-sm" onClick={() => setEditing(x)} aria-label={`Edit expense ${x.description}`}>
                            <Pencil className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Edit</span>
                          </button>
                          <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeleting(x)} aria-label={`Delete expense ${x.description}`}>
                            <Trash2 className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add expense' : 'Edit expense'}
        description="Assigned to the current site by default; pick another site if it belongs elsewhere."
      >
        {editing !== null && (
          <ExpenseForm
            expense={editing === 'new' ? null : editing}
            sites={siteList}
            defaultSiteId={currentSite ? String(currentSite.id) : siteList[0] ? String(siteList[0].id) : ''}
            onDone={() => setEditing(null)}
          />
        )}
      </Modal>
      <Modal open={addingSite} onClose={() => setAddingSite(false)} title="New site" description="Sites group expenses by location or project.">
        {addingSite && (
          <SiteForm
            onDone={(site) => {
              setAddingSite(false);
              if (site) chooseSite(String(site.id));
            }}
          />
        )}
      </Modal>
      <Modal open={editingSite !== null} onClose={() => setEditingSite(null)} title="Edit site">
        {editingSite && <SiteForm site={editingSite} onDone={() => setEditingSite(null)} />}
      </Modal>
      <ConfirmDialog open={deletingSite !== null} title="Delete site permanently?" message={`Deleting ${deletingSite?.name} also permanently deletes all its expenses.`} confirmLabel="Delete site" danger busy={removeSite.isPending} onConfirm={() => deletingSite && removeSite.mutate(deletingSite)} onClose={() => setDeletingSite(null)} />
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this expense?"
        message={
          deleting && (
            <>
              <strong className="text-ink">{formatINR(deleting.amountPaise)}</strong> for <strong className="text-ink">{deleting.description}</strong> at{' '}
              {deleting.site.name} on {formatDate(deleting.spentOn)} will be removed.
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

function ExpenseForm({
  expense,
  sites,
  defaultSiteId,
  onDone,
}: {
  expense: ExpenseDto | null;
  sites: SiteDto[];
  defaultSiteId: string;
  onDone: () => void;
}) {
  const { isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [siteId, setSiteId] = useState(expense ? String(expense.siteId) : defaultSiteId);
  const [category, setCategory] = useState<string>(expense?.category ?? '');
  const [description, setDescription] = useState(expense?.description ?? '');
  const [amount, setAmount] = useState<number | null>(expense?.amountPaise ?? null);
  const [spentOn, setSpentOn] = useState(expense?.spentOn ?? todayISO());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) =>
      expense ? api.put<{ expense: ExpenseDto }>(`/expenses/${expense.id}`, body) : api.post<{ expense: ExpenseDto }>('/expenses', body),
    onSuccess: ({ expense: saved }) => {
      toast.success(`${expense ? 'Expense updated' : 'Expense added'} · ${saved.site.name}`);
      void qc.invalidateQueries({ queryKey: ['expenses'] });
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save expense');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = expenseInputSchema.safeParse({
      siteId: siteId ? Number(siteId) : undefined,
      category: category || undefined,
      description,
      amountPaise: amount ?? 0,
      spentOn,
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
      <SelectField label="Site" value={siteId} onChange={(e) => setSiteId(e.target.value)} error={errors.siteId} required>
        <option value="">Select site…</option>
        {sites.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}{isSuperNova && s.organization ? ` · ${s.organization.name}` : ''}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value)} error={errors.category} required>
          <option value="">Select category…</option>
          {EXPENSE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </SelectField>
        <TextField label="Date" type="date" value={spentOn} max={todayISO()} onChange={(e) => setSpentOn(e.target.value > todayISO() ? todayISO() : e.target.value)} error={errors.spentOn} required />
      </div>
      <TextField label="Description" autoComplete="off" value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} error={errors.description} required autoFocus={!expense} />
      <MoneyField label="Amount" valuePaise={amount} onChange={setAmount} error={errors.amountPaise} required />
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} {expense ? 'Save changes' : 'Add expense'}
        </button>
      </div>
    </form>
  );
}

function SiteForm({ onDone, site }: { onDone: (site?: SiteDto) => void; site?: SiteDto }) {
  const { isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState(site?.name ?? '');
  const [error, setError] = useState<string>();
  const [organizationId, setOrganizationId] = useState('');
  const organizations = useQuery({ queryKey: ['organizations'], queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'), enabled: isSuperNova && !site });

  const save = useMutation({
    mutationFn: (body: unknown) => site ? api.put<{ site: SiteDto }>(`/sites/${site.id}`, body) : api.post<{ site: SiteDto }>('/sites', body),
    onSuccess: async ({ site }) => {
      await qc.invalidateQueries({ queryKey: ['sites'] });
      toast.success(`Site “${site.name}” saved`);
      void qc.invalidateQueries({ queryKey: ['expenses'] });
      onDone(site);
    },
    onError: (err) => {
      if (err instanceof ApiError && (err.fieldErrors.name || err.status === 409)) setError(err.fieldErrors.name ?? err.message);
      else toast.error(err instanceof ApiError ? err.message : 'Could not add site');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (isSuperNova && !site && !organizationId) {
      setError('Choose an organization');
      return;
    }
    const parsed = siteInputSchema.safeParse({ name, ...(isSuperNova && !site ? { organizationId: Number(organizationId) } : {}) });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {isSuperNova && !site && <SelectField label="Organization" value={organizationId} onChange={(e) => setOrganizationId(e.target.value)} required>
        <option value="">Select organization…</option>
        {(organizations.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </SelectField>}
      {organizations.isError && <ErrorState error={organizations.error} onRetry={() => void organizations.refetch()} />}
      <TextField label="Site name" autoComplete="off" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} error={error} required autoFocus />
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={() => onDone()}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} {site ? 'Save site' : 'Add site'}
        </button>
      </div>
    </form>
  );
}
