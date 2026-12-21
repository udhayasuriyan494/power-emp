import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Eye, EyeOff, Inbox, Loader2, X } from 'lucide-react';
import { monthLabel, paiseToInputValue, rupeesToPaise, todayISO } from '@ems/shared';
import { ApiError } from '../lib/api';

/* ---------- Page structure ---------- */

export function PageHeader({
  title,
  eyebrow,
  actions,
  children,
}: {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="no-print mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
        <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">{title}</h1>
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/* ---------- Async states ---------- */

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function LoadingRows({ rows = 5, label = 'Loading' }: { rows?: number; label?: string }) {
  return (
    <div className="card space-y-3 p-4" role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  action,
  icon,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-sunken text-muted">
        {icon ?? <Inbox className="h-6 w-6" aria-hidden />}
      </div>
      <h2 className="text-xl font-semibold">{title}</h2>
      {hint && <p className="mt-1 max-w-sm text-sm text-muted">{hint}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center" role="alert">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-absent-soft text-absent">
        <AlertTriangle className="h-6 w-6" aria-hidden />
      </div>
      <h2 className="text-xl font-semibold">Couldn’t load this</h2>
      <p className="mt-1 max-w-sm text-sm text-muted">{message}</p>
      {onRetry && (
        <button className="btn btn-secondary mt-5" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden />;
}

/* ---------- Modal (native <dialog>) ---------- */

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
}

/** Uses showModal() for focus trapping + Esc, closedby="any" for light-dismiss with a click fallback. */
export function Modal({ open, onClose, title, description, children }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const supportsClosedBy = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
  const lightDismissProps = { closedby: 'any' } as Record<string, string>;

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      {...lightDismissProps}
      onClose={onClose}
      onClick={(e) => {
        if (supportsClosedBy) return;
        const dialog = ref.current;
        if (!dialog || e.target !== dialog) return;
        const r = dialog.getBoundingClientRect();
        const inside = r.top <= e.clientY && e.clientY <= r.bottom && r.left <= e.clientX && e.clientX <= r.right;
        if (!inside) dialog.close();
      }}
    >
      {open && (
        <div className="p-5 sm:p-6">
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id={titleId} className="text-2xl font-semibold">
                {title}
              </h2>
              {description && <p className="mt-1 text-sm text-muted">{description}</p>}
            </div>
            <button type="button" className="btn btn-ghost -mr-2 -mt-1 min-h-0 p-2" onClick={() => ref.current?.close()} aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <div className="text-sm text-muted">{message}</div>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} disabled={busy}>
          {busy && <Spinner />} {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

/* ---------- Form fields ---------- */

interface FieldShellProps {
  label: string;
  error?: string;
  hint?: string;
  children: (props: { id: string; 'aria-invalid': boolean | undefined; 'aria-describedby': string | undefined }) => ReactNode;
}

export function FieldShell({ label, error, hint, children }: FieldShellProps) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': error || hint ? msgId : undefined })}
      {error ? (
        <p id={msgId} className="field-error">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="mt-1.5 text-[13px] text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string };

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  { label, error, hint, className = '', type, ...props },
  ref,
) {
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === 'password';
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(a11y) =>
        isPassword ? (
          <div className="relative">
            <input ref={ref} className={`field pr-12 ${className}`} type={revealed ? 'text' : 'password'} {...a11y} {...props} />
            <button
              type="button"
              className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-muted hover:text-ink"
              onClick={() => setRevealed((v) => !v)}
              aria-label={revealed ? 'Hide password' : 'Show password'}
              aria-pressed={revealed}
            >
              {revealed ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
            </button>
          </div>
        ) : (
          <input ref={ref} className={`field ${className}`} type={type} {...a11y} {...props} />
        )
      }
    </FieldShell>
  );
});

export function SelectField({
  label,
  error,
  hint,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; hint?: string }) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(a11y) => (
        <select className="field" {...a11y} {...props}>
          {children}
        </select>
      )}
    </FieldShell>
  );
}

export function TextAreaField({
  label,
  error,
  hint,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string; hint?: string }) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {(a11y) => <textarea className="field min-h-[88px] py-2.5" {...a11y} {...props} />}
    </FieldShell>
  );
}

/** Rupee input that exposes an integer paise value (null while empty/invalid). */
export function MoneyField({
  label,
  valuePaise,
  onChange,
  error,
  hint,
  required,
  autoFocus,
}: {
  label: string;
  valuePaise: number | null;
  onChange: (paise: number | null) => void;
  error?: string;
  hint?: string;
  required?: boolean;
  autoFocus?: boolean;
}) {
  const [text, setText] = useState(valuePaise === null ? '' : paiseToInputValue(valuePaise));
  const [localError, setLocalError] = useState<string>();

  return (
    <FieldShell label={label} error={error ?? localError} hint={hint}>
      {(a11y) => (
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden>
            ₹
          </span>
          <input
            className="field num pl-8"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            required={required}
            autoFocus={autoFocus}
            value={text}
            {...a11y}
            onChange={(e) => {
              const v = e.target.value;
              setText(v);
              const paise = v.trim() === '' ? null : rupeesToPaise(v);
              onChange(paise);
              setLocalError(v.trim() !== '' && paise === null ? 'Enter an amount like 1250 or 1250.50' : undefined);
            }}
          />
        </div>
      )}
    </FieldShell>
  );
}

/* ---------- Misc ---------- */

export function Avatar({ name, className = '' }: { name: string; className?: string }) {
  const letters = name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
  return (
    <span
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand-strong ${className}`}
      aria-hidden
    >
      {letters}
    </span>
  );
}

export function StatusChip({ status }: { status: string }) {
  const map: Record<string, string> = {
    ACTIVE: 'chip-present',
    INACTIVE: 'chip-neutral',
    DRAFT: 'chip-half',
    LOCKED: 'chip-brand',
    PAID: 'chip-present',
    NOT_GENERATED: 'chip-neutral',
    MIXED: 'chip-half',
    PRESENT: 'chip-present',
    HALF_DAY: 'chip-half',
    ABSENT: 'chip-absent',
  };
  const label = status === 'NOT_GENERATED' ? 'Not generated' : status === 'HALF_DAY' ? 'Half day' : status.charAt(0) + status.slice(1).toLowerCase();
  return <span className={`chip ${map[status] ?? 'chip-neutral'}`}>{label}</span>;
}

export function MonthPicker({
  month,
  year,
  onChange,
}: {
  month: number;
  year: number;
  onChange: (v: { month: number; year: number }) => void;
}) {
  const value = `${year}-${String(month).padStart(2, '0')}`;
  const maxValue = todayISO().slice(0, 7);
  const shift = (delta: number) => {
    const idx = year * 12 + (month - 1) + delta;
    onChange({ year: Math.floor(idx / 12), month: (idx % 12) + 1 });
  };
  return (
    <div className="no-print inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1" role="group" aria-label="Select month">
      <button type="button" className="btn btn-ghost min-h-[40px] px-2.5" onClick={() => shift(-1)} aria-label="Previous month">
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </button>
      <label className="relative">
        <span className="sr-only">Month</span>
        <input
          type="month"
          value={value}
          max={maxValue}
          onChange={(e) => {
            const [y, m] = e.target.value.split('-').map(Number);
            if (y && m && e.target.value <= maxValue) onChange({ year: y, month: m });
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
        <span className="pointer-events-none block min-w-[9.5rem] px-2 text-center font-display text-lg">{monthLabel(year, month)}</span>
      </label>
      <button type="button" className="btn btn-ghost min-h-[40px] px-2.5" onClick={() => shift(1)} disabled={value >= maxValue} aria-label="Next month">
        <ChevronRight className="h-5 w-5" aria-hidden />
      </button>
    </div>
  );
}
