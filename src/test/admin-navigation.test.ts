import { describe, it, expect } from 'vitest';
import { getAdminNav, getAdminPrimaryGroups, getLoanHref, matchAdminRoute } from '@/lib/adminNavigation';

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
    expect(loans?.href).toBe('/admin/petrol-loans');
  });

  it('shows the union for a combined role (personal + accident)', () => {
    const groups = getAdminNav(['personal_loan_admin', 'accident_admin']);
    expect(groups.some((g) => g.id === 'loans')).toBe(true);
    expect(groups.some((g) => g.id === 'claims')).toBe(true);
    const loans = groups.find((g) => g.id === 'loans')!;
    expect(loans.items.map((i) => i.label)).toEqual(['Personal loans']);
    expect(loans.href).toBe('/admin/personal-loans');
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

  it('scopes Claims to the officer\'s own claim type', () => {
    expect(getAdminNav(['funeral_admin']).find((g) => g.id === 'claims')?.items.map((i) => i.label)).toEqual(['Funerals']);
    expect(getAdminNav(['accident_admin']).find((g) => g.id === 'claims')?.items.map((i) => i.label)).toEqual(['Accidents']);
    // loss-of-member / loss-of-beneficiary are main-officer only
    expect(getAdminNav(['personal_loan_admin']).find((g) => g.id === 'claims')).toBeUndefined();
    expect(getAdminNav(['super_admin']).find((g) => g.id === 'claims')?.items.map((i) => i.label)).toEqual(['Emergency', 'Accidents', 'Funerals', 'Loss of member', 'Loss of beneficiary']);
  });
});

describe('getLoanHref', () => {
  it('sends a personal-only officer to the personal loans page', () => {
    expect(getLoanHref(['personal_loan_admin'])).toBe('/admin/personal-loans');
  });

  it('sends a petrol-only officer to the petrol loans page', () => {
    expect(getLoanHref(['petrol_loan_admin'])).toBe('/admin/petrol-loans');
  });

  it('sends a main admin to the unified loans page', () => {
    expect(getLoanHref(['super_admin'])).toBe('/admin/loans');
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
    expect(matchAdminRoute('/admin/members/abc-123')).toBe('members');
  });

  it('resolves the previously-unmapped routes', () => {
    expect(matchAdminRoute('/admin/loan-management')).toBe('personal_loans');
    expect(matchAdminRoute('/admin/migration-validation')).toBe('settings');
    expect(matchAdminRoute('/admin/loss-of-member-events')).toBe('loss_of_member');
    expect(matchAdminRoute('/admin/loss-of-beneficiary-reports')).toBe('loss_of_beneficiary');
  });

  it('returns undefined for unknown routes', () => {
    expect(matchAdminRoute('/admin/does-not-exist')).toBeUndefined();
  });
});

describe('getAdminPrimaryGroups', () => {
  it('starts with Today and caps at four for super_admin', () => {
    const groups = getAdminPrimaryGroups(['super_admin']);
    expect(groups.length).toBeLessThanOrEqual(4);
    expect(groups[0].href).toBe('/admin/today');
  });

  it('gives a specialist their own section after Today', () => {
    const groups = getAdminPrimaryGroups(['petrol_loan_admin']);
    expect(groups[0].href).toBe('/admin/today');
    expect(groups.some((g) => g.href === '/admin/petrol-loans')).toBe(true);
  });
});
