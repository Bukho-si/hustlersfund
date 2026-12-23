export type MemberHomeState =
  | 'no_season'
  | 'not_joined'
  | 'preseason'
  | 'between_weeks'
  | 'due'
  | 'submitted'
  | 'verified';

interface MemberHomeStateInput {
  hasSeason: boolean;
  isEnrolled: boolean;
  hasCurrentCycle: boolean;
  seasonStartsInFuture: boolean;
  paymentStatus?: string | null;
}

export function getMemberHomeState({
  hasSeason,
  isEnrolled,
  hasCurrentCycle,
  seasonStartsInFuture,
  paymentStatus,
}: MemberHomeStateInput): MemberHomeState {
  if (!hasSeason) return 'no_season';
  if (!isEnrolled) return 'not_joined';
  if (!hasCurrentCycle) return seasonStartsInFuture ? 'preseason' : 'between_weeks';
  if (paymentStatus === 'verified') return 'verified';
  if (paymentStatus === 'submitted' || paymentStatus === 'pending_verification') return 'submitted';
  return 'due';
}

export function getSeasonWeek(startDate: string, totalWeeks: number, today: string): number {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const current = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(current) || current < start) return 0;
  const elapsedWeek = Math.floor((current - start) / (7 * 24 * 60 * 60 * 1000)) + 1;
  return Math.min(Math.max(elapsedWeek, 0), totalWeeks);
}
