import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Gavel } from 'lucide-react';

interface Props {
  loanId: string;
  memberUserId: string;
  onSuccess?: () => void;
}

/**
 * Atomic committee penalty with a mandatory reason and member-visible audit record.
 */
export function AddPenaltyDialog({ loanId, onSuccess }: Props) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    const value = parseFloat(amount);
    if (!value || value <= 0) {
      toast({ title: 'Enter a valid amount', variant: 'destructive' });
      return;
    }
    if (!reason.trim()) {
      toast({ title: 'Reason is mandatory', description: 'Every penalty must have a logged reason.', variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.rpc('apply_loan_penalty', {
        _loan_id: loanId,
        _amount: value,
        _reason: reason.trim(),
      });

      if (error) throw error;

      toast({ title: 'Penalty applied', description: `R${value.toFixed(2)} penalty logged` });
      setOpen(false);
      setAmount('');
      setReason('');
      onSuccess?.();
    } catch (err: any) {
      toast({ title: 'Failed to apply penalty', description: err.message, variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs">
          <Gavel className="h-3 w-3 mr-1" />
          Add Penalty
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add Manual Penalty</DialogTitle>
          <DialogDescription>Apply a committee-approved Rand penalty with a reason.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="penalty-amount">Amount (R)</Label>
            <Input
              id="penalty-amount"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 150"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="penalty-reason">Reason (mandatory)</Label>
            <Textarea
              id="penalty-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              placeholder="e.g. Missed 3 payment dates"
              enterKeyHint="done"
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.blur(); } }}
            />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Gavel className="h-3 w-3 mr-1" />}
            Apply Penalty
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
