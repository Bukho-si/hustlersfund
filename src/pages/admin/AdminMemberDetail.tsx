import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MemberExitDialog } from '@/components/admin/MemberExitDialog';
import { SlotTransferDialog } from '@/components/admin/SlotTransferDialog';
import { formatCurrency, formatDate } from '@/lib/constants';
import { ArrowLeft, Loader2 } from 'lucide-react';

export default function AdminMemberDetail() {
  const { memberId } = useParams<{ memberId: string }>();
  const { canAccessModule } = useAuth();
  const { activeSeason } = useMemberSeason();

  const { data: profile, isLoading: profileLoading } = useQuery({
    queryKey: ['member-detail', memberId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('member_profiles')
        .select('*')
        .eq('user_id', memberId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!memberId,
  });

  const { data: wallet } = useQuery({
    queryKey: ['member-detail-wallet', memberId],
    queryFn: async () => {
      const { data } = await supabase
        .from('member_wallets')
        .select('*')
        .eq('member_user_id', memberId)
        .maybeSingle();
      return data;
    },
    enabled: !!memberId,
  });

  const { data: loans } = useQuery({
    queryKey: ['member-detail-loans', memberId],
    queryFn: async () => {
      const { data } = await supabase
        .from('loans')
        .select('id, type, amount, outstanding_balance, interest_amount, status')
        .eq('member_user_id', memberId)
        .in('status', ['approved', 'disbursed', 'repaid'])
        .order('created_at', { ascending: false });
      return data ?? [];
    },
    enabled: !!memberId,
  });

  const { data: payments } = useQuery({
    queryKey: ['member-detail-payments', memberId],
    queryFn: async () => {
      const { data } = await supabase
        .from('payments')
        .select('id, total_amount, base_amount, joining_fee_amount, loan_repayment_amount, emergency_total_amount, status, submitted_at')
        .eq('member_user_id', memberId)
        .order('submitted_at', { ascending: false })
        .limit(50);
      return data ?? [];
    },
    enabled: !!memberId,
  });

  const { data: enrolment } = useQuery({
    queryKey: ['member-detail-enrolment', memberId, activeSeason?.id],
    queryFn: async () => {
      if (!activeSeason?.id) return null;
      const { data } = await supabase
        .from('season_enrolments')
        .select('slots, joined_at')
        .eq('season_id', activeSeason.id)
        .eq('member_user_id', memberId)
        .maybeSingle();
      return data;
    },
    enabled: !!memberId && !!activeSeason?.id,
  });

  if (profileLoading) {
    return (
      <AppLayout requireAdmin>
        <AdminPageHeader title="Member" subtitle="Loading…" />
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      </AppLayout>
    );
  }

  if (!profile) {
    return (
      <AppLayout requireAdmin>
        <AdminPageHeader title="Member not found" />
        <Link to="/admin/members"><Button variant="outline" size="sm"><ArrowLeft className="h-4 w-4 mr-1" /> Back to members</Button></Link>
      </AppLayout>
    );
  }

  const member = { id: profile.id, user_id: profile.user_id, full_name: profile.full_name, membership_slots: profile.membership_slots ?? 1 };
  const loansOwed = (loans ?? [])
    .filter((l) => ['approved', 'disbursed'].includes(l.status))
    .reduce((s, l) => s + Number(l.outstanding_balance || 0), 0);

  const statusBadge = (s: string) => {
    if (s === 'active') return <Badge className="bg-success text-success-foreground">Active</Badge>;
    if (s === 'pending') return <Badge variant="secondary">Pending</Badge>;
    if (s === 'exited') return <Badge variant="outline">Exited</Badge>;
    return <Badge variant="secondary">{s}</Badge>;
  };

  return (
    <AppLayout requireAdmin>
      <div className="flex items-center gap-2 mb-4">
        <Link to="/admin/members" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1">
          <ArrowLeft className="h-4 w-4" /> Members
        </Link>
      </div>

      <AdminPageHeader
        title={profile.full_name}
        subtitle={`${profile.membership_slots ?? 1} ${(profile.membership_slots ?? 1) === 1 ? 'slot' : 'slots'} · ${activeSeason?.label ?? 'No season'}`}
        actions={
          <div className="flex items-center gap-2">
            {canAccessModule('members') && <MemberExitDialog member={member} />}
            {canAccessModule('members') && <SlotTransferDialog fromMember={member} />}
          </div>
        }
      />

      <div className="flex items-center gap-2 mb-6">{statusBadge(profile.status)}</div>

      <Tabs defaultValue="overview">
        <TabsList className="w-full mb-4">
          <TabsTrigger value="overview" className="flex-1">Overview</TabsTrigger>
          <TabsTrigger value="loans" className="flex-1">Loans</TabsTrigger>
          <TabsTrigger value="payments" className="flex-1">Payments</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Savings" value={wallet?.contribution_balance ?? 0} />
            <Stat label="Loans owed" value={loansOwed} />
            <Stat label="Advance (coverage)" value={wallet?.advance_credit ?? 0} />
            <Stat label="Joining fee balance" value={wallet?.joining_fee_balance ?? 0} />
            <Stat label="Emergency" value={wallet?.emergency_contributions_total ?? 0} />
            <Stat label="Profit eligible" value={profile.profit_share_eligible ? 'Yes' : 'No'} text />
            <Stat label="Season slots" value={enrolment?.slots ?? '—'} text />
            <Stat label="Status" value={profile.status} text />
          </div>
        </TabsContent>

        <TabsContent value="loans">
          {!(loans?.length) ? (
            <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">No loans.</CardContent></Card>
          ) : (
            <div className="space-y-2">
              {(loans ?? []).map((l) => (
                <Card key={l.id}><CardContent className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium capitalize">{l.type} loan</p>
                    <p className="text-xs text-muted-foreground">{l.status}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tabular-nums">{formatCurrency(Number(l.outstanding_balance))}</p>
                    <p className="text-xs text-muted-foreground">outstanding</p>
                  </div>
                </CardContent></Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="payments">
          {!(payments?.length) ? (
            <Card><CardContent className="p-6 text-center text-sm text-muted-foreground">No payments.</CardContent></Card>
          ) : (
            <div className="space-y-1.5">
              {(payments ?? []).map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2 border-b border-border/40">
                  <div>
                    <p className="text-sm font-medium tabular-nums">{formatCurrency(Number(p.total_amount))}</p>
                    <p className="text-xs text-muted-foreground">{formatDate(p.submitted_at)}</p>
                  </div>
                  <Badge variant="secondary">{p.status}</Badge>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </AppLayout>
  );
}

function Stat({ label, value, text }: { label: string; value: number | string; text?: boolean }) {
  return (
    <Card><CardContent className="p-4">
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{text ? value : formatCurrency(Number(value))}</p>
    </CardContent></Card>
  );
}
