import { describe, it, expect } from 'vitest';
import { getAdminNav, getAdminPrimaryItems, matchAdminRoute } from '@/lib/adminNavigation';

describe('getAdminNav', () => {
  it('shows all eight groups for super_admin', () => {
    const ids = getAdminNav(['super_admin']).map((g) => g.id);
    expect(ids).toEqual(['today', 'payments', 'members', 'loans', 'claims', 'season', 'books', 'settings']);
  });

  it('shows only petrol loans for petrol_loan_admin', () => {
    const groups = getAdminNav(['petrol_loan_admin']);
    expect(groups.some((g) => g.id === 'payments')).toBe(false);
    expect(groups.some((g) => g.id === 'members')).toBe(false);
    const loans = groups.find((g) => g.id === 'loans');
    expect(loans?.items.map((i) => i.label)).toEqual(['Petrol loans']);
  });

  it('shows the union for a combined role (personal + accident)', () => {
    const groups = getAdminNav(['personal_loan_admin', 'accident_admin']);
    expect(groups.some((g) => g.id === 'loans')).toBe(true);
    expect(groups.some((g) => g.id === 'claims')).toBe(true);
    const loans = groups.find((g) => g.id === 'loans')!;
    expect(loans.items.map((i) => i.label)).toEqual(['Personal loans']);
    const claims = groups.find((g) => g.id === 'claims')!;
    expect(claims.items.map((i) => i.label)).toEqual(['Accidents']);
  });

  it('never returns an empty group', () => {
    for (const roles of [['petrol_loan_admin'], ['accident_admin'], ['super_admin']]) {
      const groups = getAdminNav(roles as any);
      expect(groups.every((g) => g.items.length > 0)).toBe(true);
    }
  });

  it('returns no groups for a plain member', () => {
    expect(getAdminNav(['member'])).toEqual([]);
  });
});

describe('matchAdminRoute', () => {
  it('matches exact routes', () => {
    expect(matchAdminRoute('/admin/members')).toBe('members');
    expect(matchAdminRoute('/admin/verify')).toBe('verify');
    expect(matchAdminRoute('/admin/petrol-loans')).toBe('petrol_loans');
  });

  it('matches parameterised routes', () => {
    expect(matchAdminRoute('/admin/emergency-event/abc-123')).toBe('emergency_events');
  });

  it('resolves the previously-unmapped routes', () => {
    expect(matchAdminRoute('/admin/loan-management')).toBe('personal_loans');
    expect(matchAdminRoute('/admin/migration-validation')).toBe('settings');
    expect(matchAdminRoute('/admin/loss-of-member-events')).toBe('loss_of_member');
    expect(matchAdminRoute('/admin/loss-of-member-payments')).toBe('loss_of_member');
    expect(matchAdminRoute('/admin/loss-of-member-reports')).toBe('loss_of_member');
    expect(matchAdminRoute('/admin/loss-of-beneficiary-events')).toBe('loss_of_beneficiary');
    expect(matchAdminRoute('/admin/loss-of-beneficiary-reports')).toBe('loss_of_beneficiary');
  });

  it('returns undefined for unknown routes', () => {
    expect(matchAdminRoute('/admin/does-not-exist')).toBeUndefined();
  });
});

describe('getAdminPrimaryItems', () => {
  it('starts with Today and caps at four for super_admin', () => {
    const items = getAdminPrimaryItems(['super_admin']);
    expect(items.length).toBeLessThanOrEqual(4);
    expect(items[0].href).toBe('/admin/today');
  });

  it('gives a specialist their own section after Today', () => {
    const items = getAdminPrimaryItems(['petrol_loan_admin']);
    expect(items[0].href).toBe('/admin/today');
    expect(items.some((i) => i.href === '/admin/petrol-loans')).toBe(true);
  });
});
