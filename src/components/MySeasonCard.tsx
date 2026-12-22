import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { useAuth } from '@/hooks/useAuth';
import { useContributionSettings } from '@/hooks/useContributionSettings';
import { formatCurrency, formatDate } from '@/lib/constants';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, CalendarDays } from 'lucide-react';

interface Season {
  id: string;
  label: string;
  start_date: string;
  end_date: string;
  weeks: number;
  status: string;
}

interface Enrolment {
  id: string;
  season_id: string;
  member_user_id: string;
  slots: number;
  joined_at: string;
}

export function MySeasonCard() {
  const { user } = useAuth();
  const { settings } = useContributionSettings();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [slots, setSlots] = useState('1');
  const [joining, setJoining] = useState(false);

  const { data: season } = useQuery({
    queryKey: ['active-season'],
    queryFn: async (): Promise<Season | null> => {
      const { data } = await (supabase as any)
        .from('seasons')
        .select('*')
        .eq('status', 'active')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ?? null;
    },
  });

  const { data: enrolment } = useQuery({
    queryKey: ['my-enrolment', season?.id],
    queryFn: async (): Promise<Enrolment | null> => {
      if (!user?.id || !season?.id) return null;
      const { data } = await (supabase as any)
        .from('season_enrolments')
        .select('*')
        .eq('season_id', season.id)
        .eq('member_user_id', user.id)
        .maybeSingle();
      return data ?? null;
    },
    enabled: !!user?.id && !!season?.id,
  });

  const join = async () => {
    if (!season?.id) return;
    setJoining(true);
    try {
      const { error } = await yearEndRpc('join_season', {
        _season_id: season.id,
        _slots: parseInt(slots, 10) || 1,
      });
      if (error) throw error;
      toast({ title: 'Joined the season' });
      queryClient.invalidateQueries({ queryKey: ['my-enrolment'] });
      queryClient.invalidateQueries({ queryKey: ['active-season'] });
    } catch (err: any) {
      toast({ title: 'Failed to join', description: err.message, variant: 'destructive' });
    } finally {
      setJoining(false);
    }
  };

  if (!season) {
    return (
      <Card className="mb-4 animate-fade-in" style={{ animationDelay: '0.02s' }}>
        <CardContent className="p-5">
          <div className="flex items-center gap-3">
            <div className="fintech-icon-box-sm bg-muted">
              <CalendarDays className="h-4 w-4 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">No season is open yet.</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const weeklyTotal = (settings.weekly_subscription_amount || 0) * (enrolment?.slots || parseInt(slots, 10) || 1);

  return (
    <Card className="mb-4 animate-fade-in" style={{ animationDelay: '0.02s' }}>
      <CardContent className="p-5">
        <div className="flex items-center gap-3 mb-3">
          <div className="fintech-icon-box-sm bg-accent/10">
            <CalendarDays className="h-4 w-4 text-accent" />
          </div>
          <div>
            <h3 className="font-semibold text-sm">My Season</h3>
            <p className="text-xs text-muted-foreground">
              {season.label} · {formatDate(season.start_date)} → {formatDate(season.end_date)} · {season.weeks} weeks
            </p>
            <p className="text-xs text-muted-foreground mt-1">Weekly deadline: Wednesday 23:59 (SAST)</p>
          </div>
        </div>

        <div className="text-sm space-y-1.5">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Weekly rate</span>
            <span>{formatCurrency(settings.weekly_subscription_amount || 0)}</span>
          </div>

          {enrolment ? (
            <>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Your slots</span>
                <span>{enrolment.slots}</span>
              </div>
              <div className="flex justify-between font-semibold">
                <span>Your weekly total</span>
                <span className="text-accent">{formatCurrency((settings.weekly_subscription_amount || 0) * enrolment.slots)}</span>
              </div>
              <p className="text-xs text-success pt-1">✓ Enrolled for this season</p>
            </>
          ) : (
            <div className="pt-2 space-y-2">
              <div className="flex items-center gap-2">
                <Label htmlFor="season-slots" className="text-xs">Slots</Label>
                <Input
                  id="season-slots"
                  type="number"
                  min="1"
                  value={slots}
                  onChange={(e) => setSlots(e.target.value)}
                  className="w-20 h-8"
                />
              </div>
              <div className="flex justify-between font-semibold">
                <span>Your weekly total</span>
                <span className="text-accent">{formatCurrency(weeklyTotal)}</span>
              </div>
              <Button size="sm" className="w-full" onClick={join} disabled={joining || parseInt(slots, 10) < 1}>
                {joining ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <CalendarDays className="h-3 w-3 mr-1" />}
                Join Season
              </Button>
              <p className="text-xs text-muted-foreground">No enrolment means no subscription obligation for the new season.</p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
