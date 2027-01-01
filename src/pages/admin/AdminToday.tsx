import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { useCurrentCycle } from '@/hooks/useContributionCycles';
import { useAdminQueues } from '@/hooks/useAdminQueues';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { formatSastDate, formatDateTime, getSastDateKey } from '@/lib/constants';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileCheck, HandCoins, Users, ArrowRight, Loader2, CheckCircle2 } from 'lucide-react';

export default function AdminToday() {
  const { user, canAccessModule, isSuperAdmin } = useAuth();
  const { activeSeason } = useMemberSeason();
  const { data: currentCycle } = useCurrentCycle();
  const queues = useAdminQueues();

  const today = getSastDateKey();
  const firstName = user?.user_metadata?.full_name?.split(' ')[0];

  const canPetrol = canAccessModule('petrol_loans');
  const canPersonal = canAccessModule('personal_loans');
  const loanHref = canPetrol && canPersonal
    ? '/admin/loans'
    : canPetrol ? '/admin/petrol-loans' : '/admin/personal-loans';

  const seasonLine = !activeSeason
    ? 'No open season'
    : currentCycle
      ? `${activeSeason.label} · current week`
      : activeSeason.start_date > today
        ? `${activeSeason.label} · starts ${formatSastDate(activeSeason.start_date, true)}`
        : `${activeSeason.label} · no open week`;

  const { data: recentActivity = [], isError: recentError } = useQuery({
    queryKey: ['admin-recent-activity'],
    queryFn: async () => {
      const { data } = await supabase
        .from('audit_log')
        .select('action, entity_type, created_at')
        .order('created_at', { ascending: false })
        .limit(6);
      return data ?? [];
    },
    enabled: !!isSuperAdmin,
  });

  const showPayments = canAccessModule('verify') && queues.paymentsToVerify > 0;
  const showLoans = (canPetrol || canPersonal) && queues.pendingLoanApplications > 0;
  const showTransfers = canAccessModule('members') && queues.pendingTransfers > 0;
  const showMembers = canAccessModule('members') && queues.pendingMembers > 0;
  const hasAttention = showPayments || showLoans || showTransfers || showMembers;

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Today" subtitle="Your next actions." />

      {queues.error ? (
        <Card>
          <CardContent className="p-8 text-center text-destructive">
            <p className="font-medium">Couldn't load your tasks.</p>
            <p className="text-sm mt-1">Please try again.</p>
          </CardContent>
        </Card>
      ) : queues.isLoading ? (
        <Card><CardContent className="p-8 flex items-center justify-center gap-2 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Loading…</CardContent></Card>
      ) : !hasAttention ? (
        <Card>
          <CardContent className="p-8 text-center">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-3" />
            <h2 className="font-semibold">Nothing needs you right now</h2>
            <p className="text-sm text-muted-foreground mt-1">{seasonLine}</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-4">
            <p className="text-sm font-semibold mb-1">Needs your attention</p>
            <div className="divide-y divide-border/50">
              {showPayments && (
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileCheck className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium">Payments</span>
                  </div>
                  <span className="text-sm text-muted-foreground tabular-nums">{queues.paymentsToVerify} waiting</span>
                  <Link to="/admin/payments"><Button size="sm" className="bg-accent text-accent-foreground hover:bg-accent/90">Review payments</Button></Link>
                </div>
              )}
              {showLoans && (
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <HandCoins className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium">Loan applications</span>
                  </div>
                  <span className="text-sm text-muted-foreground tabular-nums">{queues.pendingLoanApplications} waiting</span>
                  <Link to={loanHref} className="text-sm text-accent font-medium flex items-center gap-1">Open loans <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              )}
              {showTransfers && (
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Users className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium">Slot transfers</span>
                  </div>
                  <span className="text-sm text-muted-foreground tabular-nums">{queues.pendingTransfers} waiting</span>
                  <Link to="/admin/members" className="text-sm text-accent font-medium flex items-center gap-1">Review transfer <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              )}
              {showMembers && (
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Users className="h-4 w-4 text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium">Members</span>
                  </div>
                  <span className="text-sm text-muted-foreground tabular-nums">{queues.pendingMembers} waiting</span>
                  <Link to="/admin/members" className="text-sm text-accent font-medium flex items-center gap-1">Review members <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mt-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-sm font-semibold">{activeSeason?.label ?? 'Season'}</p>
            <p className="text-xs text-muted-foreground mt-0.5">{seasonLine}</p>
            <Link to="/admin/seasons" className="text-sm text-accent font-medium mt-2 inline-block">View season →</Link>
          </CardContent>
        </Card>

        {isSuperAdmin && (
          <Card>
            <CardContent className="p-4">
              <p className="text-sm font-semibold mb-2">Recent activity</p>
              {recentError ? (
                <p className="text-xs text-destructive">Couldn't load recent activity.</p>
              ) : recentActivity.length === 0 ? (
                <p className="text-xs text-muted-foreground">No recent activity.</p>
              ) : (
                <div className="space-y-1.5">
                  {recentActivity.map((a: any, i: number) => (
                    <div key={i} className="flex items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground truncate">{String(a.action).toLowerCase().replace(/_/g, ' ')}</span>
                      <span className="text-xs text-muted-foreground shrink-0">{formatDateTime(a.created_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
