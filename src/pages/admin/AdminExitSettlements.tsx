import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { formatCurrency, formatDate } from '@/lib/constants';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Check, RefreshCw, LogOut } from 'lucide-react';

interface ExitSettlement {
  id: string;
  member_user_id: string;
  reference: string;
  version: number;
  status: 'draft' | 'signed' | 'superseded';
  snapshot: { net_position?: number; contributions?: number; loan_outstanding?: number } | null;
  member_acknowledged_at: string | null;
  official_acknowledged_at: string | null;
  created_at: string;
}

function statusBadge(status: string) {
  if (status === 'signed') return <Badge className="bg-success text-success-foreground">Signed</Badge>;
  if (status === 'superseded') return <Badge variant="secondary">Superseded</Badge>;
  return <Badge variant="outline">Draft</Badge>;
}

export default function AdminExitSettlements() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [supersedeId, setSupersedeId] = useState<string | null>(null);
  const [supersedeReason, setSupersedeReason] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);

  const { data: settlements, isLoading } = useQuery({
    queryKey: ['exit-settlements'],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('exit_settlements')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;

      const ids = [...new Set((data ?? []).map((s: any) => s.member_user_id))] as string[];
      const { data: profiles } = await supabase
        .from('member_profiles')
        .select('user_id, full_name')
        .in('user_id', ids);
      const nameMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p.full_name]));

      return (data ?? []).map((s: any) => ({
        ...s,
        memberName: nameMap.get(s.member_user_id) ?? 'Unknown',
      }));
    },
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['exit-settlements'] });

  const acknowledge = async (id: string) => {
    setProcessingId(id);
    try {
      const { error } = await yearEndRpc('acknowledge_exit_settlement', { _settlement_id: id });
      if (error) throw error;
      toast({ title: 'Acknowledged' });
      refresh();
    } catch (err: any) {
      toast({ title: 'Failed to acknowledge', description: err.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  const confirmSupersede = async () => {
    if (!supersedeId) return;
    setProcessingId(supersedeId);
    try {
      const { error } = await yearEndRpc('supersede_exit_settlement', {
        _settlement_id: supersedeId,
        _reason: supersedeReason.trim(),
      });
      if (error) throw error;
      toast({ title: 'Superseded — new version created' });
      setSupersedeId(null);
      setSupersedeReason('');
      refresh();
    } catch (err: any) {
      toast({ title: 'Failed to supersede', description: err.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Exit Settlements" subtitle="Persisted member exit sign-offs" />

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (settlements ?? []).length === 0 ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">No exit settlements yet.</CardContent></Card>
      ) : (
        <div className="space-y-3">
          {(settlements as any[]).map((s) => (
            <Card key={s.id}>
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{s.memberName}</p>
                    <p className="text-xs text-muted-foreground">
                      {s.reference} · v{s.version} · {formatDate(s.created_at)}
                    </p>
                    <p className="mt-1 text-xs">
                      Net position:{' '}
                      <span className="font-semibold text-accent">
                        {formatCurrency(Number(s.snapshot?.net_position ?? 0))}
                      </span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {s.member_acknowledged_at ? 'Member ✓ ' : 'Member pending '}
                      {s.official_acknowledged_at ? '· Official ✓' : '· Official pending'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {statusBadge(s.status)}
                    {s.status === 'draft' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled={processingId === s.id}
                          onClick={() => acknowledge(s.id)}
                        >
                          {processingId === s.id ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Check className="h-3 w-3 mr-1" />}
                          Acknowledge
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                          disabled={processingId === s.id}
                          onClick={() => { setSupersedeId(s.id); setSupersedeReason(''); }}
                        >
                          <RefreshCw className="h-3 w-3 mr-1" />
                          Supersede
                        </Button>
                      </>
                    )}
                    {s.status === 'signed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs"
                        disabled={processingId === s.id}
                        onClick={() => { setSupersedeId(s.id); setSupersedeReason(''); }}
                      >
                        <RefreshCw className="h-3 w-3 mr-1" />
                        Supersede
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!supersedeId} onOpenChange={(open) => !open && setSupersedeId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <LogOut className="h-5 w-5 text-destructive" />
              Supersede settlement
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5 py-2">
            <Label htmlFor="supersede-reason">Reason (mandatory)</Label>
            <Input
              id="supersede-reason"
              value={supersedeReason}
              onChange={(e) => setSupersedeReason(e.target.value)}
              placeholder="e.g. corrected loan balance"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setSupersedeId(null)}>Cancel</Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!supersedeReason.trim() || processingId === supersedeId}
              onClick={confirmSupersede}
            >
              {processingId === supersedeId ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
              Create New Version
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
