import { beforeEach, describe, expect, it, vi } from 'vitest';
import { yearEndRpc } from '@/lib/yearEndRpc';

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));

beforeEach(() => mocks.rpc.mockReset());

describe('pending year-end RPC contracts', () => {
  it('passes the SQL member parameter to the existing client', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    await yearEndRpc('member_catch_up', { _member_user_id: 'trial-member' });
    expect(mocks.rpc).toHaveBeenCalledWith('member_catch_up', { _member_user_id: 'trial-member' });
  });

  it('preserves missing-function errors rather than reporting successful transfers', async () => {
    const response = { data: null, error: { code: 'PGRST202', message: 'Function not deployed' } };
    mocks.rpc.mockResolvedValue(response);
    expect(await yearEndRpc('approve_slot_transfer', { _transfer_id: 'trial-transfer' })).toBe(response);
  });

  it('preserves server permission failures for financial mutations', async () => {
    const response = { data: null, error: { code: '42501', message: 'Not authorised' } };
    mocks.rpc.mockResolvedValue(response);
    expect(await yearEndRpc('create_exit_settlement', { _member_user_id: 'trial-member' })).toBe(response);
  });
});