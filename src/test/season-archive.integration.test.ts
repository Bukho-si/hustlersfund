/**
 * Season archive / opening boundary — integration tests (delivery order #1).
 * Runs only against an isolated DB (YEAR_END_TEST_DB_ISOLATED=true) and refuses
 * the live app database. Skips otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const appUrl = process.env.VITE_SUPABASE_URL;

const strip = (v: string) => v.replace(/\/+$/, '').toLowerCase();
const pointsAtApp = Boolean(url && appUrl && strip(url) === strip(appUrl));
const isolated = process.env.YEAR_END_TEST_DB_ISOLATED === 'true';
const ready = Boolean(url && serviceKey && anonKey && isolated && !pointsAtApp);

const service: SupabaseClient | null = ready
  ? createClient(url!, serviceKey!, { auth: { autoRefreshToken: false, persistSession: false } })
  : null;

const PASSWORD = 'season-test-password-1234';
const createdUsers: string[] = [];

async function makeAdmin(): Promise<SupabaseClient> {
  const email = `season-admin-${Date.now()}@example.com`;
  const { data } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const uid = data.user.id;
  createdUsers.push(uid);
  await service!.from('member_profiles').insert({ user_id: uid, full_name: 'Season Admin', status: 'active', membership_slots: 1 });
  await service!.from('member_wallets').insert({ member_user_id: uid, contribution_balance: 0 });
  await service!.from('user_roles').insert({ user_id: uid, role: 'super_admin' });

  const anon = createClient(url!, anonKey!, { auth: { persistSession: false } });
  const { data: sess } = await anon.auth.signInWithPassword({ email, password: PASSWORD });
  return createClient(url!, anonKey!, {
    global: { headers: { Authorization: `Bearer ${sess.session.access_token}` } },
    auth: { persistSession: false },
  });
}

async function makeMemberWithSavingsAndLoan(savings: number, loanOutstanding: number): Promise<string> {
  const email = `season-member-${Date.now()}@example.com`;
  const { data } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  const uid = data.user.id;
  createdUsers.push(uid);
  await service!.from('member_profiles').insert({ user_id: uid, full_name: 'Season Member', status: 'active', membership_slots: 1 });
  await service!.from('member_wallets').insert({ member_user_id: uid, contribution_balance: savings });
  await service!.from('loans').insert({
    member_user_id: uid, type: 'personal', amount: 2000, interest_amount: 300,
    total_repayable: 2300, outstanding_balance: loanOutstanding, status: 'approved',
  });
  return uid;
}

async function safe(p: PromiseLike<unknown>) {
  try { await p; } catch { /* cleanup */ }
}

