import type { CustomerPayment, Sale } from "@/data/mock-db";
import type { Visit } from "@/hooks/use-visits";
import { saleTotal } from "@/lib/calculations";

/** Presentation-only rollup of this storekeeper's existing warehouse records. */
export function warehouseToday(sales: Sale[], payments: CustomerPayment[], userId: string, day: string) {
  const ownSales = sales.filter((s) => s.salesRepId === userId && s.saleDate === day && s.status === "completed" && !s.isPromo);
  const ownPayments = payments.filter((p) => p.receivedBy === userId && p.paymentDate === day && p.status !== "declined");
  return {
    sales: ownSales,
    payments: ownPayments,
    revenue: ownSales.reduce((sum, s) => sum + saleTotal(s), 0),
    confirmed: ownPayments.filter((p) => p.status === "confirmed").reduce((sum, p) => sum + p.amount, 0),
    awaiting: ownPayments.filter((p) => p.status !== "confirmed").reduce((sum, p) => sum + p.amount, 0),
  };
}

/** The visit hook records check-ins, not plans; never invent a planned count. */
export function visitsToday(visits: Visit[], repId: string) {
  const own = visits.filter((v) => v.repId === repId);
  return { done: own.filter((v) => v.checkOutAt !== null).length, started: own.length, planned: null };
}