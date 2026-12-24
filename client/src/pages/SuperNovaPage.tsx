import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { isSubscriptionExpired, organizationInputSchema, type OrganizationDto } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useToast } from '../lib/toast';
import { ConfirmDialog, ErrorState, LoadingRows, Modal, PageHeader, Spinner, TextField } from '../components/ui';
import { AdminManagement } from './AdminManagement';
import { SubscriptionForm } from './SubscriptionForm';
import { subscriptionSummary } from '../lib/format';

export function SuperNovaPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<OrganizationDto | null>(null);
  const [deleting, setDeleting] = useState<OrganizationDto | null>(null);
  const [subscribing, setSubscribing] = useState<OrganizationDto | null>(null);
  const organizations = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'),
  });
  const items = organizations.data?.items ?? [];
  const create = useMutation({
    mutationFn: (body: { name: string; contact?: string | null }) => editing ? api.put(`/organizations/${editing.id}`, body) : api.post('/organizations', body),
    onSuccess: () => {
      setName('');
      setContact('');
      setEditing(null);
      void qc.invalidateQueries({ queryKey: ['organizations'] });
      toast.success('Organization saved');
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not create organization'),
  });
  const remove = useMutation({
    mutationFn: (organization: OrganizationDto) => api.delete(`/organizations/${organization.id}`),
    onSuccess: () => {
      setDeleting(null);
      void qc.invalidateQueries();
      toast.success('Organization deleted');
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Could not delete organization'),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = organizationInputSchema.safeParse({ name, contact });
    if (!parsed.success) {
      setError(parsed.error.issues[0].message);
      return;
    }
    setError('');
    create.mutate(parsed.data);
  }

  return (
    <>
      <PageHeader title="SuperNova">Create organizations and assign administrators. Each organization has its own employee records.</PageHeader>
      <section className="card space-y-4 p-5" aria-labelledby="organizations-title">
        <h2 id="organizations-title" className="text-xl font-semibold">Organizations</h2>
        <form className="flex flex-wrap items-start gap-3" onSubmit={submit} noValidate>
          <div className="w-full max-w-sm">
            <TextField label="Organization name" value={name} onChange={(e) => setName(e.target.value)} error={error} required />
          </div>
          <div className="w-full max-w-sm">
            <TextField label="Contact info (phone / address, shown on bills)" value={contact} onChange={(e) => setContact(e.target.value)} />
          </div>
          <button className="btn btn-primary sm:mt-6" disabled={create.isPending}>
            {create.isPending ? <Spinner /> : <Plus className="h-4 w-4" aria-hidden />} {editing ? 'Save organization' : 'Create organization'}
          </button>
          {editing && <button type="button" className="btn btn-secondary sm:mt-6" onClick={() => { setEditing(null); setName(''); setContact(''); setError(''); }}>Cancel</button>}
        </form>
        {organizations.isLoading ? (
          <LoadingRows rows={2} label="Loading organizations" />
        ) : organizations.isError ? (
          <ErrorState error={organizations.error} onRetry={() => void organizations.refetch()} />
        ) : items.length ? (
          <ul className="divide-y divide-line">
            {items.map((organization) => <li key={organization.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>
                {organization.name}{organization.contact && <span className="block text-xs text-muted">{organization.contact}</span>}
                <span className={`block text-xs ${isSubscriptionExpired(organization) ? 'text-absent' : 'text-muted'}`}>{subscriptionSummary(organization)}</span>
              </span>
              <span className="flex gap-2">
                <button className="btn btn-ghost btn-sm" onClick={() => setSubscribing(organization)}>Subscription</button>
                <button className="btn btn-ghost btn-sm" onClick={() => { setEditing(organization); setName(organization.name); setContact(organization.contact ?? ''); setError(''); }}>Edit</button>
                <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeleting(organization)}>Delete</button>
              </span>
            </li>)}
          </ul>
        ) : (
          <p className="text-sm text-muted">Create an organization before adding an admin.</p>
        )}
      </section>
      <AdminManagement organizations={items} />
      <Modal open={subscribing !== null} onClose={() => setSubscribing(null)} title="Subscription" description={subscribing?.name}>
        {subscribing !== null && <SubscriptionForm organization={subscribing} onDone={() => setSubscribing(null)} />}
      </Modal>
      <ConfirmDialog open={deleting !== null} title="Delete organization permanently?" message={`Deleting ${deleting?.name} permanently removes its admins, employee logins, employees, attendance, advances, payroll, sites and expenses, including locked records. This cannot be undone.`} confirmLabel="Delete organization and records" danger busy={remove.isPending} onConfirm={() => deleting && remove.mutate(deleting)} onClose={() => setDeleting(null)} />
    </>
  );
}
