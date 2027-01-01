import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi } from 'vitest';
import AdminMemberDetail from '@/pages/admin/AdminMemberDetail';

vi.mock('@/components/layout/AppLayout', () => ({ AppLayout: ({ children }: any) => <>{children}</> }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'admin-1' }, canAccessModule: () => true }),
}));
vi.mock('@/hooks/useMemberSeason', () => ({
  useMemberSeason: () => ({ activeSeason: { id: 's1', label: '2027 Season' }, enrolment: null, isLoading: false, error: null }),
}));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    rpc: vi.fn(),
    from: () => {
      const q: any = {
        then: (resolve: any) => resolve({ data: [], error: null }),
        select: () => q, in: () => q, eq: () => q, order: () => q, limit: () => q,
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
      };
      return q;
    },
  },
}));

describe('AdminMemberDetail', () => {
  it('shows the not-found state when the member does not exist', async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/admin/members/test-user']}>
          <Routes>
            <Route path="/admin/members/:memberId" element={<AdminMemberDetail />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText('Member not found')).toBeInTheDocument();
  });
});
