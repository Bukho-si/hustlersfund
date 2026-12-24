import { supabase } from '@/integrations/supabase/client';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { formatCurrency, formatDate } from '@/lib/constants';
import { Loader2 } from 'lucide-react';

interface RegisterRow {
  member_user_id: string;
  full_name: string;
  cycle_id: string;
  week_start_date: string;
  status: string;
}

interface ArrearsRow {
  member_user_id: string;
  full_name: string;
  cycle_id: string;
  due_on: string;
  amount_due: number;
}

function statusBadge(status: string) {
  switch (status) {
    case 'paid':
      return <Badge className="bg-success text-success-foreground">✅</Badge>;
    case 'default':
      return <Badge variant="destructive">❌</Badge>;
    case 'not_due':
      return <Badge variant="secondary">—</Badge>;
    case 'not_joined':
      return <Badge variant="outline">🅾️</Badge>;
    default:
      return <Badge variant="outline">—</Badge>;
  }
}

const PAGE_SIZE = 1000;

export function ContributionRegister() {
  const [seasonId, setSeasonId] = useState('all');

  const { data: seasons } = useQuery({
    queryKey: ['seasons-list'],
    queryFn: async () => {
      const { data } = await (supabase as any).from('seasons').select('id, label').order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const register = useQuery({
    queryKey: ['member-register', seasonId],
    queryFn: async () => {
      // One row per member per cycle: read every page, not only the first 1,000 rows.
      const rows: RegisterRow[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data, error } = await (supabase as any).rpc('member_register', { _season_id: seasonId === 'all' ? null : seasonId }).range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        rows.push(...((data ?? []) as RegisterRow[]));
        if (!data || data.length < PAGE_SIZE) return rows;
      }
    },
  });

  const arrears = useQuery({
    queryKey: ['arrears-register', seasonId],
    queryFn: async () => {
      const { data, error } = await yearEndRpc('treasurer_arrears_register', { _season_id: seasonId === 'all' ? undefined : seasonId });
      if (error) throw error;
      return data as ArrearsRow[];
    },
  });

  const { members, cycles } = useMemo(() => {
    const rows = register.data ?? [];
    const memberMap = new Map<string, string>();
    const cycleSet = new Map<string, string>();
    rows.forEach((r) => {
      memberMap.set(r.member_user_id, r.full_name);
      cycleSet.set(r.cycle_id, r.week_start_date);
    });
    return {
      members: Array.from(memberMap.entries()).map(([id, name]) => ({ id, name })),
      cycles: Array.from(cycleSet.entries())
        .map(([id, start]) => ({ id, start }))
        .sort((a, b) => a.start.localeCompare(b.start)),
    };
  }, [register.data]);

  const cellMap = useMemo(() => {
    const map = new Map<string, string>();
    (register.data ?? []).forEach((r) => map.set(`${r.member_user_id}|${r.cycle_id}`, r.status));
    return map;
  }, [register.data]);

  return (
    <div>
      <Select value={seasonId} onValueChange={setSeasonId}>
        <SelectTrigger className="w-full mb-3" aria-label="Season">
          <SelectValue placeholder="Season" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All seasons (all-time)</SelectItem>
          {(seasons ?? []).map((s: any) => (
            <SelectItem key={s.id} value={s.id}>{s.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Tabs defaultValue="register">
        <TabsList className="w-full">
          <TabsTrigger value="register" className="flex-1">Register</TabsTrigger>
          <TabsTrigger value="arrears" className="flex-1">Arrears</TabsTrigger>
        </TabsList>

      <TabsContent value="register">
        {register.isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : cycles.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No cycles yet — open a cycle to see the register.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  {cycles.map((c) => (
                    <TableHead key={c.id} className="text-center">{formatDate(c.start)}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">{m.name}</TableCell>
                    {cycles.map((c) => (
                      <TableCell key={c.id} className="text-center">{statusBadge(cellMap.get(`${m.id}|${c.id}`) ?? 'not_joined')}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </TabsContent>

      <TabsContent value="arrears">
        {arrears.isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (arrears.data ?? []).length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No arrears — everyone is current.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Member</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="text-right">Outstanding</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(arrears.data ?? []).map((a) => (
                <TableRow key={`${a.member_user_id}|${a.cycle_id}`}>
                  <TableCell className="font-medium">{a.full_name}</TableCell>
                  <TableCell>{formatDate(a.due_on)}</TableCell>
                  <TableCell className="text-right text-destructive">{formatCurrency(Number(a.amount_due))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </TabsContent>
      </Tabs>
    </div>
  );
}
