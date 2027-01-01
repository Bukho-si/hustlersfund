import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminPageHeader } from '@/components/admin-shell/AdminPageHeader';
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
  const [archiveDialog, setArchiveDialog] = useState(false);
  const [label, setLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [weeks, setWeeks] = useState('40');
  const [opening, setOpening] = useState(false);
  const [archiving, setArchiving] = useState(false);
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

  const archiveAndOpen = async () => {
    setArchiving(true);
    try {
      const { error } = await yearEndRpc('archive_completed_season', {
        _label: '2027 Season',
        _start_date: '2027-02-01',
        _weeks: 40,
      });
      if (error) throw error;
      toast({
        title: '2026 archived; 2027 opened',
        description: 'Savings now start at R0. Existing loan debt is unchanged.',
      });
      setArchiveDialog(false);
      refresh();
    } catch (err: any) {
      toast({ title: 'Could not archive 2026', description: err.message, variant: 'destructive' });
    } finally {
      setArchiving(false);
    }
  };

  const { data: closeReview, isLoading: closeReviewLoading } = useQuery({
    queryKey: ['season-close-review', closeSeason?.id],
    queryFn: async () => {
      if (!closeSeason?.id) return null;
      const { data, error } = await yearEndRpc('close_season_review', { _season_id: closeSeason.id });
      if (error) throw error;
      return data as { blocked: boolean; blockers: { type: string; count: number; reason: string }[] };
    },
    enabled: !!closeSeason?.id,
  });

  const confirmClose = async () => {
    if (!closeSeason || closeReview?.blocked) return;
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
      <AdminPageHeader
        title="Seasons"
        subtitle="Define the contribution season and preserve the annual record"
        actions={
          <Button
            size="sm"
            onClick={() => setOpenDialog(true)}
            disabled={(seasons ?? []).some((s) => s.status === 'active')}
          >
            <CalendarPlus className="h-4 w-4 mr-1" />
            Open Season
          </Button>
        }
      />

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : (seasons ?? []).length === 0 ? (
        <Card className="border-accent/30">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="fintech-icon-box-sm bg-accent/10">
                <Archive className="h-4 w-4 text-accent" />
              </div>
              <div>
                <h2 className="font-semibold">Preserve 2026 before opening 2027</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Create a read-only 2026 record, then open 2027 with fresh savings and unchanged loan debt.
                </p>
              </div>
            </div>
            <div className="rounded-xl bg-muted/50 p-4 text-sm grid grid-cols-3 gap-3">
              <div><p className="text-xs text-muted-foreground">New season</p><p className="font-semibold">2027</p></div>
              <div><p className="text-xs text-muted-foreground">Starts</p><p className="font-semibold">1 Feb 2027</p></div>
              <div><p className="text-xs text-muted-foreground">Duration</p><p className="font-semibold">40 weeks</p></div>
            </div>
            <Button className="w-full" onClick={() => setArchiveDialog(true)}>
              <Archive className="h-4 w-4 mr-2" />
              Review 2026 Archive
            </Button>
          </CardContent>
        </Card>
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

      {/* One-time completed-year archive and new-season opening */}
      <AlertDialog open={archiveDialog} onOpenChange={setArchiveDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive 2026 and open 2027?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  This preserves every member’s recorded 2026 savings and debt in a closed annual record.
                  It does not claim that payouts were made.
                </p>
                <div className="rounded-lg bg-muted/50 p-3 text-sm text-foreground">
                  <p><strong>2027 Season:</strong> 1 February 2027 · 40 contribution weeks</p>
                  <p><strong>Opening savings:</strong> R0 for every wallet</p>
                  <p><strong>Existing loans:</strong> remain owed and visible</p>
                  <p><strong>Joining:</strong> each member opts in and confirms their slots</p>
                </div>
                <p className="text-destructive">
                  Current savings and advance-week coverage will move into the 2026 archive. This cannot be undone.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={archiving}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={archiveAndOpen} disabled={archiving}>
              {archiving ? 'Archiving…' : 'Archive 2026 & Open 2027'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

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
                <Input type="number" min="38" max="42" value={weeks} onChange={(e) => setWeeks(e.target.value)} placeholder="40" />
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
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  Closing "{closeSeason?.label}" locks its contribution weeks and writes an annual record.
                  It does not claim that payouts were made.
                </p>
                {closeReviewLoading ? (
                  <p className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /> Checking closure requirements…</p>
                ) : closeReview?.blocked ? (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3">
                    <p className="font-medium text-destructive">Closure is blocked</p>
                    <ul className="list-disc pl-5 mt-2 space-y-1 text-foreground">
                      {closeReview.blockers.map((b) => <li key={b.type}>{b.reason} ({b.count})</li>)}
                    </ul>
                  </div>
                ) : (
                  <p className="text-success">Review clear. This season can be closed.</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={closing}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmClose} disabled={closing || closeReviewLoading || closeReview?.blocked}>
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
                    <p className="font-semibold">
                      {typeof v === 'number' && !['Active members', 'Total cycles'].includes(k as string)
                        ? formatCurrency(v)
                        : String(v)}
                    </p>
                  </div>
                ))}
              </div>
              {viewRecord.snapshot.note && (
                <p className="rounded-lg bg-muted/50 p-3 text-xs text-muted-foreground">
                  {viewRecord.snapshot.note}
                </p>
              )}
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
