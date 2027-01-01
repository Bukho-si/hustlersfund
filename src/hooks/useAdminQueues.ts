import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from './useAuth';

export interface AdminQueues {
  paymentsToVerify: number;
  petrolApplications: number;
  personalApplications: number;
  pendingLoanApplications: number;
  pendingMembers: number;
  pendingTransfers: number;
  isLoading: boolean;
  error: unknown;
}

const PENDING_LOAN_STATUSES = ['pending', 'requested', 'under_review'] as const;

/**
 * Count-only queue figures for the Officer Console. Each query is gated by the
 * signed-in officer's modules; no financial totals are computed here.
 */
export function useAdminQueues(): AdminQueues {
  const { userRoles, canAccessModule } = useAuth();
  const canVerify = canAccessModule('verify');
  const canPetrol = canAccessModule('petrol_loans');
  const canPersonal = canAccessModule('personal_loans');
  const canMembers = canAccessModule('members');

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-queues', userRoles.join(',')],
    queryFn: async () => {
      const counts: Record<string, number> = {};

      if (canVerify) {
        const { count } = await supabase
          .from('payments')
          .select('id', { count: 'exact', head: true })
          .in('status', ['submitted', 'pending_verification']);
        counts.paymentsToVerify = count ?? 0;
      }
      if (canPetrol) {
        const { count } = await supabase
          .from('loans')
          .select('id', { count: 'exact', head: true })
          .eq('type', 'petrol')
          .in('status', PENDING_LOAN_STATUSES);
        counts.petrolApplications = count ?? 0;
      }
      if (canPersonal) {
        const { count } = await supabase
          .from('loans')
          .select('id', { count: 'exact', head: true })
          .eq('type', 'personal')
          .in('status', PENDING_LOAN_STATUSES);
        counts.personalApplications = count ?? 0;
      }
      if (canMembers) {
        const { count } = await supabase
          .from('member_profiles')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending');
        counts.pendingMembers = count ?? 0;

        const { count: transferCount } = await supabase
          .from('slot_transfers')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending');
        counts.pendingTransfers = transferCount ?? 0;
      }

      counts.pendingLoanApplications = (counts.petrolApplications ?? 0) + (counts.personalApplications ?? 0);
      return counts;
    },
  });

  return {
    paymentsToVerify: data?.paymentsToVerify ?? 0,
    petrolApplications: data?.petrolApplications ?? 0,
    personalApplications: data?.personalApplications ?? 0,
    pendingLoanApplications: data?.pendingLoanApplications ?? 0,
    pendingMembers: data?.pendingMembers ?? 0,
    pendingTransfers: data?.pendingTransfers ?? 0,
    isLoading,
    error,
  };
}
