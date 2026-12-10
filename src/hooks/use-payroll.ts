/**
 * Phase 3e (migration 0067): staff pay profiles, payroll runs and payslips.
 * The Owner and Accountant read everything; every other employee reads only their own
 * pay profile and the payslips of paid runs (RLS). Writes go through RPCs.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/auth-context";
import { callRpc, type PlannedRpcs } from "@/lib/rpc";
import { handleSupabaseError } from "@/lib/supabase-helpers";
import { queryKeys } from "@/lib/query-keys";
import type { PayProfile, PayrollLine, PayrollRun, PayrollStatus } from "@/lib/payroll";

import type { Database } from "@/integrations/supabase/types";

type T = Database["public"]["Tables"];
const num = (v: unknown) => (v == null || v === "" ? 0 : Number(v));
const str = (v: unknown) => (v == null || v === "" ? null : String(v));

export const toPayProfile = (r: T["employee_pay"]["Row"]): PayProfile => ({
  userId: r.user_id as string,
  active: (r.active as boolean | null) ?? true,
  basic: num(r.basic),
  housing: num(r.housing),
  transport: num(r.transport),
  otherAllowances: num(r.other_allowances),
  pensionEnabled: (r.pension_enabled as boolean | null) ?? true,
  nhfEnabled: (r.nhf_enabled as boolean | null) ?? true,
  annualRent: num(r.annual_rent),
  otherReliefs: num(r.other_reliefs),
  employeeNumber: str(r.employee_number),
  jobTitle: str(r.job_title),
  startDate: str(r.start_date),
  tin: str(r.tin),
  pensionPfa: str(r.pension_pfa),
  rsaPin: str(r.rsa_pin),
  nhfNumber: str(r.nhf_number),
  bankName: str(r.bank_name),
  accountNumber: str(r.account_number),
  updatedAt: (r.updated_at as string) ?? "",
});

export const toPayrollRun = (r: T["payroll_runs"]["Row"]): PayrollRun => ({
  id: r.id as string,
  period: r.period as string,
  status: r.status as PayrollStatus,
  employees: num(r.employees),
  gross: num(r.gross),
  paye: num(r.paye),
  pensionEmployee: num(r.pension_employee),
  pensionEmployer: num(r.pension_employer),
  nhf: num(r.nhf),
  nsitf: num(r.nsitf),
  itf: num(r.itf),
  net: num(r.net),
  preparedBy: str(r.prepared_by),
  preparedAt: (r.prepared_at as string) ?? "",
  submittedAt: str(r.submitted_at),
  approvedBy: str(r.approved_by),
  approvedAt: str(r.approved_at),
  paidAt: str(r.paid_at),
  paymentDate: str(r.payment_date),
  paymentReference: str(r.payment_reference),
  voidReason: str(r.void_reason),
});

export const toPayrollLine = (r: T["payroll_lines"]["Row"]): PayrollLine => ({
  id: r.id as string,
  runId: r.run_id as string,
  userId: r.user_id as string,
  name: r.name as string,
  role: r.role as string,
  jobTitle: str(r.job_title),
  employeeNumber: str(r.employee_number),
  basic: num(r.basic),
  housing: num(r.housing),
  transport: num(r.transport),
  otherAllowances: num(r.other_allowances),
  gross: num(r.gross),
  pensionEmployee: num(r.pension_employee),
  nhf: num(r.nhf),
  rentRelief: num(r.rent_relief),
  otherReliefs: num(r.other_reliefs),
  annualChargeable: num(r.annual_chargeable),
  annualTax: num(r.annual_tax),
  paye: num(r.paye),
  net: num(r.net),
  pensionEmployer: num(r.pension_employer),
  nsitf: num(r.nsitf),
  itf: num(r.itf),
  pensionEnabled: !!r.pension_enabled,
  nhfEnabled: !!r.nhf_enabled,
  tin: str(r.tin),
  pensionPfa: str(r.pension_pfa),
  rsaPin: str(r.rsa_pin),
  nhfNumber: str(r.nhf_number),
  bankName: str(r.bank_name),
  accountNumber: str(r.account_number),
});

function useTenantQuery<T>(key: readonly unknown[], fn: () => Promise<T>) {
  const { user } = useAuth();
  return useQuery({ queryKey: key, enabled: !!user?.tenantId, queryFn: fn });
}

/** Pay profiles the caller may read: everyone's for the Owner and Accountant, else their own. */
export function usePayProfiles() {
  const { user } = useAuth();
  return useTenantQuery(
    [...queryKeys.payroll.profiles(user?.tenantId ?? ""), user?.id],
    async () => {
      const { data, error } = await supabase.from("employee_pay").select("*");
      if (error) handleSupabaseError(error);
      return (data ?? []).map((r) => toPayProfile(r));
    },
  );
}

/** Payroll runs the caller may read (employees: paid runs they are on). Newest first. */
export function usePayrollRuns() {
  const { user } = useAuth();
  return useTenantQuery([...queryKeys.payroll.runs(user?.tenantId ?? ""), user?.id], async () => {
    const { data, error } = await supabase
      .from("payroll_runs")
      .select("*")
      .order("period", { ascending: false });
    if (error) handleSupabaseError(error);
    return (data ?? []).map((r) => toPayrollRun(r));
  });
}

/** Payslip lines the caller may read (employees: their own, once paid). */
export function usePayrollLines() {
  const { user } = useAuth();
  return useTenantQuery([...queryKeys.payroll.lines(user?.tenantId ?? ""), user?.id], async () => {
    const { data, error } = await supabase.from("payroll_lines").select("*").order("name");
    if (error) handleSupabaseError(error);
    return (data ?? []).map((r) => toPayrollLine(r));
  });
}

type PayrollRpc =
  | "save_employee_pay"
  | "prepare_payroll_run"
  | "submit_payroll_run"
  | "approve_payroll_run"
  | "mark_payroll_paid"
  | "void_payroll_run";

function usePayrollMutation<N extends PayrollRpc>(name: N) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: PlannedRpcs[N]) => callRpc(name, args),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.payroll.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tax.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root() });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.activities.all(user?.tenantId ?? ""),
      });
    },
  });
}

export const useSaveEmployeePay = () => usePayrollMutation("save_employee_pay");
export const usePreparePayroll = () => usePayrollMutation("prepare_payroll_run");
export const useSubmitPayroll = () => usePayrollMutation("submit_payroll_run");
export const useApprovePayroll = () => usePayrollMutation("approve_payroll_run");
export const useMarkPayrollPaid = () => usePayrollMutation("mark_payroll_paid");
export const useVoidPayroll = () => usePayrollMutation("void_payroll_run");
