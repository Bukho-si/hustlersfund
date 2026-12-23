export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      audit_log: {
        Row: {
          action: string
          actor_user_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: string
          metadata_json: Json | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: string
          metadata_json?: Json | null
        }
        Update: {
          action?: string
          actor_user_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: string
          metadata_json?: Json | null
        }
        Relationships: []
      }
      bank_reconciliations: {
        Row: {
          charges_amount: number
          created_at: string
          created_by: string | null
          gross_amount: number
          id: string
          matched_entry_id: string | null
          net_amount: number
          org_id: string | null
          raw_reference: string | null
          reason: string | null
          statement_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          charges_amount?: number
          created_at?: string
          created_by?: string | null
          gross_amount?: number
          id?: string
          matched_entry_id?: string | null
          net_amount?: number
          org_id?: string | null
          raw_reference?: string | null
          reason?: string | null
          statement_date?: string
          status?: string
        }
        Update: {
          charges_amount?: number
          created_at?: string
          created_by?: string | null
          gross_amount?: number
          id?: string
          matched_entry_id?: string | null
          net_amount?: number
          org_id?: string | null
          raw_reference?: string | null
          reason?: string | null
          statement_date?: string
          status?: string
        }
        Relationships: []
      }
      contribution_cycles: {
        Row: {
          closes_on: string
          created_at: string
          deadline: string
          id: string
          is_closed: boolean
          season_id: string | null
          week_end_date: string
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          closes_on: string
          created_at?: string
          deadline: string
          id?: string
          is_closed?: boolean
          season_id?: string | null
          week_end_date: string
          week_start_date: string
        }
        Update: {
          closes_on?: string
          created_at?: string
          deadline?: string
          id?: string
          is_closed?: boolean
          season_id?: string | null
          week_end_date?: string
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_cycles_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_obligations: {
        Row: {
          amount_due: number
          created_at: string
          cycle_id: string
          due_on: string | null
          id: string
          member_user_id: string
          season_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_due?: number
          created_at?: string
          cycle_id: string
          due_on?: string | null
          id?: string
          member_user_id: string
          season_id?: string | null
          status?: string
        }
        Update: {
          amount_due?: number
          created_at?: string
          cycle_id?: string
          due_on?: string | null
          id?: string
          member_user_id?: string
          season_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "contribution_obligations_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "contribution_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contribution_obligations_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      contribution_settings: {
        Row: {
          accident_emergency_amount: number
          cash_atm_fee_amount: number
          catch_up_freeze: boolean
          created_at: string
          funeral_emergency_amount: number
          id: string
          joining_fee_amount: number
          late_fine_amount: number
          loss_of_beneficiary_amount: number
          loss_of_member_amount: number
          personal_loan_monthly_cap: number
          petrol_loan_weekly_cap: number
          updated_at: string
          weekly_subscription_amount: number
        }
        ComputedFields: never
        Insert: {
          accident_emergency_amount?: number
          cash_atm_fee_amount?: number
          catch_up_freeze?: boolean
          created_at?: string
          funeral_emergency_amount?: number
          id?: string
          joining_fee_amount?: number
          late_fine_amount?: number
          loss_of_beneficiary_amount?: number
          loss_of_member_amount?: number
          personal_loan_monthly_cap?: number
          petrol_loan_weekly_cap?: number
          updated_at?: string
          weekly_subscription_amount?: number
        }
        Update: {
          accident_emergency_amount?: number
          cash_atm_fee_amount?: number
          catch_up_freeze?: boolean
          created_at?: string
          funeral_emergency_amount?: number
          id?: string
          joining_fee_amount?: number
          late_fine_amount?: number
          loss_of_beneficiary_amount?: number
          loss_of_member_amount?: number
          personal_loan_monthly_cap?: number
          petrol_loan_weekly_cap?: number
          updated_at?: string
          weekly_subscription_amount?: number
        }
        Relationships: []
      }
      emergency_contributor_payments: {
        Row: {
          amount: number
          contributor_id: string
          created_at: string
          event_id: string
          id: string
          notes: string | null
          payment_date: string
          recorded_by: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          contributor_id: string
          created_at?: string
          event_id: string
          id?: string
          notes?: string | null
          payment_date?: string
          recorded_by: string
        }
        Update: {
          amount?: number
          contributor_id?: string
          created_at?: string
          event_id?: string
          id?: string
          notes?: string | null
          payment_date?: string
          recorded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_contributor_payments_contributor_id_fkey"
            columns: ["contributor_id"]
            isOneToOne: false
            referencedRelation: "emergency_contributors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emergency_contributor_payments_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "emergency_events"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_contributors: {
        Row: {
          amount_due: number
          amount_paid: number
          contributor_type: string
          created_at: string
          event_id: string
          external_name: string | null
          external_phone: string | null
          id: string
          member_user_id: string | null
          payment_status: string
          recorded_by_admin: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_due?: number
          amount_paid?: number
          contributor_type?: string
          created_at?: string
          event_id: string
          external_name?: string | null
          external_phone?: string | null
          id?: string
          member_user_id?: string | null
          payment_status?: string
          recorded_by_admin?: string | null
          updated_at?: string
        }
        Update: {
          amount_due?: number
          amount_paid?: number
          contributor_type?: string
          created_at?: string
          event_id?: string
          external_name?: string | null
          external_phone?: string | null
          id?: string
          member_user_id?: string | null
          payment_status?: string
          recorded_by_admin?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_contributors_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "emergency_events"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_dues: {
        Row: {
          amount_due: number
          amount_paid: number
          created_at: string
          event_id: string
          id: string
          member_user_id: string
          status: Database["public"]["Enums"]["emergency_due_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_due: number
          amount_paid?: number
          created_at?: string
          event_id: string
          id?: string
          member_user_id: string
          status?: Database["public"]["Enums"]["emergency_due_status"]
          updated_at?: string
        }
        Update: {
          amount_due?: number
          amount_paid?: number
          created_at?: string
          event_id?: string
          id?: string
          member_user_id?: string
          status?: Database["public"]["Enums"]["emergency_due_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_dues_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "emergency_events"
            referencedColumns: ["id"]
          },
        ]
      }
      emergency_events: {
        Row: {
          amount_per_member: number
          created_at: string
          created_by: string
          description: string | null
          event_date: string
          id: string
          payment_deadline: string | null
          status: Database["public"]["Enums"]["emergency_event_status"]
          title: string
          type: Database["public"]["Enums"]["emergency_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_per_member: number
          created_at?: string
          created_by: string
          description?: string | null
          event_date: string
          id?: string
          payment_deadline?: string | null
          status?: Database["public"]["Enums"]["emergency_event_status"]
          title: string
          type: Database["public"]["Enums"]["emergency_type"]
          updated_at?: string
        }
        Update: {
          amount_per_member?: number
          created_at?: string
          created_by?: string
          description?: string | null
          event_date?: string
          id?: string
          payment_deadline?: string | null
          status?: Database["public"]["Enums"]["emergency_event_status"]
          title?: string
          type?: Database["public"]["Enums"]["emergency_type"]
          updated_at?: string
        }
        Relationships: []
      }
      emergency_payment_history: {
        Row: {
          amount: number
          created_at: string
          due_id: string
          event_id: string
          id: string
          member_user_id: string
          notes: string | null
          payment_date: string
          recorded_by: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          due_id: string
          event_id: string
          id?: string
          member_user_id: string
          notes?: string | null
          payment_date?: string
          recorded_by: string
        }
        Update: {
          amount?: number
          created_at?: string
          due_id?: string
          event_id?: string
          id?: string
          member_user_id?: string
          notes?: string | null
          payment_date?: string
          recorded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "emergency_payment_history_due_id_fkey"
            columns: ["due_id"]
            isOneToOne: false
            referencedRelation: "emergency_dues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "emergency_payment_history_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "emergency_events"
            referencedColumns: ["id"]
          },
        ]
      }
      exit_settlements: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          member_acknowledged_at: string | null
          member_acknowledged_by: string | null
          member_user_id: string
          official_acknowledged_at: string | null
          official_acknowledged_by: string | null
          reference: string
          snapshot: NonNullable<Json>
          status: string
          supersedes_id: string | null
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          member_acknowledged_at?: string | null
          member_acknowledged_by?: string | null
          member_user_id: string
          official_acknowledged_at?: string | null
          official_acknowledged_by?: string | null
          reference: string
          snapshot: NonNullable<Json>
          status?: string
          supersedes_id?: string | null
          updated_at?: string
          version?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          member_acknowledged_at?: string | null
          member_acknowledged_by?: string | null
          member_user_id?: string
          official_acknowledged_at?: string | null
          official_acknowledged_by?: string | null
          reference?: string
          snapshot?: NonNullable<Json>
          status?: string
          supersedes_id?: string | null
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "exit_settlements_supersedes_id_fkey"
            columns: ["supersedes_id"]
            isOneToOne: false
            referencedRelation: "exit_settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_ledger: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          member_user_id: string
          reference_id: string | null
          transaction_type: Database["public"]["Enums"]["ledger_transaction_type"]
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          member_user_id: string
          reference_id?: string | null
          transaction_type: Database["public"]["Enums"]["ledger_transaction_type"]
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          member_user_id?: string
          reference_id?: string | null
          transaction_type?: Database["public"]["Enums"]["ledger_transaction_type"]
        }
        Relationships: []
      }
      loan_penalties: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          id: string
          loan_id: string
          member_user_id: string
          reason: string
          waived_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          id?: string
          loan_id: string
          member_user_id: string
          reason: string
          waived_at?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          loan_id?: string
          member_user_id?: string
          reason?: string
          waived_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loan_penalties_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_repayments: {
        Row: {
          amount: number
          created_at: string
          id: string
          interest_amount: number
          loan_id: string
          paid_at: string
          payment_id: string | null
          penalty_amount: number
          principal_amount: number
          recorded_by: string
          repayment_type: string
          season_id: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          interest_amount?: number
          loan_id: string
          paid_at?: string
          payment_id?: string | null
          penalty_amount?: number
          principal_amount?: number
          recorded_by: string
          repayment_type?: string
          season_id?: string | null
          source?: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          interest_amount?: number
          loan_id?: string
          paid_at?: string
          payment_id?: string | null
          penalty_amount?: number
          principal_amount?: number
          recorded_by?: string
          repayment_type?: string
          season_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "loan_repayments_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "loan_repayments_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      loan_settings: {
        Row: {
          created_at: string
          id: string
          interest_type: string
          personal_interest_rate_percent: number
          personal_repayment_days: number
          petrol_interest_rate_percent: number
          petrol_repayment_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          interest_type?: string
          personal_interest_rate_percent?: number
          personal_repayment_days?: number
          petrol_interest_rate_percent?: number
          petrol_repayment_days?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          interest_type?: string
          personal_interest_rate_percent?: number
          personal_repayment_days?: number
          petrol_interest_rate_percent?: number
          petrol_repayment_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      loans: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          created_at: string
          disbursed_at: string | null
          disbursed_by: string | null
          due_date: string | null
          id: string
          interest_amount: number | null
          interest_rate_percent: number | null
          locked_at: string | null
          locked_by: string | null
          member_user_id: string
          outstanding_balance: number
          reason: string | null
          rejection_reason: string | null
          repayment_period: string | null
          repayment_plan: string | null
          requested_at: string
          season_id: string | null
          status: Database["public"]["Enums"]["loan_status"]
          total_repayable: number | null
          type: Database["public"]["Enums"]["loan_type"]
          updated_at: string
          write_off_amount: number | null
          write_off_reason: string | null
          written_off_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          disbursed_at?: string | null
          disbursed_by?: string | null
          due_date?: string | null
          id?: string
          interest_amount?: number | null
          interest_rate_percent?: number | null
          locked_at?: string | null
          locked_by?: string | null
          member_user_id: string
          outstanding_balance: number
          reason?: string | null
          rejection_reason?: string | null
          repayment_period?: string | null
          repayment_plan?: string | null
          requested_at?: string
          season_id?: string | null
          status?: Database["public"]["Enums"]["loan_status"]
          total_repayable?: number | null
          type: Database["public"]["Enums"]["loan_type"]
          updated_at?: string
          write_off_amount?: number | null
          write_off_reason?: string | null
          written_off_at?: string | null
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          disbursed_at?: string | null
          disbursed_by?: string | null
          due_date?: string | null
          id?: string
          interest_amount?: number | null
          interest_rate_percent?: number | null
          locked_at?: string | null
          locked_by?: string | null
          member_user_id?: string
          outstanding_balance?: number
          reason?: string | null
          rejection_reason?: string | null
          repayment_period?: string | null
          repayment_plan?: string | null
          requested_at?: string
          season_id?: string | null
          status?: Database["public"]["Enums"]["loan_status"]
          total_repayable?: number | null
          type?: Database["public"]["Enums"]["loan_type"]
          updated_at?: string
          write_off_amount?: number | null
          write_off_reason?: string | null
          written_off_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "loans_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      member_profiles: {
        Row: {
          created_at: string
          full_name: string
          id: string
          join_date: string
          joining_fee_paid: boolean
          joining_fee_paid_total: number
          membership_slots: number
          phone: string | null
          profit_share_eligible: boolean
          status: Database["public"]["Enums"]["member_status"]
          uber_driver_id: string | null
          updated_at: string
          user_id: string
          vehicle_reg: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          full_name: string
          id?: string
          join_date?: string
          joining_fee_paid?: boolean
          joining_fee_paid_total?: number
          membership_slots?: number
          phone?: string | null
          profit_share_eligible?: boolean
          status?: Database["public"]["Enums"]["member_status"]
          uber_driver_id?: string | null
          updated_at?: string
          user_id: string
          vehicle_reg?: string | null
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          join_date?: string
          joining_fee_paid?: boolean
          joining_fee_paid_total?: number
          membership_slots?: number
          phone?: string | null
          profit_share_eligible?: boolean
          status?: Database["public"]["Enums"]["member_status"]
          uber_driver_id?: string | null
          updated_at?: string
          user_id?: string
          vehicle_reg?: string | null
        }
        Relationships: []
      }
      member_slot_history: {
        Row: {
          changed_by: string | null
          created_at: string
          effective_on: string
          id: string
          member_user_id: string
          reason: string | null
          slots: number
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          effective_on?: string
          id?: string
          member_user_id: string
          reason?: string | null
          slots: number
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          effective_on?: string
          id?: string
          member_user_id?: string
          reason?: string | null
          slots?: number
        }
        Relationships: []
      }
      member_wallets: {
        Row: {
          advance_credit: number
          contribution_balance: number
          emergency_contributions_total: number
          id: string
          joining_fee_balance: number
          member_user_id: string
          personal_loan_balance: number
          petrol_loan_balance: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          advance_credit?: number
          contribution_balance?: number
          emergency_contributions_total?: number
          id?: string
          joining_fee_balance?: number
          member_user_id: string
          personal_loan_balance?: number
          petrol_loan_balance?: number
          updated_at?: string
        }
        Update: {
          advance_credit?: number
          contribution_balance?: number
          emergency_contributions_total?: number
          id?: string
          joining_fee_balance?: number
          member_user_id?: string
          personal_loan_balance?: number
          petrol_loan_balance?: number
          updated_at?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          message: string
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          base_amount: number
          cash_fee_amount: number
          created_at: string
          cycle_id: string | null
          emergency_due_id: string | null
          emergency_total_amount: number
          id: string
          joining_fee_amount: number
          late_fine_amount: number
          loan_id: string | null
          loan_repayment_amount: number
          loan_repayment_type: string | null
          loan_type: string | null
          member_user_id: string
          method: Database["public"]["Enums"]["payment_method"]
          notes: string | null
          proof_file_url: string | null
          rejection_reason: string | null
          season_id: string | null
          status: Database["public"]["Enums"]["payment_status"]
          submitted_at: string
          total_amount: number
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          base_amount?: number
          cash_fee_amount?: number
          created_at?: string
          cycle_id?: string | null
          emergency_due_id?: string | null
          emergency_total_amount?: number
          id?: string
          joining_fee_amount?: number
          late_fine_amount?: number
          loan_id?: string | null
          loan_repayment_amount?: number
          loan_repayment_type?: string | null
          loan_type?: string | null
          member_user_id: string
          method: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          proof_file_url?: string | null
          rejection_reason?: string | null
          season_id?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          submitted_at?: string
          total_amount: number
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          base_amount?: number
          cash_fee_amount?: number
          created_at?: string
          cycle_id?: string | null
          emergency_due_id?: string | null
          emergency_total_amount?: number
          id?: string
          joining_fee_amount?: number
          late_fine_amount?: number
          loan_id?: string | null
          loan_repayment_amount?: number
          loan_repayment_type?: string | null
          loan_type?: string | null
          member_user_id?: string
          method?: Database["public"]["Enums"]["payment_method"]
          notes?: string | null
          proof_file_url?: string | null
          rejection_reason?: string | null
          season_id?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          submitted_at?: string
          total_amount?: number
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_cycle_id_fkey"
            columns: ["cycle_id"]
            isOneToOne: false
            referencedRelation: "contribution_cycles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_emergency_due_id_fkey"
            columns: ["emergency_due_id"]
            isOneToOne: false
            referencedRelation: "emergency_dues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_loan_activity: {
        Row: {
          action: string
          actor_user_id: string
          created_at: string
          details: string | null
          id: string
          loan_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          created_at?: string
          details?: string | null
          id?: string
          loan_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string
          created_at?: string
          details?: string | null
          id?: string
          loan_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personal_loan_activity_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_loan_fund: {
        Row: {
          current_balance: number
          id: string
          last_updated: string
          low_balance_threshold: number
        }
        ComputedFields: never
        Insert: {
          current_balance?: number
          id?: string
          last_updated?: string
          low_balance_threshold?: number
        }
        Update: {
          current_balance?: number
          id?: string
          last_updated?: string
          low_balance_threshold?: number
        }
        Relationships: []
      }
      personal_loan_interest_entries: {
        Row: {
          closing_balance: number
          created_at: string
          created_by: string | null
          id: string
          interest_amount: number
          interest_month: string
          loan_id: string
          member_user_id: string
          opening_balance: number
          reason: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          closing_balance: number
          created_at?: string
          created_by?: string | null
          id?: string
          interest_amount: number
          interest_month: string
          loan_id: string
          member_user_id: string
          opening_balance: number
          reason?: string | null
          source: string
        }
        Update: {
          closing_balance?: number
          created_at?: string
          created_by?: string | null
          id?: string
          interest_amount?: number
          interest_month?: string
          loan_id?: string
          member_user_id?: string
          opening_balance?: number
          reason?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_loan_interest_entries_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_loan_schedule: {
        Row: {
          created_at: string
          current_balance: number
          due_date: string
          id: string
          last_interest_applied_month: string | null
          loan_id: string
          member_user_id: string
          months_late: number
          original_amount: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_balance: number
          due_date: string
          id?: string
          last_interest_applied_month?: string | null
          loan_id: string
          member_user_id: string
          months_late?: number
          original_amount: number
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          current_balance?: number
          due_date?: string
          id?: string
          last_interest_applied_month?: string | null
          loan_id?: string
          member_user_id?: string
          months_late?: number
          original_amount?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "personal_loan_schedule_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
        ]
      }
      petrol_fund: {
        Row: {
          current_balance: number
          id: string
          last_updated: string
          low_balance_threshold: number
        }
        ComputedFields: never
        Insert: {
          current_balance?: number
          id?: string
          last_updated?: string
          low_balance_threshold?: number
        }
        Update: {
          current_balance?: number
          id?: string
          last_updated?: string
          low_balance_threshold?: number
        }
        Relationships: []
      }
      petrol_loan_activity: {
        Row: {
          action: string
          actor_user_id: string
          created_at: string
          details: string | null
          id: string
          loan_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_user_id: string
          created_at?: string
          details?: string | null
          id?: string
          loan_id?: string | null
        }
        Update: {
          action?: string
          actor_user_id?: string
          created_at?: string
          details?: string | null
          id?: string
          loan_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "petrol_loan_activity_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id"]
          },
        ]
      }
      petrol_request_window: {
        Row: {
          active: boolean
          end_time: string
          id: string
          start_time: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          end_time?: string
          id?: string
          start_time?: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          end_time?: string
          id?: string
          start_time?: string
          updated_at?: string
        }
        Relationships: []
      }
      season_enrolments: {
        Row: {
          created_by: string | null
          id: string
          joined_at: string
          member_user_id: string
          season_id: string
          slots: number
        }
        ComputedFields: never
        Insert: {
          created_by?: string | null
          id?: string
          joined_at?: string
          member_user_id: string
          season_id: string
          slots?: number
        }
        Update: {
          created_by?: string | null
          id?: string
          joined_at?: string
          member_user_id?: string
          season_id?: string
          slots?: number
        }
        Relationships: [
          {
            foreignKeyName: "season_enrolments_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      season_records: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          season_id: string
          snapshot: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          season_id: string
          snapshot: NonNullable<Json>
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          season_id?: string
          snapshot?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "season_records_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
      seasons: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by: string | null
          end_date: string
          id: string
          label: string
          start_date: string
          status: string
          weeks: number
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          end_date: string
          id?: string
          label: string
          start_date: string
          status?: string
          weeks: number
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          end_date?: string
          id?: string
          label?: string
          start_date?: string
          status?: string
          weeks?: number
        }
        Relationships: []
      }
      slot_transfers: {
        Row: {
          approved_at: string | null
          approved_by_chairman: string | null
          approved_by_treasurer: string | null
          created_at: string
          created_by: string | null
          from_member_user_id: string
          id: string
          pro_rata_value: number
          rejection_reason: string | null
          slots: number
          status: string
          to_member_user_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by_chairman?: string | null
          approved_by_treasurer?: string | null
          created_at?: string
          created_by?: string | null
          from_member_user_id: string
          id?: string
          pro_rata_value?: number
          rejection_reason?: string | null
          slots?: number
          status?: string
          to_member_user_id: string
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by_chairman?: string | null
          approved_by_treasurer?: string | null
          created_at?: string
          created_by?: string | null
          from_member_user_id?: string
          id?: string
          pro_rata_value?: number
          rejection_reason?: string | null
          slots?: number
          status?: string
          to_member_user_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wallet_transactions: {
        Row: {
          amount: number
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          member_user_id: string
          reference_id: string | null
          season_id: string | null
          transaction_type: Database["public"]["Enums"]["wallet_transaction_type"]
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          member_user_id: string
          reference_id?: string | null
          season_id?: string | null
          transaction_type: Database["public"]["Enums"]["wallet_transaction_type"]
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          member_user_id?: string
          reference_id?: string | null
          season_id?: string | null
          transaction_type?: Database["public"]["Enums"]["wallet_transaction_type"]
        }
        Relationships: [
          {
            foreignKeyName: "wallet_transactions_season_id_fkey"
            columns: ["season_id"]
            isOneToOne: false
            referencedRelation: "seasons"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      accrue_personal_loan_interest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      acknowledge_exit_settlement: {
        Args: { _settlement_id: string }
        Returns: Json
      }
      active_season_id: { Args: Record<PropertyKey, never>; Returns: string }
      add_manual_petrol_to_personal: {
        Args: {
          _amount: number
          _member_user_id: string
          _note?: string
          _rate?: number
        }
        Returns: Json
      }
      adjust_personal_loan_interest: {
        Args: {
          _cause?: string
          _loan_id: string
          _new_interest: number
          _reason: string
        }
        Returns: Json
      }
      allocate_contribution: {
        Args: { _amount: number; _member_user_id: string }
        Returns: number
      }
      apply_loan_penalty: {
        Args: { _amount: number; _loan_id: string; _reason: string }
        Returns: Json
      }
      approve_slot_transfer: { Args: { _transfer_id: string }; Returns: Json }
      archive_completed_season: {
        Args: { _label: string; _start_date: string; _weeks: number }
        Returns: Json
      }
      backfill_personal_loan_interest: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      can_manage_loan: {
        Args: {
          _loan_type: Database["public"]["Enums"]["loan_type"]
          _user_id: string
        }
        Returns: boolean
      }
      close_season: { Args: { _season_id: string }; Returns: Json }
      close_season_review: { Args: { _season_id: string }; Returns: Json }
      compute_exit_snapshot: {
        Args: { _member_user_id: string }
        Returns: Json
      }
      create_exit_settlement: {
        Args: { _member_user_id: string }
        Returns: Json
      }
      end_contribution_term: { Args: Record<PropertyKey, never>; Returns: Json }
      enrol_member_obligations: {
        Args: { _member_user_id: string; _season_id: string }
        Returns: undefined
      }
      generate_season_cycles: { Args: { _season_id: string }; Returns: Json }
      get_member_statement: {
        Args: { _user_id: string }
        Returns: {
          amount: number
          description: string
          entry_date: string
          entry_type: string
          loan_balance: number
          savings_balance: number
        }[]
      }
      get_personal_loan_interest_schedule: {
        Args: { _loan_id: string }
        Returns: Json
      }
      has_any_admin_role: { Args: { _user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_fund_admin: { Args: { _user_id: string }; Returns: boolean }
      is_member_or_admin: { Args: { _user_id: string }; Returns: boolean }
      join_season: {
        Args: { _season_id: string; _slots: number }
        Returns: Json
      }
      member_catch_up: {
        Args: { _member_user_id: string; _season_id?: string }
        Returns: {
          amount_due: number
          cycle_id: string
          due_on: string
          is_overdue: boolean
          week_start_date: string
        }[]
      }
      member_register: {
        Args: { _season_id?: string }
        Returns: {
          cycle_id: string
          full_name: string
          member_user_id: string
          status: string
          week_start_date: string
        }[]
      }
      member_register_own: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount_due: number
          cycle_id: string
          due_on: string
          status: string
          week_start_date: string
        }[]
      }
      migrate_petrol_loan_to_personal: {
        Args: { _petrol_loan_id: string; _reason?: string }
        Returns: Json
      }
      open_season: {
        Args: { _label: string; _start_date: string; _weeks: number }
        Returns: Json
      }
      preview_profit_distribution: {
        Args: { _season_id?: string }
        Returns: Json
      }
      recalculate_wallet_balance: {
        Args: { _member_user_id: string }
        Returns: undefined
      }
      reconcile_deposit: {
        Args: {
          _charges_amount?: number
          _entry_id?: string
          _net_amount?: number
          _org_id?: string
        }
        Returns: Json
      }
      record_bank_charge: {
        Args: {
          _amount?: number
          _org_id?: string
          _reason?: string
          _reference?: string
        }
        Returns: Json
      }
      reject_slot_transfer: {
        Args: { _reason: string; _transfer_id: string }
        Returns: Json
      }
      relinquish_member_slots: {
        Args: { _member_profile_id: string; _slots_to_drop: number }
        Returns: Json
      }
      set_catch_up_freeze: { Args: { _frozen: boolean }; Returns: Json }
      settle_loan_from_savings: { Args: { _loan_id: string }; Returns: Json }
      submit_member_payment: {
        Args: {
          _amount: number
          _category: string
          _emergency_due_id?: string
          _loan_id?: string
          _loan_repayment_type?: string
          _method: string
          _notes?: string
          _proof_file_url: string
        }
        Returns: Json
      }
      supersede_exit_settlement: {
        Args: { _reason: string; _settlement_id: string }
        Returns: Json
      }
      treasurer_arrears_register: {
        Args: { _season_id?: string }
        Returns: {
          amount_due: number
          cycle_id: string
          due_on: string
          full_name: string
          member_user_id: string
        }[]
      }
      write_off_loan: {
        Args: { _loan_id: string; _reason: string }
        Returns: Json
      }
    }
    Enums: {
      app_role:
        | "member"
        | "admin"
        | "super_admin"
        | "emergency_admin"
        | "petrol_loan_admin"
        | "personal_loan_admin"
        | "accident_admin"
        | "funeral_admin"
      emergency_due_status: "unpaid" | "paid" | "partially_paid" | "overdue"
      emergency_event_status: "active" | "closed"
      emergency_type:
        | "funeral"
        | "accident"
        | "loss_of_member"
        | "loss_of_beneficiary"
      ledger_transaction_type:
        | "joining_fee"
        | "weekly_contribution"
        | "petrol_loan_issued"
        | "petrol_loan_repayment"
        | "personal_loan_issued"
        | "personal_loan_repayment"
        | "emergency_contribution"
        | "late_fee"
        | "cash_fee"
      loan_status:
        | "pending"
        | "approved"
        | "rejected"
        | "requested"
        | "under_review"
        | "disbursed"
        | "repaid"
      loan_type: "petrol" | "personal"
      member_status: "pending" | "active" | "suspended" | "exited"
      payment_method: "eft" | "cash_atm"
      payment_status:
        | "submitted"
        | "pending_verification"
        | "verified"
        | "rejected"
        | "withdrawn"
      wallet_transaction_type:
        | "joining_fee_payment"
        | "weekly_contribution"
        | "petrol_loan_issued"
        | "petrol_loan_repayment"
        | "personal_loan_issued"
        | "personal_loan_repayment"
        | "funeral_contribution"
        | "accident_contribution"
        | "emergency_contribution"
        | "late_fee"
        | "cash_fee"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: [
        "member",
        "admin",
        "super_admin",
        "emergency_admin",
        "petrol_loan_admin",
        "personal_loan_admin",
        "accident_admin",
        "funeral_admin",
      ],
      emergency_due_status: ["unpaid", "paid", "partially_paid", "overdue"],
      emergency_event_status: ["active", "closed"],
      emergency_type: [
        "funeral",
        "accident",
        "loss_of_member",
        "loss_of_beneficiary",
      ],
      ledger_transaction_type: [
        "joining_fee",
        "weekly_contribution",
        "petrol_loan_issued",
        "petrol_loan_repayment",
        "personal_loan_issued",
        "personal_loan_repayment",
        "emergency_contribution",
        "late_fee",
        "cash_fee",
      ],
      loan_status: [
        "pending",
        "approved",
        "rejected",
        "requested",
        "under_review",
        "disbursed",
        "repaid",
      ],
      loan_type: ["petrol", "personal"],
      member_status: ["pending", "active", "suspended", "exited"],
      payment_method: ["eft", "cash_atm"],
      payment_status: [
        "submitted",
        "pending_verification",
        "verified",
        "rejected",
        "withdrawn",
      ],
      wallet_transaction_type: [
        "joining_fee_payment",
        "weekly_contribution",
        "petrol_loan_issued",
        "petrol_loan_repayment",
        "personal_loan_issued",
        "personal_loan_repayment",
        "funeral_contribution",
        "accident_contribution",
        "emergency_contribution",
        "late_fee",
        "cash_fee",
      ],
    },
  },
} as const
