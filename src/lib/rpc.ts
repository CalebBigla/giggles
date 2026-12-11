/**
 * Planned database RPCs.
 *
 * Writes that must change several rows together (stock + lot + movement + audit,
 * approval + fulfilment, payment chain steps) run as ONE Postgres function so they
 * commit or fail as a unit. This file is the contract: Phase 2 creates each
 * function as a new migration with exactly these names and arguments
 * (SECURITY DEFINER, caller's profile checked inside, invalid input raised with
 * the form field name in HINT, audit row written to public.activities).
 *
 * Until a function exists, calling it fails with a "function not found" error,
 * which the screen shows as a real error.
 */
import { supabase } from "@/lib/supabase";
import { handleSupabaseError } from "@/lib/supabase-helpers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type PlannedRpcs = {
  /**
   * Stock addition to the central stock (inventory_records). Expiry date required.
   * Owner: applied immediately (approval row recorded as approved).
   * Storekeeper: pending stock_addition approval for the manager; with p_emergency
   * it is applied now and reviewed afterwards.
   * Applying = inventory record, lot (batch number generated when blank),
   * stock_added movement, audit row. Returns the approval_requests row.
   */
  add_stock: {
    p_branch_id: string;
    p_product_id: string;
    p_quantity: number;
    p_note: string | null;
    p_batch_number: string | null;
    p_expiry_date: string;
    p_emergency: boolean;
    p_emergency_reason: string | null;
    /** Same key while the form is open: a retried submit returns the first result. */
    p_idempotency_key: string;
  };
  /**
   * Stock count correction: sets quantity_on_hand to the counted quantity,
   * writes an adjustment movement for the difference, drains lots FEFO when the
   * count is lower, and writes the audit row. Returns the inventory_records row.
   */
  adjust_stock: {
    p_inventory_id: string;
    p_counted_quantity: number;
    p_reason: string;
  };
  /**
   * Approve one or more pending approval requests, all or nothing: every request
   * is checked (pending, caller may review it, not their own) before any is applied.
   * stock_addition (non-emergency): applies the stock like add_stock's emergency path.
   * product_deactivation: sets the product inactive (soft-deactivation).
   * team_member: records the decision only; the member joins through an onboarding
   * invite, because users.id must be an auth account.
   * Writes one audit row per request. Returns the approval_requests rows.
   */
  approve_requests: {
    p_request_ids: string[];
  };
  /** Reject a pending approval request with a reason (at least 3 characters). */
  reject_request: {
    p_request_id: string;
    p_reason: string;
  };
  /**
   * Sales rep adds a customer to their own branch (branch_id = caller's branch,
   * created_by and assigned_rep_id = caller). Phone must be unique in the tenant. Returns the customers row.
   */
  create_customer: {
    p_name: string;
    p_contact_person: string;
    p_phone: string;
    p_email: string | null;
    p_address: string;
    /** "modern_trade" (big stores) or "general_trade" (open markets). */
    p_channel: CustomerChannel;
  };
  /** Sales rep edits a customer assigned to them. Returns the customers row. */
  update_customer: {
    p_customer_id: string;
    p_name: string;
    p_contact_person: string;
    p_phone: string;
    p_email: string | null;
    p_address: string;
    p_channel: CustomerChannel;
  };
  /** Soft (de)activation; customers are never deleted. Returns the customers row. */
  set_customer_status: {
    p_customer_id: string;
    p_status: "active" | "inactive";
  };
  /**
   * Owner moves customers to an active sales rep, all or nothing. The customer joins
   * the rep's branch; sales, payments and targets do not move. Returns the customers rows.
   */
  reassign_customers: {
    p_customer_ids: string[];
    p_rep_id: string;
  };
  /** The full ledger of the caller's assigned customers: { sales, payments } rows. */
  get_assigned_customer_ledgers: Record<string, never>;
  /** Names of customers on the rep's own history that now belong to another rep. */
  get_former_customer_names: Record<string, never>;
  /**
   * One order, all lines or none. The server reads each price, works out the discount
   * and applies the rep's limit. The sales trigger uses units already issued to the rep
   * first and deducts only the rest from the branch. A promo item needs a sold product
   * on the same order. Returns the sales rows.
   */
  record_sale: {
    p_branch_id: string;
    p_sale_date: string;
    p_customer_id: string | null;
    p_walk_in_name: string | null;
    p_walk_in_phone: string | null;
    p_items: {
      product_id: string;
      quantity: number;
      is_promo: boolean;
      discount_type: "percent" | "amount" | null;
      discount_value: number | null;
    }[];
    /** Same key while the form is open: a retried submit returns the first result. */
    p_idempotency_key: string;
  };
  /**
   * Owner only: set, change or clear (null / 0) the discount on one sold line. The
   * sale keeps its rep. Returns the sales row.
   */
  apply_sale_discount: {
    p_sale_id: string;
    p_discount_type: "percent" | "amount" | null;
    p_discount_value: number | null;
  };
  /** Owner only: add promo items to a completed sale's order. Returns the new sales rows. */
  add_sale_promo: {
    p_sale_id: string;
    p_items: { product_id: string; quantity: number }[];
  };
  /** Business name and contacts for invoices; any active member. */
  get_business_profile: Record<string, never>;
  /**
   * Rep: an order for one of their customers (20261116100000). Every line is checked
   * against what the branch has available (on hand minus reserved) with the stock rows
   * locked, then reserved. Promo items go on at ₦0 (20261127100000). The branch
   * storekeepers are notified. Returns the customer_orders row.
   */
  place_customer_order: {
    p_customer_id: string;
    p_items: { product_id: string; quantity: number }[];
    p_note: string | null;
    /** Same key while the form is open: a retried submit returns the first order. */
    p_idempotency_key: string;
  };
  /** Branch storekeeper: releases the reservation and deducts every line once. */
  fulfil_customer_order: { p_order_id: string };
  /** The rep who raised it, after fulfilment. */
  acknowledge_customer_order: { p_order_id: string };
  /** The rep who raised it or the Owner, before fulfilment: the units go back. */
  cancel_customer_order: { p_order_id: string; p_reason: string };
  /** Owner: undo a fulfilled order (lines voided, units back in stock, off the ledger). */
  void_customer_order: { p_order_id: string; p_reason: string };
  /**
   * Owner (any branch) or the order's branch manager (20261127100000): new unit prices
   * for lines of an order that is waiting or fulfilled. Never above the list price.
   * The rep sees only the new price. Returns the customer_orders row.
   */
  change_order_prices: { p_order_id: string; p_lines: { sale_id: string; unit_price: number }[]; p_reason: string };
  /**
   * Owner (any branch) or a manager (own branch): move units of regular products into
   * each product's promo twin, made on first use. Returns [{ product_id, promo_product_id, quantity }].
   */
  convert_to_promo: { p_branch_id: string; p_items: { product_id: string; quantity: number }[]; p_reason: string };
  /** Orders with their lines for whoever may read them. */
  get_customer_orders: Record<string, never>;
  /** Rep: a customer returns units of a sale for another product. Returns the stock_exchanges row. */
  request_exchange: {
    p_sale_id: string;
    p_return_quantity: number;
    p_replacement_product_id: string;
    p_replacement_quantity: number;
    p_reason: string;
  };
  /** Branch storekeeper: replacement is in stock. */
  approve_exchange: { p_exchange_id: string };
  /** Branch storekeeper: with a reason for the rep. */
  reject_exchange: { p_exchange_id: string; p_reason: string };
  /** Branch storekeeper: returned units back into stock, replacement out as a new sale line. */
  fulfil_exchange: { p_exchange_id: string };
  /** Rep: the customer has the replacement. */
  acknowledge_exchange: { p_exchange_id: string };
  /** Supervisor asks for a report; inventory ignores the dates (it is today's stock). Returns the report_requests row. */
  request_report: {
    p_report_type: "sales" | "inventory";
    p_branch_id: string | null;
    p_period_from: string | null;
    p_period_to: string | null;
    p_note: string | null;
  };
  /** Owner approves (open for 7 days) or rejects with a reason. Returns the report_requests row. */
  review_report_request: {
    p_request_id: string;
    p_approve: boolean;
    p_reason: string | null;
  };
  /** The approved report's data only (no cost prices). Returns JSON: request, branches, products, people, sales, inventory. */
  get_report_data: {
    p_request_id: string;
  };
  /** Owner sets the most a sales rep may discount a line (null = no limit). Returns the tenants row. */
  set_max_rep_discount: {
    p_percent: number | null;
  };
  /** Owner sets or clears (null) a credit limit. Returns the customers row. */
  set_customer_credit_limit: {
    p_customer_id: string;
    p_credit_limit: number | null;
  };
  /**
   * Payment chain step 1: sales rep records a customer payment (status submitted,
   * manager_id = the branch manager). Notifies the manager. Returns the
   * customer_payments row.
   */
  record_customer_payment: {
    p_customer_id: string;
    p_amount: number;
    p_method: "cash" | "transfer";
    p_reference: string | null;
    p_payment_date: string;
    p_order_id: string | null;
    p_note: string | null;
    /** Same key while the form is open: a retried submit returns the first result. */
    p_idempotency_key: string;
  };
  /**
   * Payment chain step 2: the branch manager acknowledges a submitted payment
   * (transfer needs a reference). Notifies the owners.
   */
  acknowledge_customer_payment: {
    p_payment_id: string;
    p_transfer_reference: string | null;
    p_proof_name: string | null;
  };
  /**
   * Final step: the branch manager confirms a cash payment; the owner confirms a
   * transfer (submitted or acknowledged). Notifies the rep.
   */
  confirm_customer_payment: {
    p_payment_id: string;
  };
  /**
   * Decline with a reason: a manager only while submitted, the owner while
   * submitted or acknowledged. Notifies the rep.
   */
  decline_customer_payment: {
    p_payment_id: string;
    p_reason: string;
  };
  /** Owner voids a confirmed payment: it becomes declined ("Voided: reason") and stops counting. */
  void_customer_payment: {
    p_payment_id: string;
    p_reason: string;
  };
  /**
   * Payment chain step 1 for rep collections: the sales rep submits cash/transfer
   * for a month (cannot exceed their sales minus earlier non-declined payments).
   * Generates the text id (payments.id has no default), sets manager_id to the
   * branch manager. Returns the payments row.
   * Must replace the payment_status_notification trigger, which reads the dropped
   * users.name column (so every insert fails) and notifies only one owner.
   */
  /** Rep pays in to their manager (20261128100000): a full date, up to what they still hold. */
  submit_payment: {
    /** YYYY-MM-DD, today or earlier */
    p_payment_date: string;
    p_cash_amount: number;
    p_transfer_amount: number;
    p_transfer_reference: string | null;
    p_note: string | null;
    /** Same key while the form is open: a retried submit returns the first result. */
    p_idempotency_key: string;
  };
  /** Step 2: the assigned branch manager acknowledges (a transfer needs its reference). */
  acknowledge_payment: {
    p_payment_id: string;
    p_transfer_reference: string | null;
    p_proof_name: string | null;
  };
  /** Final step: the branch manager confirms a cash-only pay-in; the owner confirms one with a transfer. */
  confirm_payment: {
    p_payment_id: string;
  };
  /** Decline with a reason: a manager while submitted, the owner while submitted or acknowledged. */
  decline_payment: {
    p_payment_id: string;
    p_reason: string;
  };
  /** Owner voids a confirmed pay-in: it becomes declined ("Voided: reason") and stops counting. */
  void_payment: {
    p_payment_id: string;
    p_reason: string;
  };
  /**
   * Owner (company expense, optional branch) or the branch's assigned manager
   * (branch = their branch) records an expense. Generates the text id
   * (expenses.id has no default). Returns the expenses row.
   */
  create_expense: {
    p_category: string;
    p_amount: number;
    p_expense_date: string;
    p_description: string;
    p_note: string | null;
    p_branch_id: string | null;
    /** Same key while the form is open: a retried submit returns the first result. */
    p_idempotency_key: string;
  };
  /** Edit a recorded expense the caller owns (managers cannot move it to another branch). */
  update_expense: {
    p_expense_id: string;
    p_category: string;
    p_amount: number;
    p_expense_date: string;
    p_description: string;
    p_note: string | null;
    p_branch_id: string | null;
  };
  /** Void a recorded expense; the reason goes in the audit row (no column for it). */
  void_expense: {
    p_expense_id: string;
    p_reason: string;
  };
  /**
   * Branch manager remits a month. The server computes total_received (the
   * manager's acknowledged rep payments), expense_amount, net_remittance_due,
   * outstanding_amount, payment_ids and expense_ids; cash + transfer + outstanding
   * must reconcile to net due. One submitted remittance per manager and period.
   * Returns the manager_remittances row.
   */
  submit_manager_remittance: {
    p_period: string;
    p_cash_amount: number;
    p_transfer_amount: number;
    p_transfer_reference: string | null;
    p_note: string | null;
  };
  /** Owner confirms a submitted manager remittance. */
  confirm_manager_remittance: {
    p_remittance_id: string;
  };
  /** Owner declines a submitted manager remittance with a reason. */
  decline_manager_remittance: {
    p_remittance_id: string;
    p_reason: string;
  };
  /**
   * Owner records money paid out of the business to an external payee (supplier,
   * landlord, …). Not part of the payment chain: no review step. Cash or transfer.
   * Generates the text id (owner_remittances.id has no default). Returns the row.
   */
  create_owner_remittance: {
    p_payee_type: "supplier" | "landlord" | "utility" | "contractor" | "other";
    p_payee_name: string;
    p_amount: number;
    p_payment_method: "cash" | "transfer";
    p_reference: string | null;
    p_remittance_date: string;
    p_purpose: string;
    p_note: string | null;
    /** Same key while the form is open: a retried submit returns the first result. */
    p_idempotency_key: string;
  };
  /**
   * Owner sets a monthly rep target (scope rep, branch = the rep's branch, amount
   * rounded). One target per rep and month. Returns the targets row.
   */
  create_target: {
    p_rep_id: string;
    p_month: string;
    p_amount: number;
  };
  /**
   * Owner sets a monthly target for a whole branch (scope branch, no rep, amount
   * rounded). One per branch and month. Returns the targets row.
   */
  create_branch_target: {
    p_branch_id: string;
    p_month: string;
    p_amount: number;
  };
  /** Owner changes a rep or branch target's amount only. Returns the targets row. */
  update_target_amount: {
    p_target_id: string;
    p_amount: number;
  };
  /**
   * Add a catalogue product (SKU upper-cased, unique per tenant) and open
   * zero-stock inventory records in the caller's branches (all active branches
   * for the owner), threshold = product threshold, reorder level = 2 × threshold.
   * Returns the products row.
   */
  create_product: {
    p_name: string;
    p_sku: string;
    p_category: string;
    p_unit: string;
    p_unit_price: number;
    /** Only the Owner's value is used; a storekeeper's is ignored. */
    p_unit_cost: number | null;
    p_low_stock_threshold: number;
    p_description: string | null;
    /** promo = given away free on a sale (price 0). Defaults to regular. */
    p_product_type?: "regular" | "promo";
  };
  /**
   * Edit catalogue fields. Branch thresholds still equal to the old product
   * threshold follow the new one. Returns the products row.
   */
  update_product: {
    p_product_id: string;
    p_name: string;
    p_sku: string;
    p_category: string;
    p_unit: string;
    p_unit_price: number;
    /** Only the Owner's value is used; a storekeeper's is ignored. */
    p_unit_cost: number | null;
    p_low_stock_threshold: number;
    p_description: string | null;
  };
  /**
   * EXISTS (20261020130000_reconcile_core_table_rls.sql) but is manager-only and
   * writes no audit row. Phase 2 must widen it in a new migration (same signature):
   * owner or manager may deactivate; owner, manager or storekeeper may reactivate;
   * write the audit row. Returns the products row.
   */
  set_product_status: {
    p_product_id: string;
    p_status: "active" | "inactive";
  };
  /** Storekeeper asks their manager to deactivate (pending product_deactivation approval). */
  request_product_deactivation: {
    p_product_id: string;
    p_reason: string;
  };
  /**
   * Bulk import, one transaction. Each row creates or (p_mode = update) updates a
   * product by SKU, or is skipped (p_mode = skip). New products get inventory
   * records like create_product. Opening quantity is added to p_branch_id with the
   * row's batch/expiry (lot opened or extended). Returns
   * { created, updated, skipped, failed, failures: [{ row_number, sku, name, reason }] }.
   */
  import_products: {
    p_rows: {
      row_number: number;
      name: string;
      sku: string;
      category: string;
      unit: string;
      unit_price: number;
      unit_cost: number | null;
      low_stock_threshold: number;
      description: string | null;
      opening_quantity: number;
      batch_number: string | null;
      expiry_date: string | null;
    }[];
    p_mode: "update" | "skip";
    p_branch_id: string | null;
    /** Same key while the form is open: a retried submit returns the first result. */
    p_idempotency_key: string;
  };
  /**
   * Manager proposes a new member: a pending team_member approval request with
   * member_data { name, email, role, branchId }. Email must be unused and not
   * already pending. Returns the approval_requests row.
   */
  request_team_member: {
    p_name: string;
    p_email: string;
    p_role: "owner" | "manager" | "storekeeper" | "sales_rep" | "supervisor" | "accountant";
    p_branch_id: string | null;
  };
  /**
   * Edit a member (owner: anyone but themselves; manager: their branch staff).
   * Sets users.manager_id from the branch for storekeepers and sales reps, keeps
   * branches.manager_id in sync when a manager is (re)assigned, and writes audit
   * rows for edit / role change / branch change / status change. The email is
   * verified at sign-up and never changes here. Returns the users row.
   */
  update_team_member: {
    p_user_id: string;
    p_first_name: string;
    p_last_name: string;
    p_role: "owner" | "manager" | "storekeeper" | "sales_rep" | "supervisor" | "accountant";
    p_branch_id: string | null;
    p_status: "active" | "inactive" | "pending";
  };
  /** Soft (de)activation of a member; never deletes. Returns the users row. */
  set_team_member_status: {
    p_user_id: string;
    p_status: "active" | "inactive";
  };
  /**
   * Owner updates the business profile. Null means "leave unchanged"; one audit
   * row lists the changed fields. Expiry alerts: 1–12 months (default 6).
   * Returns the tenants row.
   */
  update_tenant_settings: {
    p_name: string | null;
    p_business_email: string | null;
    p_phone: string | null;
    p_timezone: string | null;
    p_legal_name: string | null;
    p_expiry_alert_months: number | null;
  };
  /** The caller's own display preferences (upsert) plus the audit row. Returns the user_preferences row. */
  update_preferences: {
    p_date_format: "MMM D, YYYY" | "DD/MM/YYYY" | "YYYY-MM-DD";
    p_default_report_period: "today" | "week" | "month" | "quarter";
  };
  /** Storekeeper sale from central stock to a branch customer or a walk-in buyer. Returns the sales rows. */
  record_warehouse_sale: {
    p_sale_date: string;
    p_customer_id: string | null;
    p_walk_in_name: string | null;
    p_walk_in_phone: string | null;
    p_items: { product_id: string; quantity: number }[];
    p_idempotency_key: string;
  };
  /** Phase 3c: the Accountant or Owner confirms the takings of a walk-in sale (all its lines). */
  confirm_walk_in_sale: {
    p_order_id: string;
    p_idempotency_key: string;
  };
  /** Phase 3c: the Accountant or Owner declines walk-in takings, with a reason. */
  decline_walk_in_sale: {
    p_order_id: string;
    p_reason: string;
  };
  /**
   * Phase 3 flow (0066): the rep hands cash to the Accountant. The chosen collections
   * (all of the rep's cash when null) move from "with the rep" to awaiting confirmation.
   * Returns { count, total }.
   */
  remit_cash_to_accountant: {
    p_payment_ids: string[] | null;
    p_idempotency_key: string;
  };
  /** Phase 3c: the Accountant or Owner records money received in the company account (confirmed at once). */
  record_received_payment: {
    p_customer_id: string;
    p_amount: number;
    p_method: "cash" | "transfer";
    p_reference: string | null;
    p_payment_date: string;
    p_note: string | null;
    p_idempotency_key: string;
    /** Migration 0070: a delivered order to record it against (an instalment). */
    p_order_id?: string | null;
  };
  /** Storekeeper takes a customer payment; waits for the Accountant (or Owner). */
  record_warehouse_payment: {
    p_customer_id: string;
    p_amount: number;
    p_method: "cash" | "transfer";
    p_reference: string | null;
    p_payment_date: string;
    p_note: string | null;
    p_idempotency_key: string;
  };
  /** Owner or manager invites a team member. Returns { id, email, tokenHash, firstName, lastName }. */
  create_team_invite: {
    p_first_name: string;
    p_last_name: string;
    p_email: string;
    p_phone: string | null;
    p_role: "manager" | "storekeeper" | "sales_rep";
    p_idempotency_key: string;
  };
  revoke_team_invite: { p_invite_id: string };
  /** Rep checks in at one of their customers (device time and GPS). */
  /** Visits left open on an earlier day: closed at the end of that day and flagged (0068). */
  close_stale_visits: Record<string, never>;
  check_in_visit: {
    p_customer_id: string;
    p_lat: number | null;
    p_lng: number | null;
    p_accuracy: number | null;
    p_client_time: string;
    p_idempotency_key: string;
  };
  check_out_visit: {
    p_visit_id: string;
    p_lat: number | null;
    p_lng: number | null;
    p_outcome: VisitOutcome;
    p_note: string | null;
    p_client_time: string;
    p_idempotency_key: string;
  };
  get_sales_report: ReportFilterArgs;
  get_product_report: ReportFilterArgs;

  // ---- Phase 3d/3e (migration 0067): tax, payroll, unallocated transfers, bulk confirm ----
  /** Accountant or Owner: change tax and statutory rates (camelCase keys; omitted keys stay). */
  save_tax_settings: { p_settings: Record<string, unknown> };
  /** Accountant or Owner: figures for the yearly tax computation the books do not hold. */
  save_tax_year_inputs: {
    p_year: number;
    p_fixed_assets: number;
    p_capital_allowances: number;
    p_other_income: number;
    p_addbacks: number;
    p_other_deductions: number;
    p_wht_credits: number;
    p_note: string | null;
  };
  /** Accountant or Owner: input VAT, WHT and deductibility of one expense. */
  classify_expense_tax: {
    p_expense_id: string;
    p_vat_amount: number;
    p_wht_rate: number;
    p_payee_name: string | null;
    p_payee_tin: string | null;
    p_deductible: boolean;
  };
  /** Accountant or Owner: a staff member's pay; blanks fill from their onboarding form. */
  save_employee_pay: { p_user_id: string; p_profile: Record<string, unknown> };
  /** Accountant or Owner: prepare (or work out again) the draft payroll for a month. */
  prepare_payroll_run: { p_period: string; p_idempotency_key: string };
  /** Accountant or Owner: send the draft to the Owner for approval. */
  submit_payroll_run: { p_run_id: string };
  /** Owner only. */
  approve_payroll_run: { p_run_id: string };
  /** Accountant or Owner, after approval: staff were paid; each gets their payslip. */
  mark_payroll_paid: { p_run_id: string; p_payment_date: string; p_reference: string | null };
  /** Accountant or Owner (a paid run: Owner only), with a reason. */
  void_payroll_run: { p_run_id: string; p_reason: string };
  /** Accountant or Owner: money in the company account with no clear customer. */
  record_unallocated_transfer: {
    p_amount: number;
    p_received_date: string;
    p_payer_name: string | null;
    p_reference: string;
    p_note: string | null;
    p_idempotency_key: string;
  };
  /** Accountant or Owner: match it to a customer (a confirmed transfer on their account). */
  match_unallocated_transfer: { p_transfer_id: string; p_customer_id: string };
  void_unallocated_transfer: { p_transfer_id: string; p_reason: string };
  /** Accountant or Owner: confirm several items in one step, all or nothing. Returns { count, total }. */
  confirm_money_batch: {
    p_payment_ids: string[] | null;
    p_walk_in_order_ids: string[] | null;
    p_idempotency_key: string;
  };
};

export type CustomerChannel = "modern_trade" | "general_trade";
export type VisitOutcome = "order_taken" | "no_order" | "follow_up" | "cash_only";
export type ReportFilterArgs = {
  p_from: string;
  p_to: string;
  p_product_id: string | null;
  p_category: string | null;
  p_channel: CustomerChannel | "walk_in" | null;
};

type Functions = Database["public"]["Functions"];

export async function callRpc<N extends keyof PlannedRpcs & keyof Functions>(name: N, args: PlannedRpcs[N]): Promise<unknown> {
  // PlannedRpcs is the stricter contract (exact values, explicit NULLs). Generated Args
  // type nullable SQL arguments as non-null, so the call narrows to them here.
  // The shared client is typed with the older hand-kept schema; RPCs use the generated one.
  const client = supabase as unknown as SupabaseClient<Database>;
  const { data, error } = await client.rpc(name, args as unknown as Functions[N]["Args"]);
  if (error) handleSupabaseError(error);
  return data;
}
