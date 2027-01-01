import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/constants';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Loader2, Users, HandCoins, Hourglass, TrendingUp } from 'lucide-react';

interface PreviewMember {
  member_user_id: string;
  full_name: string;
  eligible: boolean;
  disqualification_reason: string | null;
  funded_slot_cycles: number;
  payout: number;
  projected_payout: number;
}

interface Preview {
  interest_collected: number;
  penalties_collected: number;
  pool_collected: number;
  interest_outstanding: number;
  penalties_outstanding: number;
  pool_outstanding: number;
  pool_projected: number;
  total_weight: number;
  members: PreviewMember[];
}

export default function AdminProfitPreview() {
  const [seasonId, setSeasonId] = useState('all');

  const { data: seasons } = useQuery({
    queryKey: ['seasons-list'],
    queryFn: async () => {
      const { data } = await (supabase as any).from('seasons').select('id, label').order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['profit-preview', seasonId],
    queryFn: async () => {
      const { data, error } = await yearEndRpc('preview_profit_distribution', { _season_id: seasonId === 'all' ? undefined : seasonId });
      if (error) throw error;
      return data as unknown as Preview;
    },
  });

  return (
    <AppLayout requireAdmin>
      <AdminPageHeader title="Profit Share Preview" subtitle="Collected vs outstanding, projected year-end pool (preview only — nothing is paid)" />

      <div className="mb-4">
        <Select value={seasonId} onValueChange={setSeasonId}>
          <SelectTrigger className="w-full sm:w-64" aria-label="Season">
            <SelectValue placeholder="Season" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All seasons (all-time)</SelectItem>
            {(seasons ?? []).map((s: any) => (
              <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {error && (
        <Card>
          <CardContent className="p-6 text-sm text-destructive">
            Could not load the preview: {(error as Error).message}
          </CardContent>
        </Card>
      )}

      {data && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                  <HandCoins className="h-4 w-4" /> Collected (now)
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-success">{formatCurrency(Number(data.pool_collected))}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                  <Hourglass className="h-4 w-4" /> Outstanding (expected)
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-warning">{formatCurrency(Number(data.pool_outstanding))}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" /> Projected (year-end)
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-accent">{formatCurrency(Number(data.pool_projected))}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
                  <Users className="h-4 w-4" /> Funded slot-cycles
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold">{Number(data.total_weight).toFixed(2)}</CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Collected vs outstanding breakdown</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-success/10 p-4">
                <p className="text-xs text-muted-foreground mb-2">Collected (realised)</p>
                <div className="flex justify-between text-sm py-1">
                  <span className="text-muted-foreground">Interest</span>
                  <span className="font-semibold">{formatCurrency(Number(data.interest_collected))}</span>
                </div>
                <div className="flex justify-between text-sm py-1">
                  <span className="text-muted-foreground">Penalties</span>
                  <span className="font-semibold">{formatCurrency(Number(data.penalties_collected))}</span>
                </div>
              </div>
              <div className="rounded-lg bg-warning/10 p-4">
                <p className="text-xs text-muted-foreground mb-2">Outstanding (still to collect)</p>
                <div className="flex justify-between text-sm py-1">
                  <span className="text-muted-foreground">Interest</span>
                  <span className="font-semibold">{formatCurrency(Number(data.interest_outstanding))}</span>
                </div>
                <div className="flex justify-between text-sm py-1">
                  <span className="text-muted-foreground">Penalties</span>
                  <span className="font-semibold">{formatCurrency(Number(data.penalties_outstanding))}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-primary" />
                Member eligibility & payouts
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Funded slot-cycles</TableHead>
                    <TableHead className="text-right">Payout now</TableHead>
                    <TableHead className="text-right">Projected payout</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(data.members ?? []).map((m) => (
                    <TableRow key={m.member_user_id}>
                      <TableCell className="font-medium">{m.full_name}</TableCell>
                      <TableCell>
                        {m.eligible ? (
                          <Badge className="bg-success text-success-foreground">Eligible</Badge>
                        ) : (
                          <span className="inline-flex flex-col items-start gap-1">
                            <Badge variant="destructive">Excluded</Badge>
                            {m.disqualification_reason && (
                              <span className="text-xs text-muted-foreground">{m.disqualification_reason}</span>
                            )}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">{Number(m.funded_slot_cycles).toFixed(2)}</TableCell>
                      <TableCell className="text-right font-medium text-success">{formatCurrency(Number(m.payout))}</TableCell>
                      <TableCell className="text-right font-medium text-accent">{formatCurrency(Number(m.projected_payout))}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
    </AppLayout>
  );
}
