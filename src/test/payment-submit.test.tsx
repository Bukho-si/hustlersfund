import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PaymentSubmit from '@/pages/PaymentSubmit';
import { DEFAULT_CONTRIBUTION_SETTINGS } from '@/hooks/useContributionSettings';

const mocks = vi.hoisted(() => ({
  user: { id: 'trial-member' },
  settings: {} as Record<string, unknown>,
  profile: null as unknown as Promise<unknown>,
  season: null as unknown,
  cycle: null as unknown,
  enrolment: null as unknown,
  payments: [] as Record<string, unknown>[],
  emergencies: [] as Record<string, unknown>[],
  loans: [] as Record<string, unknown>[],
  rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/components/layout/AppLayout', () => ({ AppLayout: ({ children }: any) => children }));
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/hooks/useContributionSettings', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/hooks/useContributionSettings')>(),
  useContributionSettings: () => ({ settings: mocks.settings }),
}));
vi.mock('@/lib/imageCompression', () => ({ compressImageFile: vi.fn((file: File) => Promise.resolve(file)) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: mocks.rpc,
    from: (table: string) => {
      const query: any = {
        select: () => query, eq: () => query, in: () => query,
        gt: () => query, gte: () => query, lte: () => query,
        order: () => query, limit: () => query,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({
          data: table === 'payments' ? mocks.payments
            : table === 'emergency_dues' ? mocks.emergencies
              : table === 'loans' ? mocks.loans : [],
          error: null,
        }).then(resolve),
        maybeSingle: () => {
          if (table === 'member_profiles') return mocks.profile;
          if (table === 'seasons') return Promise.resolve({ data: mocks.season, error: null });
          if (table === 'season_enrolments') return Promise.resolve({ data: mocks.enrolment, error: null });
          if (table === 'contribution_cycles') return Promise.resolve({ data: mocks.cycle, error: null });
          return Promise.resolve({ data: null, error: null });
        },
      };
      return query;
    },
    storage: { from: () => ({
      upload: vi.fn().mockResolvedValue({ error: null }),
      getPublicUrl: () => ({ data: { publicUrl: 'https://example.test/proof.pdf' } }),
    }) },
  },
}));

let resolveProfile: (value: unknown) => void;
let queryClient: QueryClient;

