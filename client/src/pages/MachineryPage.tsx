import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { OrgFilter } from '../components/OrgFilter';
import { ArrowLeft, FileText, Pencil, Plus, Printer, Search, Trash2, Wallet } from 'lucide-react';
import {
  RENTAL_UNITS,
  formatINR,
  machineryPaymentSchema,
  machineryRentalInputSchema,
  todayISO,
  type MachineryListResponse,
  type MachineryRentalDto,
  type OrganizationDto,
  type RentalUnit,
} from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';
import { useDebounced } from '../lib/useDebounced';
import { useToast } from '../lib/toast';
import { ConfirmDialog, EmptyState, ErrorState, LoadingRows, Modal, MoneyField, PageHeader, SelectField, Spinner, TextAreaField, TextField } from '../components/ui';

const UNIT_LABEL: Record<RentalUnit, string> = { HOUR: 'hour', DAY: 'day' };
const qtyText = (r: Pick<MachineryRentalDto, 'quantity' | 'unit'>) => `${r.quantity} ${UNIT_LABEL[r.unit]}${r.quantity === 1 ? '' : 's'}`;

function PaymentChip({ r }: { r: MachineryRentalDto }) {
  if (r.balancePaise <= 0) return <span className="chip chip-present">Paid</span>;
  if (r.paidPaise > 0) return <span className="chip chip-neutral">Partial</span>;
  return <span className="chip chip-absent">Unpaid</span>;
}

