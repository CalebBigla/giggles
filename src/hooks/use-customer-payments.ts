/**
 * Customer Payments React Query Hooks
 * 
 * Track payments from customers for credit orders
 */

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/auth-context";
import { queryKeys } from "@/lib/query-keys";
import { transformCustomerPayment, type CustomerPaymentMigrationRow } from "@/lib/type-adapters";
import { callRpc, type PlannedRpcs } from "@/lib/rpc";
import { handleSupabaseError } from "@/lib/supabase-helpers";
import type { CustomerPayment } from "@/data/mock-db";

/**
 * Fetch all customer payments for tenant (balances, ledgers, payment chain)
 */
export function useAllCustomerPayments() {
  const { user } = useAuth();

  return useQuery({
    queryKey: queryKeys.customerPayments.all(user?.tenantId || ''),
    queryFn: async (): Promise<CustomerPayment[]> => {
      if (!user?.tenantId) throw new Error('Not authenticated');

      const { data, error } = await supabase.from('customer_payments')
        .select('*')
        .eq('tenant_id', user.tenantId)
        .order('submitted_at', { ascending: false });

      if (error) handleSupabaseError(error);

      return (data || []).map((row) => transformCustomerPayment(row as Parameters<typeof transformCustomerPayment>[0]));
    },
    enabled: !!user?.tenantId,
  });
}

/**
 * Fetch customer payments by customer
 */
export function useCustomerPayments(customerId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.customers.payments(customerId || ''),
    queryFn: async (): Promise<CustomerPayment[]> => {
      if (!customerId) throw new Error('Customer ID required');
      
      const { data, error } = await supabase.from('customer_payments')
        .select('*')
        .eq('customer_id', customerId)
        .order('payment_date', { ascending: false });
      
      if (error) handleSupabaseError(error);
      
      return (data || []).map((row) => transformCustomerPayment(row as Parameters<typeof transformCustomerPayment>[0]));
    },
    enabled: !!customerId,
  });
}

/** Each payment chain step changes payments, balances, notifications and the audit log. */
function useCustomerPaymentMutation<N extends "record_customer_payment" | "record_warehouse_payment" | "record_received_payment" | "acknowledge_customer_payment" | "confirm_customer_payment" | "decline_customer_payment" | "void_customer_payment">(name: N) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (args: PlannedRpcs[N]): Promise<CustomerPayment> => {
      const row = await callRpc(name, args);
      return transformCustomerPayment(row as CustomerPaymentMigrationRow);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.customerPayments.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activities.all(user?.tenantId ?? "") });
    },
  });
}

/** Step 1: sales rep records a payment (RPC record_customer_payment). */
export const useRecordCustomerPayment = () => useCustomerPaymentMutation("record_customer_payment");
/** Storekeeper takes a customer payment; the Accountant (or Owner) confirms it (RPC record_warehouse_payment). */
export const useRecordWarehousePayment = () => useCustomerPaymentMutation("record_warehouse_payment");
/** The Accountant or Owner records money received in the company account (RPC record_received_payment). */
export const useRecordReceivedPayment = () => useCustomerPaymentMutation("record_received_payment");
/** Retired in Phase 3: the RPC now refuses (no manager step). Kept for old callers. */
export const useAcknowledgeCustomerPayment = () => useCustomerPaymentMutation("acknowledge_customer_payment");
/** The Accountant or Owner confirms a pending payment (RPC confirm_customer_payment). */
export const useConfirmCustomerPayment = () => useCustomerPaymentMutation("confirm_customer_payment");
/** The Accountant or Owner declines a pending payment (RPC decline_customer_payment). */
export const useDeclineCustomerPayment = () => useCustomerPaymentMutation("decline_customer_payment");
/** The Accountant or Owner voids a confirmed payment (RPC void_customer_payment). */
export const useVoidCustomerPayment = () => useCustomerPaymentMutation("void_customer_payment");

/** Phase 3 flow (0066): the rep remits cash to the Accountant (RPC remit_cash_to_accountant). */
export function useRemitCash() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: PlannedRpcs["remit_cash_to_accountant"]) =>
      (await callRpc("remit_cash_to_accountant", args)) as unknown as { count: number; total: number },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.customerPayments.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activities.all(user?.tenantId ?? "") });
    },
  });
}

/** Walk-in takings (Phase 3c): confirming or declining changes sales, money figures and notifications. */
function useWalkInMutation<N extends "confirm_walk_in_sale" | "decline_walk_in_sale">(name: N) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (args: PlannedRpcs[N]) => {
      await callRpc(name, args);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sales"] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.activities.all(user?.tenantId ?? "") });
    },
  });
}
/** The Accountant or Owner confirms walk-in takings (RPC confirm_walk_in_sale). */
export const useConfirmWalkInSale = () => useWalkInMutation("confirm_walk_in_sale");
/** The Accountant or Owner declines walk-in takings with a reason (RPC decline_walk_in_sale). */
export const useDeclineWalkInSale = () => useWalkInMutation("decline_walk_in_sale");
