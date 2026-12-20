import { useQuery } from '@tanstack/react-query';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/constants';
import { Loader2, PieChart, Users } from 'lucide-react';

interface PreviewMember {
  member_user_id: string;
  full_name: string;
  eligible: boolean;
  disqualification_reason: string | null;
  funded_slot_cycles: number;
  payout: number;
}

interface Preview {
  pool: number;
  interest: number;
  penalties: number;
  total_weight: number;
  members: PreviewMember[];
}

export default function AdminProfitPreview() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['profit-preview'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('preview_profit_distribution');
      if (error) throw error;
      return data as unknown as Preview;
    },
  });

  return (
    <AppLayout requireAdmin>
      <PageHeader title="Profit Share Preview" subtitle="Eligibility and proposed payout (preview only — nothing is paid)" showBack />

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
                <CardTitle className="text-sm text-muted-foreground">Profit pool</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold">{formatCurrency(Number(data.pool))}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">Realised interest</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-info">{formatCurrency(Number(data.interest))}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">Realised penalties</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-warning">{formatCurrency(Number(data.penalties))}</CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-muted-foreground">Total funded slot-cycles</CardTitle>
              </CardHeader>
              <CardContent className="text-xl font-bold text-accent">{Number(data.total_weight).toFixed(2)}</CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Users className="h-4 w-4 text-primary" />
                Member eligibility & proposed payouts
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Funded slot-cycles</TableHead>
                    <TableHead className="text-right">Proposed payout</TableHead>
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
                      <TableCell className="text-right font-medium text-accent">{formatCurrency(Number(m.payout))}</TableCell>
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
