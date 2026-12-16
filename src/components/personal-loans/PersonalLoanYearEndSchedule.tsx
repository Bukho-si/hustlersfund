import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarDays, Loader2, RefreshCw } from 'lucide-react';
import { format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency, formatDate } from '@/lib/constants';
import { getPersonalLoanReviewReasons } from '@/lib/personalLoanSchedule';
import type { PersonalLoanWithProfile } from '@/hooks/usePersonalLoanBoard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';

interface ScheduleSummary {
  id: string;
  member_name: string;
  principal: number;
  upfront_interest: number;
  total_repayable: number;
  outstanding_balance: number;
  total_repaid: number;
  late_interest: number;
  carried_interest: number;
  itemised_interest: number;
  opening_balance: number;
  due_date: string | null;
  status: string;
  months_late: number;
  interest_cap: number;
  schedule_balance: number | null;
  needs_review: boolean;
}

interface ScheduleMonth {
  month: string;
  interest_added: number;
  repayments: number;
  closing_balance: number;
  details: string | null;
  is_after_due: boolean;
}

interface ScheduleResponse {
  loan: ScheduleSummary;
  months: ScheduleMonth[];
}

interface Props {
  loans: PersonalLoanWithProfile[];
}

export function PersonalLoanYearEndSchedule({ loans }: Props) {
  const sortedLoans = useMemo(() => [...loans].sort((a, b) => {
    const aActive = ['approved', 'disbursed'].includes(a.status) ? 0 : 1;
    const bActive = ['approved', 'disbursed'].includes(b.status) ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return (a.due_date || a.requested_at).localeCompare(b.due_date || b.requested_at);
  }), [loans]);

  const [selectedLoanId, setSelectedLoanId] = useState('');
  const [schedule, setSchedule] = useState<ScheduleResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!selectedLoanId && sortedLoans.length > 0) {
      setSelectedLoanId(sortedLoans[0].id);
    }
  }, [selectedLoanId, sortedLoans]);

  const loadSchedule = useCallback(async () => {
    if (!selectedLoanId) return;
    setIsLoading(true);
    setError('');

    const { data, error: rpcError } = await supabase.rpc(
      'get_personal_loan_interest_schedule',
      { _loan_id: selectedLoanId },
    );

    if (rpcError) {
      setError(rpcError.message);
      setSchedule(null);
    } else {
      setSchedule(data as unknown as ScheduleResponse);
    }
    setIsLoading(false);
  }, [selectedLoanId]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  const reviewReasons = schedule ? getPersonalLoanReviewReasons({
    status: schedule.loan.status,
    outstandingBalance: Number(schedule.loan.outstanding_balance),
    interestCap: Number(schedule.loan.interest_cap),
    scheduleBalance: schedule.loan.schedule_balance === null
      ? null
      : Number(schedule.loan.schedule_balance),
  }) : [];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarDays className="h-4 w-4 text-accent" />
            Loan-by-loan interest schedule
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Follow each loan from its opening balance through monthly interest and repayments.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Select value={selectedLoanId} onValueChange={setSelectedLoanId}>
            <SelectTrigger className="w-full" aria-label="Select loan">
              <SelectValue placeholder="Select a member's loan" />
            </SelectTrigger>
            <SelectContent>
              {sortedLoans.map((loan) => (
                <SelectItem key={loan.id} value={loan.id}>
                  {loan.profile?.full_name || 'Unknown member'} · {formatCurrency(Number(loan.amount))}
                  {loan.due_date ? ` · due ${formatDate(loan.due_date)}` : ''} · {loan.status} · Ref {loan.id.slice(0, 6)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadSchedule()}
            disabled={!selectedLoanId || isLoading}
            className="shrink-0"
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </CardContent>
      </Card>

      {isLoading && !schedule && (
        <Card>
          <CardContent className="flex items-center justify-center gap-2 p-10 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading calculation…
          </CardContent>
        </Card>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Schedule could not be loaded</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {schedule && (
        <>
          <Card>
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold">{schedule.loan.member_name}</h3>
                  <p className="text-sm text-muted-foreground">
                    Due {schedule.loan.due_date ? formatDate(schedule.loan.due_date) : 'not set'}
                    {schedule.loan.months_late > 0 ? ` · ${schedule.loan.months_late} missed months` : ''}
                  </p>
                </div>
                <StatusBadge status={schedule.loan.status} variant="loan" />
              </div>

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-xl bg-muted/60 p-3">
                  <p className="text-xs text-muted-foreground">Principal + upfront interest</p>
                  <p className="mt-1 font-bold">{formatCurrency(Number(schedule.loan.total_repayable))}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {formatCurrency(Number(schedule.loan.principal))} + {formatCurrency(Number(schedule.loan.upfront_interest))}
                  </p>
                </div>
                <div className="rounded-xl bg-warning/10 p-3">
                  <p className="text-xs text-muted-foreground">Late interest</p>
                  <p className="mt-1 font-bold text-warning">+{formatCurrency(Number(schedule.loan.late_interest))}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {formatCurrency(Number(schedule.loan.itemised_interest))} itemised
                  </p>
                </div>
                <div className="rounded-xl bg-success/10 p-3">
                  <p className="text-xs text-muted-foreground">Total repaid</p>
                  <p className="mt-1 font-bold text-success">−{formatCurrency(Number(schedule.loan.total_repaid))}</p>
                </div>
                <div className="rounded-xl bg-accent/10 p-3">
                  <p className="text-xs text-muted-foreground">Outstanding</p>
                  <p className="mt-1 font-bold text-accent">{formatCurrency(Number(schedule.loan.outstanding_balance))}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {(schedule.loan.needs_review || reviewReasons.length > 0) && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>This loan needs admin review</AlertTitle>
              <AlertDescription>
                <ul className="list-disc space-y-1 pl-4">
                  {reviewReasons.map((reason) => <li key={reason}>{reason}</li>)}
                  {reviewReasons.length === 0 && <li>The recorded figures contain a contradiction.</li>}
                </ul>
                This report does not change the member's balance.
              </AlertDescription>
            </Alert>
          )}

          {Number(schedule.loan.carried_interest) !== 0 && (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Older interest carried forward</AlertTitle>
              <AlertDescription>
                {formatCurrency(Number(schedule.loan.carried_interest))} is included in the opening position because older automatic interest was not stored month by month. New automatic additions will be itemised.
              </AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Monthly calculation trail</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="rounded-xl border border-border bg-muted/40 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">Opening position</p>
                    <p className="text-xs text-muted-foreground">Original repayable amount plus carried interest</p>
                  </div>
                  <p className="font-bold">{formatCurrency(Number(schedule.loan.opening_balance))}</p>
                </div>
              </div>

              {schedule.months.map((month) => (
                <div key={month.month} className="rounded-xl border border-border p-3">
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_120px_120px_140px] sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">
                          {format(new Date(`${month.month}T00:00:00`), 'MMMM yyyy')}
                        </p>
                        {month.is_after_due && <Badge variant="outline">After due date</Badge>}
                      </div>
                      {month.details && <p className="mt-1 text-xs text-muted-foreground">{month.details}</p>}
                    </div>
                    <div className="sm:text-right">
                      <p className="text-[11px] text-muted-foreground sm:hidden">Interest added</p>
                      <p className={`text-sm font-semibold ${Number(month.interest_added) !== 0 ? 'text-warning' : ''}`}>
                        {Number(month.interest_added) > 0 ? '+' : ''}{formatCurrency(Number(month.interest_added))}
                      </p>
                    </div>
                    <div className="sm:text-right">
                      <p className="text-[11px] text-muted-foreground sm:hidden">Repayments</p>
                      <p className="text-sm font-semibold text-success">
                        {Number(month.repayments) > 0 ? '−' : ''}{formatCurrency(Number(month.repayments))}
                      </p>
                    </div>
                    <div className="col-span-2 border-t border-border pt-2 sm:col-span-1 sm:border-0 sm:pt-0 sm:text-right">
                      <p className="text-[11px] text-muted-foreground">Closing balance</p>
                      <p className="font-bold">{formatCurrency(Number(month.closing_balance))}</p>
                    </div>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
