import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentCycle } from '@/hooks/useContributionCycles';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { useContributionSettings, getJoiningFeeRemaining, getWeeklySubscription } from '@/hooks/useContributionSettings';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { useToast } from '@/hooks/use-toast';
import { formatCurrency, getSastDateKey } from '@/lib/constants';
import { compressImageFile } from '@/lib/imageCompression';
import { cn } from '@/lib/utils';
import { Banknote, Building2, CheckCircle2, Loader2, Upload } from 'lucide-react';

type PaymentCategory = 'weekly' | 'joining_fee' | 'loan' | 'emergency';
type RepaymentOption = 'interest_only' | 'part_payment' | 'full_payment';

interface LoanOption {
  id: string;
  type: string;
  outstanding_balance: number;
  interest_amount: number | null;
}

interface EmergencyOption {
  id: string;
  title: string;
  remaining: number;
}

const CATEGORY_LABELS: Record<PaymentCategory, string> = {
  weekly: 'Weekly subscription',
  joining_fee: 'Joining fee',
  loan: 'Loan',
  emergency: 'Emergency',
};

export default function PaymentSubmit() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const { settings } = useContributionSettings();
  const { activeSeason, enrolment, isLoading: seasonLoading } = useMemberSeason();
  const { data: currentCycle, isLoading: cycleLoading } = useCurrentCycle();

  const requestedType = searchParams.get('type');
  const initialCategory: PaymentCategory = requestedType === 'loan_repayment' || requestedType === 'loan'
    ? 'loan'
    : requestedType === 'joining_fee' || requestedType === 'emergency'
      ? requestedType
      : 'weekly';

  const [category, setCategory] = useState<PaymentCategory>(initialCategory);
  const [loanId, setLoanId] = useState(searchParams.get('loanId') || '');
  const [emergencyDueId, setEmergencyDueId] = useState(searchParams.get('emergencyDueId') || '');
  const [repaymentOption, setRepaymentOption] = useState<RepaymentOption>('part_payment');
  const [method, setMethod] = useState<'eft' | 'cash_atm'>('eft');
  const [amountOverride, setAmountOverride] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [notes, setNotes] = useState('');

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ['payment-profile', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('member_profiles')
        .select('membership_slots, joining_fee_paid_total')
        .eq('user_id', user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const { data: loans = [], isLoading: loansLoading } = useQuery({
    queryKey: ['payment-loans', user?.id],
    queryFn: async (): Promise<LoanOption[]> => {
      const { data, error } = await supabase
        .from('loans')
        .select('id, type, outstanding_balance, interest_amount')
        .eq('member_user_id', user!.id)
        .in('status', ['approved', 'disbursed'])
        .gt('outstanding_balance', 0)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []).map((loan) => ({
        ...loan,
        outstanding_balance: Number(loan.outstanding_balance),
        interest_amount: loan.interest_amount === null ? null : Number(loan.interest_amount),
      }));
    },
    enabled: !!user?.id,
  });

  const { data: rawEmergencyDues = [], isLoading: emergenciesLoading } = useQuery({
    queryKey: ['payment-emergencies', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('emergency_dues')
        .select('id, amount_due, amount_paid, event:emergency_events!inner(title, status)')
        .eq('member_user_id', user!.id)
        .eq('event.status', 'active')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id,
  });

  const { data: existingPayments = [], isLoading: paymentsLoading } = useQuery({
    queryKey: ['payment-blockers', user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('payments')
        .select('cycle_id, base_amount, joining_fee_amount, emergency_due_id, status')
        .eq('member_user_id', user!.id)
        .in('status', ['submitted', 'pending_verification', 'verified']);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id,
  });

  const { data: catchUp = [] } = useQuery({
    queryKey: ['my-catch-up', user?.id, activeSeason?.id],
    queryFn: async () => {
      const { data, error } = await yearEndRpc('member_catch_up', {
        _member_user_id: user!.id,
        _season_id: activeSeason!.id,
      });
      if (error) throw error;
      return data as { amount_due: number }[];
    },
    enabled: !!user?.id && !!activeSeason?.id && !!enrolment,
  });

  const slots = enrolment?.slots || profile?.membership_slots || 1;
  const weeklyDue = getWeeklySubscription(slots, settings);
  const joiningFeeRemaining = getJoiningFeeRemaining(slots, Number(profile?.joining_fee_paid_total || 0), settings);
  const contributionWeekAvailable = !!activeSeason && !!enrolment && !!currentCycle
    && currentCycle.season_id === activeSeason.id && !settings.catch_up_freeze;
  const weeklyBlocked = existingPayments.some((payment) =>
    payment.cycle_id === currentCycle?.id && Number(payment.base_amount || 0) > 0);
  const pendingPayments = existingPayments.filter((payment) =>
    payment.status === 'submitted' || payment.status === 'pending_verification');
  const joiningBlocked = pendingPayments.some((payment) => Number(payment.joining_fee_amount || 0) > 0);
  const pendingEmergencyIds = new Set(pendingPayments.map((payment) => payment.emergency_due_id).filter(Boolean));

  const emergencyOptions = useMemo<EmergencyOption[]>(() => rawEmergencyDues
    .map((due: any) => ({
      id: due.id,
      title: due.event?.title || 'Emergency contribution',
      remaining: Math.max(0, Number(due.amount_due) - Number(due.amount_paid)),
    }))
    .filter((due) => due.remaining > 0 && !pendingEmergencyIds.has(due.id)), [rawEmergencyDues, existingPayments]);

  const availableCategories = useMemo<PaymentCategory[]>(() => {
    const available: PaymentCategory[] = [];
    if (contributionWeekAvailable && !weeklyBlocked) available.push('weekly');
    if (contributionWeekAvailable && joiningFeeRemaining > 0 && !joiningBlocked) available.push('joining_fee');
    if (loans.length > 0) available.push('loan');
    if (emergencyOptions.length > 0) available.push('emergency');
    return available;
  }, [contributionWeekAvailable, weeklyBlocked, joiningFeeRemaining, joiningBlocked, loans.length, emergencyOptions.length]);

  const optionsLoading = seasonLoading || cycleLoading || profileLoading || loansLoading || emergenciesLoading || paymentsLoading;
  const selectedCategory = availableCategories.includes(category) ? category : availableCategories[0];

  useEffect(() => {
    if (optionsLoading || availableCategories.length === 0 || availableCategories.includes(category)) return;
    setCategory(availableCategories[0]);
    setAmountOverride(null);
  }, [optionsLoading, availableCategories, category]);

  const selectedLoan = loans.find((loan) => loan.id === loanId) || loans[0];
  const selectedEmergency = emergencyOptions.find((due) => due.id === emergencyDueId) || emergencyOptions[0];
  const outstanding = catchUp.reduce((sum, item) => sum + Number(item.amount_due || 0), 0);

  const suggestedAmount = selectedCategory === 'weekly'
    ? weeklyDue
    : selectedCategory === 'joining_fee'
      ? joiningFeeRemaining
      : selectedCategory === 'loan' && selectedLoan
        ? repaymentOption === 'interest_only'
          ? Math.min(Number(selectedLoan.interest_amount || 0), Number(selectedLoan.outstanding_balance))
          : Number(selectedLoan.outstanding_balance)
        : selectedCategory === 'emergency' && selectedEmergency
          ? selectedEmergency.remaining
          : 0;

  const amount = amountOverride ?? (suggestedAmount > 0 ? String(suggestedAmount) : '');
  const numericAmount = Number(amount) || 0;
  const cashFee = method === 'cash_atm' ? settings.cash_atm_fee_amount : 0;
  const totalAmount = numericAmount + cashFee;
  const amountReadOnly = selectedCategory === 'loan' && repaymentOption === 'full_payment';
  const maxAmount = selectedCategory === 'joining_fee'
    ? joiningFeeRemaining
    : selectedCategory === 'loan'
      ? Number(selectedLoan?.outstanding_balance || 0)
      : selectedCategory === 'emergency'
        ? Number(selectedEmergency?.remaining || 0)
        : undefined;

  const chooseCategory = (value: PaymentCategory) => {
    setCategory(value);
    setAmountOverride(null);
  };

  const validate = (): string | null => {
    if (!selectedCategory || !availableCategories.includes(selectedCategory)) return 'Choose an available payment category.';
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return 'Enter an amount greater than zero.';
    if (!/^\d+(\.\d{1,2})?$/.test(amount)) return 'Enter an amount with at most two decimal places.';
    if (maxAmount !== undefined && numericAmount > maxAmount) return `Amount cannot exceed ${formatCurrency(maxAmount)}.`;
    if (selectedCategory === 'loan' && !selectedLoan) return 'Choose a loan.';
    if (selectedCategory === 'loan' && repaymentOption === 'full_payment' && numericAmount !== Number(selectedLoan.outstanding_balance)) {
      return 'Full settlement must equal the outstanding loan balance.';
    }
    if (selectedCategory === 'emergency' && !selectedEmergency) return 'Choose an emergency contribution.';
    if (!proofFile) return 'Please upload proof of payment.';
    return null;
  };

  const submitMutation = useMutation({
    mutationFn: async () => {
      const problem = validate();
      if (problem || !user) throw new Error(problem || 'Please sign in again.');
      const uploadFile = await compressImageFile(proofFile!);
      const extension = uploadFile.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('payment-proofs').upload(fileName, uploadFile);
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('payment-proofs').getPublicUrl(fileName);

      const { error } = await supabase.rpc('submit_member_payment', {
        _category: selectedCategory,
        _amount: numericAmount,
        _method: method,
        _proof_file_url: publicUrl,
        _notes: notes.trim() || undefined,
        _loan_id: selectedCategory === 'loan' ? selectedLoan.id : undefined,
        _loan_repayment_type: selectedCategory === 'loan' ? repaymentOption : undefined,
        _emergency_due_id: selectedCategory === 'emergency' ? selectedEmergency.id : undefined,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: 'Payment submitted', description: 'Your payment is waiting for official verification.' });
      queryClient.invalidateQueries({ queryKey: ['payment-blockers'] });
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      navigate('/payments');
    },
    onError: (error: any) => {
      toast({ title: 'Could not submit payment', description: error.message || 'Please try again.', variant: 'destructive' });
    },
  });

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'application/pdf'].includes(file.type)) {
      toast({ title: 'Invalid file', description: 'Use a JPG, PNG, HEIC, WebP or PDF.', variant: 'destructive' });
      event.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: 'File too large', description: 'The maximum file size is 5MB.', variant: 'destructive' });
      event.target.value = '';
      return;
    }
    setProofFile(file);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const problem = validate();
    if (problem) {
      toast({ title: 'Check your payment', description: problem, variant: 'destructive' });
      return;
    }
    submitMutation.mutate();
  };

  const today = getSastDateKey();
  const unavailableMessage = activeSeason && activeSeason.start_date > today
    ? `${activeSeason.label} starts on ${activeSeason.start_date}. Loan and emergency payments appear here when they are active.`
    : 'There are no open weekly, joining-fee, loan or emergency payments for your account right now.';

  return (
    <AppLayout>
      <PageHeader title="Pay" showBack />

      {optionsLoading ? (
        <Card className="h-72 animate-pulse bg-muted/50" />
      ) : availableCategories.length === 0 ? (
        <Card><CardContent className="p-6">
          <h2 className="font-semibold text-lg">No payments are currently available</h2>
          <p className="text-sm text-muted-foreground mt-2">{unavailableMessage}</p>
          <Link to="/dashboard"><Button variant="outline" className="mt-5">Back home</Button></Link>
        </CardContent></Card>
      ) : (
        <form onSubmit={handleSubmit}>
          <Card><CardContent className="p-5">
            <section>
              <Label className="text-sm font-semibold">What are you paying for?</Label>
              <div className="grid grid-cols-2 gap-2 mt-3">
                {availableCategories.map((value) => (
                  <Button key={value} type="button" variant={selectedCategory === value ? 'default' : 'outline'}
                    className="h-11 rounded-xl" onClick={() => chooseCategory(value)}>
                    {CATEGORY_LABELS[value]}
                  </Button>
                ))}
              </div>
            </section>

            {selectedCategory === 'loan' && selectedLoan && (
              <section className="mt-6 pt-5 border-t border-border/60">
                <Label htmlFor="payment-loan">Choose loan</Label>
                <Select value={selectedLoan.id} onValueChange={(value) => { setLoanId(value); setAmountOverride(null); }}>
                  <SelectTrigger id="payment-loan" className="mt-2 rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {loans.map((loan) => <SelectItem key={loan.id} value={loan.id}>
                      {loan.type === 'petrol' ? 'Petrol' : 'Personal'} loan · {formatCurrency(loan.outstanding_balance)}
                    </SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  {(['interest_only', 'part_payment', 'full_payment'] as RepaymentOption[]).map((option) => (
                    <Button key={option} type="button" size="sm" variant={repaymentOption === option ? 'default' : 'outline'}
                      onClick={() => { setRepaymentOption(option); setAmountOverride(null); }}>
                      {option === 'interest_only' ? 'Interest' : option === 'part_payment' ? 'Part payment' : 'Full amount'}
                    </Button>
                  ))}
                </div>
              </section>
            )}

            {selectedCategory === 'emergency' && selectedEmergency && (
              <section className="mt-6 pt-5 border-t border-border/60">
                <Label htmlFor="payment-emergency">Choose emergency</Label>
                <Select value={selectedEmergency.id} onValueChange={(value) => { setEmergencyDueId(value); setAmountOverride(null); }}>
                  <SelectTrigger id="payment-emergency" className="mt-2 rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {emergencyOptions.map((due) => <SelectItem key={due.id} value={due.id}>
                      {due.title} · {formatCurrency(due.remaining)}
                    </SelectItem>)}
                  </SelectContent>
                </Select>
              </section>
            )}

            <section className="mt-6 pt-5 border-t border-border/60">
              <Label htmlFor="payment-amount">Payment amount</Label>
              <div className="flex items-center gap-3 mt-2 rounded-xl border border-input bg-background px-4 focus-within:ring-2 focus-within:ring-ring">
                <span className="text-xl font-semibold text-muted-foreground">R</span>
                <Input id="payment-amount" type="number" min="0.01" step="0.01" max={maxAmount}
                  value={amount} readOnly={amountReadOnly}
                  onChange={(event) => setAmountOverride(event.target.value)}
                  className="h-14 border-0 px-0 text-2xl font-bold shadow-none focus-visible:ring-0" />
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                {selectedCategory === 'weekly' && `${formatCurrency(settings.weekly_subscription_amount)} × ${slots} ${slots === 1 ? 'slot' : 'slots'} · Edit to pay less, catch up or pay ahead.`}
                {selectedCategory === 'joining_fee' && `Remaining joining fee: ${formatCurrency(joiningFeeRemaining)}.`}
                {selectedCategory === 'loan' && selectedLoan && `Outstanding loan balance: ${formatCurrency(selectedLoan.outstanding_balance)}.`}
                {selectedCategory === 'emergency' && selectedEmergency && `Remaining for ${selectedEmergency.title}: ${formatCurrency(selectedEmergency.remaining)}.`}
              </p>
              {selectedCategory === 'weekly' && outstanding > weeklyDue && (
                <Button type="button" variant="outline" size="sm" className="mt-3" onClick={() => setAmountOverride(String(outstanding))}>
                  Pay all open weeks {formatCurrency(outstanding)}
                </Button>
              )}
            </section>

            <section className="mt-6 pt-5 border-t border-border/60">
              <Label className="text-sm font-semibold">Payment method</Label>
              <div className="grid grid-cols-2 gap-2 mt-3">
                <Button type="button" variant={method === 'eft' ? 'default' : 'outline'} className="h-12 rounded-xl" onClick={() => setMethod('eft')}>
                  <Building2 className="h-4 w-4" />EFT
                </Button>
                <Button type="button" variant={method === 'cash_atm' ? 'default' : 'outline'} className="h-12 rounded-xl" onClick={() => setMethod('cash_atm')}>
                  <Banknote className="h-4 w-4" />Cash / ATM
                </Button>
              </div>
              {method === 'cash_atm' && <p className="text-xs text-muted-foreground mt-2">Cash/ATM fee: {formatCurrency(cashFee)}</p>}
            </section>

            <section className="mt-6 pt-5 border-t border-border/60">
              <Label htmlFor="proof-file" className="text-sm font-semibold">Proof of payment</Label>
              <label htmlFor="proof-file" className={cn('mt-2 flex items-center justify-center gap-3 rounded-xl border border-dashed p-4 cursor-pointer text-center', proofFile ? 'border-success bg-success/5' : 'border-input hover:border-accent')}>
                {proofFile ? <CheckCircle2 className="h-5 w-5 text-success" /> : <Upload className="h-5 w-5 text-muted-foreground" />}
                <span className="text-sm">{proofFile ? proofFile.name : 'Upload JPG, PNG, HEIC, WebP or PDF · max 5MB'}</span>
              </label>
              <input id="proof-file" type="file" accept=".jpg,.jpeg,.png,.heic,.heif,.webp,.pdf" onChange={handleFileChange} className="sr-only" />
            </section>

            <section className="mt-5">
              <Label htmlFor="payment-notes" className="text-sm">Note (optional)</Label>
              <Textarea id="payment-notes" value={notes} onChange={(event) => setNotes(event.target.value)}
                placeholder="Add a reference or note" maxLength={500} rows={2} className="mt-2 rounded-xl" />
            </section>

            <section className="mt-6 pt-5 border-t border-border/60">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs text-muted-foreground">{CATEGORY_LABELS[selectedCategory]}</p>
                  <p className="text-sm font-semibold mt-0.5">Total</p>
                </div>
                <p className="text-2xl font-bold tabular-nums">{formatCurrency(totalAmount)}</p>
              </div>
              <Button type="submit" disabled={submitMutation.isPending}
                className="w-full h-12 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold shadow-gold mt-5">
                {submitMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                {submitMutation.isPending ? 'Submitting…' : 'Submit payment'}
              </Button>
            </section>
          </CardContent></Card>
        </form>
      )}
    </AppLayout>
  );
}
