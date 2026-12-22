import type { PostgrestSingleResponse } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

// Contracts from drizzle/migrations/0005–0014, not a claim of deployment.
// Keep pending calls separate from generated live-schema types. The same client
// preserves auth/RLS and returns server errors if a function is not deployed.
interface YearEndFunctions {
  member_register: { args: Record<string, never>; result: {
    member_user_id: string; full_name: string; cycle_id: string;
    week_start_date: string; status: string;
  }[] };
  member_register_own: { args: Record<string, never>; result: {
    cycle_id: string; week_start_date: string; due_on: string;
    amount_due: number; status: string;
  }[] };
  treasurer_arrears_register: { args: Record<string, never>; result: {
    member_user_id: string; full_name: string; cycle_id: string;
    due_on: string; amount_due: number;
  }[] };
  member_catch_up: { args: { _member_user_id: string }; result: {
    cycle_id: string; week_start_date: string; due_on: string;
    amount_due: number; is_overdue: boolean;
  }[] };
  create_exit_settlement: { args: { _member_user_id: string }; result: Json };
  acknowledge_exit_settlement: { args: { _settlement_id: string }; result: Json };
  supersede_exit_settlement: { args: { _settlement_id: string; _reason: string }; result: Json };
  approve_slot_transfer: { args: { _transfer_id: string }; result: Json };
  reject_slot_transfer: { args: { _transfer_id: string; _reason: string }; result: Json };
  end_contribution_term: { args: Record<string, never>; result: Json };
  set_catch_up_freeze: { args: { _frozen: boolean }; result: Json };
  preview_profit_distribution: { args: Record<string, never>; result: Json };
}

type YearEndRpc = <Name extends keyof YearEndFunctions>(
  name: Name,
  args: YearEndFunctions[Name]['args'],
) => PromiseLike<PostgrestSingleResponse<YearEndFunctions[Name]['result']>>;

export const yearEndRpc = supabase.rpc.bind(supabase) as unknown as YearEndRpc;
