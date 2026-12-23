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
});
