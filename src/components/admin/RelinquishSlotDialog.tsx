import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { Loader2, MinusCircle } from 'lucide-react';

interface MemberLike {
  id: string;
  user_id: string;
  full_name: string;
  membership_slots: number;
}

interface Props {
  member: MemberLike;
  onSuccess?: () => void;
}

/**
 * Mid-season slot relinquishment: drop a slot immediately. No retroactive arrears;
 * past contributions on the dropped slot stay in savings until year-end payout.
 */
export function RelinquishSlotDialog({ member, onSuccess }: Props) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [slotsToDrop, setSlotsToDrop] = useState('1');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    const drop = parseInt(slotsToDrop);
    if (!user || !drop || drop < 1 || drop >= member.membership_slots) {
      toast({ title: 'Invalid slot count', variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('member_profiles')
        .update({ membership_slots: member.membership_slots - drop })
        .eq('id', member.id);

      if (error) throw error;

      await supabase.from('audit_log').insert({
        actor_user_id: user.id,
        action: 'SLOT_RELINQUISHED',
        entity_type: 'member_profile',
        entity_id: member.id,
        metadata_json: { dropped: drop, from: member.membership_slots, to: member.membership_slots - drop },
      });

      toast({ title: 'Slot relinquished', description: `${member.full_name} now has ${member.membership_slots - drop} slot(s)` });
      setOpen(false);
      setSlotsToDrop('1');
      onSuccess?.();
    } catch (err: any) {
      toast({ title: 'Failed to relinquish slot', description: err.message, variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs">
          <MinusCircle className="h-3 w-3 mr-1" />
          Relinquish Slot
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Relinquish Slot</DialogTitle>
          <DialogDescription>
            {member.full_name} currently holds {member.membership_slots} slot(s).
            Contributions already paid on a dropped slot stay in savings until year-end.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5 py-2">
          <Label>Slots to drop</Label>
          <Input
            type="number"
            min="1"
            max={Math.max(1, member.membership_slots - 1)}
            value={slotsToDrop}
            onChange={(e) => setSlotsToDrop(e.target.value)}
          />
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
