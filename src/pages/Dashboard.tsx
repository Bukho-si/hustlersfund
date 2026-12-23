import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from '@/components/ui/status-badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Progress } from '@/components/ui/progress';
import { InstallBanner } from '@/components/pwa/InstallBanner';
import { MySeasonCard } from '@/components/MySeasonCard';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentCycle } from '@/hooks/useContributionCycles';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { useMyWallet } from '@/hooks/useWallet';
import { useContributionSettings, getWeeklySubscription, getJoiningFeeRemaining } from '@/hooks/useContributionSettings';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { formatCurrency, formatSastDate, formatSastTime, getSastDateKey } from '@/lib/constants';
import { getMemberHomeState, getSeasonWeek } from '@/lib/memberHome';
import { cn } from '@/lib/utils';
import {
  ArrowRight, CalendarDays, CheckCircle2, ChevronDown, Clock,
  CreditCard, RefreshCw, Shield, Users, Wallet,
} from 'lucide-react';

const JOINING_FEE_ONLY_WEEK_START = '2026-02-02';

interface DashboardData {
  profile: {
    full_name: string;
    status: string;
    joining_fee_paid: boolean;
    membership_slots: number;
    joining_fee_paid_total: number;
  } | null;
  currentWeekPayment: {
    status: string;
    total_amount: number;
    submitted_at: string;
  } | null;
}

interface RecentPayment {
  id: string;
  status: string;
  total_amount: number;
  submitted_at: string;
}

