import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { formatCurrency, formatDate } from '@/lib/constants';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Check, X, ArrowRightLeft } from 'lucide-react';

interface SlotTransfer {
  id: string;
  from_member_user_id: string;
  to_member_user_id: string;
  slots: number;
  pro_rata_value: number;
  status: 'pending' | 'approved' | 'rejected';
  rejection_reason: string | null;
  approved_by_chairman: string | null;
  approved_by_treasurer: string | null;
  created_at: string;
  approved_at: string | null;
}

export function SlotTransfersManager() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['slot-transfers-admin'],
    queryFn: async () => {
      const { data: transfers, error } = await supabase
        .from('slot_transfers')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;

      const ids = new Set<string>();
      (transfers ?? []).forEach((t) => {
        ids.add(t.from_member_user_id);
        ids.add(t.to_member_user_id);
        if (t.approved_by_chairman) ids.add(t.approved_by_chairman);
        if (t.approved_by_treasurer) ids.add(t.approved_by_treasurer);
      });

      const { data: profiles } = await supabase
        .from('member_profiles')
        .select('user_id, full_name')
        .in('user_id', Array.from(ids));
      const nameMap = new Map((profiles ?? []).map((p) => [p.user_id, p.full_name]));

      return (transfers ?? []).map((t) => ({
        ...t,
        rejection_reason: 'rejection_reason' in t && typeof t.rejection_reason === 'string'
          ? t.rejection_reason : null,
        fromName: nameMap.get(t.from_member_user_id) ?? 'Unknown',
        toName: nameMap.get(t.to_member_user_id) ?? 'Unknown',
      }));
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['slot-transfers-admin'] });

  const approve = async (id: string) => {
    setProcessingId(id);
    try {
      const { data, error } = await yearEndRpc('approve_slot_transfer', { _transfer_id: id });
      if (error) throw error;
      const result = data as { approved?: boolean } | null;
      toast({
        title: result?.approved ? 'Transfer approved' : 'First signature recorded',
        description: result?.approved
          ? 'Equity has been moved and slot counts updated.'
          : 'A distinct second official is required to complete the transfer.',
      });
      refresh();
    } catch (err: any) {
      toast({ title: 'Approval failed', description: err.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  const confirmReject = async () => {
    if (!rejectId) return;
    setProcessingId(rejectId);
    try {
      const { error } = await yearEndRpc('reject_slot_transfer', {
        _transfer_id: rejectId,
        _reason: rejectReason.trim(),
      });
      if (error) throw error;
      toast({ title: 'Transfer rejected' });
      setRejectId(null);
      setRejectReason('');
      refresh();
    } catch (err: any) {
      toast({ title: 'Rejection failed', description: err.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  const byStatus = (status: SlotTransfer['status']) => (data ?? []).filter((t) => t.status === status);

  const renderList = (list: ReturnType<typeof byStatus>) => {
    if (isLoading) {
      return (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      );
    }
    if (list.length === 0) {
      return <p className="py-6 text-center text-sm text-muted-foreground">No transfers.</p>;
    }
    return (
      <div className="space-y-2">
        {list.map((t) => (
          <Card key={t.id}>
            <CardContent className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">
                    {t.fromName} → {t.toName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t.slots} slot{t.slots > 1 ? 's' : ''} · requested {formatDate(t.created_at)}
                  </p>
                  {t.status === 'approved' && (
                    <p className="mt-1 text-xs font-medium text-accent">
                      Pro-rata value: {formatCurrency(Number(t.pro_rata_value))}
                    </p>
                  )}
                  {t.status === 'rejected' && t.rejection_reason && (
                    <p className="mt-1 text-xs text-destructive">Reason: {t.rejection_reason}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {t.status === 'pending' && (
                    <>
                      {t.approved_by_chairman && !t.approved_by_treasurer && (
                        <Badge variant="outline" className="text-xs">1 of 2 signatures</Badge>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={processingId === t.id}
                        onClick={() => approve(t.id)}
                      >
                        {processingId === t.id ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Check className="h-3 w-3 mr-1" />}
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                        disabled={processingId === t.id}
                        onClick={() => { setRejectId(t.id); setRejectReason(''); }}
                      >
                        <X className="h-3 w-3 mr-1" />
                        Reject
                      </Button>
                    </>
                  )}
                  {t.status === 'approved' && <Badge className="text-xs bg-success text-success-foreground">Approved</Badge>}
                  {t.status === 'rejected' && <Badge variant="destructive" className="text-xs">Rejected</Badge>}
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      <Tabs defaultValue="pending">
        <TabsList className="w-full">
          <TabsTrigger value="pending" className="flex-1">Pending</TabsTrigger>
          <TabsTrigger value="approved" className="flex-1">Approved</TabsTrigger>
          <TabsTrigger value="rejected" className="flex-1">Rejected</TabsTrigger>
        </TabsList>
        <TabsContent value="pending">{renderList(byStatus('pending'))}</TabsContent>
        <TabsContent value="approved">{renderList(byStatus('approved'))}</TabsContent>
        <TabsContent value="rejected">{renderList(byStatus('rejected'))}</TabsContent>
      </Tabs>

      <Dialog open={!!rejectId} onOpenChange={(open) => !open && setRejectId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-5 w-5 text-destructive" />
              Reject slot transfer
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="reject-reason">Reason (mandatory)</Label>
            <Input
              id="reject-reason"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="e.g. member no longer eligible"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setRejectId(null)}>Cancel</Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!rejectReason.trim() || processingId === rejectId}
              onClick={confirmReject}
            >
              {processingId === rejectId ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
