import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Loader2, PiggyBank, Trash2 } from 'lucide-react';

interface LoanLike {
  id: string;
  outstanding_balance: number;
}

interface Props {
  loan: LoanLike;
  onSuccess?: () => void;
}

/**
 * Year-end settlement actions:
 *  - Rule A: settle the defaulted loan from the member's savings (forfeits profit share).
 *  - Rule B: write the loan off as bad debt (evicts the member).
 */
export function LoanSettlementActions({ loan, onSuccess }: Props) {
  const { toast } = useToast();
  const [confirmRuleA, setConfirmRuleA] = useState(false);
  const [confirmRuleB, setConfirmRuleB] = useState(false);
  const [writeOffReason, setWriteOffReason] = useState('');
  const [processing, setProcessing] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setProcessing(true);
    try {
      await fn();
      toast({ title: 'Settlement complete' });
      onSuccess?.();
    } catch (err: any) {
      toast({ title: 'Settlement failed', description: err.message, variant: 'destructive' });
    } finally {
      setProcessing(false);
      setConfirmRuleA(false);
      setConfirmRuleB(false);
      setWriteOffReason('');
    }
  };

  const settleViaSavings = () =>
    run(async () => {
      const { error } = await supabase.rpc('settle_loan_from_savings', {
        _loan_id: loan.id,
      });
      if (error) throw error;
    });

  const writeOff = () =>
    run(async () => {
      if (!writeOffReason.trim()) {
        toast({ title: 'Reason is mandatory', variant: 'destructive' });
        throw new Error('Reason required');
      }
      const { error } = await supabase.rpc('write_off_loan', {
        _loan_id: loan.id,
        _reason: writeOffReason.trim(),
      });
      if (error) throw error;
    });

  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        className="h-8 text-xs"
        disabled={processing}
        onClick={() => setConfirmRuleA(true)}
      >
        <PiggyBank className="h-3 w-3 mr-1" />
        Settle via Savings
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
        disabled={processing}
        onClick={() => setConfirmRuleB(true)}
      >
        <Trash2 className="h-3 w-3 mr-1" />
        Write Off
      </Button>

      <AlertDialog open={confirmRuleA} onOpenChange={setConfirmRuleA}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rule A — Settle from savings</AlertDialogTitle>
            <AlertDialogDescription>
              Current total balance: R{Number(loan.outstanding_balance || 0).toFixed(2)}. The system calculates
              outstanding principal, offsets verified savings against it, waives unpaid interest and penalties,
              and forfeits the member's annual profit share.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={processing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={settleViaSavings} disabled={processing}>
              {processing ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
              Settle
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmRuleB} onOpenChange={setConfirmRuleB}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Rule B — Write off as bad debt</AlertDialogTitle>
            <AlertDialogDescription>
              Consume any remaining savings, write off the rest, and evict the member from the dividend pool.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="write-off-reason">Reason (mandatory)</Label>
            <Input
              id="write-off-reason"
              value={writeOffReason}
              onChange={(e) => setWriteOffReason(e.target.value)}
              placeholder="e.g. No payments for 6 weeks"
              enterKeyHint="done"
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={processing}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={writeOff}
              disabled={processing}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {processing ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
              Write Off
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
