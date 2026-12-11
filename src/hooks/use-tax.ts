/**
 * Phase 3d (migration 0067): tax settings, yearly tax figures, expense classification,
 * product costs for cost of sales, unallocated transfers and bulk confirm.
 * Reads are limited by RLS to the Owner and the Accountant; writes go through RPCs.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/auth-context";
import { callRpc, type PlannedRpcs } from "@/lib/rpc";
import { handleSupabaseError } from "@/lib/supabase-helpers";
import { queryKeys } from "@/lib/query-keys";
import type { PayeBand } from "@/lib/payroll";
import {
  DEFAULT_TAX_SETTINGS,
  emptyYearInputs,
  type ExpenseTax,
  type TaxSettings,
  type TaxYearInputs,
} from "@/lib/tax";

const num = (v: unknown, fallback = 0) => (v == null || v === "" ? fallback : Number(v));
/** Owner and Accountant only (the tables and RPCs refuse everyone else). */
export const keepsBooks = (role?: string | null) => role === "owner" || role === "accountant";

import type { Database } from "@/integrations/supabase/types";

type T = Database["public"]["Tables"];

export function toTaxSettings(r: T["tax_settings"]["Row"] | null | undefined): TaxSettings {
  if (!r) return DEFAULT_TAX_SETTINGS;
  const d = DEFAULT_TAX_SETTINGS;
  return {
    tin: (r.tin as string | null) ?? null,
    rcNumber: (r.rc_number as string | null) ?? null,
    taxOffice: (r.tax_office as string | null) ?? null,
    payeState: (r.paye_state as string) ?? d.payeState,
    yearEndMonth: num(r.year_end_month, d.yearEndMonth),
    vatRegistered: (r.vat_registered as boolean | null) ?? d.vatRegistered,
    pricesIncludeVat: (r.prices_include_vat as boolean | null) ?? d.pricesIncludeVat,
    vatRate: num(r.vat_rate, d.vatRate),
    smallTurnoverLimit: num(r.small_turnover_limit, d.smallTurnoverLimit),
    smallAssetsLimit: num(r.small_assets_limit, d.smallAssetsLimit),
    citRate: num(r.cit_rate, d.citRate),
    devLevyRate: num(r.dev_levy_rate, d.devLevyRate),
    payeBands: Array.isArray(r.paye_bands)
      ? (r.paye_bands as { upTo: unknown; rate: unknown }[]).map((b): PayeBand => ({
          upTo: b.upTo == null ? null : Number(b.upTo),
          rate: Number(b.rate),
        }))
      : d.payeBands,
    rentReliefRate: num(r.rent_relief_rate, d.rentReliefRate),
    rentReliefCap: num(r.rent_relief_cap, d.rentReliefCap),
    minimumWageMonthly: num(r.minimum_wage_monthly, d.minimumWageMonthly),
    pensionEmployeeRate: num(r.pension_employee_rate, d.pensionEmployeeRate),
    pensionEmployerRate: num(r.pension_employer_rate, d.pensionEmployerRate),
    nhfRate: num(r.nhf_rate, d.nhfRate),
    nsitfRate: num(r.nsitf_rate, d.nsitfRate),
    itfRate: num(r.itf_rate, d.itfRate),
    itfApplies: (r.itf_applies as boolean | null) ?? d.itfApplies,
    updatedAt: (r.updated_at as string | null) ?? null,
  };
}

const toYearInputs = (
  year: number,
  r: T["tax_year_inputs"]["Row"] | null | undefined,
): TaxYearInputs =>
  r
    ? {
        year,
        fixedAssets: num(r.fixed_assets),
        capitalAllowances: num(r.capital_allowances),
        otherIncome: num(r.other_income),
        addbacks: num(r.addbacks),
        otherDeductions: num(r.other_deductions),
        whtCredits: num(r.wht_credits),
        note: (r.note as string | null) ?? null,
      }
    : emptyYearInputs(year);

const toExpenseTax = (r: T["expense_tax"]["Row"]): ExpenseTax => ({
  expenseId: r.expense_id as string,
  vatAmount: num(r.vat_amount),
  whtRate: num(r.wht_rate),
  whtAmount: num(r.wht_amount),
  payeeName: (r.payee_name as string | null) ?? null,
  payeeTin: (r.payee_tin as string | null) ?? null,
  deductible: (r.deductible as boolean | null) ?? true,
});

