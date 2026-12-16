export interface PersonalLoanReviewInput {
  status: string;
  outstandingBalance: number;
  interestCap: number;
  scheduleBalance?: number | null;
}

export function getPersonalLoanReviewReasons({
  status,
  outstandingBalance,
  interestCap,
  scheduleBalance,
}: PersonalLoanReviewInput): string[] {
  const reasons: string[] = [];

  if (status === 'repaid' && outstandingBalance > 0.009) {
    reasons.push('The loan is marked repaid but still has an outstanding balance.');
  }

  if (
    scheduleBalance !== null
    && scheduleBalance !== undefined
    && Math.abs(scheduleBalance - outstandingBalance) > 0.01
  ) {
    reasons.push('The loan balance and repayment schedule do not match.');
  }

  if (outstandingBalance > interestCap + 0.01) {
    reasons.push('The outstanding balance is above the 1.5× principal cap.');
  }

  return reasons;
}
