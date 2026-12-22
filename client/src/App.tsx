import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';
import { useAuth } from './lib/auth';
import { Layout } from './components/Layout';
import { LoadingRows } from './components/ui';
import { LoginPage } from './pages/LoginPage';
import { EmployeesPage } from './pages/EmployeesPage';
import { DashboardPage } from './pages/DashboardPage';
import { MarkAttendancePage } from './pages/MarkAttendancePage';
import { MonthlyAttendancePage } from './pages/MonthlyAttendancePage';
import { AdvancesPage } from './pages/AdvancesPage';
import { LedgerPage } from './pages/LedgerPage';
import { PayrollPage } from './pages/PayrollPage';
import { PayslipPage } from './pages/PayslipPage';
import { SuperNovaPage } from './pages/SuperNovaPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { MachineryPage } from './pages/MachineryPage';

function AttendanceIndex() {
  const { isAdmin, isSuperNova } = useAuth();
  return isAdmin && !isSuperNova ? <MarkAttendancePage /> : <MonthlyAttendancePage />;
}

function RequireAuth({ admin, superNova }: { admin?: boolean; superNova?: boolean }) {
  const { user, loading, isAdmin, isSuperNova } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <LoadingRows rows={3} label="Loading" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if ((admin && !isAdmin) || (superNova && !isSuperNova)) return <Navigate to="/" replace />;
  return <Layout />;
}

export function App() {
  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route index element={<DashboardPage />} />
          <Route path="/attendance" element={<AttendanceIndex />} />
          <Route path="/attendance/monthly" element={<MonthlyAttendancePage />} />
          <Route path="/advances" element={<AdvancesPage />} />
          <Route path="/advances/ledger/:employeeId" element={<LedgerPage />} />
          <Route path="/payroll" element={<PayrollPage />} />
          <Route path="/payroll/:id/payslip" element={<PayslipPage />} />
        </Route>
        <Route element={<RequireAuth admin />}>
          <Route path="/employees" element={<EmployeesPage />} />
          <Route path="/expenses" element={<ExpensesPage />} />
          <Route path="/machinery" element={<MachineryPage />} />
        </Route>
        <Route element={<RequireAuth superNova />}>
          <Route path="/supernova" element={<SuperNovaPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Analytics />
    </>
  );
}
