import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { usePersonalLoanBoard } from '@/hooks/usePersonalLoanBoard';
import { usePersonalFund } from '@/hooks/usePersonalFund';
import { PersonalLoanMetrics } from '@/components/personal-loans/PersonalLoanMetrics';
import { PersonalLoanBoard } from '@/components/personal-loans/PersonalLoanBoard';
import { PersonalLoanActivityFeed } from '@/components/personal-loans/PersonalLoanActivityFeed';
import { PersonalBatchReview } from '@/components/personal-loans/PersonalBatchReview';
import { PersonalFundLowBanner } from '@/components/personal-loans/PersonalFundBanner';
import { AddPetrolToPersonalDialog } from '@/components/personal-loans/AddPetrolToPersonalDialog';
import { PersonalLoanYearEndSchedule } from '@/components/personal-loans/PersonalLoanYearEndSchedule';
import { AddPenaltyDialog } from '@/components/personal-loans/AddPenaltyDialog';
import { LoanSettlementActions } from '@/components/personal-loans/LoanSettlementActions';
import { formatCurrency } from '@/lib/constants';
import { Loader2, DollarSign, ListChecks, Activity, CalendarDays, Gavel } from 'lucide-react';

export default function AdminPersonalLoans() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('board');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const { fund, isLowBalance } = usePersonalFund();

  const {
    columns, activities, metrics, isLoading, processingId,
    lockLoan, unlockLoan, approveLoan, rejectLoan, disburseLoan,
    refreshLoans, loans,
  } = usePersonalLoanBoard();

  const handleRepaymentSuccess = () => {
    setRefreshTrigger(prev => prev + 1);
    refreshLoans();
  };

  if (isLoading) {
    return (
      <AppLayout requireAdmin>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AppLayout>
    );
  }

  const batchLoans = loans.filter(l => l.status === 'requested');

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Personal Loans" subtitle="Multi-admin workflow board" showBack />

      {fund && isLowBalance && (
        <PersonalFundLowBanner balance={fund.current_balance} threshold={fund.low_balance_threshold} />
      )}

      <PersonalLoanMetrics metrics={metrics} fundBalance={fund?.current_balance ?? 0} />

      <AddPetrolToPersonalDialog onSuccess={handleRepaymentSuccess} />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="w-full mb-4">
          <TabsTrigger value="board" className="flex-1"><DollarSign className="h-3.5 w-3.5 mr-1" />Board</TabsTrigger>
          <TabsTrigger value="batch" className="flex-1"><ListChecks className="h-3.5 w-3.5 mr-1" />Batch</TabsTrigger>
          <TabsTrigger value="activity" className="flex-1"><Activity className="h-3.5 w-3.5 mr-1" />Feed</TabsTrigger>
          <TabsTrigger value="schedule" className="flex-1"><CalendarDays className="h-3.5 w-3.5 mr-1" />Schedule</TabsTrigger>
          <TabsTrigger value="settlement" className="flex-1"><Gavel className="h-3.5 w-3.5 mr-1" />Settle</TabsTrigger>
        </TabsList>

        <TabsContent value="board">
          <PersonalLoanBoard
            columns={columns} userId={user?.id || ''} processingId={processingId}
            isAdmin={true}
            onApprove={approveLoan}
            onReject={rejectLoan} onDisburse={disburseLoan}
            onRepaymentSuccess={handleRepaymentSuccess} refreshTrigger={refreshTrigger}
          />
        </TabsContent>

        <TabsContent value="batch">
          <PersonalBatchReview
            loans={batchLoans} onApprove={approveLoan} onReject={rejectLoan}
            processingId={processingId} fundBalance={fund?.current_balance ?? 0}
          />
        </TabsContent>

        <TabsContent value="activity">
          <PersonalLoanActivityFeed activities={activities} />
        </TabsContent>

        <TabsContent value="schedule">
          <PersonalLoanYearEndSchedule loans={loans} />
        </TabsContent>

        <TabsContent value="settlement">
          {columns.approved.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-muted-foreground">
                No active loans to settle.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {columns.approved.map((loan) => (
                <Card key={loan.id}>
                  <CardContent className="p-4 flex items-center justify-between gap-3 flex-wrap">
                    <div>
                      <p className="font-medium">{loan.profile?.full_name ?? 'Unknown member'}</p>
                      <p className="text-xs text-muted-foreground">
                        Outstanding: {formatCurrency(loan.outstanding_balance)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <AddPenaltyDialog
                        loanId={loan.id}
                        memberUserId={loan.member_user_id}
                        onSuccess={handleRepaymentSuccess}
                      />
                      <LoanSettlementActions
                        loan={{ id: loan.id, outstanding_balance: loan.outstanding_balance }}
                        onSuccess={handleRepaymentSuccess}
                      />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </AppLayout>
  );
}
