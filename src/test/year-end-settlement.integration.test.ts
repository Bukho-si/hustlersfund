/**
 * P0 financial verification — integration tests.
 *
 * These run against an ISOLATED Supabase database (never production). They are
 * skipped automatically when the service-role key is absent, so `npm run test`
 * stays green in CI.
 *
 * Required environment:
 *   SUPABASE_URL                e.g. https://<ref>.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY   service_role key (setup/cleanup + direct inserts)
 *   SUPABASE_ANON_KEY           publishable/anon key (sign-in for auth tests)
 *
 * Run only against a staging/test project. YEAR_END_TEST_DB_ISOLATED=true is
 * required, and the suite refuses to run when SUPABASE_URL is the app's own
 * database (VITE_SUPABASE_URL):
 *   YEAR_END_TEST_DB_ISOLATED=true SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SUPABASE_ANON_KEY=... npm run test
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Safety guard: these tests create and delete financial records, so they only
// run when explicitly pointed at an isolated database. They never run against
// the database the app itself uses (VITE_SUPABASE_URL), even if a service key
// happens to be present in the environment.
const appUrl = process.env.VITE_SUPABASE_URL ?? import.meta.env?.VITE_SUPABASE_URL;
const stripSlash = (v: string) => v.replace(/\/+$/, '').toLowerCase();
const pointsAtAppDatabase = Boolean(url && appUrl && stripSlash(url) === stripSlash(appUrl));
const isolatedOptIn = process.env.YEAR_END_TEST_DB_ISOLATED === 'true';

const hasService = Boolean(url && serviceKey) && isolatedOptIn && !pointsAtAppDatabase;
const hasAuth = hasService && Boolean(anonKey);

const service: SupabaseClient | null = hasService
  ? createClient(url!, serviceKey!, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

const TEST_PASSWORD = 'p0-test-password-1234';

interface TestActor {
  userId: string;
  email: string;
  role: string | null;
  authed: SupabaseClient | null;
}

const createdActors: TestActor[] = [];

async function makeActor(role: string | null, contributionBalance = 0): Promise<TestActor> {
  if (!service) throw new Error('service client unavailable');
  const email = `p0-${role ?? 'member'}-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const { data, error } = await service.auth.admin.createUser({
    email,
    password: TEST_PASSWORD,
    email_confirm: true,
  });
  if (error) throw error;
  const userId = data.user.id;

  await service.from('member_profiles').insert({
    user_id: userId,
    full_name: `P0 ${role ?? 'member'}`,
    status: 'active',
    membership_slots: 1,
    joining_fee_paid: true,
  });
  await service.from('member_wallets').insert({ member_user_id: userId, contribution_balance: contributionBalance });
  if (role) {
    await service.from('user_roles').insert({ user_id: userId, role });
  }

  let authed: SupabaseClient | null = null;
  if (hasAuth) {
    const anon = createClient(url!, anonKey!, { auth: { persistSession: false } });
    const { data: sess, error: signErr } = await anon.auth.signInWithPassword({
      email,
      password: TEST_PASSWORD,
    });
    if (signErr) throw signErr;
    authed = createClient(url!, anonKey!, {
      global: { headers: { Authorization: `Bearer ${sess.session.access_token}` } },
      auth: { persistSession: false },
    });
  }

  const actor = { userId, email, role, authed };
  createdActors.push(actor);
  return actor;
}

async function makeLoan(
  userId: string,
  type: 'petrol' | 'personal',
  overrides: Record<string, unknown> = {},
): Promise<string> {
  if (!service) throw new Error('service client unavailable');
  const { data, error } = await service
    .from('loans')
    .insert({
      member_user_id: userId,
      type,
      amount: 2000,
      interest_amount: 300,
      total_repayable: 2300,
      outstanding_balance: 2300,
      status: 'approved',
      due_date: new Date().toISOString().slice(0, 10),
      ...overrides,
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

async function cleanupActors() {
  if (!service) return;
  for (const actor of createdActors) {
    const uid = actor.userId;
    const loanIds = await loanIdsFor(uid);
    // child rows first, then wallets/profiles/roles, then the auth user.
    await safe(service.from('loan_repayments').delete().in('loan_id', loanIds));
    await safe(service.from('loan_penalties').delete().eq('member_user_id', uid));
    await safe(service.from('personal_loan_schedule').delete().eq('member_user_id', uid));
    await safe(service.from('wallet_transactions').delete().eq('member_user_id', uid));
    await safe(service.from('loans').delete().eq('member_user_id', uid));
    await safe(service.from('bank_reconciliations').delete().eq('created_by', uid));
    await safe(service.from('member_wallets').delete().eq('member_user_id', uid));
    await safe(service.from('member_profiles').delete().eq('user_id', uid));
    await safe(service.from('user_roles').delete().eq('user_id', uid));
    await safe(service.auth.admin.deleteUser(uid));
  }
}

async function safe(p: PromiseLike<unknown>): Promise<void> {
  try {
    await p;
  } catch {
    // best-effort cleanup; ignore individual delete failures
  }
}

async function loanIdsFor(userId: string): Promise<string[]> {
  if (!service) return [];
  const { data } = await service.from('loans').select('id').eq('member_user_id', userId);
  return (data ?? []).map((l) => l.id);
}

describe.skipIf(!hasService)('year-end settlement — P0 financial verification', () => {
  let admin: TestActor;
  let member: TestActor;

  beforeAll(async () => {
    admin = await makeActor('super_admin', 0);
    member = await makeActor(null, 1000);
  });

  afterAll(async () => {
    await cleanupActors();
  });

  describe('repayment allocation (split_loan_repayment_amount)', () => {
    it('part payment allocates to principal first', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      const { data, error } = await service!.from('loan_repayments').insert({
        loan_id: loanId,
        amount: 500,
        recorded_by: admin.userId,
        repayment_type: 'part_payment',
        source: 'admin_record',
      }).select().single();
      expect(error).toBeNull();
      expect(Number(data.principal_amount)).toBe(500);
      expect(Number(data.interest_amount)).toBe(0);

      const { data: loan } = await service!.from('loans').select('outstanding_balance').eq('id', loanId).single();
      expect(Number(loan.outstanding_balance)).toBeCloseTo(1800, 1);
    });

    it('interest-only payment allocates interest, then penalties, then principal', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      await service!.from('loan_penalties').insert({
        loan_id: loanId, member_user_id: member.userId, amount: 100, reason: 'P0 test penalty', created_by: admin.userId,
      });
      await service!.from('loans').update({ outstanding_balance: 2400, total_repayable: 2400 }).eq('id', loanId);

      const { data, error } = await service!.from('loan_repayments').insert({
        loan_id: loanId,
        amount: 350,
        recorded_by: admin.userId,
        repayment_type: 'interest_only',
        source: 'admin_record',
      }).select().single();
      expect(error).toBeNull();
      // interest first (300), then penalty (100), remainder to principal (0 left here)
      expect(Number(data.interest_amount)).toBe(300);
      expect(Number(data.penalty_amount)).toBe(50);
      expect(Number(data.principal_amount)).toBe(0);
    });

    it('full payment closes the loan', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      const { error } = await service!.from('loan_repayments').insert({
        loan_id: loanId,
        amount: 2300,
        recorded_by: admin.userId,
        repayment_type: 'full_payment',
        source: 'admin_record',
      });
      expect(error).toBeNull();
      const { data: loan } = await service!.from('loans').select('status, outstanding_balance').eq('id', loanId).single();
      expect(loan.status).toBe('repaid');
      expect(Number(loan.outstanding_balance)).toBe(0);
    });

    it('overpayment is rejected with no orphaned rows', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      const { error } = await service!.from('loan_repayments').insert({
        loan_id: loanId,
        amount: 9999,
        recorded_by: admin.userId,
        repayment_type: 'full_payment',
        source: 'admin_record',
      });
      expect(error).not.toBeNull();

      const { count } = await service!.from('loan_repayments').select('*', { count: 'exact', head: true }).eq('loan_id', loanId);
      expect(count).toBe(0);
    });
  });

  describe('duplicate payment-verification prevention', () => {
    it('rejects two repayments for the same verified payment', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      const paymentId = randomUUID();
      const first = await service!.from('loan_repayments').insert({
        loan_id: loanId, amount: 100, recorded_by: admin.userId,
        repayment_type: 'part_payment', source: 'payment_verification', payment_id: paymentId,
      });
      expect(first.error).toBeNull();
      const second = await service!.from('loan_repayments').insert({
        loan_id: loanId, amount: 100, recorded_by: admin.userId,
        repayment_type: 'part_payment', source: 'payment_verification', payment_id: paymentId,
      });
      expect(second.error).not.toBeNull();
    });
  });

  describe('savings offset is non-cash', () => {
    it('reduces loan and savings without increasing loan-fund cash', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      const { error } = await service!.from('loan_repayments').insert({
        loan_id: loanId, amount: 400, recorded_by: admin.userId,
        repayment_type: 'part_payment', source: 'savings_offset',
        principal_amount: 400, interest_amount: 0, penalty_amount: 0,
      });
      expect(error).toBeNull();

      const { data: txns } = await service!.from('wallet_transactions')
        .select('transaction_type, amount').eq('reference_id', loanId);
      expect(txns?.length).toBeGreaterThan(0);
      // A savings offset must never be a weekly contribution (cash).
      expect(txns?.some((t) => t.transaction_type === 'weekly_contribution')).toBe(false);
    });
  });

  describe('Rule A — settle_loan_from_savings', () => {
    it('offsets savings, waives interest, and forfeits profit share', async () => {
      // member has R1000 savings; loan principal R2000 outstanding (interest R300).
      const loanId = await makeLoan(member.userId, 'personal');
      const { data, error } = await admin.authed!.rpc('settle_loan_from_savings', { _loan_id: loanId });
      expect(error).toBeNull();
      expect(data.profit_share_forfeited).toBe(true);
      expect(Number(data.savings_offset)).toBe(1000);
      expect(Number(data.shortfall_carried)).toBe(1000);

      const { data: profile } = await service!.from('member_profiles').select('profit_share_eligible').eq('user_id', member.userId).single();
      expect(profile.profit_share_eligible).toBe(false);
    });
  });

  describe('Rule B — write_off_loan', () => {
    it('writes off unrecovered principal and evicts the member', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      const { data, error } = await admin.authed!.rpc('write_off_loan', { _loan_id: loanId, _reason: 'P0 test write-off' });
      expect(error).toBeNull();
      expect(Number(data.written_off)).toBe(1000);
      expect(data.member_evicted).toBe(true);

      const { data: loan } = await service!.from('loans').select('status, write_off_amount').eq('id', loanId).single();
      expect(loan.status).toBe('repaid');
      expect(Number(loan.write_off_amount)).toBe(1000);
    });
  });

  describe('authorisation rejection', () => {
    it('anonymous call is rejected', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      // service client has auth.uid() = null → committee check must reject
      const { error } = await service!.rpc('settle_loan_from_savings', { _loan_id: loanId });
      expect(error).not.toBeNull();
    });

    it('ordinary member is rejected', async () => {
      const loanId = await makeLoan(member.userId, 'personal');
      const { error } = await member.authed!.rpc('settle_loan_from_savings', { _loan_id: loanId });
      expect(error).not.toBeNull();
    });

    it('wrong loan-type admin is rejected', async () => {
      const petrolAdmin = await makeActor('petrol_loan_admin', 0);
      // personal loan, but petrol_loan_admin is not allowed to manage personal loans
      const loanId = await makeLoan(member.userId, 'personal');
      const { error } = await petrolAdmin.authed!.rpc('settle_loan_from_savings', { _loan_id: loanId });
      expect(error).not.toBeNull();
    });
  });
});
