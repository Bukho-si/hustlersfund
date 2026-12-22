import { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { useToast } from '@/hooks/use-toast';
import { formatCurrency } from '@/lib/constants';
import { useContributionSettings, getWeeklySubscription, getJoiningFeeRemaining } from '@/hooks/useContributionSettings';
import { compressImageFile } from '@/lib/imageCompression';
import { Upload, Building2, Banknote, Loader2, CheckCircle2, Info } from 'lucide-react';

// First week of stokvel operations - joining fees only
const JOINING_FEE_ONLY_WEEK_START = '2026-02-02';

export default function PaymentSubmit() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const { settings } = useContributionSettings();
  
  const paymentType = searchParams.get('type');
  const loanAmount = parseFloat(searchParams.get('amount') || '0');
  const loanInterestParam = parseFloat(searchParams.get('interest') || '0');
  const loanType = searchParams.get('loanType') || '';
  const loanId = searchParams.get('loanId') || '';
  const isLoanRepayment = paymentType === 'loan_repayment' && loanAmount > 0;

  const [repaymentOption, setRepaymentOption] = useState<'interest_only' | 'part_payment' | 'full_payment'>('full_payment');
  const [partAmount, setPartAmount] = useState('');
  const [method, setMethod] = useState<'eft' | 'cash_atm'>('eft');
  const [notes, setNotes] = useState(isLoanRepayment ? 'Loan repayment' : '');
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [membershipSlots, setMembershipSlots] = useState(1);
  const [joiningFeePaidTotal, setJoiningFeePaidTotal] = useState(0);
  const [isJoiningFeeOnlyWeek, setIsJoiningFeeOnlyWeek] = useState(false);
  const [currentCycleId, setCurrentCycleId] = useState<string | null>(null);
  const [cycleLoaded, setCycleLoaded] = useState(false);
  const [loanInterest, setLoanInterest] = useState(loanInterestParam);
  const [hasExistingPayment, setHasExistingPayment] = useState(false);
  // null means untouched: follow the slot-based due as profile/settings load.
  const [weeklyAmountOverride, setWeeklyAmount] = useState<string | null>(null);

  // Active season + this member's opt-in enrolment (new season model).
  const { data: activeSeason } = useQuery({
    queryKey: ['payment-active-season'],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from('seasons')
        .select('id, label, start_date')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ?? null;
    },
  });

  const { data: enrolment } = useQuery({
    queryKey: ['my-enrolment', activeSeason?.id, user?.id],
    queryFn: async () => {
      if (!user?.id || !activeSeason?.id) return null;
      const { data } = await (supabase as any)
        .from('season_enrolments')
        .select('slots')
        .eq('season_id', activeSeason.id)
        .eq('member_user_id', user.id)
        .maybeSingle();
      return data ?? null;
    },
    enabled: !!user?.id && !!activeSeason?.id,
  });

  const { data: catchUp } = useQuery({
    queryKey: ['my-catch-up', user?.id, activeSeason?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data, error } = await yearEndRpc('member_catch_up', {
        _member_user_id: user.id,
        _season_id: activeSeason?.id ?? undefined,
      });
      if (error) throw error;
      return data as { amount_due: number }[];
    },
    enabled: !!user?.id && activeSeason !== undefined,
  });
  const outstanding = (catchUp ?? []).reduce((s, o) => s + Number(o.amount_due || 0), 0);

  // No enrolment in an open season means no subscription obligation.
  const showSubscriptionGate = !isLoanRepayment && !!activeSeason?.id && enrolment === null;
  const showCycleGate = !isLoanRepayment && !!activeSeason?.id && cycleLoaded && !currentCycleId;
  const subscriptionBlocked = showSubscriptionGate || showCycleGate;

  useEffect(() => {
    if (user) {
      checkProfileAndDues();
      checkCurrentCycle();
    }
  }, [user]);

  // Fetch loan interest from DB if not provided in URL
  useEffect(() => {
    if (isLoanRepayment && loanInterestParam === 0 && loanId) {
      const fetchLoanInterest = async () => {
        const { data } = await supabase
          .from('loans')
          .select('interest_amount')
          .eq('id', loanId)
          .maybeSingle();
        if (data?.interest_amount) {
          setLoanInterest(data.interest_amount);
        }
      };
      fetchLoanInterest();
    }
  }, [isLoanRepayment, loanInterestParam, loanId]);

  const checkCurrentCycle = async () => {
    setCycleLoaded(false);
    setCurrentCycleId(null);
    setHasExistingPayment(false);
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' });
    const { data: cycle, error } = await supabase
      .from('contribution_cycles')
      .select('id, week_start_date')
      .eq('is_closed', false)
      .lte('week_start_date', today)
      .gte('week_end_date', today)
      .order('week_start_date', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      toast({ title: 'Could not load the contribution week', description: error.message, variant: 'destructive' });
      setCycleLoaded(true);
      return;
    }

    if (cycle) {
      setCurrentCycleId(cycle.id);
      setIsJoiningFeeOnlyWeek(cycle.week_start_date === JOINING_FEE_ONLY_WEEK_START);

      // Check for existing non-rejected subscription payment for this cycle
      if (!isLoanRepayment && user) {
        const { data: existing } = await supabase
          .from('payments')
          .select('id')
          .eq('member_user_id', user.id)
          .eq('cycle_id', cycle.id)
          .in('status', ['submitted', 'pending_verification', 'verified'])
          .limit(1)
          .maybeSingle();

        setHasExistingPayment(!!existing);
      }
    }
    setCycleLoaded(true);
  };

  const checkProfileAndDues = async () => {
    if (!user) return;

    // Check profile for slots and joining fee
    const { data: profile } = await supabase
      .from('member_profiles')
      .select('membership_slots, joining_fee_paid_total')
      .eq('user_id', user.id)
      .maybeSingle();

    if (profile) {
      setMembershipSlots(profile.membership_slots || 1);
      setJoiningFeePaidTotal(profile.joining_fee_paid_total || 0);
    }
    // Emergency dues are NOT included in weekly subscriptions
  };

  // Calculate totals
  const cashFeeAmount = method === 'cash_atm' ? settings.cash_atm_fee_amount : 0;
  const effectiveSlots = enrolment?.slots ?? membershipSlots;
  const slotDue = getWeeklySubscription(effectiveSlots, settings);
  const weeklyAmount = weeklyAmountOverride ?? String(slotDue);

  let baseAmount: number;
  let loanRepaymentAmount = 0;
  let joiningFeeAmount: number;
  let totalAmount: number;

  if (isLoanRepayment) {
    const selectedLoanAmount = repaymentOption === 'interest_only' 
      ? loanInterest 
      : repaymentOption === 'part_payment' 
        ? (parseFloat(partAmount) || 0) 
        : loanAmount;
    loanRepaymentAmount = selectedLoanAmount;
    baseAmount = 0;
    joiningFeeAmount = 0;
    totalAmount = selectedLoanAmount + cashFeeAmount;
  } else {
    baseAmount = isJoiningFeeOnlyWeek
      ? 0
      : (weeklyAmount !== '' ? (parseFloat(weeklyAmount) || 0) : slotDue);
    joiningFeeAmount = getJoiningFeeRemaining(effectiveSlots, joiningFeePaidTotal, settings);
    totalAmount = baseAmount + joiningFeeAmount + cashFeeAmount;
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validate file type
      const validTypes = ['image/jpeg', 'image/png', 'application/pdf'];
      if (!validTypes.includes(file.type)) {
        toast({
          title: 'Invalid file type',
          description: 'Please upload a JPG, PNG, or PDF file',
          variant: 'destructive',
        });
        return;
      }
      // Validate file size (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: 'File too large',
          description: 'Please upload a file smaller than 5MB',
          variant: 'destructive',
        });
        return;
      }
      setProofFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!user) return;

    if (settings.catch_up_freeze && !isLoanRepayment) {
      toast({
        title: 'Contributions frozen',
        description: 'The contribution term has ended. Please contact an officer to catch up.',
        variant: 'destructive',
      });
      return;
    }
    
    if (showSubscriptionGate) {
      toast({ title: 'Join the season first', description: 'No subscription is owed until you opt in.', variant: 'destructive' });
      return;
    }

    if (!isLoanRepayment && !currentCycleId) {
      toast({ title: 'No open contribution week', description: 'Loan repayments remain available separately.', variant: 'destructive' });
      return;
    }

    if (!proofFile) {
      toast({
        title: 'Proof required',
        description: 'Please upload proof of payment',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Downscale large camera photos before upload — keeps memory use low on
      // phones and avoids multi-MB objects in storage.
      const uploadFile = await compressImageFile(proofFile);

      const fileExt = uploadFile.name.split('.').pop();
      const fileName = `${user.id}/${Date.now()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('payment-proofs')
        .upload(fileName, uploadFile);

      if (uploadError) {
        throw uploadError;
      }

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('payment-proofs')
        .getPublicUrl(fileName);

      // Create payment record with cycle_id
      const { error: paymentError } = await supabase
        .from('payments')
        .insert({
          member_user_id: user.id,
          method: method,
          cycle_id: currentCycleId,
          base_amount: baseAmount,
          loan_repayment_amount: loanRepaymentAmount,
          loan_id: isLoanRepayment ? (loanId || null) : null,
          loan_type: isLoanRepayment ? (loanType || null) : null,
          loan_repayment_type: isLoanRepayment ? repaymentOption : null,
          joining_fee_amount: joiningFeeAmount,
          late_fine_amount: 0,
          cash_fee_amount: cashFeeAmount,
          emergency_total_amount: 0,
          total_amount: totalAmount,
          proof_file_url: publicUrl,
          notes: notes || null,
          status: 'submitted',
        });

      if (paymentError) {
        throw paymentError;
      }

      toast({
        title: 'Payment submitted!',
        description: 'Your payment is pending verification',
      });

      navigate('/payments');
    } catch (error: any) {
      console.error('Error submitting payment:', error);
      toast({
        title: 'Submission failed',
        description: error.message || 'Please try again',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppLayout>
      <PageHeader title={isLoanRepayment ? "Submit Loan Repayment" : "Submit Payment"} showBack />

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Frozen Contributions Warning */}
        {settings.catch_up_freeze && !isLoanRepayment && (
          <Card className="border-destructive">
            <CardContent className="p-4 flex items-start gap-2 text-destructive">
              <Info className="h-5 w-5 mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                <p className="font-medium">Contributions are frozen</p>
                <p className="text-destructive/80 text-xs">The contribution term has ended. Contact an officer if you need to catch up on arrears.</p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Season opt-in gate */}
        {showSubscriptionGate && (
          <Card className="border-warning">
            <CardContent className="p-4 flex items-start gap-2 text-warning">
              <Info className="h-5 w-5 mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                <p className="font-medium">Join your season first</p>
                <p className="text-warning/80 text-xs">You haven't joined the current season yet. No subscription is owed until you join.</p>
                <Link to="/wallet" className="inline-block mt-2 text-xs font-medium underline underline-offset-2 hover:text-warning/90">
                  Go to My Season →
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {/* No current contribution week */}
        {showCycleGate && !showSubscriptionGate && (
          <Card className="border-info">
            <CardContent className="p-4 flex items-start gap-2 text-info">
              <Info className="h-5 w-5 mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                <p className="font-medium">No open contribution week</p>
                <p className="text-info/80 text-xs">
                  {activeSeason?.start_date && activeSeason.start_date > new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Johannesburg' })
                    ? `${activeSeason.label} starts on ${activeSeason.start_date}. Loan repayments remain available.`
                    : 'Contact an officer if you need to catch up on a closed week.'}
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Duplicate Payment Warning */}
        {hasExistingPayment && !isLoanRepayment && (
          <Card className="border-warning">
            <CardContent className="p-4 flex items-start gap-2 text-warning">
              <Info className="h-5 w-5 mt-0.5 flex-shrink-0" />
              <div className="text-sm">
                <p className="font-medium">Payment already submitted</p>
                <p className="text-warning/80 text-xs">You have already submitted a payment for this cycle. You cannot submit another until the current one is processed.</p>
                <Link to="/payments" className="inline-block mt-2 text-xs font-medium underline underline-offset-2 hover:text-warning/90">
                  View your payments →
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Payment Method */}
        <Card>
          <CardContent className="p-4">
            <Label className="text-sm font-medium mb-3 block">Payment Method</Label>
            <RadioGroup 
              value={method} 
              onValueChange={(v) => setMethod(v as 'eft' | 'cash_atm')}
              className="space-y-3"
            >
              <div className="flex items-center space-x-3 p-3 rounded-lg border border-input hover:border-accent transition-colors">
                <RadioGroupItem value="eft" id="eft" />
                <Label htmlFor="eft" className="flex items-center gap-2 cursor-pointer flex-1">
                  <Building2 className="h-5 w-5 text-info" />
                  <div>
                    <p className="font-medium">EFT / Bank Transfer</p>
                    <p className="text-xs text-muted-foreground">No additional fees</p>
                  </div>
                </Label>
              </div>
              <div className="flex items-center space-x-3 p-3 rounded-lg border border-input hover:border-accent transition-colors">
                <RadioGroupItem value="cash_atm" id="cash_atm" />
                <Label htmlFor="cash_atm" className="flex items-center gap-2 cursor-pointer flex-1">
                  <Banknote className="h-5 w-5 text-warning" />
                  <div>
                    <p className="font-medium">Cash / ATM Deposit</p>
                    <p className="text-xs text-muted-foreground">+{formatCurrency(settings.cash_atm_fee_amount)} processing fee</p>
                  </div>
                </Label>
              </div>
            </RadioGroup>
          </CardContent>
        </Card>

        {/* Amount Breakdown */}
        <Card>
          <CardContent className="p-4">
            <Label className="text-sm font-medium mb-3 block">Amount Breakdown</Label>
            
            {isLoanRepayment ? (
              <div className="space-y-4">
                {/* Repayment Type Selection */}
                <div className="space-y-3">
                  <Label className="text-sm font-medium">Repayment Type</Label>
                  <RadioGroup
                    value={repaymentOption}
                    onValueChange={(v) => setRepaymentOption(v as typeof repaymentOption)}
                    className="space-y-2"
                  >
                    <label className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${repaymentOption === 'interest_only' ? 'border-accent bg-accent/10' : 'border-border'}`}>
                      <RadioGroupItem value="interest_only" />
                      <div>
                        <p className="text-sm font-medium">Pay Interest Only</p>
                        <p className="text-xs text-muted-foreground">{loanInterest > 0 ? formatCurrency(loanInterest) : 'Interest amount'}</p>
                      </div>
                    </label>

                    <label className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${repaymentOption === 'part_payment' ? 'border-accent bg-accent/10' : 'border-border'}`}>
                      <RadioGroupItem value="part_payment" />
                      <div>
                        <p className="text-sm font-medium">Pay Part Loan</p>
                        <p className="text-xs text-muted-foreground">Enter a custom amount</p>
                      </div>
                    </label>

                    <label className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${repaymentOption === 'full_payment' ? 'border-accent bg-accent/10' : 'border-border'}`}>
                      <RadioGroupItem value="full_payment" />
                      <div>
                        <p className="text-sm font-medium">Pay Full Amount</p>
                        <p className="text-xs text-muted-foreground">Settle full balance of {formatCurrency(loanAmount)}</p>
                      </div>
                    </label>
                  </RadioGroup>
                </div>

                {/* Part payment amount input */}
                {repaymentOption === 'part_payment' && (
                  <div className="space-y-2">
                    <Label htmlFor="partAmount">Amount (R)</Label>
                    <Input
                      id="partAmount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={loanAmount}
                      placeholder="0.00"
                      value={partAmount}
                      onChange={(e) => setPartAmount(e.target.value)}
                      required
                    />
                  </div>
                )}

                {/* Summary */}
                <div className="space-y-2 text-sm pt-2 border-t">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">
                      {repaymentOption === 'interest_only' ? 'Interest payment' : repaymentOption === 'part_payment' ? 'Part payment' : 'Full settlement'}
                    </span>
                    <span>{formatCurrency(loanRepaymentAmount)}</span>
                  </div>
                  {method === 'cash_atm' && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Cash/ATM processing fee</span>
                      <span>{formatCurrency(cashFeeAmount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-lg pt-3 border-t">
                    <span>Total</span>
                    <span className="text-accent">{formatCurrency(totalAmount)}</span>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {/* Joining Fee Only Week Notice */}
                {isJoiningFeeOnlyWeek && (
                  <div className="flex items-start gap-2 p-3 bg-info/10 rounded-lg mb-3 text-info">
                    <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    <div className="text-sm">
                      <p className="font-medium">Joining Fees Only This Week</p>
                      <p className="text-info/80 text-xs">Weekly subscriptions start from next week.</p>
                    </div>
                  </div>
                )}

                <div className="space-y-2 text-sm">
                  {subscriptionBlocked && (
                    <p className="text-sm text-muted-foreground py-2">
                      {showSubscriptionGate
                        ? 'Join your season first to make a subscription payment.'
                        : 'There is no open contribution week for a subscription payment.'}
                    </p>
                  )}
                  {!subscriptionBlocked && !isJoiningFeeOnlyWeek && (
                    <>
                      {/* Quick amounts — derived from settings and the member's real arrears */}
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant={Number(weeklyAmount || slotDue) === slotDue ? 'default' : 'outline'}
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => setWeeklyAmount(String(slotDue))}
                        >
                          This week {formatCurrency(slotDue)}
                        </Button>
                        {outstanding > 0 && (
                          <Button
                            type="button"
                            variant={Number(weeklyAmount) === outstanding ? 'default' : 'outline'}
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => setWeeklyAmount(String(outstanding))}
                          >
                            Pay Arrears {formatCurrency(outstanding)}
                          </Button>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="weeklyAmount" className="text-sm font-medium">
                          Weekly subscription
                        </Label>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground text-sm">R</span>
                          <Input
                            id="weeklyAmount"
                            type="number"
                            min="0"
                            step="0.01"
                            value={weeklyAmount}
                            placeholder={String(slotDue)}
                            onChange={(e) => setWeeklyAmount(e.target.value)}
                            className="flex-1"
                          />
                        </div>
                        {effectiveSlots > 1 && (
                          <p className="text-xs text-muted-foreground/70">
                            Suggested: R{settings.weekly_subscription_amount} × {effectiveSlots} slots = {formatCurrency(slotDue)}
                          </p>
                        )}
                      </div>
                    </>
                  )}
                  {!subscriptionBlocked && joiningFeeAmount > 0 && (
                    <div className="flex justify-between text-accent">
                      <div className="flex flex-col">
                        <span>Joining fee {isJoiningFeeOnlyWeek ? '' : '(remaining)'}</span>
                        {effectiveSlots > 1 && (
                          <span className="text-xs text-accent/70">R{settings.joining_fee_amount} × {effectiveSlots} total</span>
                        )}
                      </div>
                      <span>{formatCurrency(joiningFeeAmount)}</span>
                    </div>
                  )}
                  {!subscriptionBlocked && joiningFeeAmount === 0 && isJoiningFeeOnlyWeek && (
                    <div className="flex justify-between text-success">
                      <span>Joining fee</span>
                      <span>Paid ✓</span>
                    </div>
                  )}
                  {!subscriptionBlocked && method === 'cash_atm' && (
                    <div className="flex justify-between text-muted-foreground">
                      <span>Cash/ATM processing fee</span>
                      <span>{formatCurrency(cashFeeAmount)}</span>
                    </div>
                  )}
                  {/* Emergency dues are paid separately via the Emergency tab */}
                  {!subscriptionBlocked && (
                    <div className="flex justify-between font-bold text-lg pt-3 border-t">
                      <span>Total</span>
                      <span className="text-accent">{formatCurrency(totalAmount)}</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Proof Upload */}
        <Card>
          <CardContent className="p-4">
            <Label className="text-sm font-medium mb-3 block">Proof of Payment</Label>
            <div 
              className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                proofFile ? 'border-success bg-success/5' : 'border-input hover:border-accent'
              }`}
            >
              {proofFile ? (
                <div className="flex items-center justify-center gap-2 text-success">
                  <CheckCircle2 className="h-5 w-5" />
                  <span className="font-medium">{proofFile.name}</span>
                </div>
              ) : (
                <>
                  <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground mb-1">
                    Upload screenshot or PDF
                  </p>
                  <p className="text-xs text-muted-foreground">
                    JPG, PNG or PDF (max 5MB)
                  </p>
                </>
              )}
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                style={{ position: 'relative' }}
              />
            </div>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.pdf"
              onChange={handleFileChange}
              className="mt-2 w-full text-sm"
            />
          </CardContent>
        </Card>

        {/* Notes */}
        <Card>
          <CardContent className="p-4">
            <Label htmlFor="notes" className="text-sm font-medium mb-3 block">
              Notes (optional)
            </Label>
            <Textarea
              id="notes"
              placeholder="Add any additional notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={500}
              rows={3}
            />
          </CardContent>
        </Card>

        {/* Submit Button */}
        <Button 
          type="submit" 
          className="w-full h-12 bg-accent text-accent-foreground hover:bg-accent/90 font-semibold"
          disabled={isSubmitting || (hasExistingPayment && !isLoanRepayment) || (settings.catch_up_freeze && !isLoanRepayment) || subscriptionBlocked}
        >
          {isSubmitting ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : settings.catch_up_freeze && !isLoanRepayment ? (
            'Contributions Frozen'
          ) : hasExistingPayment && !isLoanRepayment ? (
            'Already Submitted'
          ) : showSubscriptionGate ? (
            'Join Season First'
          ) : showCycleGate ? (
            'No Open Contribution Week'
          ) : (
            `Submit Payment (${formatCurrency(totalAmount)})`
          )}
        </Button>
      </form>
    </AppLayout>
  );
}
