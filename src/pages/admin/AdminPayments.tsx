import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { formatCurrency, formatDate } from '@/lib/constants';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { EditPaymentDialog } from '@/components/admin/EditPaymentDialog';
import { PaymentHistoryDialog } from '@/components/admin/PaymentHistoryDialog';
import { VerifiedPaymentsList } from '@/components/admin/VerifiedPaymentsList';
import {
  Search, FileCheck, CheckCircle2, XCircle, Eye, Pencil, History, Loader2, Building2, Banknote,
} from 'lucide-react';

interface PaymentWithProfile {
  id: string;
  member_user_id: string;
  method: string;
  base_amount: number;
  loan_repayment_amount: number;
  joining_fee_amount: number;
  late_fine_amount: number;
  cash_fee_amount: number;
  emergency_total_amount: number;
  total_amount: number;
  submitted_at: string;
  status: string;
  proof_file_url: string | null;
  notes: string | null;
  profile: { full_name: string } | null;
}

export default function AdminPayments() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [payments, setPayments] = useState<PaymentWithProfile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [review, setReview] = useState<PaymentWithProfile | null>(null);
  const [editPayment, setEditPayment] = useState<PaymentWithProfile | null>(null);
  const [historyPayment, setHistoryPayment] = useState<PaymentWithProfile | null>(null);

  useEffect(() => { fetchPayments(); }, []);

  const fetchPayments = async () => {
    const { data, error } = await supabase
      .from('payments')
      .select('*')
      .in('status', ['submitted', 'pending_verification'])
      .order('submitted_at', { ascending: true });

    if (error) {
      console.error('Error fetching payments:', error);
      setIsLoading(false);
      return;
    }

    const withProfiles = await Promise.all(
      (data ?? []).map(async (payment) => {
        const { data: profile } = await supabase
          .from('member_profiles')
          .select('full_name')
          .eq('user_id', payment.member_user_id)
          .maybeSingle();
        return { ...payment, profile };
      }),
    );
    setPayments(withProfiles as PaymentWithProfile[]);
    setIsLoading(false);
  };

  const verify = async (payment: PaymentWithProfile) => {
    if (!user) return;
    setProcessingId(payment.id);
    try {
      const { error } = await supabase
        .from('payments')
        .update({ status: 'verified', verified_by: user.id, verified_at: new Date().toISOString() })
        .eq('id', payment.id);
      if (error) throw error;
      toast({ title: 'Payment verified' });
      setReview(null);
      fetchPayments();
    } catch (err: any) {
      toast({ title: 'Verification failed', description: err.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  const reject = async (payment: PaymentWithProfile) => {
    if (!user || !rejectReason.trim()) {
      toast({ title: 'Reason required', description: 'Provide a rejection reason.', variant: 'destructive' });
      return;
    }
    setProcessingId(payment.id);
    try {
      const { error } = await supabase
        .from('payments')
        .update({ status: 'rejected', verified_by: user.id, verified_at: new Date().toISOString(), rejection_reason: rejectReason.trim() })
        .eq('id', payment.id);
      if (error) throw error;
      toast({ title: 'Payment rejected' });
      setRejectReason('');
      setReview(null);
      fetchPayments();
    } catch (err: any) {
      toast({ title: 'Rejection failed', description: err.message, variant: 'destructive' });
    } finally {
      setProcessingId(null);
    }
  };

  const openProof = async (url: string) => {
    const bucketPath = url.includes('/payment-proofs/') ? url.split('/payment-proofs/').pop() : null;
    if (bucketPath) {
      const { data } = await supabase.storage.from('payment-proofs').createSignedUrl(decodeURIComponent(bucketPath), 300);
      window.open(data?.signedUrl ?? url, '_blank');
    } else {
      window.open(url, '_blank');
    }
  };

  const filtered = payments.filter((p) =>
    (p.profile?.full_name ?? '').toLowerCase().includes(query.toLowerCase()),
  );

  const renderLines = (p: PaymentWithProfile) => (
    <div className="space-y-1 text-sm">
      {Number(p.base_amount) > 0 && <Line k="Weekly" v={p.base_amount} />}
      {Number(p.loan_repayment_amount) > 0 && <Line k="Loan repayment" v={p.loan_repayment_amount} accent />}
      {Number(p.joining_fee_amount) > 0 && <Line k="Joining fee" v={p.joining_fee_amount} />}
      {Number(p.late_fine_amount) > 0 && <Line k="Late fine" v={p.late_fine_amount} />}
      {Number(p.cash_fee_amount) > 0 && <Line k="Cash/ATM fee" v={p.cash_fee_amount} />}
      {Number(p.emergency_total_amount) > 0 && <Line k="Emergency" v={p.emergency_total_amount} />}
      <div className="flex justify-between font-semibold pt-2 border-t border-border/60">
        <span>Total</span><span className="tabular-nums">{formatCurrency(Number(p.total_amount))}</span>
      </div>
    </div>
  );

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Payments" subtitle="Verify member payments" />

      <Tabs defaultValue="to-verify">
        <TabsList className="w-full mb-4">
          <TabsTrigger value="to-verify" className="flex-1">To verify ({payments.length})</TabsTrigger>
          <TabsTrigger value="verified" className="flex-1">Verified</TabsTrigger>
        </TabsList>

        <TabsContent value="to-verify">
          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by member…"
              className="pl-9"
              aria-label="Search payments by member"
            />
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
          ) : filtered.length === 0 ? (
            <Card><CardContent className="p-8 text-center">
              <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-3" />
              <h3 className="font-semibold">All caught up</h3>
              <p className="text-sm text-muted-foreground mt-1">No payments awaiting verification.</p>
            </CardContent></Card>
          ) : (
            <div className="space-y-2">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setReview(p)}
                  className="w-full text-left rounded-lg border border-border/60 bg-card hover:border-accent/40 p-3.5 flex items-center gap-3 transition-colors"
                >
                  <span className="h-9 w-9 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    {p.method === 'eft' ? <Building2 className="h-4 w-4 text-info" /> : <Banknote className="h-4 w-4 text-warning" />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium truncate">{p.profile?.full_name ?? 'Unknown'}</span>
                    <span className="block text-xs text-muted-foreground">{formatDate(p.submitted_at)}</span>
                  </span>
                  <span className="text-sm font-semibold tabular-nums">{formatCurrency(Number(p.total_amount))}</span>
                </button>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="verified">
          <VerifiedPaymentsList />
        </TabsContent>
      </Tabs>

      {/* Review panel */}
      <Dialog open={!!review} onOpenChange={(open) => !open && setReview(null)}>
        <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCheck className="h-5 w-5 text-accent" />
              Review payment — {review?.profile?.full_name ?? 'Unknown'}
            </DialogTitle>
          </DialogHeader>
          {review && (
            <div className="space-y-4">
              <div className="text-xs text-muted-foreground">
                Submitted {formatDate(review.submitted_at)} · {review.method === 'eft' ? 'EFT' : 'Cash/ATM'}
              </div>
              {renderLines(review)}
              {review.notes && <p className="text-xs text-muted-foreground italic">"{review.notes}"</p>}
              {review.proof_file_url && (
                <Button variant="outline" size="sm" className="w-full" onClick={() => openProof(review.proof_file_url!)}>
                  <Eye className="h-4 w-4 mr-1" /> View proof
                </Button>
              )}

              <div className="space-y-1.5">
                <Button
                  size="sm"
                  className="w-full bg-success text-success-foreground hover:bg-success/90"
                  disabled={processingId === review.id}
                  onClick={() => verify(review)}
                >
                  {processingId === review.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4 mr-1" />}
                  Verify
                </Button>
                <div className="grid grid-cols-2 gap-1.5">
                  <Button variant="outline" size="sm" onClick={() => { setEditPayment(review); }}>
                    <Pencil className="h-3.5 w-3.5 mr-1" /> Edit
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => { setHistoryPayment(review); }}>
                    <History className="h-3.5 w-3.5 mr-1" /> History
                  </Button>
                </div>
                <div className="space-y-1.5 pt-1 border-t border-border/60">
                  <Textarea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Reason for rejection (required)…"
                    rows={2}
                    aria-label="Rejection reason"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-destructive border-destructive/30 hover:bg-destructive/10"
                    disabled={processingId === review.id}
                    onClick={() => reject(review)}
                  >
                    <XCircle className="h-4 w-4 mr-1" /> Reject
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <EditPaymentDialog
        open={!!editPayment}
        onOpenChange={(open) => !open && setEditPayment(null)}
        payment={editPayment as any}
        onSaved={fetchPayments}
      />
      <PaymentHistoryDialog
        open={!!historyPayment}
        onOpenChange={(open) => !open && setHistoryPayment(null)}
        paymentId={historyPayment?.id ?? null}
        memberName={historyPayment?.profile?.full_name}
      />
    </AppLayout>
  );
}

function Line({ k, v, accent }: { k: string; v: number; accent?: boolean }) {
  return (
    <div className="flex justify-between">
      <span className={accent ? 'text-info' : 'text-muted-foreground'}>{k}</span>
      <span className="tabular-nums">{formatCurrency(Number(v))}</span>
    </div>
  );
}
