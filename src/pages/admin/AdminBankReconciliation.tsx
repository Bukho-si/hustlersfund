import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, Upload, Banknote, Landmark, ListChecks } from 'lucide-react';

/**
 * Bank reconciliation module skeleton.
 * Phase 2: CSV upload + side-by-side matching. Phase 1: record bank charges /
 * interest and list statement lines.
 */
export default function AdminBankReconciliation() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [chargeAmount, setChargeAmount] = useState('');
  const [chargeReason, setChargeReason] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [rows, setRows] = useState<any[]>([]);

  const loadRows = async () => {
    const { data } = await supabase
      .from('bank_reconciliations')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    setRows(data || []);
  };

  const recordCharge = async () => {
    const amount = parseFloat(chargeAmount);
    if (!user || !amount || amount <= 0) {
      toast({ title: 'Enter a valid charge amount', variant: 'destructive' });
      return;
    }
    setIsRecording(true);
    try {
      const { error } = await supabase.rpc('record_bank_charge', {
        _amount: amount,
        _reason: chargeReason || null,
      });
      if (error) throw error;
      toast({ title: 'Bank charge recorded', description: `R${amount.toFixed(2)} posted` });
      setChargeAmount('');
      setChargeReason('');
      loadRows();
    } catch (err: any) {
      toast({ title: 'Failed to record charge', description: err.message, variant: 'destructive' });
    } finally {
      setIsRecording(false);
    }
  };

  return (
    <AppLayout requireAdmin>
      <PageHeader title="Bank Reconciliation" subtitle="Match bank statements to member payments" showBack />

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Upload className="h-4 w-4 text-primary" />
              Import Statement
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-xs text-muted-foreground">
              Upload a bank statement CSV. Side-by-side matching lands in Phase 2.
            </p>
            <Input type="file" accept=".csv" disabled title="CSV matching coming in Phase 2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Banknote className="h-4 w-4 text-warning" />
              Record Bank Charge / Interest
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label>Charge amount (R)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={chargeAmount}
                onChange={(e) => setChargeAmount(e.target.value)}
                placeholder="e.g. 85"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Input
                value={chargeReason}
                onChange={(e) => setChargeReason(e.target.value)}
                placeholder="e.g. Monthly account fee"
              />
            </div>
            <Button size="sm" onClick={recordCharge} disabled={isRecording}>
              {isRecording ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Landmark className="h-3 w-3 mr-1" />}
              Record Charge
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-success" />
            Statement Lines
          </CardTitle>
        </CardHeader>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No reconciliation entries yet.</p>
          ) : (
            <div className="space-y-2">
              {rows.map((r) => (
                <div key={r.id} className="flex justify-between text-sm border-b py-2">
                  <span className="text-muted-foreground">{r.raw_reference || '—'}</span>
                  <span className="font-medium">R{Number(r.net_amount || 0).toFixed(2)}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppLayout>
  );
}
