import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { useContributionSettings } from '@/hooks/useContributionSettings';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { formatCurrency, formatSastDate } from '@/lib/constants';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { CheckCircle2, Loader2, Minus, Plus } from 'lucide-react';

export function MySeasonCard() {
  const { settings } = useContributionSettings();
  const { activeSeason: season, enrolment, isLoading } = useMemberSeason();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [slots, setSlots] = useState(1);
  const [joining, setJoining] = useState(false);

  const join = async () => {
    if (!season?.id) return;
    setJoining(true);
    try {
      const { error } = await yearEndRpc('join_season', { _season_id: season.id, _slots: slots });
      if (error) throw error;
      toast({ title: 'You have joined the season', description: `${slots} ${slots === 1 ? 'slot' : 'slots'} confirmed.` });
      queryClient.invalidateQueries({ queryKey: ['my-enrolment'] });
      queryClient.invalidateQueries({ queryKey: ['my-catch-up'] });
    } catch (err: any) {
      toast({ title: 'Could not join the season', description: err.message, variant: 'destructive' });
    } finally {
      setJoining(false);
    }
  };

  if (isLoading) return <Card className="h-64 animate-pulse bg-muted/50" />;

  if (!season) {
    return (
      <Card><CardContent className="p-6">
        <h2 className="font-semibold">No season is open yet</h2>
        <p className="text-sm text-muted-foreground mt-1">Your contribution will appear here when a season opens.</p>
      </CardContent></Card>
    );
  }

  const weeklyRate = settings.weekly_subscription_amount || 0;
  const selectedSlots = enrolment?.slots || slots;
  const weeklyTotal = weeklyRate * selectedSlots;

  return (
    <Card className="overflow-hidden relative bg-hero text-hero-foreground border-hero/20 shadow-lg">
      <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-accent/10" />
      <CardContent className="p-6 relative">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-hero-foreground/60">{season.label}</p>
        <h2 className="text-xl font-bold mt-2">
          {enrolment ? 'You’re joined' : `Starts ${formatSastDate(season.start_date, true)}`}
        </h2>
        <p className="text-sm text-hero-foreground/65 mt-1">
          {season.weeks} weeks{enrolment ? ` · ${enrolment.slots} ${enrolment.slots === 1 ? 'slot' : 'slots'}` : ''}
        </p>

        {enrolment ? (
          <div className="mt-8">
            <p className="text-sm text-hero-foreground/60">Your weekly contribution</p>
            <p className="text-3xl font-bold text-accent mt-1">{formatCurrency(weeklyTotal)}</p>
            <p className="text-sm text-success mt-4 flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />Enrolment confirmed</p>
          </div>
        ) : (
          <div className="mt-7">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="season-slots" className="text-sm font-medium">Slots</Label>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="icon" aria-label="Reduce slots"
                  className="h-10 w-10 rounded-xl bg-hero-foreground/5 border-hero-foreground/20 text-hero-foreground hover:bg-hero-foreground/10 hover:text-hero-foreground"
                  onClick={() => setSlots((value) => Math.max(1, value - 1))} disabled={slots <= 1}>
                  <Minus className="h-4 w-4" />
                </Button>
                <Input id="season-slots" type="number" min="1" value={slots}
                  onChange={(event) => setSlots(Math.max(1, parseInt(event.target.value, 10) || 1))}
                  className="w-14 h-10 text-center font-bold px-1 bg-hero-foreground/5 border-hero-foreground/20 text-hero-foreground" />
                <Button type="button" variant="outline" size="icon" aria-label="Add a slot"
                  className="h-10 w-10 rounded-xl bg-hero-foreground/5 border-hero-foreground/20 text-hero-foreground hover:bg-hero-foreground/10 hover:text-hero-foreground"
                  onClick={() => setSlots((value) => value + 1)}>
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex items-end justify-between mt-6">
              <span className="text-sm text-hero-foreground/65">Per week</span>
              <span className="text-3xl font-bold text-accent">{formatCurrency(weeklyTotal)}</span>
            </div>
            <Button className="w-full h-12 rounded-xl bg-accent text-accent-foreground hover:bg-accent/90 font-semibold shadow-gold mt-6"
              onClick={join} disabled={joining || slots < 1}>
              {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Join season
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
