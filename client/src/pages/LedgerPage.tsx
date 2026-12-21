import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpen } from 'lucide-react';
import { formatINR, type LedgerResponse } from '@ems/shared';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDate } from '../lib/format';
import { EmptyState, ErrorState, LoadingRows, PageHeader } from '../components/ui';

export function LedgerPage() {
  const { employeeId } = useParams();
  const { isAdmin, isSuperNova } = useAuth();
  const ledger = useQuery({
    queryKey: ['advances', 'ledger', employeeId],
    queryFn: () => api.get<LedgerResponse>(`/advances/ledger/${employeeId}`),
  });

  return (
    <>
      <Link to="/advances" className="no-print mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to advances
      </Link>
      <PageHeader eyebrow="Employee ledger" title={ledger.data ? ledger.data.employee.name : 'Ledger'}>
        {ledger.data && <p className="num mt-1 text-sm text-muted">{ledger.data.employee.empCode}{isSuperNova && ledger.data.employee.organization ? ` · ${ledger.data.employee.organization.name}` : ''}</p>}
      </PageHeader>

      {ledger.isLoading ? (
        <LoadingRows label="Loading ledger" />
      ) : ledger.isError ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : ledger.data!.entries.length === 0 ? (
        <EmptyState title="No advances on record" hint={isAdmin ? 'Advances you record for this employee will appear here.' : undefined} icon={<BookOpen className="h-6 w-6" aria-hidden />} />
      ) : (
        <div className="table-wrap" tabIndex={0} role="region" aria-labelledby="ledger-caption">
          <table className="data-table stack-table">
            <caption id="ledger-caption" className="sr-only">
              Advances with running total
            </caption>
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Mode</th>
                <th scope="col">Note</th>
                <th scope="col" className="right">Advance</th>
                <th scope="col" className="right">Running total</th>
              </tr>
            </thead>
            <tbody>
              {ledger.data!.entries.map((e) => (
                <tr key={e.id}>
                  <th scope="row" className="num whitespace-nowrap">{formatDate(e.paidOn)}</th>
                  <td data-label="Mode">{e.mode.charAt(0) + e.mode.slice(1).toLowerCase()}</td>
                  <td data-label="Note" className="text-muted">{e.note ?? '—'}</td>
                  <td data-label="Advance" className="num right">{formatINR(e.amountPaise)}</td>
                  <td data-label="Running total" className="num right font-semibold">{formatINR(e.runningTotalPaise)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={4} className="!bg-sunken">Total advances</th>
                <td className="num right">{formatINR(ledger.data!.totalPaise)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  );
}
