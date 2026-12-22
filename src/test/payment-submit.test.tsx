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
  cycle: { id: 'current-cycle', week_start_date: '2026-02-09' } as unknown,
  enrolment: null as unknown,
  insert: vi.fn().mockResolvedValue({ error: null }),
}));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock('@/components/layout/AppLayout', () => ({ AppLayout: ({ children }: any) => children }));
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('@/hooks/useContributionSettings', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/hooks/useContributionSettings')>(),
  useContributionSettings: () => ({ settings: mocks.settings }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: (table: string) => {
      const query: any = {
        select: () => query, eq: () => query, in: () => query,
        gte: () => query, lte: () => query,
        order: () => query, limit: () => query, insert: mocks.insert,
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
function paymentForm() {
  return (
    <MemoryRouter initialEntries={['/payments/submit']}>
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PaymentSubmit />
      </QueryClientProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  mocks.settings = { ...DEFAULT_CONTRIBUTION_SETTINGS };
  mocks.profile = new Promise(resolve => { resolveProfile = resolve; });
  mocks.season = null;
  mocks.cycle = { id: 'current-cycle', week_start_date: '2026-02-09' };
  mocks.enrolment = null;
  mocks.insert.mockClear();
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

describe('weekly payment defaults', () => {
  it('updates an untouched payment to R450 when the three-slot profile arrives', async () => {
    render(paymentForm());
    expect(screen.getByLabelText('Weekly subscription')).toHaveValue(150);
    await loadProfile();
    expect(screen.getByLabelText('Weekly subscription')).toHaveValue(450);
    expect(screen.getByRole('button', { name: 'Submit Payment (R450,00)' })).toBeEnabled();
  });

  it('updates the untouched amount when configured rates arrive after the profile', async () => {
    const view = render(paymentForm());
    await loadProfile();
    mocks.settings = { ...mocks.settings, weekly_subscription_amount: 200 };
    view.rerender(paymentForm());
    expect(screen.getByLabelText('Weekly subscription')).toHaveValue(600);
  });

  it('preserves a member-entered amount when profile and settings arrive', async () => {
    const view = render(paymentForm());
    fireEvent.change(screen.getByLabelText('Weekly subscription'), { target: { value: '750' } });
    await loadProfile();
    mocks.settings = { ...mocks.settings, weekly_subscription_amount: 200 };
    view.rerender(paymentForm());
    expect(screen.getByLabelText('Weekly subscription')).toHaveValue(750);
    fireEvent.click(screen.getByRole('button', { name: 'This week R600,00' }));
    expect(screen.getByLabelText('Weekly subscription')).toHaveValue(600);
  });

  it('blocks subscriptions before the active season starts without blocking future loan repayments', async () => {
    mocks.season = { id: 'season-2027', label: '2027 Season', start_date: '2027-02-01' };
    mocks.cycle = null;
    mocks.enrolment = { slots: 3 };
    render(paymentForm());
    await loadProfile();
    expect(await screen.findByText('2027 Season starts on 2027-02-01. Loan repayments remain available.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'No Open Contribution Week' })).toBeDisabled();
    expect(screen.queryByLabelText('Weekly subscription')).not.toBeInTheDocument();
  });

  it('submits the loaded three-slot default as the payment base and total', async () => {
    const view = render(paymentForm());
    await loadProfile();
    const fileInput = view.container.querySelector('input[type="file"]')!;
    fireEvent.change(fileInput, { target: { files: [new File(['proof'], 'proof.pdf', { type: 'application/pdf' })] } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Payment (R450,00)' }));
    await waitFor(() => expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
      member_user_id: 'trial-member', base_amount: 450, total_amount: 450,
    })));
  });
});