export default function Dashboard() {
  const { user, isAdmin } = useAuth();
  const { settings } = useContributionSettings();
  const queryClient = useQueryClient();
  const { data: currentCycle, refetch: refetchCycle, isLoading: cycleLoading } = useCurrentCycle();
  const { activeSeason, enrolment, isLoading: seasonLoading } = useMemberSeason();
  const { data: wallet } = useMyWallet(user?.id);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [data, setData] = useState<DashboardData>({ profile: null, currentWeekPayment: null });
  const [isLoading, setIsLoading] = useState(true);
  const [isDeadlinePassed, setIsDeadlinePassed] = useState(false);
  const today = getSastDateKey();

  useEffect(() => {
    if (!currentCycle?.deadline) {
      setIsDeadlinePassed(false);
      return;
    }
    const timeUntilDeadline = new Date(currentCycle.deadline).getTime() - Date.now();
    setIsDeadlinePassed(timeUntilDeadline <= 0);
    if (timeUntilDeadline <= 0) return;
    const timer = setTimeout(() => {
      refetchCycle();
      queryClient.invalidateQueries({ queryKey: ['current-contribution-cycle'] });
    }, timeUntilDeadline + 1000);
    return () => clearTimeout(timer);
  }, [currentCycle?.deadline, refetchCycle, queryClient]);

  useEffect(() => {
    if (!user) return;
    fetchDashboardData(currentCycle?.id);
  }, [user, currentCycle?.id]);

  useEffect(() => {
    if (!user) return;
    const refreshData = () => fetchDashboardData(currentCycle?.id);
    const channel = supabase
      .channel('dashboard-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments', filter: `member_user_id=eq.${user.id}` }, refreshData)
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, currentCycle?.id]);

  const fetchDashboardData = async (cycleId?: string) => {
    if (!user) return;
    try {
      const { data: profile } = await supabase
        .from('member_profiles')
        .select('full_name, status, joining_fee_paid, membership_slots, joining_fee_paid_total')
        .eq('user_id', user.id)
        .maybeSingle();

      let currentWeekPayment = null;
      if (cycleId) {
        const { data: cyclePayments } = await supabase
          .from('payments')
          .select('status, total_amount, submitted_at')
          .eq('member_user_id', user.id)
          .eq('cycle_id', cycleId)
          .order('submitted_at', { ascending: false })
          .limit(1);
        currentWeekPayment = cyclePayments?.[0] || null;
      }
      setData({ profile, currentWeekPayment });
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const { data: catchUp = [] } = useQuery({
    queryKey: ['my-catch-up', user?.id, activeSeason?.id],
    queryFn: async () => {
      const { data, error } = await yearEndRpc('member_catch_up', {
        _member_user_id: user!.id,
        _season_id: activeSeason!.id,
      });
      if (error) throw error;
      return data as { cycle_id: string; amount_due: number; is_overdue: boolean }[];
    },
    enabled: !!user?.id && !!activeSeason?.id && !!enrolment,
  });

  const { data: recentPayments = [] } = useQuery({
    queryKey: ['member-home-activity', user?.id, activeSeason?.id],
    queryFn: async (): Promise<RecentPayment[]> => {
      const { data, error } = await supabase
        .from('payments')
        .select('id, status, total_amount, submitted_at')
        .eq('member_user_id', user!.id)
        .gte('submitted_at', activeSeason!.start_date)
        .order('submitted_at', { ascending: false })
        .limit(3);
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id && !!activeSeason?.id,
  });

  const slots = enrolment?.slots || data.profile?.membership_slots || 1;
  const isJoiningFeeOnlyWeek = currentCycle?.week_start_date === JOINING_FEE_ONLY_WEEK_START;
  const weeklyAmount = isJoiningFeeOnlyWeek ? 0 : getWeeklySubscription(slots, settings);
  const joiningFeeRemaining = data.profile
    ? getJoiningFeeRemaining(slots, data.profile.joining_fee_paid_total, settings)
    : 0;
  const breakdown: { label: string; amount: number; detail?: string }[] = [];
  if (!isJoiningFeeOnlyWeek) {
    breakdown.push({
      label: 'Weekly subscription',
      amount: weeklyAmount,
      detail: `${formatCurrency(settings.weekly_subscription_amount)} × ${slots} ${slots === 1 ? 'slot' : 'slots'}`,
    });
  }
  if (joiningFeeRemaining > 0) {
    breakdown.push({ label: 'Joining fee remaining', amount: joiningFeeRemaining });
  }
  const totalDue = weeklyAmount + joiningFeeRemaining;
  const outstanding = catchUp.reduce((sum, item) => sum + Number(item.amount_due || 0), 0);
  const payment = data.currentWeekPayment;
  const homeState = getMemberHomeState({
    hasSeason: !!activeSeason,
    isEnrolled: !!enrolment,
    hasCurrentCycle: !!currentCycle,
    seasonStartsInFuture: !!activeSeason && activeSeason.start_date > today,
    paymentStatus: payment?.status,
  });
  const seasonWeek = activeSeason ? getSeasonWeek(activeSeason.start_date, activeSeason.weeks, today) : 0;
  const firstName = data.profile?.full_name?.split(' ')[0] || 'Hustler';
  const initials = data.profile?.full_name?.split(' ').map((name) => name[0]).join('').slice(0, 2).toUpperCase() || '?';
  const pageLoading = isLoading || seasonLoading || cycleLoading;

  const refreshDashboard = () => {
    refetchCycle();
    fetchDashboardData(currentCycle?.id);
    queryClient.invalidateQueries({ queryKey: ['member-wallet', user?.id] });
    queryClient.invalidateQueries({ queryKey: ['member-home-activity', user?.id, activeSeason?.id] });
  };

  return (
    <AppLayout>
      <div className="mb-5 animate-fade-in flex items-center gap-3">
        <Avatar className="h-11 w-11 border-2 border-accent/20 shadow-sm">
          <AvatarFallback className="bg-accent/10 text-accent font-bold text-xs">{initials}</AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-muted-foreground">My Hustlers Fund</p>
          <h1 className="text-2xl font-bold text-foreground tracking-tight">Hi, {firstName}</h1>
          <div className="flex items-center gap-2 mt-1">
            {data.profile && <StatusBadge status={data.profile.status} variant="member" />}
            <Badge variant="outline" className="text-[10px] px-2 py-0 rounded-full whitespace-nowrap shrink-0">
              <Users className="h-3 w-3 mr-1" />{slots} {slots === 1 ? 'slot' : 'slots'}
            </Badge>
          </div>
        </div>
        <Button variant="ghost" size="icon" className="h-9 w-9 rounded-xl" onClick={refreshDashboard} aria-label="Refresh dashboard">
          <RefreshCw className="h-4 w-4" />
        </Button>
        {isAdmin && (
          <Link to="/admin">
            <Button variant="outline" size="sm" className="gap-1.5 rounded-xl h-9 text-xs">
              <Shield className="h-3.5 w-3.5" />Admin
            </Button>
          </Link>
        )}
      </div>

      <InstallBanner />

      {pageLoading ? (
        <div className="space-y-4">
          <Card className="h-72 animate-pulse bg-muted/50" />
          <Card className="h-44 animate-pulse bg-muted/50" />
        </div>
      ) : (
        <>
          {['no_season', 'not_joined', 'preseason', 'between_weeks'].includes(homeState) ? (
            <MySeasonCard featured />
          ) : currentCycle ? (
            <Card className="mb-4 overflow-hidden relative bg-hero text-hero-foreground border-hero/20 shadow-lg animate-fade-in-up">
              <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-accent/10" />
              <CardContent className="p-5 sm:p-6 relative">
                <div className="flex items-start justify-between gap-3 mb-5">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-hero-foreground/60">
                      {homeState === 'verified' ? 'Contribution verified' : homeState === 'submitted' ? 'Payment submitted' : "This week's contribution"}
                    </p>
                    <p className="text-sm text-hero-foreground/70 mt-1">
                      {formatSastDate(currentCycle.week_start_date)} – {formatSastDate(currentCycle.week_end_date)}
                    </p>
                  </div>
                  <Badge className={cn('border', homeState === 'verified'
                    ? 'bg-success/15 text-success border-success/20 hover:bg-success/15'
                    : homeState === 'submitted'
                      ? 'bg-info/15 text-info border-info/20 hover:bg-info/15'
                      : 'bg-warning/15 text-warning border-warning/20 hover:bg-warning/15')}>
                    {homeState === 'verified' ? 'Up to date' : homeState === 'submitted' ? 'Pending' : isDeadlinePassed ? 'Overdue' : 'Due'}
                  </Badge>
                </div>

                <div className="mb-5">
                  <p className="text-4xl font-extrabold tracking-tight tabular-nums">
                    {formatCurrency(homeState === 'due' ? totalDue : Number(payment?.total_amount || 0))}
                  </p>
                  <p className="text-xs text-hero-foreground/60 mt-1">
                    {homeState === 'due' ? `${slots} ${slots === 1 ? 'slot' : 'slots'} this week` : `Submitted ${formatSastDate(payment!.submitted_at, true)}`}
                  </p>
                </div>

                {homeState === 'due' && (
                  <>
                    <div className={cn('rounded-xl border p-3 mb-4 flex items-center gap-3', isDeadlinePassed
                      ? 'bg-destructive/10 border-destructive/20'
                      : 'bg-hero-foreground/5 border-hero-foreground/10')}>
                      <Clock className={cn('h-4 w-4 shrink-0', isDeadlinePassed ? 'text-destructive' : 'text-warning')} />
                      <div>
                        <p className="text-xs text-hero-foreground/60">{isDeadlinePassed ? 'Deadline passed' : 'Payment deadline'}</p>
                        <p className="text-sm font-semibold">{formatSastDate(currentCycle.deadline, true)} at {formatSastTime(currentCycle.deadline)} SAST</p>
                      </div>
                    </div>

                    {isJoiningFeeOnlyWeek && (
                      <p className="text-xs rounded-xl bg-info/10 border border-info/20 p-3 mb-4">Joining fees only this week. Weekly subscriptions start next week.</p>
                    )}

                    {outstanding > 0 && (
                      <div className="rounded-xl bg-warning/10 border border-warning/20 p-3 mb-4">
                        <p className="text-xs text-hero-foreground/60">Outstanding contributions</p>
                        <p className="text-sm font-semibold text-warning">{formatCurrency(outstanding)} across {catchUp.length} open {catchUp.length === 1 ? 'week' : 'weeks'}</p>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowBreakdown((value) => !value)}
                      className="flex items-center gap-1 text-xs text-hero-foreground/70 hover:text-hero-foreground mb-3"
                    >
                      {showBreakdown ? 'Hide' : 'View'} payment breakdown
                      <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showBreakdown && 'rotate-180')} />
                    </button>
                    {showBreakdown && (
                      <div className="space-y-2 rounded-xl bg-hero-foreground/5 p-3 mb-4">
                        {breakdown.map((item) => (
                          <div key={item.label} className="flex justify-between gap-3 text-xs">
                            <div><p>{item.label}</p>{item.detail && <p className="text-hero-foreground/50 mt-0.5">{item.detail}</p>}</div>
                            <span className="font-semibold">{formatCurrency(item.amount)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <Link to={homeState === 'due' ? '/payments/submit' : homeState === 'submitted' ? '/payments' : '/statement'} className="block">
                  <Button className="w-full fintech-btn-primary bg-accent text-accent-foreground hover:bg-accent/90 gap-2">
                    {homeState === 'verified' ? <CheckCircle2 className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />}
                    {homeState === 'due' ? (outstanding > 0 ? 'Catch up now' : 'Pay contribution') : homeState === 'submitted' ? 'View payment' : 'View my statement'}
                    <ArrowRight className="h-4 w-4 ml-auto" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ) : null}

          {activeSeason && (
            <Card className="mb-4 animate-fade-in">
              <CardContent className="p-5">
                <div className="flex items-center justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="fintech-icon-box-sm bg-accent/10"><CalendarDays className="h-4 w-4 text-accent" /></div>
                    <div>
                      <h2 className="font-semibold text-sm">{activeSeason.label}</h2>
                      <p className="text-xs text-muted-foreground">{seasonWeek > 0 ? `Week ${seasonWeek} of ${activeSeason.weeks}` : `Starts ${formatSastDate(activeSeason.start_date, true)}`}</p>
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px]">{enrolment ? 'Joined' : 'Not joined'}</Badge>
                </div>
                <Progress value={(seasonWeek / activeSeason.weeks) * 100} className="h-2 mb-4 [&>div]:bg-accent" />
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl bg-muted/60 p-3">
                    <p className="text-[11px] text-muted-foreground">Season savings</p>
                    <p className="text-lg font-bold tabular-nums mt-1">{formatCurrency(wallet?.contribution_balance || 0)}</p>
                  </div>
                  <div className="rounded-xl bg-muted/60 p-3">
                    <p className="text-[11px] text-muted-foreground">Paid ahead</p>
                    <p className="text-lg font-bold tabular-nums mt-1">{formatCurrency(wallet?.advance_credit || 0)}</p>
                  </div>
                </div>
                <Link to="/wallet" className="inline-flex items-center gap-1 text-xs font-semibold text-accent mt-4">
                  Open my wallet <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardContent>
            </Card>
          )}

          <Card className="animate-fade-in">
            <CardContent className="p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="fintech-icon-box-sm bg-muted"><Wallet className="h-4 w-4 text-muted-foreground" /></div>
                  <h2 className="font-semibold text-sm">Recent activity</h2>
                </div>
                <Link to="/statement" className="text-xs font-medium text-accent">Statement</Link>
              </div>
              {recentPayments.length > 0 ? (
                <div>
                  {recentPayments.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 py-3 border-b border-border/40 last:border-0">
                      <div className={cn('fintech-icon-box-sm', item.status === 'verified' ? 'bg-success/10' : 'bg-warning/10')}>
                        {item.status === 'verified' ? <CheckCircle2 className="h-4 w-4 text-success" /> : <Clock className="h-4 w-4 text-warning" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium">{item.status === 'verified' ? 'Contribution verified' : item.status === 'submitted' ? 'Payment awaiting verification' : 'Payment update'}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">{formatSastDate(item.submitted_at, true)}</p>
                      </div>
                      <p className="text-sm font-semibold tabular-nums">{formatCurrency(Number(item.total_amount))}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground py-3">No payments recorded for this season yet. Your activity will appear here.</p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </AppLayout>
  );
}
