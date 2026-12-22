import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppLayout } from '@/components/layout/AppLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { supabase } from '@/integrations/supabase/client';
import { yearEndRpc } from '@/lib/yearEndRpc';
import { formatCurrency, formatDate } from '@/lib/constants';
import { useToast } from '@/hooks/use-toast';
import { Loader2, CalendarPlus, Lock, Archive, Eye, Users } from 'lucide-react';

interface Season {
  id: string;
  label: string;
  start_date: string;
  weeks: number;
  end_date: string;
  status: 'active' | 'closed';
  closed_at: string | null;
  created_at: string;
}

interface SeasonRecord {
  id: string;
  season_id: string;
  snapshot: any;
  created_at: string;
}

export default function AdminSeasons() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [openDialog, setOpenDialog] = useState(false);
  const [label, setLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [weeks, setWeeks] = useState('40');
  const [opening, setOpening] = useState(false);
  const [closeSeason, setCloseSeason] = useState<Season | null>(null);
  const [closing, setClosing] = useState(false);
  const [viewRecord, setViewRecord] = useState<SeasonRecord | null>(null);
  const [enrolSeason, setEnrolSeason] = useState<Season | null>(null);

  const { data: seasons, isLoading } = useQuery({
    queryKey: ['seasons'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('seasons').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as Season[];
    },
  });

  const { data: records } = useQuery({
    queryKey: ['season-records'],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from('season_records').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as SeasonRecord[];
    },
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['seasons'] });
    queryClient.invalidateQueries({ queryKey: ['season-records'] });
  };

  const openSeason = async () => {
    if (!label.trim() || !startDate || !weeks.trim()) return;
    setOpening(true);
    try {
      const { error } = await yearEndRpc('open_season', {
        _label: label.trim(),
        _start_date: startDate,
        _weeks: parseInt(weeks, 10),
      });
      if (error) throw error;
      toast({ title: 'Season opened' });
      setOpenDialog(false);
      setLabel('');
      setStartDate('');
      setWeeks('40');
      refresh();
    } catch (err: any) {
      toast({ title: 'Failed to open season', description: err.message, variant: 'destructive' });
    } finally {
      setOpening(false);
    }
  };

  const confirmClose = async () => {
    if (!closeSeason) return;
    setClosing(true);
    try {
      const { error } = await yearEndRpc('close_season', { _season_id: closeSeason.id });
      if (error) throw error;
      toast({ title: 'Season closed', description: 'Annual record preserved.' });
      setCloseSeason(null);
      refresh();
    } catch (err: any) {
      toast({ title: 'Failed to close season', description: err.message, variant: 'destructive' });
    } finally {
      setClosing(false);
    }
  };

  const recordFor = (seasonId: string) => (records ?? []).find((r) => r.season_id === seasonId);

  const { data: enrolments } = useQuery({
    queryKey: ['season-enrolments', enrolSeason?.id],
    queryFn: async () => {
      if (!enrolSeason?.id) return [];
      const { data } = await (supabase as any).from('season_enrolments').select('*').eq('season_id', enrolSeason.id);
      const ids = [...new Set((data ?? []).map((e: any) => e.member_user_id))] as string[];
      const { data: profiles } = await supabase.from('member_profiles').select('user_id, full_name').in('user_id', ids);
      const nameMap = new Map((profiles ?? []).map((p: any) => [p.user_id, p.full_name]));
      return (data ?? []).map((e: any) => ({ ...e, memberName: nameMap.get(e.member_user_id) ?? 'Unknown' }));
    },
    enabled: !!enrolSeason?.id,
  });

  return (
    <AppLayout requireAdmin>
      <PageHeader
        title="Seasons"
        subtitle="Define the contribution season and preserve the annual record"
        action={
          <Button size="sm" onClick={() => setOpenDialog(true)}>
            <CalendarPlus className="h-4 w-4 mr-1" />
            Open Season
          </Button>
        }
      />

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (seasons ?? []).length === 0 ? (
        <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">No seasons yet — open one to begin.</CardContent></Card>
      ) : (
        <div className="space-y-3">
          {(seasons ?? []).map((s) => (
            <Card key={s.id}>
              <CardContent className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">{s.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(s.start_date)} → {formatDate(s.end_date)} · {s.weeks} weeks
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {s.status === 'active' ? (
                      <>
                        <Badge className="bg-success text-success-foreground">Active</Badge>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setCloseSeason(s)}>
                          <Lock className="h-3 w-3 mr-1" />
                          End Season
                        </Button>
                        <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setEnrolSeason(s)}>
                          <Users className="h-3 w-3 mr-1" />
                          Enrolments
                        </Button>
                      </>
                    ) : (
                      <>
                        <Badge variant="secondary">Closed</Badge>
                        {recordFor(s.id) && (
                          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setViewRecord(recordFor(s.id)!)}>
                            <Eye className="h-3 w-3 mr-1" />
                            View Record
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Open Season dialog */}
      <Dialog open={openDialog} onOpenChange={setOpenDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarPlus className="h-5 w-5 text-accent" />
              Open a season
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label>Label</Label>
              <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. 2027 Season" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Start date</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Weeks</Label>
                <Input type="number" min="1" value={weeks} onChange={(e) => setWeeks(e.target.value)} placeholder="40" />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setOpenDialog(false)}>Cancel</Button>
            <Button size="sm" onClick={openSeason} disabled={opening || !label.trim() || !startDate || !weeks.trim()}>
              {opening ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : null}
              Open Season
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Close season confirmation */}
      <AlertDialog open={!!closeSeason} onOpenChange={(open) => !open && setCloseSeason(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>End season & preserve record?</AlertDialogTitle>
            <AlertDialogDescription>
              This closes "{closeSeason?.label}" and writes an immutable annual record
              (balances, loans, collected interest/penalties, member snapshot). It cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmClose} disabled={closing}>
              {closing ? 'Closing…' : 'End Season'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* View record dialog */}
      <Dialog open={!!viewRecord} onOpenChange={(open) => !open && setViewRecord(null)}>
        <DialogContent className="sm:max-w-lg max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Archive className="h-5 w-5 text-muted-foreground" />
              Annual record — {viewRecord?.snapshot?.season_label}
            </DialogTitle>
          </DialogHeader>
          {viewRecord && (
            <div className="space-y-4 py-2 text-sm">
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['Savings', viewRecord.snapshot.totals.savings],
                  ['Advance (coverage)', viewRecord.snapshot.totals.advance_credit_coverage],
                  ['Loans issued', viewRecord.snapshot.totals.loans_issued],
                  ['Loans outstanding', viewRecord.snapshot.totals.loans_outstanding],
                  ['Interest collected', viewRecord.snapshot.totals.interest_collected],
                  ['Penalties collected', viewRecord.snapshot.totals.penalties_collected],
                  ['Active members', viewRecord.snapshot.totals.active_members],
                  ['Total cycles', viewRecord.snapshot.totals.total_cycles],
                ].map(([k, v]) => (
                  <div key={k as string} className="rounded-lg bg-muted/50 p-3">
                    <p className="text-xs text-muted-foreground">{k}</p>
                    <p className="font-semibold">{typeof v === 'number' ? formatCurrency(v) : String(v)}</p>
                  </div>
                ))}
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-2">Members</p>
                <div className="space-y-1.5">
                  {(viewRecord.snapshot.members ?? []).map((m: any) => (
                    <div key={m.member_user_id} className="flex justify-between border-b border-border/30 py-1.5">
                      <span className="font-medium">{m.full_name}</span>
                      <span className="text-muted-foreground">{formatCurrency(Number(m.savings ?? 0))}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Enrolments dialog */}
      <Dialog open={!!enrolSeason} onOpenChange={(open) => !open && setEnrolSeason(null)}>
        <DialogContent className="sm:max-w-md max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-accent" />
              Enrolments — {enrolSeason?.label}
            </DialogTitle>
          </DialogHeader>
          {(enrolments ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No members have joined yet.</p>
          ) : (
            <div className="space-y-1.5">
              {(enrolments ?? []).map((e: any) => (
                <div key={e.id} className="flex justify-between border-b border-border/30 py-1.5 text-sm">
                  <span className="font-medium">{e.memberName}</span>
                  <span className="text-muted-foreground">{e.slots} slot{e.slots > 1 ? 's' : ''}</span>
                </div>
              ))}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
