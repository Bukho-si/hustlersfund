import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { LoansReport } from '@/components/reports/LoansReport';

export default function AdminPetrolLoanReports() {
  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Petrol Loan Reports" subtitle="Petrol loan analytics and statements" showBack />
      <LoansReport loanTypeFilter="petrol" />
    </AppLayout>
  );
}