function paymentForm() {
  return (
    <MemoryRouter initialEntries={['/payments/submit']}>
      <QueryClientProvider client={queryClient}>
        <PaymentSubmit />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

function activeEnrolment(slots = 3) {
  return { id: 'enrol-1', season_id: 'season-2027', member_user_id: 'trial-member', slots, joined_at: '2027-02-01T00:00:00Z' };
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mocks.settings = { ...DEFAULT_CONTRIBUTION_SETTINGS };
  mocks.profile = new Promise(resolve => { resolveProfile = resolve; });
  mocks.season = { id: 'season-2027', label: '2027 Season', start_date: '2027-02-01', end_date: '2027-11-14', weeks: 40, status: 'active' };
  mocks.cycle = { id: 'current-cycle', week_start_date: '2027-02-09', week_end_date: '2027-02-15', deadline: '2027-02-11T21:59:59Z', is_closed: false, season_id: 'season-2027' };
  mocks.enrolment = activeEnrolment(3);
  mocks.payments = [];
  mocks.emergencies = [];
  mocks.loans = [];
  mocks.rpc.mockClear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function loadProfile(slots = 3) {
  await act(async () => resolveProfile({
    data: { membership_slots: slots, joining_fee_paid_total: 600 }, error: null,
  }));
}

describe('unified pay', () => {
  it('suggests the three-slot weekly amount', async () => {
    render(paymentForm());
    await loadProfile();
    expect(await screen.findByLabelText('Payment amount')).toHaveValue(450);
    expect(screen.getByRole('button', { name: 'Submit payment' })).toBeEnabled();
  });

  it('suggests R300 for two slots at R150', async () => {
    mocks.enrolment = activeEnrolment(2);
    render(paymentForm());
    await loadProfile(2);
    expect(await screen.findByLabelText('Payment amount')).toHaveValue(300);
  });

  it('updates the untouched amount when the configured rate changes', async () => {
    const view = render(paymentForm());
    await loadProfile();
    expect(await screen.findByLabelText('Payment amount')).toHaveValue(450);
    mocks.settings = { ...mocks.settings, weekly_subscription_amount: 200 };
    view.rerender(paymentForm());
    expect(await screen.findByLabelText('Payment amount')).toHaveValue(600);
  });

  it('preserves a member-entered amount when settings change', async () => {
    const view = render(paymentForm());
    await loadProfile();
    const amountInput = await screen.findByLabelText('Payment amount');
    fireEvent.change(amountInput, { target: { value: '750' } });
    mocks.settings = { ...mocks.settings, weekly_subscription_amount: 200 };
    view.rerender(paymentForm());
    expect(await screen.findByLabelText('Payment amount')).toHaveValue(750);
  });

  it('blocks the weekly category before the season starts', async () => {
    mocks.season = { id: 'season-2027', label: '2027 Season', start_date: '2099-02-01', end_date: '2099-11-14', weeks: 40, status: 'active' };
    mocks.cycle = null;
    render(paymentForm());
    await loadProfile();
    expect(await screen.findByText('No payments are currently available')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Back home' })).toBeInTheDocument();
  });

  it('submits the loaded weekly default through submit_member_payment', async () => {
    const view = render(paymentForm());
    await loadProfile();
    await screen.findByLabelText('Payment amount');
    const fileInput = view.container.querySelector('input[type="file"]')!;
    fireEvent.change(fileInput, { target: { files: [new File(['proof'], 'proof.pdf', { type: 'application/pdf' })] } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit payment' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('submit_member_payment', expect.objectContaining({
      _category: 'weekly',
      _amount: 450,
    })));
  });

  it('offers the remaining joining fee after a verified part payment or added slots', async () => {
    mocks.settings = { ...mocks.settings, joining_fee_amount: 100 };
    mocks.payments = [{ joining_fee_amount: 100, status: 'verified' }];
    render(paymentForm());
    await act(async () => resolveProfile({ data: { membership_slots: 3, joining_fee_paid_total: 100 }, error: null }));
    fireEvent.click(await screen.findByRole('button', { name: 'Joining fee' }));
    expect(screen.getByLabelText('Payment amount')).toHaveValue(200);
  });

  it('offers an emergency remainder after a verified part payment', async () => {
    mocks.payments = [{ emergency_due_id: 'due-1', status: 'verified' }];
    mocks.emergencies = [{ id: 'due-1', amount_due: 200, amount_paid: 100, event: { title: 'Funeral', status: 'active' } }];
    render(paymentForm());
    await loadProfile();
    fireEvent.click(await screen.findByRole('button', { name: 'Emergency' }));
    expect(screen.getByLabelText('Payment amount')).toHaveValue(100);
  });

  it.each(['submitted', 'pending_verification'])('blocks joining-fee and matching emergency payments while %s', async (status) => {
    mocks.payments = [{ joining_fee_amount: 100, status }, { emergency_due_id: 'due-1', status }];
    mocks.emergencies = [{ id: 'due-1', amount_due: 200, amount_paid: 100, event: { title: 'Funeral', status: 'active' } }];
    render(paymentForm());
    await act(async () => resolveProfile({ data: { membership_slots: 3, joining_fee_paid_total: 100 }, error: null }));
    await screen.findByRole('button', { name: 'Weekly subscription' });
    expect(screen.queryByRole('button', { name: 'Joining fee' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emergency' })).not.toBeInTheDocument();
  });

  it('keeps fully paid joining fees and emergencies unavailable', async () => {
    mocks.emergencies = [{ id: 'due-1', amount_due: 200, amount_paid: 200, event: { title: 'Funeral', status: 'active' } }];
    render(paymentForm());
    await loadProfile();
    await screen.findByRole('button', { name: 'Weekly subscription' });
    expect(screen.queryByRole('button', { name: 'Joining fee' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Emergency' })).not.toBeInTheDocument();
  });

  it('still blocks a verified weekly payment in the current cycle', async () => {
    mocks.payments = [{ cycle_id: 'current-cycle', base_amount: 450, status: 'verified' }];
    render(paymentForm());
    await loadProfile();
    expect(await screen.findByText('No payments are currently available')).toBeVisible();
  });

  it('submits loan repayments without passing a contribution cycle or requiring enrolment', async () => {
    mocks.enrolment = null;
    mocks.loans = [{ id: 'loan-1', type: 'personal', outstanding_balance: 1000, interest_amount: 100 }];
    const view = render(paymentForm());
    await loadProfile();
    await screen.findByRole('button', { name: 'Loan' });
    fireEvent.change(view.container.querySelector('input[type="file"]')!, { target: { files: [new File(['proof'], 'proof.pdf', { type: 'application/pdf' })] } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit payment' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('submit_member_payment', expect.objectContaining({ _category: 'loan', _loan_id: 'loan-1', _amount: 1000 })));
    const args = mocks.rpc.mock.calls.find(([name]) => name === 'submit_member_payment')![1];
    expect(args).not.toHaveProperty('cycle_id');
    expect(args).not.toHaveProperty('_cycle_id');
  });
});
