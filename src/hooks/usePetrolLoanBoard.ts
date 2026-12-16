import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { fetchContributionSettings, getPetrolLoanMax } from '@/hooks/useContributionSettings';

export interface PetrolLoanWithProfile {
  id: string;
  member_user_id: string;
  amount: number;
  reason: string | null;
  requested_at: string;
  status: string;
  outstanding_balance: number;
  interest_amount: number | null;
  interest_rate_percent: number | null;
  total_repayable: number | null;
  locked_by: string | null;
  locked_at: string | null;
  disbursed_by: string | null;
  disbursed_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  profile: { full_name: string; membership_slots: number } | null;
  locker_name?: string;
  last_repayment_date?: string | null;
  existing_outstanding: number;
  eligible_amount: number;
  petrol_loan_limit: number;
  contribution_status: 'paid' | 'unpaid' | 'unknown';
}

export interface PetrolLoanActivity {
  id: string;
  loan_id: string;
  actor_user_id: string;
  action: string;
  details: string | null;
  created_at: string;
  actor_name?: string;
}

export interface PetrolLoanMetrics {
  pendingRequests: number;
  approvedToday: number;
  repaymentsToday: number;
  totalOutstanding: number;
}

type LoanWorkflowStatus = 'requested' | 'pending' | 'under_review' | 'approved' | 'disbursed' | 'repaid' | 'rejected';

const LOCK_EXPIRY_MS = 3 * 60 * 1000; // 3 minutes

function isLockExpired(lockedAt: string | null): boolean {
  if (!lockedAt) return true;
  return Date.now() - new Date(lockedAt).getTime() > LOCK_EXPIRY_MS;
}

