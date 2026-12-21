import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Trash2, UserCog } from 'lucide-react';
import { adminCreateSchema, adminUpdateSchema, type AdminDto, type OrganizationDto } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { formatDate } from '../lib/format';
import { useToast } from '../lib/toast';
import { Avatar, ConfirmDialog, EmptyState, ErrorState, LoadingRows, Modal, SelectField, Spinner, TextField } from '../components/ui';

/** SuperNova-only management of Admin accounts. The API enforces the same restriction. */
export function AdminManagement({ organizations }: { organizations: OrganizationDto[] }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<AdminDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminDto | null>(null);

  const list = useQuery({ queryKey: ['admins'], queryFn: () => api.get<{ items: AdminDto[] }>('/admins') });

  const remove = useMutation({
    mutationFn: (a: AdminDto) => api.delete(`/admins/${a.id}`),
    onSuccess: (_d, a) => {
      toast.success(`${a.name} was removed`);
      void qc.invalidateQueries({ queryKey: ['admins'] });
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete admin');
      setDeleting(null);
    },
  });

  const items = list.data?.items ?? [];

  return (
    <section className="mt-8" aria-labelledby="admins-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="admins-title" className="text-2xl font-semibold">
            Administrators
          </h2>
          <p className="mt-1 max-w-xl text-sm text-muted">Admins can manage records only for the organization they are assigned to.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')} disabled={!organizations.length}>
          <Plus className="h-4 w-4" aria-hidden /> Add admin
        </button>
      </div>

      {list.isLoading ? (
        <LoadingRows rows={3} label="Loading admins" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No admins yet"
          hint={organizations.length ? 'Create an admin so someone can run day-to-day operations.' : 'Create an organization first.'}
          icon={<UserCog className="h-6 w-6" aria-hidden />}
          action={
            <button className="btn btn-primary" onClick={() => setEditing('new')} disabled={!organizations.length}>
              <Plus className="h-4 w-4" aria-hidden /> Add admin
            </button>
          }
        />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="admins-caption">
          <table className="data-table stack-table">
            <caption id="admins-caption" className="sr-only">
              Admin accounts
            </caption>
            <thead>
              <tr>
                <th scope="col">Admin</th>
                <th scope="col">Email</th>
                <th scope="col">Organization</th>
                <th scope="col">Added</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id}>
                  <th scope="row">
                    <div className="flex items-center gap-3">
                      <Avatar name={a.name} />
                      <span className="min-w-0 truncate text-left font-medium">{a.name}</span>
                    </div>
                  </th>
                  <td data-label="Email" className="break-all">
                    {a.email}
                  </td>
                  <td data-label="Organization">{a.organization?.name ?? 'Unassigned'}</td>
                  <td data-label="Added">{formatDate(a.createdAt.slice(0, 10))}</td>
                  <td>
                    <div className="flex justify-end gap-1">
                      <button className="btn btn-ghost btn-sm" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}>
                        <Pencil className="h-4 w-4" aria-hidden /> <span className="sm:sr-only">Edit</span>
                      </button>
                      <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeleting(a)} aria-label={`Delete ${a.name}`}>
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

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Add admin' : 'Edit admin'}
        description={editing === 'new' ? 'They can sign in right away with this email and password.' : 'Leave the password blank to keep the current one.'}
      >
        {editing !== null && <AdminForm admin={editing === 'new' ? null : editing} organizations={organizations} onDone={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this admin?"
        message={
          <>
            <strong className="text-ink">{deleting?.name}</strong> ({deleting?.email}) will lose access immediately. Advances and expenses they recorded are kept and
            reassigned to you. This cannot be undone.
          </>
        }
        confirmLabel="Delete admin"
        danger
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    </section>
  );
}

function AdminForm({ admin, organizations, onDone }: { admin: AdminDto | null; organizations: OrganizationDto[]; onDone: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState(admin?.name ?? '');
  const [email, setEmail] = useState(admin?.email ?? '');
  const [password, setPassword] = useState('');
  const [organizationId, setOrganizationId] = useState(admin?.organization?.id ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) => (admin ? api.put(`/admins/${admin.id}`, body) : api.post('/admins', body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admins'] });
      toast.success(admin ? 'Admin updated' : 'Admin added');
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else if (err instanceof ApiError && err.status === 409) setErrors({ email: err.message });
      else toast.error(err instanceof ApiError ? err.message : 'Could not save admin');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const payload = { name, email, organizationId: organizationId || undefined, password: password === '' && admin ? undefined : password };
    const parsed = (admin ? adminUpdateSchema : adminCreateSchema).safeParse(payload);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label="Full name" name="name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} required autoFocus />
      <TextField label="Email" type="email" name="email" autoComplete="off" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} required />
      <SelectField
        label="Organization"
        name="organizationId"
        value={organizationId}
        onChange={(e) => setOrganizationId(Number(e.target.value) || '')}
        error={errors.organizationId}
        hint={admin ? 'Changing organizations signs the admin out. Existing records stay where they are.' : undefined}
        required
      >
        <option value="">Choose an organization</option>
        {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
      </SelectField>
      <TextField
        label={admin ? 'New password (optional)' : 'Password'}
        type="password"
        name="new-password"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        error={errors.password}
        hint="At least 8 characters."
        required={!admin}
      />
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} {admin ? 'Save changes' : 'Add admin'}
        </button>
      </div>
    </form>
  );
}
