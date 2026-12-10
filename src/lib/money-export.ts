/**
 * The Excel analytics workbook (Phase 3b): one sheet per view, plain values so the
 * Accountant can pivot, filter and total them in Excel. Pure: the caller writes the
 * file with SheetJS (already a dependency).
 */
import type { Db } from "@/data/mock-db";
import type { DateRange } from "@/lib/dates";
import {
  AGE_BUCKETS,
  getCashWithReps,
  getDailyMoneyIn,
  getDebtors,
  getMoneyRows,
  getMoneySummary,
  getSalesByRep,
  getWalkIns,
  isCredited,
  moneyStateLabel,
  walkInStateLabel,
  type MoneyRow,
} from "@/lib/money-desk";
import { getPaymentEntriesForScope, paymentStatusLabel } from "@/lib/payment-calculations";
import type { AccessScope } from "@/lib/session";
import { roleLabel } from "@/lib/format";

export type Sheet = { name: string; rows: Record<string, string | number>[] };

const kobo = (n: number) => Math.round(n * 100) / 100;
const userName = (db: Db, id?: string | null) =>
  id ? (db.users.find((u) => u.id === id)?.name ?? "") : "";

/** Every sheet for the range; customer payments may be pre-filtered by the screen. */
export function buildMoneyWorkbook(
  db: Db,
  scope: AccessScope,
  range: DateRange,
  today: string,
  rows: MoneyRow[] = getMoneyRows(db, scope, { range }),
): Sheet[] {
  const s = getMoneySummary(db, scope, range);
  const debtors = getDebtors(db, scope, today);
  const handIns = getPaymentEntriesForScope(db, scope, { kind: "rep", range });

  const byRep = new Map<
    string,
    {
      name: string;
      role: string;
      cash: number;
      transfer: number;
      customers: Set<string>;
      count: number;
    }
  >();
  for (const r of rows.filter((x) => isCredited(x.state))) {
    const cur = byRep.get(r.receivedBy) ?? {
      name: r.receivedByName,
      role: r.receivedByRole ? roleLabel[r.receivedByRole] : "",
      cash: 0,
      transfer: 0,
      customers: new Set<string>(),
      count: 0,
    };
    cur[r.method] += r.amount;
    cur.customers.add(r.customerId);
    cur.count++;
    byRep.set(r.receivedBy, cur);
  }

  return [
    {
      name: "Summary",
      rows: [
        { Measure: "Period", Value: `${range.from} to ${range.to}` },
        { Measure: "Total debt (customers owe, today)", Value: kobo(s.debt.total) },
        { Measure: "Customers owing", Value: s.debt.customers },
        { Measure: "Goods supplied to customers", Value: kobo(s.supplied) },
        { Measure: "Paid by customers", Value: kobo(s.paid.total) },
        { Measure: "  of which cash", Value: kobo(s.paid.cash) },
        { Measure: "  of which transfer", Value: kobo(s.paid.transfer) },
        { Measure: "Confirmed by the accountant or owner", Value: kobo(s.confirmed.total) },
        { Measure: "Awaiting confirmation (any date)", Value: kobo(s.pending.total) },
        { Measure: "Items awaiting confirmation", Value: s.pending.count },
        { Measure: "  of which walk-in sales", Value: kobo(s.pending.walkIns.total) },
        { Measure: "Cash still with reps (today)", Value: kobo(s.withReps) },
        { Measure: "Exported", Value: new Date().toISOString().slice(0, 16).replace("T", " ") },
      ],
    },
    {
      name: "Customer payments",
      rows: rows.map((r) => ({
        Date: r.date,
        Customer: r.customerName,
        "Received by": r.receivedByName,
        Role: r.receivedByRole ? roleLabel[r.receivedByRole] : "",
        "Sales rep": r.repName === "—" ? "" : r.repName,
        Method: r.method === "cash" ? "Cash" : "Transfer",
        Reference: r.reference,
        "Amount (NGN)": kobo(r.amount),
        Status: moneyStateLabel[r.state],
        "Confirmed by": r.state === "confirmed" ? r.confirmedByName : "",
        Note: r.note,
        ID: r.id,
      })),
    },
    {
      name: "Hand-ins",
      rows: handIns.map((e) => ({
        Date: e.date,
        "Sales rep": userName(db, e.repId),
        "Cash (NGN)": kobo(e.cash),
        "Transfer (NGN)": kobo(e.transfer),
        "Total (NGN)": kobo(e.amount),
        Reference: e.reference ?? "",
        Status: e.voided ? "Voided" : paymentStatusLabel[e.status],
        "Handled by": userName(db, e.handledBy),
        ID: e.id,
      })),
    },
    {
      name: "Debtors",
      rows: debtors.map((d) => ({
        Customer: d.name,
        "Sales rep": d.repName,
        "Owed (NGN)": kobo(d.owed),
        ...Object.fromEntries(AGE_BUCKETS.map((b) => [b.label, kobo(d.ages[b.key])])),
        "Oldest unpaid (days)": d.oldestDays,
        "Last paid": d.lastPaid ?? "",
      })),
    },
    {
      name: "By rep",
      rows: [...byRep.values()]
        .sort((a, b) => b.cash + b.transfer - (a.cash + a.transfer))
        .map((r) => ({
          "Received by": r.name,
          Role: r.role,
          Payments: r.count,
          Customers: r.customers.size,
          "Cash (NGN)": kobo(r.cash),
          "Transfer (NGN)": kobo(r.transfer),
          "Total (NGN)": kobo(r.cash + r.transfer),
        })),
    },
    {
      name: "Confirmed sales by rep",
      rows: getSalesByRep(db, scope, range).map((r) => ({
        "Sales rep": r.name,
        "Confirmed sales (NGN)": kobo(r.confirmed),
        "Cash (NGN)": kobo(r.cash),
        "Transfer (NGN)": kobo(r.transfer),
        Payments: r.payments,
        "Awaiting confirmation (NGN)": kobo(r.pending),
        "Goods supplied (NGN)": kobo(r.supplied),
      })),
    },
    {
      name: "Walk-in sales",
      rows: getWalkIns(db, scope, { range }).map((w) => ({
        Date: w.date,
        Buyer: w.buyer,
        Phone: w.phone,
        "Recorded by": w.recordedByName,
        Role: w.recordedByRole ? roleLabel[w.recordedByRole] : "",
        Units: w.units,
        "Amount (NGN)": kobo(w.amount),
        Status: walkInStateLabel[w.state],
        "Confirmed by": w.state === "confirmed" ? w.confirmedByName : "",
        "Decline reason": w.reason,
      })),
    },
    {
      name: "Daily",
      rows: getDailyMoneyIn(rows, range).map((d) => ({
        Date: d.date,
        "Cash (NGN)": kobo(d.cash),
        "Transfer (NGN)": kobo(d.transfer),
        "Total (NGN)": kobo(d.cash + d.transfer),
      })),
    },
    {
      name: "Cash with reps",
      rows: getCashWithReps(db, scope).map((r) => ({
        "Sales rep": r.name,
        "Holding, not yet confirmed (NGN)": kobo(r.holding),
        "Handed in, awaiting confirmation (NGN)": kobo(r.handedIn),
      })),
    },
  ];
}

/** Write the workbook to a download (browser only). */
export async function downloadWorkbook(sheets: Sheet[], fileName: string) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const ws = XLSX.utils.json_to_sheet(
      sheet.rows.length ? sheet.rows : [{ Note: "Nothing in this view" }],
    );
    const keys = Object.keys(sheet.rows[0] ?? { Note: "" });
    ws["!cols"] = keys.map((k) => ({
      wch: Math.min(
        40,
        Math.max(k.length, ...sheet.rows.map((r) => String(r[k] ?? "").length)) + 2,
      ),
    }));
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(wb, fileName);
}
