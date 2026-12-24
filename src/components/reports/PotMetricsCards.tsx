import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { usePotMetrics } from '@/hooks/usePotMetrics';
import { formatCurrency } from '@/lib/constants';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PiggyBank, Banknote, HandCoins, Percent, Wallet } from 'lucide-react';

function Stat({ label, value, icon: Icon, accent }: {
  label: string;
  value: number;
  icon: React.ElementType;
  accent?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center gap-2 text-xs text-muted-foreground mb-1">
          <Icon className="h-3.5 w-3.5" />
          {label}
        </div>
        <p className={`text-lg font-semibold ${accent ?? ''}`}>{formatCurrency(value)}</p>
      </CardContent>
    </Card>
  );
}

/**
 * Per-pot metrics — each engine (savings, petrol loans, personal loans) reported
 * separately. No cross-contamination between pots.
 */
export function PotMetricsCards() {
  const [seasonId, setSeasonId] = useState('all');

  const { data: seasons } = useQuery({
    queryKey: ['seasons-list'],
    queryFn: async () => {
      const { data } = await (supabase as any).from('seasons').select('id, label').order('created_at', { ascending: false });
      return data ?? [];
    },
  });

  const { data: m, isLoading } = usePotMetrics(seasonId);

  if (isLoading || !m) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} className="animate-pulse">
            <CardContent className="p-4 h-16" />
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-6">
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

      <div>
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <PiggyBank className="h-4 w-4 text-success" /> Savings pot (weekly subscriptions)
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Stat label="Total weekly subs" value={m.totalWeeklySubs} icon={PiggyBank} accent="text-success" />
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <Banknote className="h-4 w-4 text-info" /> Loans issued / collected
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Stat label="Loans issued" value={m.loansIssued} icon={Banknote} />
          <Stat label="Petrol issued" value={m.loansIssuedPetrol} icon={Banknote} />
          <Stat label="Personal issued" value={m.loansIssuedPersonal} icon={Banknote} />
          <Stat label="Total collected" value={m.totalCollected} icon={HandCoins} accent="text-success" />
          <Stat label="Petrol collected" value={m.totalCollectedPetrol} icon={HandCoins} />
          <Stat label="Personal collected" value={m.totalCollectedPersonal} icon={HandCoins} />
          <Stat label="Principal collected" value={m.totalCollected - m.interestCollected - m.penaltiesCollected} icon={Banknote} />
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <Percent className="h-4 w-4 text-warning" /> Interest (expected vs collected)
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Stat label="Interest expected" value={m.interestExpected} icon={Percent} />
          <Stat label="Petrol expected" value={m.interestExpectedPetrol} icon={Percent} />
          <Stat label="Personal expected" value={m.interestExpectedPersonal} icon={Percent} />
          <Stat label="Interest collected" value={m.interestCollected} icon={HandCoins} accent="text-success" />
          <Stat label="Petrol collected" value={m.interestCollectedPetrol} icon={HandCoins} />
          <Stat label="Personal collected" value={m.interestCollectedPersonal} icon={HandCoins} />
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <Percent className="h-4 w-4 text-warning" /> Penalties & non-cash offsets
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Stat label="Penalties collected" value={m.penaltiesCollected} icon={HandCoins} />
          <Stat label="Petrol penalties" value={m.penaltiesCollectedPetrol} icon={HandCoins} />
          <Stat label="Personal penalties" value={m.penaltiesCollectedPersonal} icon={HandCoins} />
          <Stat label="Savings offsets (non-cash)" value={m.savingsOffsets} icon={Wallet} accent="text-muted-foreground" />
        </div>
      </div>

      <div>
        <h3 className="text-sm font-semibold mb-2 flex items-center gap-2">
          <Wallet className="h-4 w-4 text-destructive" /> Outstanding
        </h3>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Stat label="Outstanding" value={m.outstanding} icon={Wallet} accent="text-destructive" />
          <Stat label="Petrol" value={m.outstandingPetrol} icon={Wallet} />
          <Stat label="Personal" value={m.outstandingPersonal} icon={Wallet} />
        </div>
      </div>
    </div>
  );
}