export function MachineryPage() {
  const { isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [payment, setPayment] = useState('');
  const [orgFilter, setOrgFilter] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [editing, setEditing] = useState<MachineryRentalDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<MachineryRentalDto | null>(null);
  const [paying, setPaying] = useState<MachineryRentalDto | null>(null);
  const [billId, setBillId] = useState<number | null>(null);
  const debouncedSearch = useDebounced(search);

  const rangeInvalid = Boolean(from && to && from > to);
  const list = useQuery({
    queryKey: ['machinery', { search: debouncedSearch, payment, from, to, orgFilter }],
    queryFn: () => api.get<MachineryListResponse>('/machinery', { search: debouncedSearch, payment, from, to, organizationId: orgFilter }),
    enabled: !rangeInvalid,
    placeholderData: (prev) => prev,
  });

  const remove = useMutation({
    mutationFn: (r: MachineryRentalDto) => api.delete(`/machinery/${r.id}`),
    onSuccess: () => {
      toast.success('Rental deleted');
      void qc.invalidateQueries({ queryKey: ['machinery'] });
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete rental');
      setDeleting(null);
    },
  });

  const items = list.data?.items ?? [];
  const totals = list.data?.totals ?? { amountPaise: 0, paidPaise: 0, balancePaise: 0 };
  const bill = billId === null ? null : items.find((r) => r.id === billId) ?? null;
  const filtered = Boolean(search || payment || from || to || orgFilter);

  if (bill) return <BillView rental={bill} onBack={() => setBillId(null)} />;

  return (
    <>
      <PageHeader
        eyebrow="Equipment on hire"
        title="Machinery Rental"
        actions={
          <button className="btn btn-primary" onClick={() => setEditing('new')}>
            <Plus className="h-4 w-4" aria-hidden /> New rental
          </button>
        }
      />

      <OrgFilter className="mb-3" value={orgFilter} onChange={setOrgFilter} />
      <div className="no-print mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input className="field pl-10" type="search" placeholder="Search machine, customer or bill no." aria-label="Search rentals" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="field" aria-label="Payment status" value={payment} onChange={(e) => setPayment(e.target.value)}>
          <option value="">All payments</option>
          <option value="UNPAID">Unpaid</option>
          <option value="PARTIAL">Partly paid</option>
          <option value="PAID">Paid</option>
        </select>
        <input className="field" type="date" aria-label="From date" value={from} max={todayISO()} onChange={(e) => setFrom(e.target.value > todayISO() ? todayISO() : e.target.value)} />
        <input className="field" type="date" aria-label="To date" value={to} max={todayISO()} onChange={(e) => setTo(e.target.value > todayISO() ? todayISO() : e.target.value)} />
      </div>

      <div className="mb-4 grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-line bg-line text-center">
        {([['Billed', totals.amountPaise], ['Received', totals.paidPaise], ['Balance due', totals.balancePaise]] as const).map(([label, value]) => (
          <div key={label} className="bg-brand-soft px-3 py-4">
            <span className="eyebrow !text-brand-strong">{label}</span>
            <p className="num font-display text-xl font-semibold text-brand-strong sm:text-2xl">{formatINR(value)}</p>
          </div>
        ))}
      </div>

      {rangeInvalid ? (
        <ErrorState error={new ApiError(400, '“From” date must not be after “To” date')} />
      ) : list.isLoading ? (
        <LoadingRows label="Loading rentals" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title={filtered ? 'No rentals match these filters' : 'No machinery rentals yet'}
          hint={filtered ? 'Try widening the dates or clearing the search.' : 'Add a rental to raise a bill for the customer.'}
          icon={<Wallet className="h-6 w-6" aria-hidden />}
          action={!filtered ? <button className="btn btn-primary" onClick={() => setEditing('new')}><Plus className="h-4 w-4" aria-hidden /> New rental</button> : undefined}
        />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="mr-caption">
          <table className="data-table stack-table">
            <caption id="mr-caption" className="sr-only">Machinery rentals</caption>
            <thead>
              <tr>
                <th scope="col">Bill</th>
                <th scope="col">Machine</th>
                <th scope="col">Customer</th>
                <th scope="col">Used</th>
                <th scope="col" className="right">Amount</th>
                <th scope="col" className="right">Balance</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    <span className="num block font-medium">{r.billNo}</span>
                    <span className="text-xs font-normal text-muted">{formatDate(r.startDate)}{isSuperNova ? ` · ${r.organization.name}` : ''}</span>
                  </th>
                  <td data-label="Machine">{r.machine}</td>
                  <td data-label="Customer">{r.party}</td>
                  <td data-label="Used" className="num">{qtyText(r)} @ {formatINR(r.ratePaise)}</td>
                  <td data-label="Amount" className="num right font-semibold">{formatINR(r.amountPaise)}</td>
                  <td data-label="Balance" className="num right">{formatINR(r.balancePaise)}</td>
                  <td data-label="Status"><PaymentChip r={r} /></td>
                  <td>
                    <div className="flex flex-wrap justify-end gap-1">
                      <button className="btn btn-ghost btn-sm" onClick={() => setBillId(r.id)} aria-label={`View bill ${r.billNo}`}>
                        <FileText className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Bill</span>
                      </button>
                      {r.balancePaise > 0 && (
                        <button className="btn btn-ghost btn-sm" onClick={() => setPaying(r)} aria-label={`Record payment for ${r.billNo}`}>
                          <Wallet className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Payment</span>
                        </button>
                      )}
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing(r)} aria-label={`Edit ${r.billNo}`}>
                        <Pencil className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Edit</span>
                      </button>
                      <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeleting(r)} aria-label={`Delete ${r.billNo}`}>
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

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'New rental' : 'Edit rental'} description="The bill amount is rate × hours/days used.">
        {editing !== null && <RentalForm rental={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
      <Modal open={paying !== null} onClose={() => setPaying(null)} title="Record payment" description={paying ? `${paying.billNo} · balance ${formatINR(paying.balancePaise)}` : undefined}>
        {paying && <PaymentForm rental={paying} onDone={() => setPaying(null)} />}
      </Modal>
      <ConfirmDialog open={deleting !== null} title="Delete rental?" message={`Bill ${deleting?.billNo} for ${deleting?.party} and its payment record will be permanently deleted.`} confirmLabel="Delete rental" danger busy={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting)} onClose={() => setDeleting(null)} />
    </>
  );
}

function RentalForm({ rental, onDone }: { rental: MachineryRentalDto | null; onDone: () => void }) {
  const { isSuperNova } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [organizationId, setOrganizationId] = useState('');
  const [machine, setMachine] = useState(rental?.machine ?? '');
  const [party, setParty] = useState(rental?.party ?? '');
  const [partyPhone, setPartyPhone] = useState(rental?.partyPhone ?? '');
  const [location, setLocation] = useState(rental?.location ?? '');
  const [unit, setUnit] = useState<RentalUnit>(rental?.unit ?? 'HOUR');
  const [rate, setRate] = useState<number | null>(rental?.ratePaise ?? null);
  const [quantity, setQuantity] = useState(rental ? String(rental.quantity) : '');
  const [startDate, setStartDate] = useState(rental?.startDate ?? todayISO());
  const [endDate, setEndDate] = useState(rental?.endDate ?? '');
  const [notes, setNotes] = useState(rental?.notes ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const organizations = useQuery({ queryKey: ['organizations'], queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'), enabled: isSuperNova && !rental });

  const total = Math.round((Number(quantity) || 0) * (rate ?? 0));

  const save = useMutation({
    mutationFn: (body: unknown) => (rental ? api.put(`/machinery/${rental.id}`, body) : api.post('/machinery', body)),
    onSuccess: () => {
      toast.success(rental ? 'Rental updated' : 'Rental added');
      void qc.invalidateQueries({ queryKey: ['machinery'] });
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save rental');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (isSuperNova && !rental && !organizationId) {
      setErrors({ organizationId: 'Choose an organization' });
      return;
    }
    const parsed = machineryRentalInputSchema.safeParse({
      machine, party, partyPhone, location, unit, ratePaise: rate ?? 0,
      quantity: quantity === '' ? undefined : Number(quantity),
      startDate, endDate: endDate || null, notes,
      ...(isSuperNova && !rental ? { organizationId: Number(organizationId) } : {}),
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
      {isSuperNova && !rental && (
        <SelectField label="Organization" value={organizationId} onChange={(e) => setOrganizationId(e.target.value)} error={errors.organizationId} required>
          <option value="">Select organization…</option>
          {(organizations.data?.items ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </SelectField>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Machine" autoComplete="off" value={machine} onChange={(e) => setMachine(e.target.value)} error={errors.machine} required autoFocus={!isSuperNova} />
        <TextField label="Customer" autoComplete="off" value={party} onChange={(e) => setParty(e.target.value)} error={errors.party} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Customer phone" type="tel" inputMode="tel" autoComplete="off" value={partyPhone} onChange={(e) => setPartyPhone(e.target.value)} error={errors.partyPhone} />
        <TextField label="Work location" autoComplete="off" value={location} onChange={(e) => setLocation(e.target.value)} error={errors.location} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField label="Billed per" value={unit} onChange={(e) => setUnit(e.target.value as RentalUnit)} error={errors.unit}>
          {RENTAL_UNITS.map((u) => <option key={u} value={u}>{u === 'HOUR' ? 'Hour' : 'Day'}</option>)}
        </SelectField>
        <MoneyField label={`Rate per ${UNIT_LABEL[unit]}`} valuePaise={rate} onChange={setRate} error={errors.ratePaise} required />
        <TextField label={`${unit === 'HOUR' ? 'Hours' : 'Days'} used`} type="number" inputMode="decimal" step="1" min="0" value={quantity} onChange={(e) => setQuantity(e.target.value)} error={errors.quantity} required />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Start date" type="date" value={startDate} max={todayISO()} onChange={(e) => setStartDate(e.target.value > todayISO() ? todayISO() : e.target.value)} error={errors.startDate} required />
        <TextField label="End date" type="date" value={endDate} min={startDate} max={todayISO()} onChange={(e) => setEndDate(e.target.value > todayISO() ? todayISO() : e.target.value)} error={errors.endDate} />
      </div>
      <TextAreaField label="Notes" rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} error={errors.notes} />
      <p className="flex items-baseline justify-between rounded-xl bg-brand-soft px-4 py-3 text-sm text-brand-strong">
        Bill amount <strong className="num font-display text-xl">{formatINR(total)}</strong>
      </p>
      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} {rental ? 'Save changes' : 'Add rental'}
        </button>
      </div>
    </form>
  );
}

function PaymentForm({ rental, onDone }: { rental: MachineryRentalDto; onDone: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [amount, setAmount] = useState<number | null>(rental.balancePaise);
  const [error, setError] = useState<string>();

  const save = useMutation({
    mutationFn: (body: unknown) => api.post(`/machinery/${rental.id}/payments`, body),
    onSuccess: () => {
      toast.success('Payment recorded');
      void qc.invalidateQueries({ queryKey: ['machinery'] });
      onDone();
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not record payment'),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = machineryPaymentSchema.safeParse({ amountPaise: amount ?? 0 });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (parsed.data.amountPaise > rental.balancePaise) return setError('Payment exceeds the balance due');
    setError(undefined);
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <MoneyField label="Amount received" valuePaise={amount} onChange={setAmount} error={error} required autoFocus />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>{save.isPending && <Spinner />} Record payment</button>
      </div>
    </form>
  );
}

function BillView({ rental: r, onBack }: { rental: MachineryRentalDto; onBack: () => void }) {
  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <button className="btn btn-secondary" onClick={onBack}><ArrowLeft className="h-4 w-4" aria-hidden /> Back to rentals</button>
        <button className="btn btn-primary" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden /> Print bill</button>
      </div>
      <article className="card mx-auto max-w-3xl overflow-hidden" aria-label={`Bill ${r.billNo}`}>
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line bg-brand-soft px-6 py-5">
          <div>
            <p className="font-display text-2xl font-bold">Well Contractor Management</p>
            <p className="font-semibold">{r.organization.name}</p>
            {r.organization.contact && <p className="whitespace-pre-line text-sm text-muted">{r.organization.contact}</p>}
            <p className="eyebrow mt-2 !text-brand-strong">Machinery rental bill</p>
          </div>
          <div className="text-right">
            <p className="num font-display text-xl font-semibold">{r.billNo}</p>
            <p className="text-sm text-muted">{formatDate(r.startDate)}</p>
          </div>
        </header>
        <div className="grid gap-4 px-6 py-5 text-sm sm:grid-cols-2">
          <Detail label="Billed to" value={r.party} />
          <Detail label="Phone" value={r.partyPhone ?? '—'} />
          <Detail label="Machine" value={r.machine} />
          <Detail label="Work location" value={r.location ?? '—'} />
          <Detail label="Period" value={r.endDate && r.endDate !== r.startDate ? `${formatDate(r.startDate)} – ${formatDate(r.endDate)}` : formatDate(r.startDate)} />
          {r.notes && <Detail label="Notes" value={r.notes} />}
        </div>
        <div className="px-6 pb-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-line text-left text-muted">
                <th className="py-2 font-medium">Description</th>
                <th className="py-2 text-right font-medium">Quantity</th>
                <th className="py-2 text-right font-medium">Rate</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-line">
                <td className="py-3">{r.machine} rental</td>
                <td className="num py-3 text-right">{qtyText(r)}</td>
                <td className="num py-3 text-right">{formatINR(r.ratePaise)} / {UNIT_LABEL[r.unit]}</td>
                <td className="num py-3 text-right">{formatINR(r.amountPaise)}</td>
              </tr>
            </tbody>
          </table>
          <dl className="ml-auto mt-4 w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Total</dt><dd className="num font-semibold">{formatINR(r.amountPaise)}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Received</dt><dd className="num">{formatINR(r.paidPaise)}</dd></div>
            <div className="flex justify-between border-t border-line pt-2 text-base"><dt className="font-medium">Balance due</dt><dd className="num font-display text-xl font-semibold">{formatINR(r.balancePaise)}</dd></div>
          </dl>
        </div>
      </article>
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="mt-0.5 font-medium">{value}</p>
    </div>
  );
}
