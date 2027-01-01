import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { useCurrentCycle } from '@/hooks/useContributionCycles';
import { useAdminQueues } from '@/hooks/useAdminQueues';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { formatSastDate, getSastDateKey } from '@/lib/constants';
import { Card, CardContent } from '@/components/ui/card';
import { FileCheck, HandCoins, Users, CheckCircle2, Loader2, ArrowRight } from 'lucide-react';

export default function AdminToday() {
  const { user, canAccessModule } = useAuth();
  const { activeSeason } = useMemberSeason();
  const { data: currentCycle } = useCurrentCycle();
  const queues = useAdminQueues();

  const today = getSastDateKey();
  const firstName = user?.user_metadata?.full_name?.split(' ')[0];

  const seasonLine = !activeSeason
    ? 'No open season'
    : currentCycle
      ? `${activeSeason.label} · current week`
      : activeSeason.start_date > today
        ? `${activeSeason.label} · starts ${formatSastDate(activeSeason.start_date, true)}`
        : `${activeSeason.label} · no open week`;

  const rows: Array<{ key: string; label: string; count: number; href: string; Icon: typeof FileCheck }> = [];
  if (canAccessModule('verify') && queues.paymentsToVerify > 0) {
    rows.push({ key: 'payments', label: 'Payments awaiting verification', count: queues.paymentsToVerify, href: '/admin/payments', Icon: FileCheck });
  }
  if (canAccessModule('petrol_loans') || canAccessModule('personal_loans')) {
    const count = (canAccessModule('petrol_loans') ? queues.petrolApplications : 0)
      + (canAccessModule('personal_loans') ? queues.personalApplications : 0);
    if (count > 0) {
      rows.push({ key: 'loans', label: 'Loan applications awaiting a decision', count, href: '/admin/loans', Icon: HandCoins });
    }
  }
  if (canAccessModule('members') && queues.pendingMembers > 0) {
    rows.push({ key: 'members', label: 'Members awaiting approval', count: queues.pendingMembers, href: '/admin/members', Icon: Users });
  }

  const allCaughtUp = rows.length === 0;

  return (
    <div>
      <AdminPageHeader
        title={firstName ? `Today, ${firstName}` : 'Today'}
        subtitle={seasonLine}
      />

      {queues.isLoading ? (
        <Card><CardContent className="p-8 flex items-center justify-center gap-2 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Loading…</CardContent></Card>
      ) : allCaughtUp ? (
        <Card>
          <CardContent className="p-8 text-center">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto mb-3" />
            <h2 className="font-semibold">Nothing needs you right now</h2>
            <p className="text-sm text-muted-foreground mt-1">{seasonLine}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-muted-foreground">Needs attention</p>
          {rows.map((row) => {
            const Icon = row.Icon;
            return (
              <Link key={row.key} to={row.href} className="block">
                <Card className="hover:border-accent/40 transition-colors">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-accent/10 flex items-center justify-center shrink-0">
                      <Icon className="h-5 w-5 text-accent" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">{row.label}</p>
                      <p className="text-xs text-muted-foreground">Tap to open</p>
                    </div>
                    <span className="text-lg font-bold tabular-nums">{row.count}</span>
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
