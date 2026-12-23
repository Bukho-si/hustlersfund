import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Payments from '@/pages/Payments';

const mocks = vi.hoisted(() => ({
  user: { id: 'trial-member' },
  payments: [] as any[],
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/components/layout/AppLayout', () => ({ AppLayout: ({ children }: any) => children }));
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/components/ui/status-badge', () => ({ StatusBadge: ({ status }: any) => <span>{status}</span> }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => {
      const query: any = {
        then: (resolve: any) => {
          resolve({ data: table === 'payments' ? mocks.payments : [], error: null });
        },
        select: () => query, eq: () => query, in: () => query,
        order: () => query, limit: () => query, update: () => query,
      };
      return query;
    },
    storage: { from: () => ({}) },
  },
}));

function payment(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p', method: 'eft', base_amount: 0, loan_repayment_amount: 0,
    joining_fee_amount: 0, late_fine_amount: 0, cash_fee_amount: 0,
    emergency_total_amount: 0, total_amount: 0, submitted_at: '2027-02-09T00:00:00Z',
    status: 'verified', notes: null,
    ...overrides,
  };
}

function renderHistory() {
  return render(
    <MemoryRouter initialEntries={['/payments']}>
      <Payments />
    </MemoryRouter>
  );
}

beforeEach(() => {
  mocks.payments = [
    payment({ id: 'p1', base_amount: 300, total_amount: 300 }),
    payment({ id: 'p2', joining_fee_amount: 200, total_amount: 200 }),
    payment({ id: 'p3', loan_repayment_amount: 1500, total_amount: 1500 }),
    payment({ id: 'p4', emergency_total_amount: 100, total_amount: 100 }),
  ];
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('payment history breakdown', () => {
  it('shows the weekly line only when a weekly amount exists', async () => {
    renderHistory();
    expect(await screen.findAllByText('Weekly subscription')).toHaveLength(1);
  });

  it('shows loan, joining-fee and emergency-only payments without a zero weekly line', async () => {
    renderHistory();
    expect(await screen.findByText('Loan repayment')).toBeInTheDocument();
    expect(screen.getByText('Joining fee')).toBeInTheDocument();
    expect(screen.getByText('Emergency dues')).toBeInTheDocument();
  });
});
