import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi } from 'vitest';
import AdminPayments from '@/pages/admin/AdminPayments';

vi.mock('@/components/layout/AppLayout', () => ({ AppLayout: ({ children }: any) => <>{children}</> }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin-1' } }) }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: () => {
      const q: any = {
        then: (resolve: any) => resolve({ data: [], error: null }),
        select: () => q, in: () => q, eq: () => q, order: () => q, limit: () => q,
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
      };
      return q;
    },
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: null }, error: null }) }) },
  },
}));

describe('AdminPayments', () => {
  it('renders the payments workspace header and empty state', async () => {
    render(
      <MemoryRouter>
        <AdminPayments />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Payments')).toBeInTheDocument();
    expect(await screen.findByText('All caught up')).toBeInTheDocument();
  });
});
