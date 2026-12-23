import { describe, expect, it } from 'vitest';
import { getMemberHomeState, getSeasonWeek } from '@/lib/memberHome';
import { formatSastTime, getSastDateKey } from '@/lib/constants';

describe('member home presentation rules', () => {
  it('does not present a future season as a payable week', () => {
    expect(getMemberHomeState({
      hasSeason: true,
      isEnrolled: false,
      hasCurrentCycle: false,
      seasonStartsInFuture: true,
    })).toBe('not_joined');

    expect(getMemberHomeState({
      hasSeason: true,
      isEnrolled: true,
      hasCurrentCycle: false,
      seasonStartsInFuture: true,
    })).toBe('preseason');
  });

  it('only marks submitted payments as awaiting verification and verified payments as paid', () => {
    const base = {
      hasSeason: true,
      isEnrolled: true,
      hasCurrentCycle: true,
      seasonStartsInFuture: false,
    };
    expect(getMemberHomeState({ ...base, paymentStatus: 'submitted' })).toBe('submitted');
    expect(getMemberHomeState({ ...base, paymentStatus: 'verified' })).toBe('verified');
    expect(getMemberHomeState({ ...base, paymentStatus: 'rejected' })).toBe('due');
  });

  it('keeps season progress inside the agreed contribution weeks', () => {
    expect(getSeasonWeek('2027-02-01', 40, '2026-12-23')).toBe(0);
    expect(getSeasonWeek('2027-02-01', 40, '2027-02-01')).toBe(1);
    expect(getSeasonWeek('2027-02-01', 40, '2027-02-08')).toBe(2);
    expect(getSeasonWeek('2027-02-01', 40, '2028-01-01')).toBe(40);
  });

  it('formats the Wednesday deadline in South African time', () => {
    expect(formatSastTime('2027-02-03T21:59:00Z')).toBe('23:59');
    expect(getSastDateKey(new Date('2027-02-03T22:30:00Z'))).toBe('2027-02-04');
  });
});
