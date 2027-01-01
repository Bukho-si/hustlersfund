import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency, formatDate } from '@/lib/constants';
import { Loader2, Upload, Banknote, Landmark, ListChecks } from 'lucide-react';

export default function AdminBankReconciliation() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [chargeAmount, setChargeAmount] = useState('');
  const [chargeReason, setChargeReason] = useState('');
  const [reference, setReference] = useState('');

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: ['bank-reconciliations'],
    queryFn: async () => {
      const { data, error: queryError } = await supabase
        .from('bank_reconciliations')
        .select('id, statement_date, raw_reference, gross_amount, charges_amount, net_amount, reason, status, created_at')
        .order('created_at', { ascending: false })
        .limit(50);

      if (queryError) throw queryError;
      return data;
    },
  });

  const recordCharge = useMutation({
    mutationFn: async ({ amount, reason, bankReference }: { amount: number; reason: string; bankReference: string }) => {
      const { error: rpcError } = await supabase.rpc('record_bank_charge', {
        _amount: amount,
        _reason: reason,
        _reference: bankReference || null,
      });
      if (rpcError) throw rpcError;
    },
    onSuccess: async () => {
      toast({ title: 'Bank charge recorded', description: 'The charge is now in the reconciliation ledger.' });
      setChargeAmount('');
      setChargeReason('');
      setReference('');
      await queryClient.invalidateQueries({ queryKey: ['bank-reconciliations'] });
    },
    onError: (mutationError: Error) => {
      toast({ title: 'Failed to record charge', description: mutationError.message, variant: 'destructive' });
    },
  });

  const submitCharge = () => {
    const amount = Number.parseFloat(chargeAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast({ title: 'Enter a valid charge amount', variant: 'destructive' });
      return;
    }
    if (!chargeReason.trim()) {
      toast({ title: 'Reason is mandatory', variant: 'destructive' });
      return;
    }
    recordCharge.mutate({ amount, reason: chargeReason.trim(), bankReference: reference.trim() });
  };

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Bank Reconciliation" subtitle="Match bank statements to member payments" showBack />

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
              CSV upload and side-by-side matching are the next implementation phase.
            </p>
            <Input type="file" accept=".csv" disabled title="CSV matching coming in Phase 2" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Banknote className="h-4 w-4 text-warning" />
              Record Bank Charge
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="charge-amount">Charge amount (R)</Label>
              <Input
                id="charge-amount"
                type="number"
                min="0.01"
                step="0.01"
                value={chargeAmount}
                onChange={(event) => setChargeAmount(event.target.value)}
                placeholder="e.g. 85"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="charge-reason">Reason (mandatory)</Label>
              <Input
                id="charge-reason"
                value={chargeReason}
                onChange={(event) => setChargeReason(event.target.value)}
                placeholder="e.g. Monthly account fee"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="charge-reference">Bank reference (optional)</Label>
              <Input
                id="charge-reference"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Statement reference"
              />
            </div>
            <Button size="sm" onClick={submitCharge} disabled={recordCharge.isPending}>
              {recordCharge.isPending ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Landmark className="h-3 w-3 mr-1" />}
              Record Charge
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <ListChecks className="h-3.5 w-3.5 text-success" />
            Statement Lines
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
          ) : error ? (
            <p className="text-sm text-destructive py-4">Could not load reconciliation entries: {error.message}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4 text-center">No reconciliation entries yet.</p>
          ) : (
            <div className="space-y-2">
              {rows.map((row) => (
                <div key={row.id} className="grid grid-cols-[1fr_auto] gap-3 border-b py-3 text-sm last:border-0">
                  <div>
                    <p className="font-medium">{row.reason || row.raw_reference || 'Bank statement entry'}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(row.statement_date)} · {row.status}
                      {row.raw_reference ? ` · ${row.raw_reference}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">{formatCurrency(Number(row.net_amount || 0))}</p>
                    {Number(row.charges_amount || 0) > 0 && (
                      <p className="text-xs text-muted-foreground">Charges {formatCurrency(Number(row.charges_amount))}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AppLayout>
  );
}