export type UnallocatedTransfer = {
  id: string;
  amount: number;
  receivedDate: string;
  payerName: string | null;
  reference: string;
  note: string | null;
  status: "open" | "matched" | "voided";
  customerId: string | null;
  paymentId: string | null;
  recordedBy: string | null;
  recordedAt: string;
  resolvedAt: string | null;
  voidReason: string | null;
};
const toUnallocated = (r: T["unallocated_transfers"]["Row"]): UnallocatedTransfer => ({
  id: r.id as string,
  amount: num(r.amount),
  receivedDate: r.received_date as string,
  payerName: (r.payer_name as string | null) ?? null,
  reference: r.reference as string,
  note: (r.note as string | null) ?? null,
  status: r.status as UnallocatedTransfer["status"],
  customerId: (r.customer_id as string | null) ?? null,
  paymentId: (r.payment_id as string | null) ?? null,
  recordedBy: (r.recorded_by as string | null) ?? null,
  recordedAt: r.recorded_at as string,
  resolvedAt: (r.resolved_at as string | null) ?? null,
  voidReason: (r.void_reason as string | null) ?? null,
});

function useBooksQuery<T>(key: readonly unknown[], fn: () => Promise<T>) {
  const { user } = useAuth();
  return useQuery({
    queryKey: key,
    enabled: !!user?.tenantId && keepsBooks(user?.role),
    queryFn: fn,
  });
}

export function useTaxSettings() {
  const { user } = useAuth();
  return useBooksQuery(queryKeys.tax.settings(user?.tenantId ?? ""), async () => {
    const { data, error } = await supabase.from("tax_settings").select("*").maybeSingle();
    if (error) handleSupabaseError(error);
    return toTaxSettings(data);
  });
}

export function useTaxYearInputs(year: number) {
  const { user } = useAuth();
  return useBooksQuery(queryKeys.tax.yearInputs(user?.tenantId ?? "", year), async () => {
    const { data, error } = await supabase
      .from("tax_year_inputs")
      .select("*")
      .eq("year", year)
      .maybeSingle();
    if (error) handleSupabaseError(error);
    return toYearInputs(year, data);
  });
}

export function useExpenseTax() {
  const { user } = useAuth();
  return useBooksQuery(queryKeys.tax.expenses(user?.tenantId ?? ""), async () => {
    const { data, error } = await supabase.from("expense_tax").select("*");
    if (error) handleSupabaseError(error);
    return new Map((data ?? []).map((r) => [r.expense_id, toExpenseTax(r)]));
  });
}

/** Cost prices for cost of sales (Owner and Accountant; migration 0067). */
export function useProductCosts() {
  const { user } = useAuth();
  return useBooksQuery(queryKeys.tax.costs(user?.tenantId ?? ""), async () => {
    const { data, error } = await supabase.rpc("get_product_costs");
    if (error) handleSupabaseError(error);
    return new Map<string, number | null>(
      (data ?? []).map((c) => [c.product_id, c.unit_cost == null ? null : Number(c.unit_cost)]),
    );
  });
}

export function useUnallocatedTransfers() {
  const { user } = useAuth();
  return useBooksQuery(queryKeys.tax.unallocated(user?.tenantId ?? ""), async () => {
    const { data, error } = await supabase
      .from("unallocated_transfers")
      .select("*")
      .order("received_date", { ascending: false });
    if (error) handleSupabaseError(error);
    return (data ?? []).map((r) => toUnallocated(r));
  });
}

type TaxRpc =
  | "save_tax_settings"
  | "save_tax_year_inputs"
  | "classify_expense_tax"
  | "record_unallocated_transfer"
  | "match_unallocated_transfer"
  | "void_unallocated_transfer"
  | "confirm_money_batch";

function useTaxMutation<N extends TaxRpc>(name: N, alsoMoney = false) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: PlannedRpcs[N]) => callRpc(name, args),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tax.root() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.activities.all(user?.tenantId ?? ""),
      });
      if (alsoMoney) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.customerPayments.root() });
        void queryClient.invalidateQueries({ queryKey: queryKeys.customers.root() });
        void queryClient.invalidateQueries({ queryKey: ["sales"] });
        void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root() });
      }
    },
  });
}

export const useSaveTaxSettings = () => useTaxMutation("save_tax_settings");
export const useSaveTaxYearInputs = () => useTaxMutation("save_tax_year_inputs");
export const useClassifyExpenseTax = () => useTaxMutation("classify_expense_tax");
export const useRecordUnallocated = () => useTaxMutation("record_unallocated_transfer");
export const useMatchUnallocated = () => useTaxMutation("match_unallocated_transfer", true);
export const useVoidUnallocated = () => useTaxMutation("void_unallocated_transfer");
/** Confirm several customer payments and walk-in takings at once (all or nothing). */
export const useConfirmMoneyBatch = () => useTaxMutation("confirm_money_batch", true);
