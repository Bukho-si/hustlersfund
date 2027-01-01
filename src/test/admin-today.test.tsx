import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdminToday from '@/pages/admin/AdminToday';

const mocks = vi.hoisted(() => ({
  user: { user_metadata: { full_name: 'Test Admin' } },
  canAccessModule: ((m: string) => true) as (m: string) => boolean,
  activeSeason: { id: 's1', label: '2027 Season', start_date: '2027-02-01', end_date: '2027-11-08', weeks: 40, status: 'active' },
  currentCycle: null as unknown,
  queues: {
    paymentsToVerify: 0, petrolApplications: 0, personalApplications: 0,
    pendingLoanApplications: 0, pendingMembers: 0, isLoading: false,
  },
}));

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    user: mocks.user,
    userRoles: [],
    isAdmin: true,
    canAccessModule: (m: string) => mocks.canAccessModule(m),
  }),
}));
vi.mock('@/hooks/useMemberSeason', () => ({
  useMemberSeason: () => ({ activeSeason: mocks.activeSeason, enrolment: null, isLoading: false, error: null }),
}));
vi.mock('@/hooks/useContributionCycles', () => ({
  useCurrentCycle: () => ({ data: mocks.currentCycle }),
}));
vi.mock('@/hooks/useAdminQueues', () => ({
  useAdminQueues: () => mocks.queues,
}));

function renderToday() {
  return render(
    <MemoryRouter>
      <AdminToday />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mocks.canAccessModule = () => true;
  mocks.currentCycle = null;
  mocks.queues = {
    paymentsToVerify: 0, petrolApplications: 0, personalApplications: 0,
    pendingLoanApplications: 0, pendingMembers: 0, isLoading: false,
  };
});

describe('AdminToday', () => {
  it('shows the all-caught-up state when nothing needs attention', () => {
    renderToday();
    expect(screen.getByText('Nothing needs you right now')).toBeInTheDocument();
  });

  it('shows the needs-attention rows when there are counts', () => {
    mocks.queues = { ...mocks.queues, paymentsToVerify: 4, petrolApplications: 2, pendingMembers: 1 };
    renderToday();
    expect(screen.getByText('Needs attention')).toBeInTheDocument();
    expect(screen.getByText('Payments awaiting verification')).toBeInTheDocument();
    expect(screen.getByText('Loan applications awaiting a decision')).toBeInTheDocument();
    expect(screen.getByText('Members awaiting approval')).toBeInTheDocument();
  });

  it('hides the payments row for an officer without verify access', () => {
    mocks.queues = { ...mocks.queues, paymentsToVerify: 4 };
    mocks.canAccessModule = (m: string) => m !== 'verify';
    renderToday();
    expect(screen.queryByText('Payments awaiting verification')).not.toBeInTheDocument();
    expect(screen.getByText('Nothing needs you right now')).toBeInTheDocument();
  });
});
