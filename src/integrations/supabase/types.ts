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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      tax_settings: {
        Row: {
          cit_rate: number
          dev_levy_rate: number
          itf_applies: boolean
          itf_rate: number
          minimum_wage_monthly: number
          nhf_rate: number
          nsitf_rate: number
          paye_bands: Json
          paye_state: string
          pension_employee_rate: number
          pension_employer_rate: number
          prices_include_vat: boolean
          rc_number: string | null
          rent_relief_cap: number
          rent_relief_rate: number
          small_assets_limit: number
          small_turnover_limit: number
          tax_office: string | null
          tenant_id: string
          tin: string | null
          updated_at: string
          updated_by: string | null
          vat_rate: number
          vat_registered: boolean
          year_end_month: number
        }
        Insert: {
          cit_rate?: number
          dev_levy_rate?: number
          itf_applies?: boolean
          itf_rate?: number
          minimum_wage_monthly?: number
          nhf_rate?: number
          nsitf_rate?: number
          paye_bands?: Json
          paye_state?: string
          pension_employee_rate?: number
          pension_employer_rate?: number
          prices_include_vat?: boolean
          rc_number?: string | null
          rent_relief_cap?: number
          rent_relief_rate?: number
          small_assets_limit?: number
          small_turnover_limit?: number
          tax_office?: string | null
          tenant_id: string
          tin?: string | null
          updated_at?: string
          updated_by?: string | null
          vat_rate?: number
          vat_registered?: boolean
          year_end_month?: number
        }
        Update: {
          cit_rate?: number
          dev_levy_rate?: number
          itf_applies?: boolean
          itf_rate?: number
          minimum_wage_monthly?: number
          nhf_rate?: number
          nsitf_rate?: number
          paye_bands?: Json
          paye_state?: string
          pension_employee_rate?: number
          pension_employer_rate?: number
          prices_include_vat?: boolean
          rc_number?: string | null
          rent_relief_cap?: number
          rent_relief_rate?: number
          small_assets_limit?: number
          small_turnover_limit?: number
          tax_office?: string | null
          tenant_id?: string
          tin?: string | null
          updated_at?: string
          updated_by?: string | null
          vat_rate?: number
          vat_registered?: boolean
          year_end_month?: number
        }
        Relationships: []
      }
      tax_year_inputs: {
        Row: {
          addbacks: number
          capital_allowances: number
          fixed_assets: number
          note: string | null
          other_deductions: number
          other_income: number
          tenant_id: string
          updated_at: string
          updated_by: string | null
          wht_credits: number
          year: number
        }
        Insert: {
          addbacks?: number
          capital_allowances?: number
          fixed_assets?: number
          note?: string | null
          other_deductions?: number
          other_income?: number
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
          wht_credits?: number
          year: number
        }
        Update: {
          addbacks?: number
          capital_allowances?: number
          fixed_assets?: number
          note?: string | null
          other_deductions?: number
          other_income?: number
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
          wht_credits?: number
          year?: number
        }
        Relationships: []
      }
      expense_tax: {
        Row: {
          deductible: boolean
          expense_id: string
          payee_name: string | null
          payee_tin: string | null
          tenant_id: string
          updated_at: string
          updated_by: string | null
          vat_amount: number
          wht_amount: number
          wht_rate: number
        }
        Insert: {
          deductible?: boolean
          expense_id: string
          payee_name?: string | null
          payee_tin?: string | null
          tenant_id: string
          updated_at?: string
          updated_by?: string | null
          vat_amount?: number
          wht_amount?: number
          wht_rate?: number
        }
        Update: {
          deductible?: boolean
          expense_id?: string
          payee_name?: string | null
          payee_tin?: string | null
          tenant_id?: string
          updated_at?: string
          updated_by?: string | null
          vat_amount?: number
          wht_amount?: number
          wht_rate?: number
        }
        Relationships: []
      }
      employee_pay: {
        Row: {
          account_number: string | null
          active: boolean
          annual_rent: number
          bank_name: string | null
          basic: number
          employee_number: string | null
          housing: number
          job_title: string | null
          nhf_enabled: boolean
          nhf_number: string | null
          other_allowances: number
          other_reliefs: number
          pension_enabled: boolean
          pension_pfa: string | null
          rsa_pin: string | null
          start_date: string | null
          tenant_id: string
          tin: string | null
          transport: number
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          account_number?: string | null
          active?: boolean
          annual_rent?: number
          bank_name?: string | null
          basic?: number
          employee_number?: string | null
          housing?: number
          job_title?: string | null
          nhf_enabled?: boolean
          nhf_number?: string | null
          other_allowances?: number
          other_reliefs?: number
          pension_enabled?: boolean
          pension_pfa?: string | null
          rsa_pin?: string | null
          start_date?: string | null
          tenant_id: string
          tin?: string | null
          transport?: number
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          account_number?: string | null
          active?: boolean
          annual_rent?: number
          bank_name?: string | null
          basic?: number
          employee_number?: string | null
          housing?: number
          job_title?: string | null
          nhf_enabled?: boolean
          nhf_number?: string | null
          other_allowances?: number
          other_reliefs?: number
          pension_enabled?: boolean
          pension_pfa?: string | null
          rsa_pin?: string | null
          start_date?: string | null
          tenant_id?: string
          tin?: string | null
          transport?: number
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      payroll_runs: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          employees: number
          gross: number
          id: string
          itf: number
          net: number
          nhf: number
          nsitf: number
          paid_at: string | null
          paid_by: string | null
          paye: number
          payment_date: string | null
          payment_reference: string | null
          pension_employee: number
          pension_employer: number
          period: string
          prepared_at: string
          prepared_by: string | null
          settings: Json
          status: string
          submitted_at: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          employees?: number
          gross?: number
          id?: string
          itf?: number
          net?: number
          nhf?: number
          nsitf?: number
          paid_at?: string | null
          paid_by?: string | null
          paye?: number
          payment_date?: string | null
          payment_reference?: string | null
          pension_employee?: number
          pension_employer?: number
          period: string
          prepared_at?: string
          prepared_by?: string | null
          settings?: Json
          status?: string
          submitted_at?: string | null
          tenant_id: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          created_at?: string
          employees?: number
          gross?: number
          id?: string
          itf?: number
          net?: number
          nhf?: number
          nsitf?: number
          paid_at?: string | null
          paid_by?: string | null
          paye?: number
          payment_date?: string | null
          payment_reference?: string | null
          pension_employee?: number
          pension_employer?: number
          period?: string
          prepared_at?: string
          prepared_by?: string | null
          settings?: Json
          status?: string
          submitted_at?: string | null
          tenant_id?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
        }
        Relationships: []
      }
      payroll_lines: {
        Row: {
          account_number: string | null
          annual_chargeable: number
          annual_tax: number
          bank_name: string | null
          basic: number
          employee_number: string | null
          gross: number
          housing: number
          id: string
          itf: number
          job_title: string | null
          name: string
          net: number
          nhf: number
          nhf_enabled: boolean
          nhf_number: string | null
          nsitf: number
          other_allowances: number
          other_reliefs: number
          paye: number
          pension_employee: number
          pension_employer: number
          pension_enabled: boolean
          pension_pfa: string | null
          rent_relief: number
          role: string
          rsa_pin: string | null
          run_id: string
          tenant_id: string
          tin: string | null
          transport: number
          user_id: string
        }
        Insert: {
          account_number?: string | null
          annual_chargeable: number
          annual_tax: number
          bank_name?: string | null
          basic: number
          employee_number?: string | null
          gross: number
          housing: number
          id?: string
          itf: number
          job_title?: string | null
          name: string
          net: number
          nhf: number
          nhf_enabled: boolean
          nhf_number?: string | null
          nsitf: number
          other_allowances: number
          other_reliefs: number
          paye: number
          pension_employee: number
          pension_employer: number
          pension_enabled: boolean
          pension_pfa?: string | null
          rent_relief: number
          role: string
          rsa_pin?: string | null
          run_id: string
          tenant_id: string
          tin?: string | null
          transport: number
          user_id: string
        }
        Update: {
          account_number?: string | null
          annual_chargeable?: number
          annual_tax?: number
          bank_name?: string | null
          basic?: number
          employee_number?: string | null
          gross?: number
          housing?: number
          id?: string
          itf?: number
          job_title?: string | null
          name?: string
          net?: number
          nhf?: number
          nhf_enabled?: boolean
          nhf_number?: string | null
          nsitf?: number
          other_allowances?: number
          other_reliefs?: number
          paye?: number
          pension_employee?: number
          pension_employer?: number
          pension_enabled?: boolean
          pension_pfa?: string | null
          rent_relief?: number
          role?: string
          rsa_pin?: string | null
          run_id?: string
          tenant_id?: string
          tin?: string | null
          transport?: number
          user_id?: string
        }
        Relationships: []
      }
      unallocated_transfers: {
        Row: {
          amount: number
          customer_id: string | null
          id: string
          note: string | null
          payer_name: string | null
          payment_id: string | null
          received_date: string
          recorded_at: string
          recorded_by: string | null
          reference: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          tenant_id: string
          void_reason: string | null
        }
        Insert: {
          amount: number
          customer_id?: string | null
          id?: string
          note?: string | null
          payer_name?: string | null
          payment_id?: string | null
          received_date: string
          recorded_at?: string
          recorded_by?: string | null
          reference: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          tenant_id: string
          void_reason?: string | null
        }
        Update: {
          amount?: number
          customer_id?: string | null
          id?: string
          note?: string | null
          payer_name?: string | null
          payment_id?: string | null
          received_date?: string
          recorded_at?: string
          recorded_by?: string | null
          reference?: string
          resolved_at?: string | null
          resolved_by?: string | null
          status?: string
          tenant_id?: string
          void_reason?: string | null
        }
        Relationships: []
      }
      activities: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          emergency: boolean | null
          entity: string
          entity_id: string | null
          id: string
          metadata: Json | null
          subject: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          emergency?: boolean | null
          entity: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
          subject: string
          tenant_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          emergency?: boolean | null
          entity?: string
          entity_id?: string | null
          id?: string
          metadata?: Json | null
          subject?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      approval_requests: {
        Row: {
          applied_at: string | null
          batch_number: string | null
          branch_id: string | null
          created_at: string
          emergency: boolean | null
          emergency_reason: string | null
          expiry_date: string | null
          id: string
          member_data: Json | null
          note: string | null
          product_id: string | null
          quantity: number | null
          rejection_reason: string | null
          requested_at: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          batch_number?: string | null
          branch_id?: string | null
          created_at?: string
          emergency?: boolean | null
          emergency_reason?: string | null
          expiry_date?: string | null
          id?: string
          member_data?: Json | null
          note?: string | null
          product_id?: string | null
          quantity?: number | null
          rejection_reason?: string | null
          requested_at: string
          requested_by: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tenant_id: string
          type: string
          updated_at?: string
        }
        Update: {
          applied_at?: string | null
          batch_number?: string | null
          branch_id?: string | null
          created_at?: string
          emergency?: boolean | null
          emergency_reason?: string | null
          expiry_date?: string | null
          id?: string
          member_data?: Json | null
          note?: string | null
          product_id?: string | null
          quantity?: number | null
          rejection_reason?: string | null
          requested_at?: string
          requested_by?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tenant_id?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approval_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approval_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      branches: {
        Row: {
          address: string
          code: string
          created_at: string
          email: string
          id: string
          location: string
          manager_id: string | null
          name: string
          phone: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          code: string
          created_at?: string
          email: string
          id?: string
          location: string
          manager_id?: string | null
          name: string
          phone: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string
          code?: string
          created_at?: string
          email?: string
          id?: string
          location?: string
          manager_id?: string | null
          name?: string
          phone?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "branches_manager_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "branches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_orders: {
        Row: {
          visit_id: string | null
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          rep_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          visit_id?: string | null
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          code: string
          created_at?: string
          customer_id: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id?: string
          note?: string | null
          rep_id: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          visit_id?: string | null
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id?: string
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          code?: string
          created_at?: string
          customer_id?: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id?: string
          note?: string | null
          rep_id?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_orders_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_cancelled_by_fkey"
            columns: ["cancelled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_fulfilled_by_fkey"
            columns: ["fulfilled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_payments: {
        Row: {
          remitted_at: string | null
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          remitted_at?: string | null
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          amount: number
          branch_id: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          customer_id: string
          decline_reason?: string | null
          declined_at?: string | null
          declined_by?: string | null
          id?: string
          manager_id: string
          method: string
          note?: string | null
          order_id?: string | null
          payment_date: string
          proof_name?: string | null
          received_by: string
          reference?: string | null
          status?: string
          submitted_at: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          remitted_at?: string | null
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          amount?: number
          branch_id?: string
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          customer_id?: string
          decline_reason?: string | null
          declined_at?: string | null
          declined_by?: string | null
          id?: string
          manager_id?: string
          method?: string
          note?: string | null
          order_id?: string | null
          payment_date?: string
          proof_name?: string | null
          received_by?: string
          reference?: string | null
          status?: string
          submitted_at?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_payments_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_declined_by_fkey"
            columns: ["declined_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_visits: {
        Row: {
          branch_id: string | null
          check_in_accuracy: number | null
          check_in_at: string
          check_in_lat: number | null
          check_in_lng: number | null
          auto_closed: boolean
          check_in_device_at: string | null
          check_in_received_at: string
          check_out_device_at: string | null
          check_out_received_at: string | null
          check_out_at: string | null
          check_out_lat: number | null
          check_out_lng: number | null
          created_at: string
          customer_id: string
          id: string
          note: string | null
          outcome: string | null
          rep_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          check_in_accuracy?: number | null
          check_in_at: string
          check_in_lat?: number | null
          check_in_lng?: number | null
          auto_closed?: boolean
          check_in_device_at?: string | null
          check_in_received_at?: string
          check_out_device_at?: string | null
          check_out_received_at?: string | null
          check_out_at?: string | null
          check_out_lat?: number | null
          check_out_lng?: number | null
          created_at?: string
          customer_id: string
          id?: string
          note?: string | null
          outcome?: string | null
          rep_id: string
          tenant_id: string
        }
        Update: {
          branch_id?: string | null
          check_in_accuracy?: number | null
          check_in_at?: string
          check_in_lat?: number | null
          check_in_lng?: number | null
          auto_closed?: boolean
          check_in_device_at?: string | null
          check_in_received_at?: string
          check_out_device_at?: string | null
          check_out_received_at?: string | null
          check_out_at?: string | null
          check_out_lat?: number | null
          check_out_lng?: number | null
          created_at?: string
          customer_id?: string
          id?: string
          note?: string | null
          outcome?: string | null
          rep_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_visits_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_visits_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_visits_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_visits_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string
          assigned_rep_id: string | null
          branch_id: string | null
          channel: string
          contact_person: string
          created_at: string
          created_by: string
          credit_limit: number | null
          email: string | null
          id: string
          name: string
          phone: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          address: string
          assigned_rep_id?: string | null
          branch_id?: string | null
          channel?: string
          contact_person: string
          created_at?: string
          created_by: string
          credit_limit?: number | null
          email?: string | null
          id?: string
          name: string
          phone: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          address?: string
          assigned_rep_id?: string | null
          branch_id?: string | null
          channel?: string
          contact_person?: string
          created_at?: string
          created_by?: string
          credit_limit?: number | null
          email?: string | null
          id?: string
          name?: string
          phone?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_assigned_rep_id_fkey"
            columns: ["assigned_rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customers_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      demo_account_switches: {
        Row: {
          caller_id: string
          completed_at: string | null
          created_at: string
          id: string
          owner_id: string
          target_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          caller_id: string
          completed_at?: string | null
          created_at?: string
          id: string
          owner_id: string
          target_id: string
          tenant_id: string
        }
        Update: {
          caller_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          owner_id?: string
          target_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "demo_account_switches_caller_id_fkey"
            columns: ["caller_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demo_account_switches_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demo_account_switches_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demo_account_switches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          branch_id: string | null
          category: string
          created_at: string
          description: string
          expense_date: string
          id: string
          manager_id: string | null
          note: string | null
          owner_id: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id?: string | null
          category: string
          created_at?: string
          description: string
          expense_date: string
          id: string
          manager_id?: string | null
          note?: string | null
          owner_id?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          branch_id?: string | null
          category?: string
          created_at?: string
          description?: string
          expense_date?: string
          id?: string
          manager_id?: string | null
          note?: string | null
          owner_id?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "expenses_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          branch_id: string
          created_at: string
          id: string
          note: string | null
          performed_by: string
          product_id: string
          quantity: number
          reference_id: string | null
          reference_type: string | null
          tenant_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          created_at?: string
          id?: string
          note?: string | null
          performed_by: string
          product_id: string
          quantity: number
          reference_id?: string | null
          reference_type?: string | null
          tenant_id: string
          type: string
        }
        Update: {
          branch_id?: string
          created_at?: string
          id?: string
          note?: string | null
          performed_by?: string
          product_id?: string
          quantity?: number
          reference_id?: string | null
          reference_type?: string | null
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_performed_by_fkey"
            columns: ["performed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_records: {
        Row: {
          branch_id: string
          id: string
          last_updated: string
          low_stock_threshold: number
          product_id: string
          quantity_on_hand: number
          quantity_reserved: number
          reorder_level: number
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          id?: string
          last_updated?: string
          low_stock_threshold?: number
          product_id: string
          quantity_on_hand?: number
          quantity_reserved?: number
          reorder_level?: number
          tenant_id: string
        }
        Update: {
          branch_id?: string
          id?: string
          last_updated?: string
          low_stock_threshold?: number
          product_id?: string
          quantity_on_hand?: number
          quantity_reserved?: number
          reorder_level?: number
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_records_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_records_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_records_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      manager_remittances: {
        Row: {
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          expense_amount: number
          expense_ids: NonNullable<Json>
          id: string
          manager_id: string
          net_remittance_due: number
          note: string | null
          outstanding_amount: number
          payment_ids: NonNullable<Json>
          period: string
          status: string
          submitted_at: string | null
          tenant_id: string
          total_received: number
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          cash_amount?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decline_reason?: string | null
          declined_at?: string | null
          declined_by?: string | null
          expense_amount: number
          expense_ids?: NonNullable<Json>
          id?: string
          manager_id: string
          net_remittance_due: number
          note?: string | null
          outstanding_amount?: number
          payment_ids?: NonNullable<Json>
          period: string
          status?: string
          submitted_at?: string | null
          tenant_id: string
          total_received: number
          transfer_amount?: number
          transfer_reference?: string | null
          updated_at?: string
        }
        Update: {
          branch_id?: string
          cash_amount?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decline_reason?: string | null
          declined_at?: string | null
          declined_by?: string | null
          expense_amount?: number
          expense_ids?: NonNullable<Json>
          id?: string
          manager_id?: string
          net_remittance_due?: number
          note?: string | null
          outstanding_amount?: number
          payment_ids?: NonNullable<Json>
          period?: string
          status?: string
          submitted_at?: string | null
          tenant_id?: string
          total_received?: number
          transfer_amount?: number
          transfer_reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manager_remittances_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_remittances_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_remittances_declined_by_fkey"
            columns: ["declined_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_remittances_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manager_remittances_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          entity_id: string
          entity_type: string
          id: string
          message: string
          read_at: string | null
          recipient_id: string
          tenant_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          entity_id: string
          entity_type: string
          id?: string
          message: string
          read_at?: string | null
          recipient_id: string
          tenant_id: string
          type: string
        }
        Update: {
          created_at?: string
          entity_id?: string
          entity_type?: string
          id?: string
          message?: string
          read_at?: string | null
          recipient_id?: string
          tenant_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      onboarding_files: {
        Row: {
          cloudinary_public_id: string
          cloudinary_url: string
          file_name: string
          file_size: number
          file_type: string
          id: string
          mime_type: string
          onboarding_id: string
          uploaded_at: string
        }
        ComputedFields: never
        Insert: {
          cloudinary_public_id: string
          cloudinary_url: string
          file_name: string
          file_size: number
          file_type: string
          id?: string
          mime_type: string
          onboarding_id: string
          uploaded_at?: string
        }
        Update: {
          cloudinary_public_id?: string
          cloudinary_url?: string
          file_name?: string
          file_size?: number
          file_type?: string
          id?: string
          mime_type?: string
          onboarding_id?: string
          uploaded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_files_onboarding_id_fkey"
            columns: ["onboarding_id"]
            isOneToOne: false
            referencedRelation: "onboardings"
            referencedColumns: ["id"]
          },
        ]
      }
      onboardings: {
        Row: {
          activated_at: string | null
          assigned_branch_id: string | null
          assigned_role: string | null
          correction_note: string | null
          created_at: string
          created_by: string | null
          data: NonNullable<Json>
          department: string
          employee_id: string
          guarantor_decided_at: string | null
          guarantor_decision: string | null
          guarantor_decision_reason: string | null
          guarantor_response: Json | null
          guarantor_status: string
          guarantor_token: string | null
          id: string
          job_title: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          start_date: string
          status: string
          step: number
          submitted_at: string | null
          submitter_email: string | null
          team_invite_id: string | null
          tenant_id: string
          token_expires_at: string
          token_hash: string
          token_revoked: boolean
          updated_at: string
          used_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          assigned_branch_id?: string | null
          assigned_role?: string | null
          correction_note?: string | null
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          department: string
          employee_id: string
          guarantor_decided_at?: string | null
          guarantor_decision?: string | null
          guarantor_decision_reason?: string | null
          guarantor_response?: Json | null
          guarantor_status?: string
          guarantor_token?: string | null
          id?: string
          job_title: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date: string
          status?: string
          step?: number
          submitted_at?: string | null
          submitter_email?: string | null
          team_invite_id?: string | null
          tenant_id: string
          token_expires_at: string
          token_hash: string
          token_revoked?: boolean
          updated_at?: string
          used_at?: string | null
          user_id?: string | null
        }
        Update: {
          activated_at?: string | null
          assigned_branch_id?: string | null
          assigned_role?: string | null
          correction_note?: string | null
          created_at?: string
          created_by?: string | null
          data?: NonNullable<Json>
          department?: string
          employee_id?: string
          guarantor_decided_at?: string | null
          guarantor_decision?: string | null
          guarantor_decision_reason?: string | null
          guarantor_response?: Json | null
          guarantor_status?: string
          guarantor_token?: string | null
          id?: string
          job_title?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          start_date?: string
          status?: string
          step?: number
          submitted_at?: string | null
          submitter_email?: string | null
          team_invite_id?: string | null
          tenant_id?: string
          token_expires_at?: string
          token_hash?: string
          token_revoked?: boolean
          updated_at?: string
          used_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "onboardings_assigned_branch_id_fkey"
            columns: ["assigned_branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboardings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboardings_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboardings_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "onboardings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      order_price_changes: {
        Row: {
          branch_id: string
          changed_by: string
          created_at: string
          id: string
          list_price: number
          new_price: number
          old_price: number
          order_id: string
          product_id: string
          quantity: number
          reason: string
          rep_id: string
          sale_id: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id: string
          changed_by: string
          created_at?: string
          id?: string
          list_price: number
          new_price: number
          old_price: number
          order_id: string
          product_id: string
          quantity: number
          reason: string
          rep_id: string
          sale_id: string
          tenant_id: string
        }
        Update: {
          branch_id?: string
          changed_by?: string
          created_at?: string
          id?: string
          list_price?: number
          new_price?: number
          old_price?: number
          order_id?: string
          product_id?: string
          quantity?: number
          reason?: string
          rep_id?: string
          sale_id?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_price_changes_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_price_changes_changed_by_fkey"
            columns: ["changed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_price_changes_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_price_changes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_price_changes_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_price_changes_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_price_changes_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      owner_remittances: {
        Row: {
          amount: number
          created_at: string
          created_by: string
          id: string
          note: string | null
          payee_name: string
          payee_type: string
          payment_method: string
          purpose: string
          reference: string | null
          remittance_date: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          created_by: string
          id: string
          note?: string | null
          payee_name: string
          payee_type: string
          payment_method: string
          purpose: string
          reference?: string | null
          remittance_date: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          created_at?: string
          created_by?: string
          id?: string
          note?: string | null
          payee_name?: string
          payee_type?: string
          payment_method?: string
          purpose?: string
          reference?: string | null
          remittance_date?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "owner_remittances_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "owner_remittances_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          note: string | null
          payment_date: string
          period: string
          proof_name: string | null
          sales_rep_id: string
          status: string
          submitted_at: string
          tenant_id: string
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id: string
          cash_amount?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decline_reason?: string | null
          declined_at?: string | null
          declined_by?: string | null
          id: string
          manager_id: string
          note?: string | null
          payment_date?: string
          period: string
          proof_name?: string | null
          sales_rep_id: string
          status?: string
          submitted_at: string
          tenant_id: string
          transfer_amount?: number
          transfer_reference?: string | null
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          branch_id?: string
          cash_amount?: number
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          decline_reason?: string | null
          declined_at?: string | null
          declined_by?: string | null
          id?: string
          manager_id?: string
          note?: string | null
          payment_date?: string
          period?: string
          proof_name?: string | null
          sales_rep_id?: string
          status?: string
          submitted_at?: string
          tenant_id?: string
          transfer_amount?: number
          transfer_reference?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_declined_by_fkey"
            columns: ["declined_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_sales_rep_id_fkey"
            columns: ["sales_rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: string
          created_at: string
          description: string | null
          id: string
          low_stock_threshold: number
          name: string
          product_type: string
          promo_source_id: string | null
          sku: string
          status: string
          tenant_id: string
          unit: string
          unit_cost: number | null
          unit_price: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          description?: string | null
          id?: string
          low_stock_threshold?: number
          name: string
          product_type?: string
          promo_source_id?: string | null
          sku: string
          status?: string
          tenant_id: string
          unit?: string
          unit_cost?: number | null
          unit_price: number
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          description?: string | null
          id?: string
          low_stock_threshold?: number
          name?: string
          product_type?: string
          promo_source_id?: string | null
          sku?: string
          status?: string
          tenant_id?: string
          unit?: string
          unit_cost?: number | null
          unit_price?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_promo_source_id_fkey"
            columns: ["promo_source_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      report_requests: {
        Row: {
          branch_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          note: string | null
          period_from: string
          period_to: string
          rejection_reason: string | null
          report_type: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          note?: string | null
          period_from: string
          period_to: string
          rejection_reason?: string | null
          report_type: string
          requested_by: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tenant_id: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          expires_at?: string | null
          id?: string
          note?: string | null
          period_from?: string
          period_to?: string
          rejection_reason?: string | null
          report_type?: string
          requested_by?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_requests_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_requests_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      sales: {
        Row: {
          awaiting_delivery: boolean
          delivered_at: string | null
          branch_id: string
          code: string
          created_at: string
          customer_id: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          exchange_id: string | null
          id: string
          is_promo: boolean
          line_total: number | null
          money_confirmed_at: string | null
          money_confirmed_by: string | null
          money_decline_reason: string | null
          money_status: string | null
          order_id: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock: number
          quantity_returned: number
          sale_date: string
          sales_rep_id: string
          status: string
          tenant_id: string
          unit_price: number
          updated_at: string
          walk_in_name: string | null
          walk_in_phone: string | null
        }
        ComputedFields: never
        Insert: {
          awaiting_delivery?: boolean
          delivered_at?: string | null
          branch_id: string
          code: string
          created_at?: string
          customer_id?: string | null
          discount_amount?: number
          discount_type?: string | null
          discount_value?: number | null
          exchange_id?: string | null
          id?: string
          is_promo?: boolean
          line_total?: never
          money_confirmed_at?: string | null
          money_confirmed_by?: string | null
          money_decline_reason?: string | null
          money_status?: string | null
          order_id?: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock?: number
          quantity_returned?: number
          sale_date: string
          sales_rep_id: string
          status?: string
          tenant_id: string
          unit_price: number
          updated_at?: string
          walk_in_name?: string | null
          walk_in_phone?: string | null
        }
        Update: {
          awaiting_delivery?: boolean
          delivered_at?: string | null
          branch_id?: string
          code?: string
          created_at?: string
          customer_id?: string | null
          discount_amount?: number
          discount_type?: string | null
          discount_value?: number | null
          exchange_id?: string | null
          id?: string
          is_promo?: boolean
          line_total?: never
          money_confirmed_at?: string | null
          money_confirmed_by?: string | null
          money_decline_reason?: string | null
          money_status?: string | null
          order_id?: string | null
          product_id?: string
          quantity?: number
          quantity_from_rep_stock?: number
          quantity_returned?: number
          sale_date?: string
          sales_rep_id?: string
          status?: string
          tenant_id?: string
          unit_price?: number
          updated_at?: string
          walk_in_name?: string | null
          walk_in_phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sales_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_exchange_id_fkey"
            columns: ["exchange_id"]
            isOneToOne: false
            referencedRelation: "stock_exchanges"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_sales_rep_id_fkey"
            columns: ["sales_rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sales_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_batches: {
        Row: {
          batch_number: string
          branch_id: string
          expiry_date: string
          id: string
          product_id: string
          quantity_received: number
          quantity_remaining: number
          received_at: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          batch_number: string
          branch_id: string
          expiry_date: string
          id?: string
          product_id: string
          quantity_received: number
          quantity_remaining: number
          received_at?: string
          tenant_id: string
        }
        Update: {
          batch_number?: string
          branch_id?: string
          expiry_date?: string
          id?: string
          product_id?: string
          quantity_received?: number
          quantity_remaining?: number
          received_at?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_exchanges: {
        Row: {
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          rep_id: string
          replacement_product_id: string
          replacement_quantity: number
          replacement_sale_id: string | null
          replacement_value: number | null
          requested_at: string
          return_quantity: number
          returned_product_id: string
          returned_value: number | null
          sale_id: string
          status: string
          tenant_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          approved_at?: string | null
          approved_by?: string | null
          branch_id: string
          customer_id: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id: string
          reason: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          rep_id: string
          replacement_product_id: string
          replacement_quantity: number
          replacement_sale_id?: string | null
          replacement_value?: number | null
          requested_at?: string
          return_quantity: number
          returned_product_id: string
          returned_value?: number | null
          sale_id: string
          status?: string
          tenant_id: string
        }
        Update: {
          acknowledged_at?: string | null
          approved_at?: string | null
          approved_by?: string | null
          branch_id?: string
          customer_id?: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id?: string
          reason?: string
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          rep_id?: string
          replacement_product_id?: string
          replacement_quantity?: number
          replacement_sale_id?: string | null
          replacement_value?: number | null
          requested_at?: string
          return_quantity?: number
          returned_product_id?: string
          returned_value?: number | null
          sale_id?: string
          status?: string
          tenant_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_exchanges_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_fulfilled_by_fkey"
            columns: ["fulfilled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_rejected_by_fkey"
            columns: ["rejected_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_replacement_product_id_fkey"
            columns: ["replacement_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_replacement_sale_id_fkey"
            columns: ["replacement_sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_returned_product_id_fkey"
            columns: ["returned_product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_sale_id_fkey"
            columns: ["sale_id"]
            isOneToOne: false
            referencedRelation: "sales"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_exchanges_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_requests: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          approved_at: string | null
          approved_by: string | null
          batch_id: string | null
          branch_id: string
          created_at: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          priority: string
          processed_by: string | null
          product_id: string
          quantity_approved: number | null
          quantity_fulfilled: number | null
          quantity_requested: number
          rejected_at: string | null
          rejection_reason: string | null
          rep_id: string
          requested_at: string
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          batch_id?: string | null
          branch_id: string
          created_at?: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id: string
          note?: string | null
          priority?: string
          processed_by?: string | null
          product_id: string
          quantity_approved?: number | null
          quantity_fulfilled?: number | null
          quantity_requested: number
          rejected_at?: string | null
          rejection_reason?: string | null
          rep_id: string
          requested_at: string
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          approved_at?: string | null
          approved_by?: string | null
          batch_id?: string | null
          branch_id?: string
          created_at?: string
          fulfilled_at?: string | null
          fulfilled_by?: string | null
          id?: string
          note?: string | null
          priority?: string
          processed_by?: string | null
          product_id?: string
          quantity_approved?: number | null
          quantity_fulfilled?: number | null
          quantity_requested?: number
          rejected_at?: string | null
          rejection_reason?: string | null
          rep_id?: string
          requested_at?: string
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_requests_acknowledged_by_fkey"
            columns: ["acknowledged_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_fulfilled_by_fkey"
            columns: ["fulfilled_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_processed_by_fkey"
            columns: ["processed_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_rep_id_fkey"
            columns: ["rep_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_requests_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      targets: {
        Row: {
          amount: number
          branch_id: string
          created_at: string
          id: string
          month: string
          scope: string
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          branch_id: string
          created_at?: string
          id?: string
          month: string
          scope: string
          tenant_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          branch_id?: string
          created_at?: string
          id?: string
          month?: string
          scope?: string
          tenant_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "targets_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "targets_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "targets_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      team_invites: {
        Row: {
          branch_id: string | null
          created_at: string
          email: string
          expires_at: string
          first_name: string
          id: string
          invited_by: string
          last_name: string
          phone: string | null
          revoked_at: string | null
          role: string
          tenant_id: string
          token_hash: string
          used_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          email: string
          expires_at?: string
          first_name: string
          id?: string
          invited_by: string
          last_name?: string
          phone?: string | null
          revoked_at?: string | null
          role: string
          tenant_id: string
          token_hash: string
          used_at?: string | null
          user_id?: string | null
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          first_name?: string
          id?: string
          invited_by?: string
          last_name?: string
          phone?: string | null
          revoked_at?: string | null
          role?: string
          tenant_id?: string
          token_hash?: string
          used_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_invites_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invites_invited_by_fkey"
            columns: ["invited_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invites_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_invites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      tenants: {
        Row: {
          business_email: string
          created_at: string
          currency: string
          expiry_alert_months: number
          id: string
          legal_name: string
          max_rep_discount_percent: number | null
          name: string
          phone: string
          plan: string
          reference_date: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          business_email: string
          created_at?: string
          currency?: string
          expiry_alert_months?: number
          id?: string
          legal_name: string
          max_rep_discount_percent?: number | null
          name: string
          phone: string
          plan?: string
          reference_date?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          business_email?: string
          created_at?: string
          currency?: string
          expiry_alert_months?: number
          id?: string
          legal_name?: string
          max_rep_discount_percent?: number | null
          name?: string
          phone?: string
          plan?: string
          reference_date?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_preferences: {
        Row: {
          date_format: string
          default_report_period: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          date_format?: string
          default_report_period?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          date_format?: string
          default_report_period?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_preferences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          branch_id: string | null
          created_at: string
          deactivated_at: string | null
          email: string
          first_name: string
          id: string
          joined_at: string
          last_name: string
          manager_id: string | null
          phone: string | null
          role: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          branch_id?: string | null
          created_at?: string
          deactivated_at?: string | null
          email: string
          first_name: string
          id: string
          joined_at?: string
          last_name: string
          manager_id?: string | null
          phone?: string | null
          role?: string | null
          status?: string
          tenant_id: string
          updated_at?: string
        }
        Update: {
          branch_id?: string | null
          created_at?: string
          deactivated_at?: string | null
          email?: string
          first_name?: string
          id?: string
          joined_at?: string
          last_name?: string
          manager_id?: string | null
          phone?: string | null
          role?: string | null
          status?: string
          tenant_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "users_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "users_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "users_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      expiring_stock: {
        Row: {
          batch_number: string | null
          branch_id: string | null
          branch_name: string | null
          days_until_expiry: number | null
          expiry_alert_months: number | null
          expiry_date: string | null
          id: string | null
          product_id: string | null
          product_name: string | null
          quantity_remaining: number | null
          received_at: string | null
          sku: string | null
          tenant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "stock_batches_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_batches_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
      low_stock_items: {
        Row: {
          available_quantity: number | null
          branch_id: string | null
          branch_name: string | null
          id: string | null
          last_updated: string | null
          low_stock_threshold: number | null
          product_id: string | null
          product_name: string | null
          quantity_on_hand: number | null
          quantity_reserved: number | null
          sku: string | null
          tenant_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "inventory_records_branch_id_fkey"
            columns: ["branch_id"]
            isOneToOne: false
            referencedRelation: "branches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_records_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_records_tenant_id_fkey"
            columns: ["tenant_id"]
            isOneToOne: false
            referencedRelation: "tenants"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      save_tax_settings: {
        Args: { p_settings: Json }
        Returns: {
          cit_rate: number
          dev_levy_rate: number
          itf_applies: boolean
          itf_rate: number
          minimum_wage_monthly: number
          nhf_rate: number
          nsitf_rate: number
          paye_bands: Json
          paye_state: string
          pension_employee_rate: number
          pension_employer_rate: number
          prices_include_vat: boolean
          rc_number: string | null
          rent_relief_cap: number
          rent_relief_rate: number
          small_assets_limit: number
          small_turnover_limit: number
          tax_office: string | null
          tenant_id: string
          tin: string | null
          updated_at: string
          updated_by: string | null
          vat_rate: number
          vat_registered: boolean
          year_end_month: number
        }
      }
      save_tax_year_inputs: {
        Args: { p_year: number; p_fixed_assets: number; p_capital_allowances: number; p_other_income: number; p_addbacks: number; p_other_deductions: number; p_wht_credits: number; p_note: string }
        Returns: {
          addbacks: number
          capital_allowances: number
          fixed_assets: number
          note: string | null
          other_deductions: number
          other_income: number
          tenant_id: string
          updated_at: string
          updated_by: string | null
          wht_credits: number
          year: number
        }
      }
      classify_expense_tax: {
        Args: { p_expense_id: string; p_vat_amount: number; p_wht_rate: number; p_payee_name: string; p_payee_tin: string; p_deductible: boolean }
        Returns: {
          deductible: boolean
          expense_id: string
          payee_name: string | null
          payee_tin: string | null
          tenant_id: string
          updated_at: string
          updated_by: string | null
          vat_amount: number
          wht_amount: number
          wht_rate: number
        }
      }
      save_employee_pay: {
        Args: { p_user_id: string; p_profile: Json }
        Returns: {
          account_number: string | null
          active: boolean
          annual_rent: number
          bank_name: string | null
          basic: number
          employee_number: string | null
          housing: number
          job_title: string | null
          nhf_enabled: boolean
          nhf_number: string | null
          other_allowances: number
          other_reliefs: number
          pension_enabled: boolean
          pension_pfa: string | null
          rsa_pin: string | null
          start_date: string | null
          tenant_id: string
          tin: string | null
          transport: number
          updated_at: string
          updated_by: string | null
          user_id: string
        }
      }
      prepare_payroll_run: {
        Args: { p_period: string; p_idempotency_key?: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          employees: number
          gross: number
          id: string
          itf: number
          net: number
          nhf: number
          nsitf: number
          paid_at: string | null
          paid_by: string | null
          paye: number
          payment_date: string | null
          payment_reference: string | null
          pension_employee: number
          pension_employer: number
          period: string
          prepared_at: string
          prepared_by: string | null
          settings: Json
          status: string
          submitted_at: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
      }
      submit_payroll_run: {
        Args: { p_run_id: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          employees: number
          gross: number
          id: string
          itf: number
          net: number
          nhf: number
          nsitf: number
          paid_at: string | null
          paid_by: string | null
          paye: number
          payment_date: string | null
          payment_reference: string | null
          pension_employee: number
          pension_employer: number
          period: string
          prepared_at: string
          prepared_by: string | null
          settings: Json
          status: string
          submitted_at: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
      }
      approve_payroll_run: {
        Args: { p_run_id: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          employees: number
          gross: number
          id: string
          itf: number
          net: number
          nhf: number
          nsitf: number
          paid_at: string | null
          paid_by: string | null
          paye: number
          payment_date: string | null
          payment_reference: string | null
          pension_employee: number
          pension_employer: number
          period: string
          prepared_at: string
          prepared_by: string | null
          settings: Json
          status: string
          submitted_at: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
      }
      mark_payroll_paid: {
        Args: { p_run_id: string; p_payment_date: string; p_reference: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          employees: number
          gross: number
          id: string
          itf: number
          net: number
          nhf: number
          nsitf: number
          paid_at: string | null
          paid_by: string | null
          paye: number
          payment_date: string | null
          payment_reference: string | null
          pension_employee: number
          pension_employer: number
          period: string
          prepared_at: string
          prepared_by: string | null
          settings: Json
          status: string
          submitted_at: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
      }
      void_payroll_run: {
        Args: { p_run_id: string; p_reason: string }
        Returns: {
          approved_at: string | null
          approved_by: string | null
          created_at: string
          employees: number
          gross: number
          id: string
          itf: number
          net: number
          nhf: number
          nsitf: number
          paid_at: string | null
          paid_by: string | null
          paye: number
          payment_date: string | null
          payment_reference: string | null
          pension_employee: number
          pension_employer: number
          period: string
          prepared_at: string
          prepared_by: string | null
          settings: Json
          status: string
          submitted_at: string | null
          tenant_id: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
        }
      }
      record_unallocated_transfer: {
        Args: { p_amount: number; p_received_date: string; p_payer_name: string; p_reference: string; p_note: string; p_idempotency_key?: string }
        Returns: {
          amount: number
          customer_id: string | null
          id: string
          note: string | null
          payer_name: string | null
          payment_id: string | null
          received_date: string
          recorded_at: string
          recorded_by: string | null
          reference: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          tenant_id: string
          void_reason: string | null
        }
      }
      match_unallocated_transfer: {
        Args: { p_transfer_id: string; p_customer_id: string }
        Returns: {
          amount: number
          customer_id: string | null
          id: string
          note: string | null
          payer_name: string | null
          payment_id: string | null
          received_date: string
          recorded_at: string
          recorded_by: string | null
          reference: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          tenant_id: string
          void_reason: string | null
        }
      }
      void_unallocated_transfer: {
        Args: { p_transfer_id: string; p_reason: string }
        Returns: {
          amount: number
          customer_id: string | null
          id: string
          note: string | null
          payer_name: string | null
          payment_id: string | null
          received_date: string
          recorded_at: string
          recorded_by: string | null
          reference: string
          resolved_at: string | null
          resolved_by: string | null
          status: string
          tenant_id: string
          void_reason: string | null
        }
      }
      confirm_money_batch: {
        Args: { p_payment_ids: string[] | null; p_walk_in_order_ids: string[] | null; p_idempotency_key?: string }
        Returns: Json
      }
      payroll_run_is_paid: {
        Args: { p_run_id: string }
        Returns: boolean
      }
      has_own_payslip: {
        Args: { p_run_id: string }
        Returns: boolean
      }
      acknowledge_customer_order: {
        Args: { p_order_id: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          rep_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      acknowledge_customer_payment: {
        Args: {
          p_payment_id: string
          p_proof_name: string
          p_transfer_reference: string
        }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      acknowledge_exchange: {
        Args: { p_exchange_id: string }
        Returns: {
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          rep_id: string
          replacement_product_id: string
          replacement_quantity: number
          replacement_sale_id: string | null
          replacement_value: number | null
          requested_at: string
          return_quantity: number
          returned_product_id: string
          returned_value: number | null
          sale_id: string
          status: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_exchanges"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      acknowledge_payment: {
        Args: {
          p_payment_id: string
          p_proof_name: string
          p_transfer_reference: string
        }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          note: string | null
          payment_date: string
          period: string
          proof_name: string | null
          sales_rep_id: string
          status: string
          submitted_at: string
          tenant_id: string
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_sale_promo: {
        Args: { p_items: Json; p_sale_id: string }
        Returns: {
          branch_id: string
          code: string
          created_at: string
          customer_id: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          exchange_id: string | null
          id: string
          is_promo: boolean
          line_total: number | null
          order_id: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock: number
          quantity_returned: number
          sale_date: string
          sales_rep_id: string
          status: string
          tenant_id: string
          unit_price: number
          updated_at: string
          walk_in_name: string | null
          walk_in_phone: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      add_stock: {
        Args: {
          p_batch_number: string
          p_branch_id: string
          p_emergency: boolean
          p_emergency_reason: string
          p_expiry_date: string
          p_idempotency_key?: string
          p_note: string
          p_product_id: string
          p_quantity: number
        }
        Returns: {
          applied_at: string | null
          batch_number: string | null
          branch_id: string | null
          created_at: string
          emergency: boolean | null
          emergency_reason: string | null
          expiry_date: string | null
          id: string
          member_data: Json | null
          note: string | null
          product_id: string | null
          quantity: number | null
          rejection_reason: string | null
          requested_at: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
          type: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "approval_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      adjust_stock: {
        Args: {
          p_counted_quantity: number
          p_inventory_id: string
          p_reason: string
        }
        Returns: {
          branch_id: string
          id: string
          last_updated: string
          low_stock_threshold: number
          product_id: string
          quantity_on_hand: number
          quantity_reserved: number
          reorder_level: number
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "inventory_records"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      apply_sale_discount: {
        Args: {
          p_discount_type: string
          p_discount_value: number
          p_sale_id: string
        }
        Returns: {
          branch_id: string
          code: string
          created_at: string
          customer_id: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          exchange_id: string | null
          id: string
          is_promo: boolean
          line_total: number | null
          order_id: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock: number
          quantity_returned: number
          sale_date: string
          sales_rep_id: string
          status: string
          tenant_id: string
          unit_price: number
          updated_at: string
          walk_in_name: string | null
          walk_in_phone: string | null
        }
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_exchange: {
        Args: { p_exchange_id: string }
        Returns: {
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          rep_id: string
          replacement_product_id: string
          replacement_quantity: number
          replacement_sale_id: string | null
          replacement_value: number | null
          requested_at: string
          return_quantity: number
          returned_product_id: string
          returned_value: number | null
          sale_id: string
          status: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_exchanges"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_onboarding: {
        Args: { p_branch_id: string; p_onboarding_id: string; p_role: string }
        Returns: {
          onboarding_id: string
          user_id: string
        }[]
      }
      approve_requests: {
        Args: { p_request_ids: string[] }
        Returns: {
          applied_at: string | null
          batch_number: string | null
          branch_id: string | null
          created_at: string
          emergency: boolean | null
          emergency_reason: string | null
          expiry_date: string | null
          id: string
          member_data: Json | null
          note: string | null
          product_id: string | null
          quantity: number | null
          rejection_reason: string | null
          requested_at: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
          type: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "approval_requests"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      can_customer_order: {
        Args: { p_customer_id: string; p_order_amount: number }
        Returns: boolean
      }
      cancel_customer_order: {
        Args: { p_order_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          rep_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      change_order_prices: {
        Args: { p_lines: Json; p_order_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          rep_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      close_stale_visits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      check_in_visit: {
        Args: {
          p_accuracy: number
          p_client_time?: string
          p_customer_id: string
          p_idempotency_key?: string
          p_lat: number
          p_lng: number
        }
        Returns: {
          branch_id: string | null
          check_in_accuracy: number | null
          check_in_at: string
          check_in_lat: number | null
          check_in_lng: number | null
          auto_closed: boolean
          check_in_device_at: string | null
          check_in_received_at: string
          check_out_device_at: string | null
          check_out_received_at: string | null
          check_out_at: string | null
          check_out_lat: number | null
          check_out_lng: number | null
          created_at: string
          customer_id: string
          id: string
          note: string | null
          outcome: string | null
          rep_id: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      check_out_visit: {
        Args: {
          p_client_time?: string
          p_idempotency_key?: string
          p_lat: number
          p_lng: number
          p_note: string
          p_outcome: string
          p_visit_id: string
        }
        Returns: {
          branch_id: string | null
          check_in_accuracy: number | null
          check_in_at: string
          check_in_lat: number | null
          check_in_lng: number | null
          auto_closed: boolean
          check_in_device_at: string | null
          check_in_received_at: string
          check_out_device_at: string | null
          check_out_received_at: string | null
          check_out_at: string | null
          check_out_lat: number | null
          check_out_lng: number | null
          created_at: string
          customer_id: string
          id: string
          note: string | null
          outcome: string | null
          rep_id: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_visits"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      clear_login_failures: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      complete_demo_account_switch: {
        Args: { p_idempotency_key: string }
        Returns: undefined
      }
      confirm_walk_in_sale: {
        Args: { p_idempotency_key?: string; p_order_id: string }
        Returns: {
          branch_id: string
          code: string
          created_at: string
          customer_id: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          exchange_id: string | null
          id: string
          is_promo: boolean
          line_total: number | null
          order_id: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock: number
          quantity_returned: number
          sale_date: string
          sales_rep_id: string
          status: string
          tenant_id: string
          unit_price: number
          updated_at: string
          walk_in_name: string | null
          walk_in_phone: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      remit_cash_to_accountant: {
        Args: { p_idempotency_key?: string; p_payment_ids: string[] | null }
        Returns: Json
      }
      decline_walk_in_sale: {
        Args: { p_order_id: string; p_reason: string }
        Returns: {
          branch_id: string
          code: string
          created_at: string
          customer_id: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          exchange_id: string | null
          id: string
          is_promo: boolean
          line_total: number | null
          order_id: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock: number
          quantity_returned: number
          sale_date: string
          sales_rep_id: string
          status: string
          tenant_id: string
          unit_price: number
          updated_at: string
          walk_in_name: string | null
          walk_in_phone: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      confirm_customer_payment: {
        Args: { p_payment_id: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      confirm_manager_remittance: {
        Args: { p_remittance_id: string }
        Returns: {
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          expense_amount: number
          expense_ids: NonNullable<Json>
          id: string
          manager_id: string
          net_remittance_due: number
          note: string | null
          outstanding_amount: number
          payment_ids: NonNullable<Json>
          period: string
          status: string
          submitted_at: string | null
          tenant_id: string
          total_received: number
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "manager_remittances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      confirm_payment: {
        Args: { p_payment_id: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          note: string | null
          payment_date: string
          period: string
          proof_name: string | null
          sales_rep_id: string
          status: string
          submitted_at: string
          tenant_id: string
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      convert_to_promo: {
        Args: { p_branch_id: string; p_items: Json; p_reason: string }
        Returns: Json
      }
      create_audit_log: {
        Args: {
          p_action: string
          p_actor_id: string
          p_emergency?: boolean
          p_entity: string
          p_entity_id?: string
          p_metadata?: Json
          p_subject: string
          p_tenant_id: string
        }
        Returns: string
      }
      create_branch_target: {
        Args: { p_amount: number; p_branch_id: string; p_month: string }
        Returns: {
          amount: number
          branch_id: string
          created_at: string
          id: string
          month: string
          scope: string
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "targets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_customer:
        | {
            Args: {
              p_address: string
              p_contact_person: string
              p_email: string
              p_name: string
              p_phone: string
            }
            Returns: {
              address: string
              assigned_rep_id: string | null
              branch_id: string | null
              channel: string
              contact_person: string
              created_at: string
              created_by: string
              credit_limit: number | null
              email: string | null
              id: string
              name: string
              phone: string
              status: string
              tenant_id: string
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "customers"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_address: string
              p_channel: string
              p_contact_person: string
              p_email: string
              p_name: string
              p_phone: string
            }
            Returns: {
              address: string
              assigned_rep_id: string | null
              branch_id: string | null
              channel: string
              contact_person: string
              created_at: string
              created_by: string
              credit_limit: number | null
              email: string | null
              id: string
              name: string
              phone: string
              status: string
              tenant_id: string
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "customers"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      create_expense: {
        Args: {
          p_amount: number
          p_branch_id: string
          p_category: string
          p_description: string
          p_expense_date: string
          p_idempotency_key?: string
          p_note: string
        }
        Returns: {
          amount: number
          branch_id: string | null
          category: string
          created_at: string
          description: string
          expense_date: string
          id: string
          manager_id: string | null
          note: string | null
          owner_id: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "expenses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_notification: {
        Args: {
          p_entity_id: string
          p_entity_type: string
          p_message: string
          p_recipient_id: string
          p_tenant_id: string
          p_type: string
        }
        Returns: string
      }
      create_owner_remittance: {
        Args: {
          p_amount: number
          p_idempotency_key?: string
          p_note: string
          p_payee_name: string
          p_payee_type: string
          p_payment_method: string
          p_purpose: string
          p_reference: string
          p_remittance_date: string
        }
        Returns: {
          amount: number
          created_at: string
          created_by: string
          id: string
          note: string | null
          payee_name: string
          payee_type: string
          payment_method: string
          purpose: string
          reference: string | null
          remittance_date: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "owner_remittances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_product: {
        Args: {
          p_category: string
          p_description: string
          p_low_stock_threshold: number
          p_name: string
          p_product_type?: string
          p_sku: string
          p_unit: string
          p_unit_cost: number
          p_unit_price: number
        }
        Returns: {
          category: string
          created_at: string
          description: string | null
          id: string
          low_stock_threshold: number
          name: string
          product_type: string
          promo_source_id: string | null
          sku: string
          status: string
          tenant_id: string
          unit: string
          unit_cost: number | null
          unit_price: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_target: {
        Args: { p_amount: number; p_month: string; p_rep_id: string }
        Returns: {
          amount: number
          branch_id: string
          created_at: string
          id: string
          month: string
          scope: string
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "targets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      create_team_invite: {
        Args: {
          p_email: string
          p_first_name: string
          p_idempotency_key?: string
          p_last_name: string
          p_onboarding_token_hash?: string
          p_phone: string
          p_role: string
        }
        Returns: Json
      }
      decline_customer_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decline_manager_remittance: {
        Args: { p_reason: string; p_remittance_id: string }
        Returns: {
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          expense_amount: number
          expense_ids: NonNullable<Json>
          id: string
          manager_id: string
          net_remittance_due: number
          note: string | null
          outstanding_amount: number
          payment_ids: NonNullable<Json>
          period: string
          status: string
          submitted_at: string | null
          tenant_id: string
          total_received: number
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "manager_remittances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      decline_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          note: string | null
          payment_date: string
          period: string
          proof_name: string | null
          sales_rep_id: string
          status: string
          submitted_at: string
          tenant_id: string
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      delete_onboarding_file: {
        Args: { p_file_id: string; p_token: string }
        Returns: undefined
      }
      fulfil_customer_order: {
        Args: { p_order_id: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          rep_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fulfil_exchange: {
        Args: { p_exchange_id: string }
        Returns: {
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          rep_id: string
          replacement_product_id: string
          replacement_quantity: number
          replacement_sale_id: string | null
          replacement_value: number | null
          requested_at: string
          return_quantity: number
          returned_product_id: string
          returned_value: number | null
          sale_id: string
          status: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_exchanges"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      get_assigned_customer_ledgers: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_available_inventory: {
        Args: { p_branch_id: string; p_product_id: string }
        Returns: number
      }
      get_business_profile: {
        Args: Record<PropertyKey, never>
        Returns: {
          business_email: string
          legal_name: string
          name: string
          phone: string
        }[]
      }
      get_customer_balance: { Args: { p_customer_id: string }; Returns: number }
      get_customer_orders: {
        Args: Record<PropertyKey, never>
        Returns: {
          acknowledged_at: string
          acknowledged_by: string
          branch_id: string
          cancel_reason: string
          cancelled_at: string
          cancelled_by: string
          code: string
          created_at: string
          customer_id: string
          customer_name: string
          fulfilled_at: string
          fulfilled_by: string
          id: string
          lines: Json
          note: string
          rep_id: string
          status: string
        }[]
      }
      get_former_customer_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      get_onboarding_by_token: {
        Args: { p_token: string }
        Returns: {
          correction_note: string
          from_invite: boolean
          created_at: string
          data: Json
          department: string
          employee_id: string
          guarantor_status: string
          guarantor_token: string
          id: string
          job_title: string
          start_date: string
          status: string
          step: number
          submitted_at: string
          tenant_id: string
          token_expires_at: string
          token_revoked: boolean
          used_at: string
          user_id: string
        }[]
      }
      get_onboarding_for_guarantor: {
        Args: { p_guarantor_token: string }
        Returns: {
          employee_name: string
          guarantor_first_name: string
          guarantor_status: string
          guarantor_surname: string
          id: string
          job_title: string
        }[]
      }
      get_payment_outstanding: {
        Args: { p_period: string; p_rep_id: string }
        Returns: number
      }
      get_product_costs: {
        Args: Record<PropertyKey, never>
        Returns: {
          product_id: string
          unit_cost: number
        }[]
      }
      get_product_report: {
        Args: {
          p_category?: string
          p_channel?: string
          p_from: string
          p_product_id?: string
          p_to: string
        }
        Returns: Json
      }
      get_rep_total_sales: {
        Args: {
          p_include_customer_sales?: boolean
          p_period: string
          p_rep_id: string
        }
        Returns: number
      }
      get_report_data: { Args: { p_request_id: string }; Returns: Json }
      get_sales_report: {
        Args: {
          p_category?: string
          p_channel?: string
          p_from: string
          p_product_id?: string
          p_to: string
        }
        Returns: Json
      }
      get_target_achievement: { Args: { p_target_id: string }; Returns: number }
      get_tenant_reference_date: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_unread_notification_count: {
        Args: { p_user_id: string }
        Returns: number
      }
      get_user_branch_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_user_role: { Args: Record<PropertyKey, never>; Returns: string }
      get_user_tenant_id: { Args: Record<PropertyKey, never>; Returns: string }
      hash_token: { Args: { p_token: string }; Returns: string }
      invite_onboarding_account: { Args: { p_token: string }; Returns: string }
      import_products: {
        Args: {
          p_branch_id: string
          p_idempotency_key?: string
          p_mode: string
          p_rows: Json
        }
        Returns: Json
      }
      is_low_stock: {
        Args: { p_branch_id: string; p_product_id: string }
        Returns: boolean
      }
      list_onboarding_files: {
        Args: { p_token: string }
        Returns: {
          cloudinary_url: string
          file_name: string
          file_size: number
          file_type: string
          id: string
          mime_type: string
        }[]
      }
      login_attempt_status: { Args: { p_email: string }; Returns: number }
      mark_notification_read: {
        Args: { p_notification_id: string }
        Returns: undefined
      }
      onboarding_open_for_upload: {
        Args: { p_folder: string }
        Returns: boolean
      }
      owner_account_exists: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      place_customer_order: {
        Args: {
          p_customer_id: string
          p_idempotency_key?: string
          p_items: Json
          p_note: string
        }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          rep_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reassign_customers: {
        Args: { p_customer_ids: string[]; p_rep_id: string }
        Returns: {
          address: string
          assigned_rep_id: string | null
          branch_id: string | null
          channel: string
          contact_person: string
          created_at: string
          created_by: string
          credit_limit: number | null
          email: string | null
          id: string
          name: string
          phone: string
          status: string
          tenant_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "customers"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      record_customer_payment: {
        Args: {
          p_amount: number
          p_customer_id: string
          p_idempotency_key?: string
          p_method: string
          p_note: string
          p_order_id: string
          p_payment_date: string
          p_reference: string
        }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_login_failure: {
        Args: { p_email: string }
        Returns: {
          attempts_left: number
          locked_seconds: number
        }[]
      }
      record_sale: {
        Args: {
          p_branch_id: string
          p_customer_id: string
          p_idempotency_key?: string
          p_items: Json
          p_sale_date: string
          p_walk_in_name: string
          p_walk_in_phone: string
        }
        Returns: {
          branch_id: string
          code: string
          created_at: string
          customer_id: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          exchange_id: string | null
          id: string
          is_promo: boolean
          line_total: number | null
          order_id: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock: number
          quantity_returned: number
          sale_date: string
          sales_rep_id: string
          status: string
          tenant_id: string
          unit_price: number
          updated_at: string
          walk_in_name: string | null
          walk_in_phone: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      record_warehouse_payment: {
        Args: {
          p_amount: number
          p_customer_id: string
          p_idempotency_key?: string
          p_method: string
          p_note: string
          p_payment_date: string
          p_reference: string
        }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_received_payment: {
        Args: {
          p_amount: number
          p_customer_id: string
          p_idempotency_key?: string
          p_method: string
          p_note: string
          p_order_id?: string
          p_payment_date: string
          p_reference: string
        }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_warehouse_sale: {
        Args: {
          p_customer_id: string
          p_idempotency_key?: string
          p_items: Json
          p_sale_date: string
          p_walk_in_name: string
          p_walk_in_phone: string
        }
        Returns: {
          branch_id: string
          code: string
          created_at: string
          customer_id: string | null
          discount_amount: number
          discount_type: string | null
          discount_value: number | null
          exchange_id: string | null
          id: string
          is_promo: boolean
          line_total: number | null
          order_id: string | null
          product_id: string
          quantity: number
          quantity_from_rep_stock: number
          quantity_returned: number
          sale_date: string
          sales_rep_id: string
          status: string
          tenant_id: string
          unit_price: number
          updated_at: string
          walk_in_name: string | null
          walk_in_phone: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "sales"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      register_onboarding_file: {
        Args: {
          p_file_name: string
          p_file_type: string
          p_mime: string
          p_size: number
          p_storage_path: string
          p_token: string
        }
        Returns: string
      }
      reject_exchange: {
        Args: { p_exchange_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          rep_id: string
          replacement_product_id: string
          replacement_quantity: number
          replacement_sale_id: string | null
          replacement_value: number | null
          requested_at: string
          return_quantity: number
          returned_product_id: string
          returned_value: number | null
          sale_id: string
          status: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_exchanges"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reject_onboarding: {
        Args: { p_onboarding_id: string; p_reason: string }
        Returns: {
          id: string
          status: string
        }[]
      }
      reject_request: {
        Args: { p_reason: string; p_request_id: string }
        Returns: {
          applied_at: string | null
          batch_number: string | null
          branch_id: string | null
          created_at: string
          emergency: boolean | null
          emergency_reason: string | null
          expiry_date: string | null
          id: string
          member_data: Json | null
          note: string | null
          product_id: string | null
          quantity: number | null
          rejection_reason: string | null
          requested_at: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
          type: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "approval_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_exchange: {
        Args: {
          p_reason: string
          p_replacement_product_id: string
          p_replacement_quantity: number
          p_return_quantity: number
          p_sale_id: string
        }
        Returns: {
          acknowledged_at: string | null
          approved_at: string | null
          approved_by: string | null
          branch_id: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          reason: string
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          rep_id: string
          replacement_product_id: string
          replacement_quantity: number
          replacement_sale_id: string | null
          replacement_value: number | null
          requested_at: string
          return_quantity: number
          returned_product_id: string
          returned_value: number | null
          sale_id: string
          status: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "stock_exchanges"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_onboarding_corrections: {
        Args: {
          p_note: string
          p_onboarding_id: string
          p_redo_guarantor?: boolean
        }
        Returns: string
      }
      request_product_deactivation: {
        Args: { p_product_id: string; p_reason: string }
        Returns: {
          applied_at: string | null
          batch_number: string | null
          branch_id: string | null
          created_at: string
          emergency: boolean | null
          emergency_reason: string | null
          expiry_date: string | null
          id: string
          member_data: Json | null
          note: string | null
          product_id: string | null
          quantity: number | null
          rejection_reason: string | null
          requested_at: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
          type: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "approval_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_report: {
        Args: {
          p_branch_id: string
          p_note: string
          p_period_from: string
          p_period_to: string
          p_report_type: string
        }
        Returns: {
          branch_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          note: string | null
          period_from: string
          period_to: string
          rejection_reason: string | null
          report_type: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "report_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      request_team_member: {
        Args: {
          p_branch_id: string
          p_email: string
          p_name: string
          p_role: string
        }
        Returns: {
          applied_at: string | null
          batch_number: string | null
          branch_id: string | null
          created_at: string
          emergency: boolean | null
          emergency_reason: string | null
          expiry_date: string | null
          id: string
          member_data: Json | null
          note: string | null
          product_id: string | null
          quantity: number | null
          rejection_reason: string | null
          requested_at: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
          type: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "approval_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      reserve_demo_account_switch: {
        Args: {
          p_caller_id: string
          p_idempotency_key: string
          p_owner_id: string
          p_target_id: string
        }
        Returns: string
      }
      review_guarantor: {
        Args: { p_decision: string; p_onboarding_id: string; p_reason: string }
        Returns: {
          guarantor_decision: string
          id: string
        }[]
      }
      review_report_request: {
        Args: { p_approve: boolean; p_reason: string; p_request_id: string }
        Returns: {
          branch_id: string | null
          created_at: string
          expires_at: string | null
          id: string
          note: string | null
          period_from: string
          period_to: string
          rejection_reason: string | null
          report_type: string
          requested_by: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          tenant_id: string
        }
        SetofOptions: {
          from: "*"
          to: "report_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      revoke_team_invite: {
        Args: { p_invite_id: string }
        Returns: {
          branch_id: string | null
          created_at: string
          email: string
          expires_at: string
          first_name: string
          id: string
          invited_by: string
          last_name: string
          phone: string | null
          revoked_at: string | null
          role: string
          tenant_id: string
          token_hash: string
          used_at: string | null
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "team_invites"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_onboarding_progress: {
        Args: {
          p_data: Json
          p_partial_files?: Json
          p_step: number
          p_token: string
        }
        Returns: {
          id: string
          status: string
          step: number
        }[]
      }
      send_guarantor_link: { Args: { p_token: string }; Returns: string }
      set_customer_credit_limit: {
        Args: { p_credit_limit: number; p_customer_id: string }
        Returns: {
          address: string
          assigned_rep_id: string | null
          branch_id: string | null
          channel: string
          contact_person: string
          created_at: string
          created_by: string
          credit_limit: number | null
          email: string | null
          id: string
          name: string
          phone: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_customer_status: {
        Args: { p_customer_id: string; p_status: string }
        Returns: {
          address: string
          assigned_rep_id: string | null
          branch_id: string | null
          channel: string
          contact_person: string
          created_at: string
          created_by: string
          credit_limit: number | null
          email: string | null
          id: string
          name: string
          phone: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customers"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_max_rep_discount: {
        Args: { p_percent: number }
        Returns: {
          business_email: string
          created_at: string
          currency: string
          expiry_alert_months: number
          id: string
          legal_name: string
          max_rep_discount_percent: number | null
          name: string
          phone: string
          plan: string
          reference_date: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_product_status: {
        Args: { p_product_id: string; p_status: string }
        Returns: {
          category: string
          created_at: string
          description: string | null
          id: string
          low_stock_threshold: number
          name: string
          product_type: string
          promo_source_id: string | null
          sku: string
          status: string
          tenant_id: string
          unit: string
          unit_cost: number | null
          unit_price: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_team_member_status: {
        Args: { p_status: string; p_user_id: string }
        Returns: {
          branch_id: string | null
          created_at: string
          deactivated_at: string | null
          email: string
          first_name: string
          id: string
          joined_at: string
          last_name: string
          manager_id: string | null
          phone: string | null
          role: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "users"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      submit_guarantor: {
        Args: { p_guarantor_token: string; p_response: Json }
        Returns: {
          guarantor_status: string
          id: string
        }[]
      }
      submit_guarantor_on_behalf: {
        Args: { p_response: Json; p_token: string }
        Returns: {
          guarantor_status: string
          id: string
        }[]
      }
      submit_manager_remittance: {
        Args: {
          p_cash_amount: number
          p_note: string
          p_period: string
          p_transfer_amount: number
          p_transfer_reference: string
        }
        Returns: {
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          expense_amount: number
          expense_ids: NonNullable<Json>
          id: string
          manager_id: string
          net_remittance_due: number
          note: string | null
          outstanding_amount: number
          payment_ids: NonNullable<Json>
          period: string
          status: string
          submitted_at: string | null
          tenant_id: string
          total_received: number
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "manager_remittances"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      submit_onboarding: {
        Args: { p_data: Json; p_email: string; p_token: string }
        Returns: {
          id: string
          status: string
        }[]
      }
      submit_payment:
        | {
            Args: {
              p_cash_amount: number
              p_idempotency_key?: string
              p_note: string
              p_payment_date: string
              p_transfer_amount: number
              p_transfer_reference: string
            }
            Returns: {
              acknowledged_at: string | null
              acknowledged_by: string | null
              branch_id: string
              cash_amount: number
              confirmed_at: string | null
              confirmed_by: string | null
              created_at: string
              decline_reason: string | null
              declined_at: string | null
              declined_by: string | null
              id: string
              manager_id: string
              note: string | null
              payment_date: string
              period: string
              proof_name: string | null
              sales_rep_id: string
              status: string
              submitted_at: string
              tenant_id: string
              transfer_amount: number
              transfer_reference: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "payments"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_cash_amount: number
              p_idempotency_key?: string
              p_note: string
              p_period: string
              p_transfer_amount: number
              p_transfer_reference: string
            }
            Returns: {
              acknowledged_at: string | null
              acknowledged_by: string | null
              branch_id: string
              cash_amount: number
              confirmed_at: string | null
              confirmed_by: string | null
              created_at: string
              decline_reason: string | null
              declined_at: string | null
              declined_by: string | null
              id: string
              manager_id: string
              note: string | null
              payment_date: string
              period: string
              proof_name: string | null
              sales_rep_id: string
              status: string
              submitted_at: string
              tenant_id: string
              transfer_amount: number
              transfer_reference: string | null
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "payments"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      update_customer:
        | {
            Args: {
              p_address: string
              p_contact_person: string
              p_customer_id: string
              p_email: string
              p_name: string
              p_phone: string
            }
            Returns: {
              address: string
              assigned_rep_id: string | null
              branch_id: string | null
              channel: string
              contact_person: string
              created_at: string
              created_by: string
              credit_limit: number | null
              email: string | null
              id: string
              name: string
              phone: string
              status: string
              tenant_id: string
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "customers"
              isOneToOne: true
              isSetofReturn: false
            }
          }
        | {
            Args: {
              p_address: string
              p_channel: string
              p_contact_person: string
              p_customer_id: string
              p_email: string
              p_name: string
              p_phone: string
            }
            Returns: {
              address: string
              assigned_rep_id: string | null
              branch_id: string | null
              channel: string
              contact_person: string
              created_at: string
              created_by: string
              credit_limit: number | null
              email: string | null
              id: string
              name: string
              phone: string
              status: string
              tenant_id: string
              updated_at: string
            }
            SetofOptions: {
              from: "*"
              to: "customers"
              isOneToOne: true
              isSetofReturn: false
            }
          }
      update_expense: {
        Args: {
          p_amount: number
          p_branch_id: string
          p_category: string
          p_description: string
          p_expense_date: string
          p_expense_id: string
          p_note: string
        }
        Returns: {
          amount: number
          branch_id: string | null
          category: string
          created_at: string
          description: string
          expense_date: string
          id: string
          manager_id: string | null
          note: string | null
          owner_id: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "expenses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_preferences: {
        Args: { p_date_format: string; p_default_report_period: string }
        Returns: {
          date_format: string
          default_report_period: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "user_preferences"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_product: {
        Args: {
          p_category: string
          p_description: string
          p_low_stock_threshold: number
          p_name: string
          p_product_id: string
          p_sku: string
          p_unit: string
          p_unit_cost: number
          p_unit_price: number
        }
        Returns: {
          category: string
          created_at: string
          description: string | null
          id: string
          low_stock_threshold: number
          name: string
          product_type: string
          promo_source_id: string | null
          sku: string
          status: string
          tenant_id: string
          unit: string
          unit_cost: number | null
          unit_price: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "products"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_target_amount: {
        Args: { p_amount: number; p_target_id: string }
        Returns: {
          amount: number
          branch_id: string
          created_at: string
          id: string
          month: string
          scope: string
          tenant_id: string
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "targets"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_team_member: {
        Args: {
          p_branch_id: string
          p_first_name: string
          p_last_name: string
          p_role: string
          p_status: string
          p_user_id: string
        }
        Returns: {
          branch_id: string | null
          created_at: string
          deactivated_at: string | null
          email: string
          first_name: string
          id: string
          joined_at: string
          last_name: string
          manager_id: string | null
          phone: string | null
          role: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "users"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_tenant_settings: {
        Args: {
          p_business_email: string
          p_expiry_alert_months: number
          p_legal_name: string
          p_name: string
          p_phone: string
          p_timezone: string
        }
        Returns: {
          business_email: string
          created_at: string
          currency: string
          expiry_alert_months: number
          id: string
          legal_name: string
          max_rep_discount_percent: number | null
          name: string
          phone: string
          plan: string
          reference_date: string
          timezone: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "tenants"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_customer_order: {
        Args: { p_order_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          code: string
          created_at: string
          customer_id: string
          fulfilled_at: string | null
          fulfilled_by: string | null
          id: string
          note: string | null
          rep_id: string
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_orders"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_customer_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          amount: number
          branch_id: string
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          customer_id: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          method: string
          note: string | null
          order_id: string | null
          payment_date: string
          proof_name: string | null
          received_by: string
          reference: string | null
          status: string
          submitted_at: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "customer_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_expense: {
        Args: { p_expense_id: string; p_reason: string }
        Returns: {
          amount: number
          branch_id: string | null
          category: string
          created_at: string
          description: string
          expense_date: string
          id: string
          manager_id: string | null
          note: string | null
          owner_id: string | null
          status: string
          tenant_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "expenses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      void_payment: {
        Args: { p_payment_id: string; p_reason: string }
        Returns: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          branch_id: string
          cash_amount: number
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          decline_reason: string | null
          declined_at: string | null
          declined_by: string | null
          id: string
          manager_id: string
          note: string | null
          payment_date: string
          period: string
          proof_name: string | null
          sales_rep_id: string
          status: string
          submitted_at: string
          tenant_id: string
          transfer_amount: number
          transfer_reference: string | null
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
