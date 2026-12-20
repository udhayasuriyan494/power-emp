import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer } from 'lucide-react';
import { formatINR, monthLabel, monthRange, type PayslipResponse } from '@ems/shared';
import { api } from '../lib/api';
import { formatDate, formatDays } from '../lib/format';
import { ErrorState, LoadingRows, StatusChip } from '../components/ui';

export function PayslipPage() {
  const { id } = useParams();
  const slip = useQuery({
    queryKey: ['payslip', id],
    queryFn: () => api.get<PayslipResponse>(`/payroll/${id}/payslip`),
  });

  if (slip.isLoading) return <LoadingRows rows={6} label="Loading payslip" />;
  if (slip.isError) return <ErrorState error={slip.error} onRetry={() => void slip.refetch()} />;

  const { company, payroll: p, employee: e, advances } = slip.data!;
  const period = monthRange(p.year, p.month);
  const negative = p.netPaise < 0;

  return (
    <>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={`/payroll?month=${p.month}&year=${p.year}`} className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Back to payroll
        </Link>
        <button className="btn btn-primary" onClick={() => window.print()}>
          <Printer className="h-4 w-4" aria-hidden /> Print / Save as PDF
        </button>
      </div>

      <article className="card mx-auto max-w-3xl overflow-hidden" aria-label={`Payslip for ${e.name}, ${monthLabel(p.year, p.month)}`}>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line bg-brand-soft px-6 py-6 sm:px-8">
          <div>
            <p className="eyebrow !text-brand-strong">Payslip</p>
            <h1 className="mt-1 text-3xl font-semibold text-brand-strong">{company}</h1>
          </div>
          <div className="text-right">
            <p className="font-display text-2xl font-semibold">{monthLabel(p.year, p.month)}</p>
            <p className="num text-xs text-muted">
              {formatDate(period.from)} – {formatDate(period.to)}
            </p>
            <div className="mt-2 flex justify-end"><StatusChip status={p.status} /></div>
          </div>
        </header>

        <section className="grid gap-x-8 gap-y-3 border-b border-line px-6 py-5 text-sm sm:grid-cols-2 sm:px-8">
          <Detail label="Employee" value={e.name} />
          <Detail label="Employee code" value={e.empCode} num />
          <Detail label="Designation" value={e.designation} />
          <Detail label="Date of joining" value={formatDate(e.joinDate)} />
        </section>

        <section className="grid gap-px bg-line sm:grid-cols-4" aria-label="Attendance summary">
          <Stat label="Present" value={String(p.presentCount)} />
          <Stat label="Half days" value={String(p.halfDayCount)} />
          <Stat label="Absent" value={String(p.absentCount)} />
          <Stat label="Paid days" value={formatDays(p.presentDays)} strong />
        </section>

        <section className="px-6 py-5 sm:px-8">
          <table className="w-full text-sm">
            <caption className="sr-only">Earnings and deductions</caption>
            <tbody className="divide-y divide-line">
              <Line label={`Daily rate (at generation)`} value={formatINR(p.dailyRateSnapshotPaise)} muted />
              <Line label={`Gross earnings · ${formatDays(p.presentDays)} days × ${formatINR(p.dailyRateSnapshotPaise)}`} value={formatINR(p.grossPaise)} />
              <Line label="Less: advances this month" value={`− ${formatINR(p.advanceTotalPaise)}`} />
              <Line label="Less: carried forward from previous month" value={`− ${formatINR(p.carryForwardPaise)}`} />
              <Line label="Net" value={formatINR(p.netPaise)} bold negative={negative} />
            </tbody>
          </table>
          {negative && (
            <p className="mt-3 rounded-lg bg-absent-soft px-3 py-2 text-xs text-absent">
              Advances exceed earnings. {formatINR(-p.netPaise)} is carried forward and will be deducted next month.
            </p>
          )}
          <div className="mt-5 flex items-baseline justify-between rounded-xl bg-brand px-5 py-4 text-brand-on">
            <span className="text-sm font-semibold uppercase tracking-wider">Net payable</span>
            <span className="num font-display text-3xl font-semibold">{formatINR(p.payablePaise)}</span>
          </div>
        </section>

        {advances.length > 0 && (
          <section className="border-t border-line px-6 py-5 sm:px-8">
            <h2 className="mb-3 text-lg font-semibold">Advances this month</h2>
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-muted">
                  <th className="pb-2 font-semibold">Date</th>
                  <th className="pb-2 font-semibold">Mode</th>
                  <th className="pb-2 font-semibold">Note</th>
                  <th className="pb-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {advances.map((a) => (
                  <tr key={a.id}>
                    <td className="num py-2">{formatDate(a.paidOn)}</td>
                    <td className="py-2">{a.mode.charAt(0) + a.mode.slice(1).toLowerCase()}</td>
                    <td className="py-2 text-muted">{a.note ?? '—'}</td>
                    <td className="num py-2 text-right">{formatINR(a.amountPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}

        <footer className="flex justify-between gap-6 border-t border-line px-6 pb-8 pt-10 text-xs text-muted sm:px-8">
          <span className="w-40 border-t border-ink/40 pt-1.5">Employee signature</span>
          <span className="w-40 border-t border-ink/40 pt-1.5 text-right">Authorised signatory</span>
        </footer>
      </article>
    </>
  );
}

function Detail({ label, value, num }: { label: string; value: string; num?: boolean }) {
  return (
    <div className="flex justify-between gap-4 sm:block">
      <p className="eyebrow">{label}</p>
      <p className={`font-medium ${num ? 'num' : ''}`}>{value}</p>
    </div>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="bg-surface px-6 py-3.5 text-center">
      <p className="eyebrow">{label}</p>
      <p className={`num font-display text-2xl ${strong ? 'font-semibold text-brand-strong' : ''}`}>{value}</p>
    </div>
  );
}

function Line({ label, value, bold, muted, negative }: { label: string; value: string; bold?: boolean; muted?: boolean; negative?: boolean }) {
  return (
    <tr className={bold ? 'font-semibold' : ''}>
      <th scope="row" className={`py-2.5 pr-4 text-left font-normal ${muted ? 'text-muted' : ''} ${bold ? '!font-semibold' : ''}`}>{label}</th>
      <td className={`num py-2.5 text-right ${negative ? 'text-absent' : ''}`}>{value}</td>
    </tr>
  );
}
