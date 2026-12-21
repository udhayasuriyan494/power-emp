import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { siteInputSchema, type SiteDto } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useToast } from '../lib/toast';
import { ConfirmDialog, EmptyState, ErrorState, LoadingRows, Modal, Spinner, TextField } from '../components/ui';

/** SuperNova-only edit/delete of expense sites. The API enforces the same restriction. */
export function SitesManagement() {
  const toast = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<SiteDto | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SiteDto | null>(null);

  const list = useQuery({ queryKey: ['sites'], queryFn: () => api.get<{ items: SiteDto[] }>('/sites') });

  const remove = useMutation({
    mutationFn: (s: SiteDto) => api.delete(`/sites/${s.id}`),
    onSuccess: (_d, s) => {
      toast.success(`${s.name} was removed`);
      void qc.invalidateQueries({ queryKey: ['sites'] });
      setDeleting(null);
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : 'Could not delete site');
      setDeleting(null);
    },
  });

  const items = list.data?.items ?? [];

  return (
    <section className="mt-8" aria-labelledby="sites-title">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="sites-title" className="text-2xl font-semibold">
            Sites
          </h2>
          <p className="mt-1 max-w-xl text-sm text-muted">Company expenses are logged against a site. Only SuperNova can rename or delete one.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditing('new')}>
          <Plus className="h-4 w-4" aria-hidden /> Add site
        </button>
      </div>

      {list.isLoading ? (
        <LoadingRows rows={3} label="Loading sites" />
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title="No sites yet" hint="Add a site so admins can log expenses." icon={<MapPin className="h-6 w-6" aria-hidden />} />
      ) : (
        <ul className="card divide-y divide-line">
          {items.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong">
                <MapPin className="h-4 w-4" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.name}</p>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(s)} aria-label={`Rename ${s.name}`}>
                <Pencil className="h-4 w-4" aria-hidden />
              </button>
              <button className="btn btn-ghost btn-sm text-absent" onClick={() => setDeleting(s)} aria-label={`Delete ${s.name}`}>
                <Trash2 className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add site' : 'Rename site'}>
        {editing !== null && <SiteForm site={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog
        open={deleting !== null}
        title="Delete this site?"
        message={
          <>
            <strong className="text-ink">{deleting?.name}</strong> will be removed. Sites that still have expenses cannot be deleted.
          </>
        }
        confirmLabel="Delete site"
        danger
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    </section>
  );
}

function SiteForm({ site, onDone }: { site: SiteDto | null; onDone: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState(site?.name ?? '');
  const [error, setError] = useState<string>();

  const save = useMutation({
    mutationFn: (body: unknown) => (site ? api.put<{ site: SiteDto }>(`/sites/${site.id}`, body) : api.post<{ site: SiteDto }>('/sites', body)),
    onSuccess: async ({ site: saved }) => {
      await qc.invalidateQueries({ queryKey: ['sites'] });
      await qc.invalidateQueries({ queryKey: ['expenses'] });
      toast.success(`Site “${saved.name}” ${site ? 'updated' : 'added'}`);
      onDone();
    },
    onError: (err) => {
      if (err instanceof ApiError && (err.fieldErrors.name || err.status === 409)) setError(err.fieldErrors.name ?? err.message);
      else toast.error(err instanceof ApiError ? err.message : 'Could not save site');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = siteInputSchema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField label="Site name" value={name} onChange={(e) => setName(e.target.value)} error={error} autoFocus maxLength={100} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} {site ? 'Save changes' : 'Add site'}
        </button>
      </div>
    </form>
  );
}
