import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { LoansReport } from '@/components/reports/LoansReport';

export default function AdminPersonalLoanReports() {
  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Personal Loan Reports" subtitle="Personal loan analytics and statements" showBack />
      <LoansReport loanTypeFilter="personal" />
    </AppLayout>
  );
}
