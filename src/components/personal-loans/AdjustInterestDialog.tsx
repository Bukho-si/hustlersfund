import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { formatCurrency } from '@/lib/constants';
import { Loader2, Percent } from 'lucide-react';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';

interface Props {
  loanId: string;
  memberName: string;
  principal: number;
  currentOutstanding: number;
  onSuccess: () => void;
}

export function AdjustInterestDialog({
  loanId, memberName, principal, currentOutstanding, onSuccess,
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [repaid, setRepaid] = useState(0);
  const [newInterest, setNewInterest] = useState<string>('');
  const [cause, setCause] = useState('');
  const [reason, setReason] = useState('');

  const PREDEFINED_CAUSES = [
    'Late payment carry-over',
    'System error correction',
    'Manual reconciliation',
    'Interest rate change',
    'Other',
  ];

  const principalRemaining = Math.max(principal - repaid, 0);
  const currentInterest = Math.max(currentOutstanding - principalRemaining, 0);
  const parsedInterest = Number(newInterest);
  const newBalance = principalRemaining + (isNaN(parsedInterest) ? 0 : parsedInterest);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const reps = await supabase.from('loan_repayments').select('amount').eq('loan_id', loanId);
      const totalRepaid = (reps.data ?? []).reduce((sum, repayment) => sum + Number(repayment.amount), 0);
      setRepaid(totalRepaid);
      setNewInterest(String(Math.max(currentOutstanding - Math.max(principal - totalRepaid, 0), 0).toFixed(2)));
    })();
  }, [open, loanId, principal, currentOutstanding]);

  const handleSave = async () => {
    if (isNaN(parsedInterest) || parsedInterest < 0) {
      toast({ title: 'Invalid amount', description: 'Interest must be a non-negative number.', variant: 'destructive' });
      return;
    }
    if (!reason.trim()) {
      toast({ title: 'Reason required', description: 'Please provide a reason for this adjustment.', variant: 'destructive' });
      return;
    }
    setLoading(true);
    try {
      const balance = Number(newBalance.toFixed(2));
      const { error } = await supabase.rpc('adjust_personal_loan_interest', {
        _loan_id: loanId,
        _new_interest: parsedInterest,
        _reason: reason.trim(),
        _cause: cause || undefined,
      });
      if (error) throw error;

      toast({ title: 'Interest updated', description: `New outstanding: ${formatCurrency(balance)}` });
      setOpen(false);
      setCause('');
      setReason('');
      onSuccess();
    } catch (err: any) {
      toast({ title: 'Update failed', description: err.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="w-full text-xs">
          <Percent className="h-3 w-3 mr-1" /> Adjust Interest
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Adjust Interest</DialogTitle>
          <DialogDescription>{memberName} · Manually set the interest portion of this loan.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 pt-2">
          <div className="grid grid-cols-2 gap-2 text-xs bg-muted rounded p-3">
            <span className="text-muted-foreground">Principal</span>
            <span className="text-right font-medium">{formatCurrency(principal)}</span>
            <span className="text-muted-foreground">Repaid</span>
            <span className="text-right font-medium">{formatCurrency(repaid)}</span>
            <span className="text-muted-foreground">Principal Remaining</span>
            <span className="text-right font-medium">{formatCurrency(principalRemaining)}</span>
            <span className="text-muted-foreground">Current Interest</span>
            <span className="text-right font-medium">{formatCurrency(currentInterest)}</span>
            <span className="text-muted-foreground">Current Outstanding</span>
            <span className="text-right font-semibold">{formatCurrency(currentOutstanding)}</span>
          </div>

          <div className="space-y-1">
            <Label htmlFor="interest">New Interest Amount (R)</Label>
            <Input
              id="interest"
              type="number"
              step="0.01"
              min="0"
              value={newInterest}
              onChange={(e) => setNewInterest(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              New outstanding will be <span className="font-semibold text-foreground">{formatCurrency(newBalance)}</span>
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="cause">Cause (optional)</Label>
            <Select value={cause} onValueChange={setCause}>
              <SelectTrigger id="cause">
                <SelectValue placeholder="Select a predefined cause…" />
              </SelectTrigger>
              <SelectContent>
                {PREDEFINED_CAUSES.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="reason">Reason <span className="text-destructive">*</span></Label>
            <Textarea
              id="reason"
              placeholder="Why is this adjustment needed?"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
            />
          </div>

          <Button className="w-full" onClick={handleSave} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Adjustment'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
