import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { useContributionSettings } from '@/hooks/useContributionSettings';
import { useMemberSeason } from '@/hooks/useMemberSeason';
import { formatCurrency, formatDate } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { CalendarDays, CheckCircle2, Loader2, Minus, Plus } from 'lucide-react';

interface MySeasonCardProps {
  featured?: boolean;
}

export function MySeasonCard({ featured = false }: MySeasonCardProps) {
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
      const { error } = await yearEndRpc('join_season', {
        _season_id: season.id,
        _slots: slots,
      });
      if (error) throw error;
      toast({ title: 'You have joined the season', description: `${slots} ${slots === 1 ? 'slot' : 'slots'} confirmed for ${season.label}.` });
      queryClient.invalidateQueries({ queryKey: ['my-enrolment'] });
      queryClient.invalidateQueries({ queryKey: ['active-season'] });
      queryClient.invalidateQueries({ queryKey: ['my-catch-up'] });
    } catch (err: any) {
      toast({ title: 'Could not join the season', description: err.message, variant: 'destructive' });
    } finally {
      setJoining(false);
    }
  };

  const mutedClass = featured ? 'text-hero-foreground/65' : 'text-muted-foreground';
  const weeklyRate = settings.weekly_subscription_amount || 0;
  const selectedSlots = enrolment?.slots || slots;
  const weeklyTotal = weeklyRate * selectedSlots;

  if (isLoading) {
    return <Card className="mb-4 h-56 animate-pulse bg-muted/50" />;
  }

  if (!season) {
    return (
      <Card className={cn('mb-4 animate-fade-in', featured && 'bg-hero text-hero-foreground border-hero/20')}>
        <CardContent className="p-6 text-center">
          <div className={cn('fintech-icon-box mx-auto mb-4', featured ? 'bg-hero-foreground/10' : 'bg-muted')}>
            <CalendarDays className={cn('h-5 w-5', featured ? 'text-accent' : 'text-muted-foreground')} />
          </div>
          <h3 className="font-semibold">No season is open yet</h3>
          <p className={cn('text-sm mt-1', mutedClass)}>Your weekly contribution will appear here when a new season opens.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn('mb-4 animate-fade-in overflow-hidden relative', featured && 'bg-hero text-hero-foreground border-hero/20 shadow-lg')}>
      {featured && <div className="absolute -right-10 -top-12 h-36 w-36 rounded-full bg-accent/10" />}
      <CardContent className="p-5 sm:p-6 relative">
        <div className="flex items-start justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className={cn('fintech-icon-box', featured ? 'bg-hero-foreground/10' : 'bg-accent/10')}>
              <CalendarDays className="h-5 w-5 text-accent" />
            </div>
            <div>
              <p className={cn('text-[11px] font-semibold uppercase tracking-[0.14em]', mutedClass)}>
                {enrolment ? 'Your season is confirmed' : `Join ${season.label}`}
              </p>
              <h3 className="font-bold text-lg mt-0.5">{season.weeks} weekly contributions</h3>
            </div>
          </div>
          {enrolment && (
            <Badge className="bg-success/15 text-success border-success/20 hover:bg-success/15">Joined</Badge>
          )}
        </div>

        <div className={cn('text-sm mb-5', mutedClass)}>
          <p>{formatDate(season.start_date)} – {formatDate(season.end_date)}</p>
          <p className="mt-1">Weekly deadline: Wednesday 23:59 SAST</p>
        </div>

        {enrolment ? (
          <div className={cn('rounded-2xl p-4', featured ? 'bg-hero-foreground/10' : 'bg-muted/60')}>
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className={cn('text-xs', mutedClass)}>{enrolment.slots} {enrolment.slots === 1 ? 'slot' : 'slots'} × {formatCurrency(weeklyRate)}</p>
                <p className="text-2xl font-bold tracking-tight mt-1">{formatCurrency(weeklyTotal)}</p>
                <p className={cn('text-xs mt-1', mutedClass)}>per contribution week</p>
              </div>
              <CheckCircle2 className="h-7 w-7 text-success" />
            </div>
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <Label htmlFor="season-slots" className="text-sm font-medium">How many slots?</Label>
                <p className={cn('text-xs mt-1', mutedClass)}>{formatCurrency(weeklyRate)} per slot each week</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Reduce slots"
                  className={cn('h-9 w-9 rounded-xl', featured && 'bg-hero-foreground/5 border-hero-foreground/20 text-hero-foreground hover:bg-hero-foreground/10 hover:text-hero-foreground')}
                  onClick={() => setSlots((value) => Math.max(1, value - 1))}
                  disabled={slots <= 1}
                >
                  <Minus className="h-4 w-4" />
                </Button>
                <Input
                  id="season-slots"
                  type="number"
                  min="1"
                  value={slots}
                  onChange={(event) => setSlots(Math.max(1, parseInt(event.target.value, 10) || 1))}
                  className={cn('w-14 h-9 text-center font-bold px-1', featured && 'bg-hero-foreground/5 border-hero-foreground/20 text-hero-foreground')}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Add a slot"
                  className={cn('h-9 w-9 rounded-xl', featured && 'bg-hero-foreground/5 border-hero-foreground/20 text-hero-foreground hover:bg-hero-foreground/10 hover:text-hero-foreground')}
                  onClick={() => setSlots((value) => value + 1)}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>
            </div>

            <div className="flex items-end justify-between mb-4">
              <span className="text-sm font-medium">Your weekly total</span>
              <span className={cn('text-2xl font-bold tracking-tight', featured ? 'text-accent' : 'text-accent')}>{formatCurrency(weeklyTotal)}</span>
            </div>
            <Button className="w-full fintech-btn-primary bg-accent text-accent-foreground hover:bg-accent/90" onClick={join} disabled={joining || slots < 1}>
              {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Join {season.label}
            </Button>
            <p className={cn('text-[11px] mt-3 text-center', mutedClass)}>No enrolment means no new-season subscription obligation.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
