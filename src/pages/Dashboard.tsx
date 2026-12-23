import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AppLayout } from '@/components/layout/AppLayout';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { InstallBanner } from '@/components/pwa/InstallBanner';
import { MySeasonCard } from '@/components/MySeasonCard';
import { useAuth } from '@/hooks/useAuth';
import { useCurrentCycle } from '@/hooks/useContributionCycles';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { useContributionSettings, getWeeklySubscription } from '@/hooks/useContributionSettings';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { formatCurrency, formatSastDate, formatSastTime, getSastDateKey } from '@/lib/constants';
import { getMemberHomeState } from '@/lib/memberHome';
import { cn } from '@/lib/utils';
import { ArrowRight, CheckCircle2, Clock, CreditCard, Shield } from 'lucide-react';

interface DashboardData {
  profile: { full_name: string } | null;
  currentWeekPayment: { status: string; total_amount: number; submitted_at: string } | null;
}

export default function Dashboard() {
  const { user, isAdmin } = useAuth();
  const { settings } = useContributionSettings();
  const queryClient = useQueryClient();
  const { data: currentCycle, refetch: refetchCycle, isLoading: cycleLoading } = useCurrentCycle();
  const { activeSeason, enrolment, isLoading: seasonLoading } = useMemberSeason();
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
        .select('full_name')
        .eq('user_id', user.id)
        .maybeSingle();

      let currentWeekPayment = null;
      if (cycleId) {
        const { data: cyclePayments } = await supabase
          .from('payments')
          .select('status, total_amount, submitted_at')
          .eq('member_user_id', user.id)
          .eq('cycle_id', cycleId)
          .gt('base_amount', 0)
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

  const slots = enrolment?.slots || 1;
  const totalDue = getWeeklySubscription(slots, settings);
  const outstanding = catchUp.reduce((sum, item) => sum + Number(item.amount_due || 0), 0);
  const payment = data.currentWeekPayment;
  const homeState = getMemberHomeState({
    hasSeason: !!activeSeason,
    isEnrolled: !!enrolment,
    hasCurrentCycle: !!currentCycle,
    seasonStartsInFuture: !!activeSeason && activeSeason.start_date > today,
    paymentStatus: payment?.status,
  });
  const firstName = data.profile?.full_name?.split(' ')[0] || 'Hustler';
  const pageLoading = isLoading || seasonLoading || cycleLoading;

  return (
    <AppLayout>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Hi, {firstName}</h1>
        {isAdmin && (
          <Link to="/admin">
            <Button variant="ghost" size="sm" className="gap-1.5 text-muted-foreground">
              <Shield className="h-4 w-4" />Admin
            </Button>
          </Link>
        )}
      </div>

      <InstallBanner />

      {pageLoading ? (
        <Card className="h-64 animate-pulse bg-muted/50" />
      ) : ['no_season', 'not_joined', 'preseason', 'between_weeks'].includes(homeState) ? (
        <MySeasonCard />
      ) : currentCycle ? (
        <Card className="overflow-hidden relative bg-hero text-hero-foreground border-hero/20 shadow-lg">
          <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-accent/10" />
          <CardContent className="p-6 relative">
            <div className="flex items-start justify-between gap-3 mb-6">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-hero-foreground/60">
                  {homeState === 'verified' ? 'Contribution verified' : homeState === 'submitted' ? 'Payment submitted' : 'This week'}
                </p>
                <p className="text-xs text-hero-foreground/60 mt-1">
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

            <p className="text-4xl font-extrabold tracking-tight tabular-nums">
              {formatCurrency(homeState === 'due' ? totalDue : Number(payment?.total_amount || 0))}
            </p>
            <p className="text-sm text-hero-foreground/65 mt-2">
              {homeState === 'due'
                ? `${formatCurrency(settings.weekly_subscription_amount)} × ${slots} ${slots === 1 ? 'slot' : 'slots'}`
                : `Submitted ${formatSastDate(payment!.submitted_at, true)}`}
            </p>

            {homeState === 'due' && (
              <div className="mt-6">
                <div className="flex items-center gap-2 text-sm">
                  <Clock className={cn('h-4 w-4', isDeadlinePassed ? 'text-destructive' : 'text-warning')} />
                  <span>{isDeadlinePassed ? 'Deadline passed' : `Due ${formatSastDate(currentCycle.deadline)} at ${formatSastTime(currentCycle.deadline)} SAST`}</span>
                </div>
                {outstanding > 0 && (
                  <p className="text-sm text-warning mt-3">Also outstanding: {formatCurrency(outstanding)} across {catchUp.length} open {catchUp.length === 1 ? 'week' : 'weeks'}.</p>
                )}
              </div>
            )}

            <Link to={homeState === 'due' ? '/payments/submit?type=weekly' : homeState === 'submitted' ? '/payments' : '/statement'} className="block mt-6">
              <Button className="w-full h-12 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold shadow-gold gap-2">
                {homeState === 'verified' ? <CheckCircle2 className="h-5 w-5" /> : <CreditCard className="h-5 w-5" />}
                {homeState === 'due' ? `Pay ${formatCurrency(totalDue)}` : homeState === 'submitted' ? 'View payment' : 'View my statement'}
                <ArrowRight className="h-4 w-4 ml-auto" />
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : null}
    </AppLayout>
  );
}
