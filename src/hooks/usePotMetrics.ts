import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

/**
 * Per-pot financial metrics — each figure reads from its own pot.
 * No cross-contamination: weekly subs never include loans/emergency/interest.
 */
export interface PotMetrics {
  totalWeeklySubs: number;
  loansIssued: number;
  loansIssuedPetrol: number;
  loansIssuedPersonal: number;
  totalCollected: number;
  totalCollectedPetrol: number;
  totalCollectedPersonal: number;
  interestExpected: number;
  interestExpectedPetrol: number;
  interestExpectedPersonal: number;
  interestCollected: number;
  interestCollectedPetrol: number;
  interestCollectedPersonal: number;
  penaltiesCollected: number;
  penaltiesCollectedPetrol: number;
  penaltiesCollectedPersonal: number;
  savingsOffsets: number;
  outstanding: number;
  outstandingPetrol: number;
  outstandingPersonal: number;
}

const LOAN_STATUSES: Array<'approved' | 'disbursed' | 'repaid'> = ['approved', 'disbursed', 'repaid'];

export function usePotMetrics(seasonId?: string) {
  return useQuery({
    queryKey: ['pot-metrics', seasonId],
    queryFn: async (): Promise<PotMetrics> => {
      const scoped = seasonId && seasonId !== 'all';
      let paymentsQ: any = supabase.from('payments').select('base_amount').eq('status', 'verified');
      let loansQ: any = supabase.from('loans').select('id, type, amount, interest_amount, outstanding_balance').in('status', LOAN_STATUSES);
      let repaymentsQ: any = supabase.from('loan_repayments').select('amount, interest_amount, principal_amount, penalty_amount, source, loans(type)');
      if (scoped) {
        paymentsQ = paymentsQ.eq('season_id', seasonId);
        loansQ = loansQ.eq('season_id', seasonId);
        repaymentsQ = repaymentsQ.eq('season_id', seasonId);
      }

      const [paymentsRes, loansRes, repaymentsRes] = await Promise.all([
        paymentsQ, loansQ, repaymentsQ,
      ]);

      if (paymentsRes.error) throw paymentsRes.error;
      if (loansRes.error) throw loansRes.error;
      if (repaymentsRes.error) throw repaymentsRes.error;

      // Weekly subscriptions = base_amount only (never loans/emergency/interest).
      const totalWeeklySubs = (paymentsRes.data ?? []).reduce(
        (s, p) => s + Number(p.base_amount || 0), 0,
      );

      const loans = loansRes.data ?? [];
      let loansIssued = 0, loansIssuedPetrol = 0, loansIssuedPersonal = 0;
      let interestExpected = 0, interestExpectedPetrol = 0, interestExpectedPersonal = 0;
      let outstanding = 0, outstandingPetrol = 0, outstandingPersonal = 0;

      for (const l of loans) {
        const isPetrol = l.type === 'petrol';
        loansIssued += Number(l.amount || 0);
        interestExpected += Number(l.interest_amount || 0);
        outstanding += Number(l.outstanding_balance || 0);
        if (isPetrol) {
          loansIssuedPetrol += Number(l.amount || 0);
          interestExpectedPetrol += Number(l.interest_amount || 0);
          outstandingPetrol += Number(l.outstanding_balance || 0);
        } else {
          loansIssuedPersonal += Number(l.amount || 0);
          interestExpectedPersonal += Number(l.interest_amount || 0);
          outstandingPersonal += Number(l.outstanding_balance || 0);
        }
      }

      const repayments = repaymentsRes.data ?? [];
      let totalCollected = 0, totalCollectedPetrol = 0, totalCollectedPersonal = 0;
      let interestCollected = 0, interestCollectedPetrol = 0, interestCollectedPersonal = 0;
      let penaltiesCollected = 0, penaltiesCollectedPetrol = 0, penaltiesCollectedPersonal = 0;
      let savingsOffsets = 0;

      for (const r of repayments) {
        const loanType = (r.loans as { type?: string } | null)?.type;
        const isPetrol = loanType === 'petrol';
        const isCashReceipt = r.source !== 'savings_offset';
        const amount = Number(r.amount || 0);
        const interest = Number(r.interest_amount || 0);
        const penalty = Number(r.penalty_amount || 0);

        if (!isCashReceipt) {
          savingsOffsets += amount;
          continue;
        }

        totalCollected += amount;
        interestCollected += interest;
        penaltiesCollected += penalty;
        if (isPetrol) {
          totalCollectedPetrol += amount;
          interestCollectedPetrol += interest;
          penaltiesCollectedPetrol += penalty;
        } else {
          totalCollectedPersonal += amount;
          interestCollectedPersonal += interest;
          penaltiesCollectedPersonal += penalty;
        }
      }

      return {
        totalWeeklySubs,
        loansIssued, loansIssuedPetrol, loansIssuedPersonal,
        totalCollected, totalCollectedPetrol, totalCollectedPersonal,
        interestExpected, interestExpectedPetrol, interestExpectedPersonal,
        interestCollected, interestCollectedPetrol, interestCollectedPersonal,
        penaltiesCollected, penaltiesCollectedPetrol, penaltiesCollectedPersonal,
        savingsOffsets,
        outstanding, outstandingPetrol, outstandingPersonal,
      };
    },
  });
}
