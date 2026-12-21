import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { organizationInputSchema, type OrganizationDto } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useToast } from '../lib/toast';
import { ErrorState, LoadingRows, PageHeader, Spinner, TextField } from '../components/ui';
import { AdminManagement } from './AdminManagement';

export function SuperNovaPage() {
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const organizations = useQuery({
    queryKey: ['organizations'],
    queryFn: () => api.get<{ items: OrganizationDto[] }>('/organizations'),
  });
  const items = organizations.data?.items ?? [];
  const create = useMutation({
    mutationFn: (body: { name: string }) => api.post('/organizations', body),
    onSuccess: () => {
      setName('');
      void qc.invalidateQueries({ queryKey: ['organizations'] });
      toast.success('Organization created');
    },
    onError: (err) => setError(err instanceof ApiError ? err.message : 'Could not create organization'),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = organizationInputSchema.safeParse({ name });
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
          <button className="btn btn-primary sm:mt-6" disabled={create.isPending}>
            {create.isPending ? <Spinner /> : <Plus className="h-4 w-4" aria-hidden />} Create organization
          </button>
        </form>
        {organizations.isLoading ? (
          <LoadingRows rows={2} label="Loading organizations" />
        ) : organizations.isError ? (
          <ErrorState error={organizations.error} onRetry={() => void organizations.refetch()} />
        ) : items.length ? (
          <ul className="divide-y divide-line">
            {items.map((organization) => <li key={organization.id} className="py-2">{organization.name}</li>)}
          </ul>
        ) : (
          <p className="text-sm text-muted">Create an organization before adding an admin.</p>
        )}
      </section>
      <AdminManagement organizations={items} />
    </>
  );
}
