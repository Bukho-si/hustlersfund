import { useEffect, useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/status-badge';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { formatCurrency, formatDate } from '@/lib/constants';
import { 
  Wallet, 
  Fuel, 
  User, 
  CheckCircle2, 
  XCircle, 
  Loader2,
  Clock,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { RecordRepaymentDialog } from '@/components/loans/RecordRepaymentDialog';
import { RepaymentHistory } from '@/components/loans/RepaymentHistory';

interface LoanWithProfile {
  id: string;
  member_user_id: string;
  type: string;
  amount: number;
  reason: string | null;
  repayment_plan: string | null;
  requested_at: string;
  status: string;
  outstanding_balance: number;
  interest_amount: number | null;
  profile: {
    full_name: string;
  } | null;
}

export default function AdminLoans() {
  const { user, canAccessModule } = useAuth();
  const { toast } = useToast();
  const canPetrol = canAccessModule('petrol_loans');
  const canPersonal = canAccessModule('personal_loans');
  const typeFilter = canPetrol && canPersonal ? null : canPetrol ? 'petrol' : 'personal';
  const [loans, setLoans] = useState<LoanWithProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [activeTab, setActiveTab] = useState('pending');
  const [expandedLoanId, setExpandedLoanId] = useState<string | null>(null);
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [loanType, setLoanType] = useState('all');

  useEffect(() => {
    fetchLoans();
  }, []);

  const ensureLoanId = (loanId: string | null | undefined, actionLabel: string): loanId is string => {
    if (typeof loanId !== 'string' || !loanId.trim()) {
      console.error(`[admin-loans] ${actionLabel} aborted: missing loan id`, { loanId });
      toast({
        title: 'Loan action failed',
        description: 'Missing loan id for this action.',
        variant: 'destructive',
      });
      return false;
    }

    return true;
  };

  const updateLoanById = async (loanId: string, actionLabel: string, updates: Record<string, unknown>) => {
    console.log(`[admin-loans] ${actionLabel}`, { loanId });

    const { data, error } = await supabase
      .from('loans')
      .update(updates as any)
      .eq('id', loanId)
      .select('id')
      .maybeSingle();

    if (error) {
      console.error(`[admin-loans] ${actionLabel} failed`, error);
      throw error;
    }

    if (!data) {
      const scopedError = new Error('No matching loan record was updated. Please refresh and try again.');
      console.error(`[admin-loans] ${actionLabel} matched no rows`, { loanId });
      throw scopedError;
    }
  };

  const fetchLoans = async () => {
    let query = supabase.from('loans').select('*').order('requested_at', { ascending: false });
    if (typeFilter) query = query.eq('type', typeFilter);
    const { data, error } = await query;

    if (error) {
      console.error('Error fetching loans:', error);
    } else {
      const loansWithProfiles = await Promise.all(
        (data || []).map(async (loan) => {
          const { data: profile } = await supabase
            .from('member_profiles')
            .select('full_name')
            .eq('user_id', loan.member_user_id)
            .maybeSingle();
          return { ...loan, profile };
        })
      );
      setLoans(loansWithProfiles as LoanWithProfile[]);
    }
    setIsLoading(false);
  };

  const handleApprove = async (loanId: string) => {
    if (!user || !ensureLoanId(loanId, 'approve loan')) return;
    setProcessingId(loanId);

    try {
      await updateLoanById(loanId, 'approve loan', {
        status: 'approved',
        approved_by: user.id,
        approved_at: new Date().toISOString(),
      });

      toast({
        title: 'Loan approved',
        description: 'The member will be notified',
      });

      fetchLoans();
    } catch (error: any) {
      toast({
        title: 'Approval failed',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (loanId: string) => {
    if (!user || !ensureLoanId(loanId, 'reject loan') || !rejectReason.trim()) {
      toast({
        title: 'Reason required',
        description: 'Please provide a rejection reason',
        variant: 'destructive',
      });
      return;
    }

    setProcessingId(loanId);

    try {
      await updateLoanById(loanId, 'reject loan', {
        status: 'rejected',
        approved_by: user.id,
        approved_at: new Date().toISOString(),
        rejection_reason: rejectReason.trim(),
      });

      toast({
        title: 'Loan rejected',
        description: 'The member will be notified',
      });

      setRejectReason('');
      fetchLoans();
    } catch (error: any) {
      toast({
        title: 'Rejection failed',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const getLoanIcon = (type: string) => {
    return type === 'petrol' ? (
      <Fuel className="h-5 w-5 text-warning" />
    ) : (
      <User className="h-5 w-5 text-info" />
    );
  };

  const visibleLoans = loans.filter(l => loanType === 'all' || l.type === loanType);
  const pendingLoans = visibleLoans.filter(l => l.status === 'pending' || l.status === 'requested' || l.status === 'under_review');
  const activeLoans = visibleLoans.filter(l => (l.status === 'approved' || l.status === 'disbursed') && Number(l.outstanding_balance) > 0);
  const historyLoans = visibleLoans.filter(l => !['pending', 'requested', 'under_review'].includes(l.status) && !((l.status === 'approved' || l.status === 'disbursed') && Number(l.outstanding_balance) > 0));

  const handleRepaymentSuccess = () => {
    setRefreshTrigger(prev => prev + 1);
    fetchLoans();
  };

  const toggleExpanded = (loanId: string) => {
    setExpandedLoanId(expandedLoanId === loanId ? null : loanId);
  };

  const renderLoanCard = (loan: LoanWithProfile, showActions: boolean = false, showRepayment: boolean = false) => {
    const isExpanded = expandedLoanId === loan.id;
    
    return (
    <Card key={loan.id} className="animate-fade-in">
      <CardContent className="p-4">
        <div className="flex items-start justify-between mb-3">
          <div className="flex items-center gap-2">
            {getLoanIcon(loan.type)}
            <div>
              <p className="font-medium">{loan.profile?.full_name || 'Unknown'}</p>
              <p className="text-xs text-muted-foreground capitalize">
                {loan.type} loan • {formatDate(loan.requested_at)}
              </p>
            </div>
          </div>
          <StatusBadge status={loan.status} variant="loan" />
        </div>

        <div className="space-y-1 text-sm mb-3">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Amount</span>
            <span className="font-semibold">{formatCurrency(Number(loan.amount))}</span>
          </div>
          {loan.status === 'approved' && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">Outstanding</span>
              <span className="font-semibold text-accent">{formatCurrency(Number(loan.outstanding_balance))}</span>
            </div>
          )}
        </div>

        {loan.reason && (
          <p className="text-xs text-muted-foreground mb-3 italic">"{loan.reason}"</p>
        )}

        {showActions && loan.status === 'pending' && (
          <div className="flex items-center gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button 
                  variant="outline" 
                  size="sm"
                  className="text-destructive border-destructive/30 hover:bg-destructive/10"
                >
                  <XCircle className="h-4 w-4 mr-1" />
                  Reject
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Reject Loan</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 pt-4">
                  <Textarea
                    placeholder="Reason for rejection..."
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    rows={3}
                    enterKeyHint="done"
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }}
                  />
                  <Button
                    variant="destructive"
                    className="w-full"
                    onClick={() => handleReject(loan.id)}
                    disabled={processingId === loan.id}
                  >
                    {processingId === loan.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      'Confirm Rejection'
                    )}
                  </Button>
                </div>
              </DialogContent>
            </Dialog>

            <Button 
              size="sm"
              className="bg-success text-success-foreground hover:bg-success/90 flex-1"
              onClick={() => handleApprove(loan.id)}
              disabled={processingId === loan.id}
            >
              {processingId === loan.id ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 mr-1" />
                  Approve
                </>
              )}
            </Button>
          </div>
        )}

        {showRepayment && loan.status === 'approved' && Number(loan.outstanding_balance) > 0 && (
          <div className="space-y-3 pt-3 border-t">
            <div className="flex items-center justify-between">
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground p-0 h-auto"
                onClick={() => toggleExpanded(loan.id)}
              >
                {isExpanded ? (
                  <>
                    <ChevronUp className="h-4 w-4 mr-1" />
                    Hide History
                  </>
                ) : (
                  <>
                    <ChevronDown className="h-4 w-4 mr-1" />
                    View History
                  </>
                )}
              </Button>
              <RecordRepaymentDialog
                loanId={loan.id}
                outstandingBalance={Number(loan.outstanding_balance)}
                memberName={loan.profile?.full_name || 'Unknown'}
                onSuccess={handleRepaymentSuccess}
                userId={user?.id || ''}
                interestAmount={loan.interest_amount}
              />
            </div>
            {isExpanded && (
              <RepaymentHistory loanId={loan.id} refreshTrigger={refreshTrigger} />
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
  };

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader 
        title="Loans" 
        subtitle="Review and manage loan applications"
        showBack 
      />

      {canPetrol && canPersonal && (
        <div className="flex gap-1.5 mb-3">
          <Button size="sm" variant={loanType === 'all' ? 'default' : 'outline'} onClick={() => setLoanType('all')}>All</Button>
          <Button size="sm" variant={loanType === 'petrol' ? 'default' : 'outline'} onClick={() => setLoanType('petrol')}>Petrol</Button>
          <Button size="sm" variant={loanType === 'personal' ? 'default' : 'outline'} onClick={() => setLoanType('personal')}>Personal</Button>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="w-full mb-4">
          <TabsTrigger value="pending" className="flex-1">
            Pending {pendingLoans.length > 0 && `(${pendingLoans.length})`}
          </TabsTrigger>
          <TabsTrigger value="active" className="flex-1">
            Active {activeLoans.length > 0 && `(${activeLoans.length})`}
          </TabsTrigger>
          <TabsTrigger value="history" className="flex-1">History</TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="space-y-3">
          {pendingLoans.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <Clock className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-semibold mb-2">No pending requests</h3>
                <p className="text-sm text-muted-foreground">
                  All loan requests have been processed
                </p>
              </CardContent>
            </Card>
          ) : (
            pendingLoans.map(loan => renderLoanCard(loan, true))
          )}
        </TabsContent>

        <TabsContent value="active" className="space-y-3">
          {activeLoans.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <Wallet className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-semibold mb-2">No active loans</h3>
                <p className="text-sm text-muted-foreground">
                  All loans have been fully repaid
                </p>
              </CardContent>
            </Card>
          ) : (
            activeLoans.map(loan => renderLoanCard(loan, false, true))
          )}
        </TabsContent>

        <TabsContent value="history" className="space-y-3">
          {historyLoans.length === 0 ? (
            <Card>
              <CardContent className="p-8 text-center">
                <Wallet className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <h3 className="font-semibold mb-2">No loan history</h3>
                <p className="text-sm text-muted-foreground">
                  Processed loans will appear here
                </p>
              </CardContent>
            </Card>
          ) : (
            historyLoans.map(loan => renderLoanCard(loan, false))
          )}
        </TabsContent>
      </Tabs>
    </AppLayout>
  );
}
