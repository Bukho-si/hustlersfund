import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter,
  DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { formatCurrency } from '@/lib/constants';
import { useToast } from '@/hooks/use-toast';
import { Loader2, FileDown, LogOut, Save } from 'lucide-react';

interface MemberLike {
  id: string;
  user_id: string;
  full_name: string;
}

interface ClosingStatement {
  contributions: number;
  joiningFee: number;
  loanDebt: number;
  penalties: number;
  netPosition: number;
}

interface Props {
  member: MemberLike;
}

/**
 * Bilateral member exit sign-off: shows the closing statement and generates a
 * settlement slip (net position = savings − debt). Printable PDF/export is Phase 2.
 */
export function MemberExitDialog({ member }: Props) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [statement, setStatement] = useState<ClosingStatement | null>(null);
  const [loading, setLoading] = useState(false);
  const [reference, setReference] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setStatement(null);

    (async () => {
      const [walletRes, loansRes, penaltiesRes] = await Promise.all([
        supabase.from('member_wallets').select('*').eq('member_user_id', member.user_id).maybeSingle(),
        supabase.from('loans').select('outstanding_balance').eq('member_user_id', member.user_id).in('status', ['approved', 'disbursed']),
        supabase.from('loan_penalties').select('amount').eq('member_user_id', member.user_id).is('waived_at', null),
      ]);

      const wallet = walletRes.data;
      const contributions = Number(wallet?.contribution_balance || 0);
      const joiningFee = Number(wallet?.joining_fee_balance || 0);
      const loanDebt = (loansRes.data || []).reduce((s, l) => s + Number(l.outstanding_balance || 0), 0);

      setStatement({
        contributions,
        joiningFee,
        loanDebt,
        penalties: (penaltiesRes.data || []).reduce((sum, penalty) => sum + Number(penalty.amount || 0), 0),
        netPosition: contributions - loanDebt,
      });
      setLoading(false);
    })();
  }, [open, member.user_id]);

  const createSettlement = async () => {
    setCreating(true);
    try {
      const { data, error } = await yearEndRpc('create_exit_settlement', { _member_user_id: member.user_id });
      if (error) throw error;
      const result = data as { reference?: string } | null;
      setReference(result?.reference ?? null);
      toast({ title: 'Settlement recorded', description: result?.reference ? `Reference ${result.reference}` : 'Saved' });
    } catch (err: any) {
      toast({ title: 'Failed to record', description: err.message, variant: 'destructive' });
    } finally {
      setCreating(false);
    }
  };

  const downloadSlip = () => {
    if (!statement) return;
    const lines = [
      'HUSTLERS FUND — MEMBER EXIT SETTLEMENT SLIP',
      '==============================================',
      `Member: ${member.full_name}`,
      `Date: ${new Date().toISOString()}`,
      '',
      `Total Verified Contributions: ${formatCurrency(statement.contributions)}`,
      `Joining Fee Paid:              ${formatCurrency(statement.joiningFee)}`,
      `Active Loan Balances:          ${formatCurrency(statement.loanDebt)}`,
      `Penalties Included Above:      ${formatCurrency(statement.penalties)}`,
      '----------------------------------------------',
      `NET POSITION:                  ${formatCurrency(statement.netPosition)}`,
      '',
      'Member signature: ________________________',
      'Official signature: ______________________',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `exit-settlement-${member.full_name.replace(/\s+/g, '-').toLowerCase()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 text-xs">
          <LogOut className="h-3 w-3 mr-1" />
          Exit Settlement
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Member Exit Sign-Off</DialogTitle>
          <DialogDescription>{member.full_name} — closing statement</DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : statement ? (
          <div className="space-y-2 text-sm py-2">
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">Verified contributions</span>
              <span>{formatCurrency(statement.contributions)}</span>
            </div>
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">Joining fee paid</span>
              <span>{formatCurrency(statement.joiningFee)}</span>
            </div>
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">Active loan balances</span>
              <span className="text-destructive">−{formatCurrency(statement.loanDebt)}</span>
            </div>
            <div className="flex justify-between py-2 border-b">
              <span className="text-muted-foreground">Penalties included above</span>
              <span>−{formatCurrency(statement.penalties)}</span>
            </div>
            <div className="flex justify-between py-2 font-bold text-lg">
              <span>Net position</span>
              <span className="text-accent">{formatCurrency(statement.netPosition)}</span>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground py-4">Could not load financials.</p>
        )}

        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Close</Button>
          {reference && (
            <span className="mr-auto self-center text-xs font-medium text-muted-foreground">
              Ref: {reference}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={createSettlement} disabled={creating}>
            {creating ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Save className="h-3 w-3 mr-1" />}
            Create Record
          </Button>
          <Button size="sm" onClick={downloadSlip} disabled={!statement}>
            <FileDown className="h-3 w-3 mr-1" />
            Download Slip
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
