import { useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { loginSchema } from '@ems/shared';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';
import { Spinner, TextField } from '../components/ui';
import { InstallBanner } from '../components/InstallButton';

export function LoginPage() {
  const { user, loading, login } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (!loading && user) {
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={from} replace />;
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setFieldErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setFieldErrors({});
    setBusy(true);
    try {
      await login(parsed.data.email, parsed.data.password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-brand p-12 text-brand-on lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/favicon.svg" alt="" className="h-9 w-9" width={36} height={36} />
          <span className="font-display text-2xl font-semibold">Ledger</span>
        </div>
        <div className="reveal max-w-md">
          <p className="eyebrow !text-brand-on/70">Employee management</p>
          <h2 className="mt-3 font-display text-5xl font-semibold leading-[1.05]">
            Every day worked, every rupee advanced — settled to the paisa.
          </h2>
          <p className="mt-5 text-lg text-brand-on/80">Attendance, advances and payroll in one calm ledger.</p>
        </div>
        <div className="font-display text-[11rem] font-semibold leading-none text-brand-on/10 select-none" aria-hidden>
          ₹
        </div>
      </section>

      <section className="flex items-center justify-center px-5 pb-10 pt-[calc(2.5rem+env(safe-area-inset-top))]">
        <form onSubmit={onSubmit} noValidate className="reveal w-full max-w-sm space-y-5">
          <InstallBanner className="lg:hidden" />
          <div className="lg:hidden">
            <img src="/favicon.svg" alt="" className="mb-4 h-12 w-12" width={48} height={48} />
          </div>
          <div>
            <h1 className="text-4xl font-semibold">Welcome back</h1>
            <p className="mt-1.5 text-sm text-muted">Sign in to manage attendance and payroll.</p>
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-absent/30 bg-absent-soft px-4 py-3 text-sm text-absent">
              {error}
            </p>
          )}

          <TextField
            label="Email"
            type="email"
            name="email"
            autoComplete="username"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            required
          />
          <TextField
            label="Password"
            type="password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
            required
          />
          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy && <Spinner />} Sign in
          </button>
        </form>
      </section>
    </div>
  );
}