export function usePetrolLoanBoard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [loans, setLoans] = useState<PetrolLoanWithProfile[]>([]);
  const [activities, setActivities] = useState<PetrolLoanActivity[]>([]);
  const [metrics, setMetrics] = useState<PetrolLoanMetrics>({
    pendingRequests: 0,
    approvedToday: 0,
    repaymentsToday: 0,
    totalOutstanding: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    if (!user) return;
    await Promise.all([fetchLoans(), fetchActivities(), fetchMetrics()]);
    setIsLoading(false);
  }, [user]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Realtime subscriptions
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel('petrol-loan-board')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loans' }, () => {
        fetchLoans();
        fetchMetrics();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'petrol_loan_activity' }, () => {
        fetchActivities();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'loan_repayments' }, () => {
        fetchLoans();
        fetchMetrics();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [user]);

  const fetchLoans = async () => {
    const { data, error } = await supabase
      .from('loans')
      .select('*')
      .eq('type', 'petrol')
      .in('status', ['requested', 'under_review', 'approved', 'disbursed'])
      .order('requested_at', { ascending: true });

    if (error) {
      console.error('Error fetching petrol loans:', error);
      return;
    }

    const contributionSettings = await fetchContributionSettings();

    const enriched = await Promise.all(
      (data || []).map(async (loan) => {
        // Get profile with slots
        const { data: profile } = await supabase
          .from('member_profiles')
          .select('full_name, membership_slots')
          .eq('user_id', loan.member_user_id)
          .maybeSingle();

        const slots = profile?.membership_slots || 1;
        const petrolLoanLimit = getPetrolLoanMax(slots, contributionSettings);

        // Get existing outstanding petrol loans (excluding this one)
        const { data: existingLoans } = await supabase
          .from('loans')
          .select('outstanding_balance')
          .eq('member_user_id', loan.member_user_id)
          .eq('type', 'petrol')
          .in('status', ['approved', 'disbursed'])
          .neq('id', loan.id);

        const existingOutstanding = (existingLoans || []).reduce(
          (sum, l) => sum + Number(l.outstanding_balance), 0
        );

        const eligibleAmount = Math.max(0, petrolLoanLimit - existingOutstanding);

        // Get last repayment date
        const { data: lastRepayment } = await supabase
          .from('loan_repayments')
          .select('paid_at')
          .eq('loan_id', loan.id)
          .order('paid_at', { ascending: false })
          .limit(1);

        // Get locker name if locked
        let lockerName: string | undefined;
        if (loan.locked_by && !isLockExpired(loan.locked_at)) {
          const { data: lockerProfile } = await supabase
            .from('member_profiles')
            .select('full_name')
            .eq('user_id', loan.locked_by)
            .maybeSingle();
          lockerName = lockerProfile?.full_name || 'Admin';
        }

        // Check contribution status (latest payment this week)
        let contributionStatus: 'paid' | 'unpaid' | 'unknown' = 'unknown';
        const { data: recentPayment } = await supabase
          .from('payments')
          .select('status')
          .eq('member_user_id', loan.member_user_id)
          .eq('status', 'verified')
          .order('submitted_at', { ascending: false })
          .limit(1);

        contributionStatus = recentPayment && recentPayment.length > 0 ? 'paid' : 'unpaid';

        return {
          ...loan,
          profile: profile ? { full_name: profile.full_name, membership_slots: slots } : null,
          locker_name: lockerName,
          last_repayment_date: lastRepayment?.[0]?.paid_at || null,
          existing_outstanding: existingOutstanding,
          eligible_amount: eligibleAmount,
          petrol_loan_limit: petrolLoanLimit,
          contribution_status: contributionStatus,
        } as PetrolLoanWithProfile;
      })
    );

    setLoans(enriched);
  };

  const fetchActivities = async () => {
    const { data, error } = await supabase
      .from('petrol_loan_activity')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return;

    const withNames = await Promise.all(
      (data || []).map(async (a) => {
        const { data: profile } = await supabase
          .from('member_profiles')
          .select('full_name')
          .eq('user_id', a.actor_user_id)
          .maybeSingle();
        return { ...a, actor_name: profile?.full_name || 'Admin' } as PetrolLoanActivity;
      })
    );

    setActivities(withNames);
  };

  const fetchMetrics = async () => {
    const today = new Date().toISOString().split('T')[0];

    const [requested, approvedToday, disbursedLoans, repaymentsToday] = await Promise.all([
      supabase.from('loans').select('*', { count: 'exact', head: true })
        .eq('type', 'petrol').eq('status', 'requested'),
      supabase.from('loans').select('*', { count: 'exact', head: true })
        .eq('type', 'petrol').eq('status', 'approved').gte('approved_at', today),
      supabase.from('loans').select('outstanding_balance')
        .eq('type', 'petrol').in('status', ['approved', 'disbursed']),
      supabase.from('loan_repayments').select('amount')
        .gte('paid_at', today),
    ]);

    const totalOutstanding = (disbursedLoans.data || []).reduce(
      (s, l) => s + Number(l.outstanding_balance), 0
    );

    setMetrics({
      pendingRequests: requested.count || 0,
      approvedToday: approvedToday.count || 0,
      repaymentsToday: (repaymentsToday.data || []).reduce((s, r) => s + Number(r.amount), 0),
      totalOutstanding,
    });
  };

  const logActivity = async (loanId: string, action: string, details?: string) => {
    if (!user) return;
    await supabase.from('petrol_loan_activity').insert({
      loan_id: loanId,
      actor_user_id: user.id,
      action,
      details: details || null,
    });
  };

  const ensureLoanId = (loanId: string | null | undefined, actionLabel: string): loanId is string => {
    if (typeof loanId !== 'string' || !loanId.trim()) {
      console.error(`[petrol-loans] ${actionLabel} aborted: missing loan id`, { loanId });
      toast({ title: 'Loan action failed', description: 'Missing loan id for this action.', variant: 'destructive' });
      return false;
    }

    return true;
  };

  const updateLoanById = async ({
    loanId,
    actionLabel,
    updates,
    allowedStatuses,
    lockedBy,
  }: {
    loanId: string;
    actionLabel: string;
    updates: Record<string, unknown>;
    allowedStatuses?: readonly LoanWorkflowStatus[];
    lockedBy?: string;
  }) => {
    console.log(`[petrol-loans] ${actionLabel}`, { loanId });

    let query = supabase
      .from('loans')
      .update(updates as any)
      .eq('id', loanId);

    if (allowedStatuses?.length) {
      query = query.in('status', allowedStatuses);
    }

    if (lockedBy) {
      query = query.eq('locked_by', lockedBy);
    }

    const { data, error } = await query.select('id').maybeSingle();

    if (error) {
      console.error(`[petrol-loans] ${actionLabel} failed`, error);
      throw error;
    }

    if (!data) {
      const scopedError = new Error('No matching loan record was updated. Please refresh and try again.');
      console.error(`[petrol-loans] ${actionLabel} matched no rows`, { loanId, allowedStatuses, lockedBy });
      throw scopedError;
    }
  };

  const lockLoan = async (loanId: string) => {
    if (!user || !ensureLoanId(loanId, 'lock loan')) return;
    const loan = loans.find(l => l.id === loanId);
    if (!loan) return;

    // Check if already locked by someone else
    if (loan.locked_by && loan.locked_by !== user.id && !isLockExpired(loan.locked_at)) {
      toast({
        title: 'Loan is locked',
        description: `Currently reviewed by ${loan.locker_name || 'another admin'}`,
        variant: 'destructive',
      });
      return false;
    }

    try {
      await updateLoanById({
        loanId,
        actionLabel: 'lock loan',
        updates: {
          locked_by: user.id,
          locked_at: new Date().toISOString(),
          status: 'under_review',
        },
        allowedStatuses: ['requested', 'under_review'],
      });
    } catch (error: any) {
      toast({ title: 'Lock failed', description: error.message, variant: 'destructive' });
      return false;
    }

    await logActivity(loanId, 'loan_reviewed', `Loan taken for review`);
    await Promise.all([fetchLoans(), fetchMetrics()]);
    return true;
  };

  const unlockLoan = async (loanId: string) => {
    if (!user || !ensureLoanId(loanId, 'unlock loan')) return;

    try {
      await updateLoanById({
        loanId,
        actionLabel: 'unlock loan',
        updates: { locked_by: null, locked_at: null, status: 'requested' },
        lockedBy: user.id,
      });
      await Promise.all([fetchLoans(), fetchMetrics()]);
    } catch (error: any) {
      toast({ title: 'Unlock failed', description: error.message, variant: 'destructive' });
    }
  };

  const approveLoan = async (loanId: string) => {
    if (!user || !ensureLoanId(loanId, 'approve loan')) return;
    setProcessingId(loanId);
    try {
      const loan = loans.find(l => l.id === loanId);
      if (!loan) {
        throw new Error('Loan not found. Please refresh and try again.');
      }

      if (loan && Number(loan.amount) > loan.eligible_amount) {
        toast({
          title: 'Exceeds limit',
          description: `Requested amount exceeds eligible limit of R${loan.eligible_amount.toFixed(2)}`,
          variant: 'destructive',
        });
        return;
      }

      // Check petrol fund balance
      const { data: fundData } = await supabase
        .from('petrol_fund')
        .select('current_balance')
        .limit(1)
        .maybeSingle();

      if (fundData && loan && Number(loan.amount) > Number(fundData.current_balance)) {
        toast({
          title: 'Insufficient petrol fund balance',
          description: 'Insufficient petrol fund balance to approve this loan.',
          variant: 'destructive',
        });
        return;
      }

      await updateLoanById({
        loanId,
        actionLabel: 'approve loan',
        updates: {
          status: 'approved',
          approved_by: user.id,
          approved_at: new Date().toISOString(),
          locked_by: null,
          locked_at: null,
        },
      });

      await logActivity(loanId, 'loan_approved', `Loan approved`);
      toast({ title: 'Petrol loan approved' });
      await Promise.all([fetchLoans(), fetchMetrics(), fetchActivities()]);
    } catch (e: any) {
      console.error('[petrol-loans] Approval failed:', e);
      toast({ title: 'Approval failed', description: e.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  const rejectLoan = async (loanId: string, reason: string) => {
    if (!user || !ensureLoanId(loanId, 'reject loan')) return;
    if (!reason.trim()) {
      toast({ title: 'Reason required', variant: 'destructive' });
      return;
    }
    setProcessingId(loanId);
    try {
      await updateLoanById({
        loanId,
        actionLabel: 'reject loan',
        updates: {
          status: 'rejected',
          approved_by: user.id,
          approved_at: new Date().toISOString(),
          rejection_reason: reason.trim(),
          locked_by: null,
          locked_at: null,
        },
      });

      await logActivity(loanId, 'loan_rejected', `Rejected: ${reason.trim()}`);
      toast({ title: 'Petrol loan rejected' });
      await Promise.all([fetchLoans(), fetchMetrics(), fetchActivities()]);
    } catch (e: any) {
      console.error('[petrol-loans] Rejection failed:', e);
      toast({ title: 'Rejection failed', description: e.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  const disburseLoan = async (loanId: string) => {
    if (!user || !ensureLoanId(loanId, 'disburse loan')) return;
    setProcessingId(loanId);
    try {
      await updateLoanById({
        loanId,
        actionLabel: 'disburse loan',
        updates: {
          status: 'disbursed',
          disbursed_by: user.id,
          disbursed_at: new Date().toISOString(),
        },
      });

      await logActivity(loanId, 'loan_disbursed', `Loan disbursed to member`);
      toast({ title: 'Loan marked as disbursed' });
      await Promise.all([fetchLoans(), fetchMetrics(), fetchActivities()]);
    } catch (e: any) {
      console.error('[petrol-loans] Disbursement failed:', e);
      toast({ title: 'Disbursement failed', description: e.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  // Columns for the board
  const requested = loans.filter(l => l.status === 'requested');
  const underReview = loans.filter(l => l.status === 'under_review');
  const approved = loans.filter(l => l.status === 'approved');
  const disbursed = loans.filter(l => l.status === 'disbursed' && Number(l.outstanding_balance) > 0);

  return {
    loans,
    columns: { requested, underReview, approved, disbursed },
    activities,
    metrics,
    isLoading,
    processingId,
    lockLoan,
    unlockLoan,
    approveLoan,
    rejectLoan,
    disburseLoan,
    isLockExpired,
    refreshLoans: fetchLoans,
    refreshAll: fetchAll,
  };
}
