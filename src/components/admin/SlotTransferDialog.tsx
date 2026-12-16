import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowRightLeft } from 'lucide-react';

interface MemberLike {
  id: string;
  user_id: string;
  full_name: string;
  membership_slots: number;
}

interface Props {
  fromMember: MemberLike;
  onSuccess?: () => void;
}

/**
 * Bilateral slot transfer between members (Chairman/Treasurer sign-off).
 * Inserts a `slot_transfers` record with `pending` status for approval.
 */
export function SlotTransferDialog({ fromMember, onSuccess }: Props) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [members, setMembers] = useState<MemberLike[]>([]);
  const [toUserId, setToUserId] = useState('');
  const [slots, setSlots] = useState('1');
  const [proRataValue, setProRataValue] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      supabase
        .from('member_profiles')
        .select('id, user_id, full_name, membership_slots')
        .eq('status', 'active')
        .then(({ data }) => {
          setMembers((data || []).filter((m) => m.user_id !== fromMember.user_id) as MemberLike[]);
        });
    }
  }, [open, fromMember.user_id]);

  const handleSubmit = async () => {
    const slotCount = parseInt(slots);
    if (!toUserId || !slotCount || slotCount < 1) {
      toast({ title: 'Select a recipient and slot count', variant: 'destructive' });
      return;
    }

    setIsSubmitting(true);
    try {
      const { error } = await supabase.from('slot_transfers').insert({
        from_member_user_id: fromMember.user_id,
        to_member_user_id: toUserId,
        slots: slotCount,
        pro_rata_value: parseFloat(proRataValue) || 0,
        status: 'pending',
      });

      if (error) throw error;

      toast({ title: 'Transfer submitted', description: 'Awaiting Chairman/Treasurer approval' });
      setOpen(false);
      setToUserId('');
      setSlots('1');
      setProRataValue('');
      onSuccess?.();
    } catch (err: any) {
      toast({ title: 'Transfer failed', description: err.message, variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs">
          <ArrowRightLeft className="h-3 w-3 mr-1" />
          Transfer Slot
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Transfer Slot</DialogTitle>
          <DialogDescription>
            Transfer {fromMember.full_name}'s slot(s) to another member (pro-rata valuation).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label>Recipient member</Label>
            <Select value={toUserId} onValueChange={setToUserId}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select member" />
              </SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.user_id}>{m.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Slots to transfer</Label>
              <Input
                type="number"
                min="1"
                max={Math.max(1, fromMember.membership_slots - 1)}
                value={slots}
                onChange={(e) => setSlots(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Pro-rata value (R)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={proRataValue}
                onChange={(e) => setProRataValue(e.target.value)}
                placeholder="0.00"
              />
            </div>
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleSubmit} disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
            Submit Transfer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
