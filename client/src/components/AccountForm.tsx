import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { accountUpdateSchema } from '@ems/shared';
import { ApiError, api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useToast } from '../lib/toast';
import { Spinner, TextField } from './ui';

/** Lets an Admin or SuperNova change their own email and password; they sign in again afterwards. */
export function AccountForm({ onDone }: { onDone: () => void }) {
  const { user, logout } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState(user?.email ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: (body: unknown) => api.put('/auth/account', body),
    onSuccess: async () => {
      toast.success('Account updated. Please sign in with your new details.');
      await logout();
    },
    onError: (err) => {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else if (err instanceof ApiError && err.status === 409) setErrors({ email: err.message });
      else toast.error(err instanceof ApiError ? err.message : 'Could not update account');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = accountUpdateSchema.safeParse({ email, currentPassword, newPassword: newPassword === '' ? undefined : newPassword });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    if (parsed.data.email === user?.email && !parsed.data.newPassword) {
      setErrors({ email: 'Change your email or enter a new password' });
      return;
    }
    setErrors({});
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <TextField label="Email" type="email" name="email" autoComplete="off" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} required />
      <TextField
        label="New password (optional)"
        type="password"
        name="new-password"
        autoComplete="new-password"
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        error={errors.newPassword}
        hint="At least 8 characters. Leave blank to keep the current one."
      />
      <TextField
        label="Current password"
        type="password"
        name="current-password"
        autoComplete="current-password"
        value={currentPassword}
        onChange={(e) => setCurrentPassword(e.target.value)}
        error={errors.currentPassword}
        hint="Required to confirm it's you. You'll be signed out after saving."
        required
      />
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={save.isPending}>
          {save.isPending && <Spinner />} Save changes
        </button>
      </div>
    </form>
  );
}