describe.skipIf(!ready)('season archive / opening boundary', () => {
  let admin: SupabaseClient;
  let memberId: string;
  let openedSeasonId: string | undefined;
  let archiveSeasonId: string | undefined;

  beforeAll(async () => {
    admin = await makeAdmin();
    memberId = await makeMemberWithSavingsAndLoan(1000, 2300);
  });

  afterAll(async () => {
    if (!service) return;
    for (const uid of createdUsers) {
      const { data: loans } = await service.from('loans').select('id').eq('member_user_id', uid);
      await safe(service.from('loan_repayments').delete().in('loan_id', (loans ?? []).map((l) => l.id)));
      await safe(service.from('loans').delete().eq('member_user_id', uid));
      await safe(service.from('member_wallets').delete().eq('member_user_id', uid));
      await safe(service.from('member_profiles').delete().eq('user_id', uid));
      await safe(service.from('user_roles').delete().eq('user_id', uid));
      await safe(service.auth.admin.deleteUser(uid));
    }
    const seasonIds = [openedSeasonId, archiveSeasonId].filter(Boolean) as string[];
    if (seasonIds.length) {
      await safe(service.from('contribution_obligations').delete().in('season_id', seasonIds));
      await safe(service.from('contribution_cycles').delete().in('season_id', seasonIds));
      await safe(service.from('season_records').delete().in('season_id', seasonIds));
      await safe(service.from('seasons').delete().in('id', seasonIds));
    }
  });

  it('rejects a non-February start', async () => {
    const { error } = await admin.rpc('archive_completed_season', { _label: '2027 Season', _start_date: '2027-03-01', _weeks: 40 });
    expect(error).not.toBeNull();
  });

  it('rejects weeks outside 38–42', async () => {
    const low = await admin.rpc('archive_completed_season', { _label: '2027 Season', _start_date: '2027-02-01', _weeks: 37 });
    expect(low.error).not.toBeNull();
    const high = await admin.rpc('archive_completed_season', { _label: '2027 Season', _start_date: '2027-02-01', _weeks: 43 });
    expect(high.error).not.toBeNull();
  });

  it('resets savings to R0 and keeps debt, exactly once', async () => {
    const { data, error } = await admin.rpc('archive_completed_season', { _label: '2027 Season', _start_date: '2027-02-01', _weeks: 40 });
    expect(error).toBeNull();
    expect(data.season_id).toBeTruthy();
    openedSeasonId = data.season_id;
    archiveSeasonId = data.archive_season_id;

    // Opening also creates exactly the agreed number of weekly periods.
    const { count: cycleCount } = await service!.from('contribution_cycles').select('*', { count: 'exact', head: true }).eq('season_id', data.season_id);
    expect(cycleCount).toBe(40);

    const { data: firstCycle } = await service!.from('contribution_cycles')
      .select('week_start_date, closes_on, deadline')
      .eq('season_id', data.season_id)
      .order('week_start_date').limit(1).single();
    expect(firstCycle.week_start_date).toBe('2027-02-01');
    expect(new Date(firstCycle.closes_on).toISOString()).toBe('2027-02-02T21:59:59.999Z');
    expect(new Date(firstCycle.deadline).toISOString()).toBe('2027-02-03T21:59:59.999Z');

    // A season opening never enrols members or charges them before opt-in.
    const { count: enrolmentCount } = await service!.from('season_enrolments')
      .select('*', { count: 'exact', head: true }).eq('season_id', data.season_id);
    const { count: obligationCount } = await service!.from('contribution_obligations')
      .select('*', { count: 'exact', head: true }).eq('season_id', data.season_id);
    expect(enrolmentCount).toBe(0);
    expect(obligationCount).toBe(0);

    const { data: wallet } = await service!.from('member_wallets').select('contribution_balance, advance_credit').eq('member_user_id', memberId).single();
    expect(Number(wallet.contribution_balance)).toBe(0);
    expect(Number(wallet.advance_credit)).toBe(0);

    const { data: loans } = await service!.from('loans').select('outstanding_balance').eq('member_user_id', memberId);
    expect(loans?.length).toBe(1);
    expect(Number(loans![0].outstanding_balance)).toBe(2300);

    // Exactly once: a second archive must be rejected while a season is active.
    const second = await admin.rpc('archive_completed_season', { _label: '2028 Season', _start_date: '2028-02-01', _weeks: 40 });
    expect(second.error).not.toBeNull();
  });

  it('recalculate_wallet_balance does not resurrect archived savings', async () => {
    // After the archive reset, a balance rebuild must keep savings at R0
    // (only the current season's contributions count).
    const { error } = await admin.rpc('recalculate_wallet_balance', { _member_user_id: memberId });
    expect(error).toBeNull();
    const { data: wallet } = await service!.from('member_wallets').select('contribution_balance').eq('member_user_id', memberId).single();
    expect(Number(wallet.contribution_balance)).toBe(0);
  });

  it('closes a reviewed season with season-only totals and freezes contributions', async () => {
    const { error } = await admin.rpc('close_season', { _season_id: openedSeasonId });
    expect(error).toBeNull();
    const { data: record } = await service!.from('season_records')
      .select('snapshot').eq('season_id', openedSeasonId).single();
    expect(record.snapshot.totals.total_cycles).toBe(40);
    expect(record.snapshot.totals.active_members).toBe(0);
    expect(Number(record.snapshot.totals.loans_issued)).toBe(0);
    expect(Number(record.snapshot.totals.loans_outstanding)).toBe(2300);
    const { data: settings } = await service!.from('contribution_settings')
      .select('catch_up_freeze').limit(1).single();
    expect(settings.catch_up_freeze).toBe(true);
  });
});
