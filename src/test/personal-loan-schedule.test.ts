import { describe, expect, it } from 'vitest';
import { getPersonalLoanReviewReasons } from '@/lib/personalLoanSchedule';

describe('personal loan year-end review', () => {
  it('flags a repaid loan with a remaining balance', () => {
    const reasons = getPersonalLoanReviewReasons({
      status: 'repaid',
      outstandingBalance: 3000,
      interestCap: 3000,
      scheduleBalance: 3000,
    });

    expect(reasons).toContain('The loan is marked repaid but still has an outstanding balance.');
  });

  it('flags a schedule that differs from the recorded outstanding balance', () => {
    const reasons = getPersonalLoanReviewReasons({
      status: 'approved',
      outstandingBalance: 2700,
      interestCap: 3000,
      scheduleBalance: 3000,
    });

    expect(reasons).toContain('The loan balance and repayment schedule do not match.');
  });

  it('flags an outstanding balance above the 1.5x principal cap', () => {
    const reasons = getPersonalLoanReviewReasons({
      status: 'approved',
      outstandingBalance: 3200,
      interestCap: 3000,
      scheduleBalance: 3200,
    });

    expect(reasons).toContain('The outstanding balance is above the 1.5× principal cap.');
  });

  it('accepts a balanced loan within the 1.5x principal cap', () => {
    const reasons = getPersonalLoanReviewReasons({
      status: 'approved',
      outstandingBalance: 2700,
      interestCap: 3000,
      scheduleBalance: 2700,
    });

    expect(reasons).toEqual([]);
  });
});
