import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { addDays, PLANS, subscriptionInputSchema, todayISO, TRIAL_DAYS, type OrganizationDto, type Plan, type SubscriptionInput } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { planLabel } from '../lib/format';
import { useToast } from '../lib/toast';
import { SelectField, Spinner, TextField } from '../components/ui';

export function SubscriptionForm({ organization, onDone }: { organization: OrganizationDto; onDone: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [plan, setPlan] = useState(organization.plan ?? 'TRIAL');
  const [endsAt, setEndsAt] = useState(organization.subscriptionEndsAt ?? '');
  const [limit, setLimit] = useState(organization.employeeLimit?.toString() ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: SubscriptionInput) => api.put(`/organizations/${organization.id}/subscription`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['organizations'] });
      toast.success('Subscription saved');
      onDone();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Could not save the subscription'),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = subscriptionInputSchema.safeParse({
      plan: plan as Plan,
      subscriptionEndsAt: endsAt || null,
      employeeLimit: limit.trim() === '' ? null : Number(limit),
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
      <SelectField label="Plan" value={plan} onChange={(e) => setPlan(e.target.value)} error={errors.plan}>
        {PLANS.map((p) => <option key={p} value={p}>{planLabel(p)}</option>)}
      </SelectField>
      <TextField label="Valid until" type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} error={errors.subscriptionEndsAt} hint="Leave blank for no expiry." />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEndsAt(addDays(todayISO(), TRIAL_DAYS))}>
        Set to {TRIAL_DAYS} days from today
      </button>
      <TextField label="Active employee limit" type="number" min={1} inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} error={errors.employeeLimit} hint="Leave blank for unlimited." />
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} Save subscription
        </button>
      </div>
    </form>
  );
}
