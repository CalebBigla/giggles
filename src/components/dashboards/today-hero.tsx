/**
 * PARKED (Phase 1): nothing imports this file. Kept on purpose, not deleted, so it can
 * be brought back. See docs/TEMPLATE_LEFTOVERS.md.
 */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { BadgeCheck, Banknote, Boxes, MapPin, PiggyBank, ShoppingBag, Trophy, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Db } from "@/data/mock-db";
import type { AccessScope } from "@/lib/session";
import { useVisitsForDay } from "@/hooks/use-visits";
import { useSalesReport } from "@/hooks/use-giggles-reports";
import { getSalesRevenue, filterSales, saleTotal } from "@/lib/calculations";
import { getRepPaymentSummary } from "@/lib/payment-calculations";
import { channelLabel } from "@/components/customers/channel-badge";
import { formatNaira } from "@/lib/format";

type Tone = "coral" | "mint" | "sun" | "plum";
const toneClass: Record<Tone, string> = {
  coral: "bg-primary text-primary-foreground",
  mint: "bg-secondary text-secondary-foreground",
  sun: "bg-accent text-accent-foreground",
  plum: "bg-violet-soft text-violet",
};

function TodayCard({ icon: Icon, tone, label, value, detail, to }: { icon: LucideIcon; tone: Tone; label: string; value: string; detail?: ReactNode; to?: string }) {
  const body = (
    <article className={`h-full rounded-3xl p-5 shadow-panel transition-transform duration-200 hover:-translate-y-0.5 ${toneClass[tone]}`}>
      <div className="flex items-center justify-between">
        <p className="text-label font-bold opacity-85">{label}</p>
        <span className="grid size-9 place-items-center rounded-2xl bg-card/25"><Icon className="size-5" /></span>
      </div>
      <p className="mt-3 truncate text-3xl font-black tabular-nums tracking-tight">{value}</p>
      {detail && <div className="mt-1 text-caption font-semibold opacity-80">{detail}</div>}
    </article>
  );
  return to ? <Link to={to} className="block rounded-3xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">{body}</Link> : body;
}

const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };
const localDay = () => new Date().toLocaleDateString("en-CA");
const shift = (iso: string, days: number) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + days); return d.toLocaleDateString("en-CA"); };

function Frame({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <p className="mb-3 text-2xl font-black tracking-tight">{greet()}, {name.split(" ")[0]} <span aria-hidden>👋</span></p>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">{children}</div>
    </section>
  );
}

function stockValue(db: Db, branchIds: string[] | null) {
  return db.inventory
    .filter((i) => !branchIds || branchIds.includes(i.branchId))
    .reduce((t, i) => t + i.quantityOnHand * (db.products.find((p) => p.id === i.productId)?.unitPrice ?? 0), 0);
}

export function RepToday({ db, scope }: { db: Db; scope: AccessScope }) {
  const today = db.tenant.referenceDate;
  const { data: visits = [] } = useVisitsForDay(localDay());
  const repId = scope.user.id;
  const sold = getSalesRevenue(db, { repId, range: { from: today, to: today } });
  const count = filterSales(db, { repId, range: { from: today, to: today } }).length;
  const stock = db.inventory.filter((i) => i.branchId === scope.user.branchId).reduce((t, i) => t + i.quantityOnHand, 0);
  const cash = getRepPaymentSummary(db, repId).outstanding;
  return (
    <Frame name={scope.user.name ?? ""}>
      <TodayCard icon={MapPin} tone="coral" label="Visits today" value={String(visits.length)} detail={`${visits.filter((v) => v.outcome === "order_taken").length} with orders`} to="/visits" />
      <TodayCard icon={ShoppingBag} tone="mint" label="Sales today" value={formatNaira(sold)} detail={`${count} sale${count === 1 ? "" : "s"}`} to="/sales" />
      <TodayCard icon={Boxes} tone="sun" label="Stock on hand" value={stock.toLocaleString("en-NG")} detail="units in the warehouse" to="/inventory" />
      <TodayCard icon={Wallet} tone="plum" label="Cash to remit" value={formatNaira(cash)} to="/payment" />
    </Frame>
  );
}

export function StorekeeperToday({ db, scope }: { db: Db; scope: AccessScope }) {
  const today = db.tenant.referenceDate;
  const mine = db.sales.filter((s) => s.salesRepId === scope.user.id && s.saleDate === today && s.status === "completed");
  const sold = mine.reduce((t, s) => t + saleTotal(s), 0);
  const taken = db.customerPayments.filter((p) => p.receivedBy === scope.user.id && p.paymentDate === today && p.status !== "declined").reduce((t, p) => t + p.amount, 0);
  const branch = scope.user.branchId ? [scope.user.branchId] : null;
  const low = db.inventory.filter((i) => (!branch || branch.includes(i.branchId)) && i.quantityOnHand - i.quantityReserved <= i.lowStockThreshold).length;
  return (
    <Frame name={scope.user.name ?? ""}>
      <TodayCard icon={ShoppingBag} tone="coral" label="Sales today" value={formatNaira(sold)} detail={`${mine.length} line${mine.length === 1 ? "" : "s"}`} to="/customers" />
      <TodayCard icon={Banknote} tone="mint" label="Payments taken" value={formatNaira(taken)} to="/customers" />
      <TodayCard icon={Boxes} tone="sun" label="Stock value" value={formatNaira(stockValue(db, branch))} to="/inventory" />
      <TodayCard icon={BadgeCheck} tone="plum" label="Low stock" value={String(low)} detail="products at or below threshold" to="/inventory" />
    </Frame>
  );
}

export function ManagerToday({ db, scope }: { db: Db; scope: AccessScope }) {
  const today = db.tenant.referenceDate;
  const { data } = useSalesReport({ p_from: shift(today, -6), p_to: today, p_product_id: null, p_category: null, p_channel: null });
  const top = data?.byPerson[0];
  const pending = db.approvals.filter((a) => a.status === "pending").length + db.customerPayments.filter((p) => p.status === "submitted" || p.status === "acknowledged").length;
  const ch = (c: "modern_trade" | "general_trade") => data?.byChannel.find((x) => x.channel === c)?.value ?? 0;
  const mt = ch("modern_trade"), gt = ch("general_trade");
  return (
    <Frame name={scope.user.name ?? ""}>
      <TodayCard icon={ShoppingBag} tone="coral" label="Sales · 7 days" value={formatNaira(data?.total ?? 0)} to="/reports" />
      <TodayCard icon={PiggyBank} tone="mint" label="By channel" value={formatNaira(mt)} detail={`${channelLabel.modern_trade} · ${channelLabel.general_trade} ${formatNaira(gt)}`} to="/reports" />
      <TodayCard icon={Trophy} tone="sun" label="Top seller" value={top ? top.name.split(" ")[0]! : "—"} detail={top ? formatNaira(top.value) : "No sales yet"} to="/reports" />
      <TodayCard icon={BadgeCheck} tone="plum" label="Waiting on you" value={String(pending)} detail="approvals and payments" to="/approvals" />
    </Frame>
  );
}

export function OwnerToday({ db, scope }: { db: Db; scope: AccessScope }) {
  const today = db.tenant.referenceDate;
  const { data } = useSalesReport({ p_from: shift(today, -13), p_to: today, p_product_id: null, p_category: null, p_channel: null });
  const days = data?.byDay ?? [];
  const max = Math.max(1, ...days.map((d) => d.value));
  const chTotal = (data?.byChannel ?? []).reduce((t, c) => t + c.value, 0) || 1;
  const mtShare = Math.round(((data?.byChannel.find((c) => c.channel === "modern_trade")?.value ?? 0) / chTotal) * 100);
  const cash = db.customerPayments.filter((p) => p.status === "confirmed").reduce((t, p) => t + p.amount, 0)
    - db.expenses.filter((e) => e.status !== "voided").reduce((t, e) => t + e.amount, 0);
  return (
    <Frame name={scope.user.name ?? ""}>
      <TodayCard icon={ShoppingBag} tone="coral" label="Revenue · 14 days" value={formatNaira(data?.total ?? 0)} to="/reports"
        detail={<span className="mt-2 flex h-8 items-end gap-0.5" aria-hidden>{days.map((d) => <span key={d.date} className="flex-1 rounded-t bg-primary-foreground/70" style={{ height: `${Math.max(8, (d.value / max) * 100)}%` }} />)}</span>} />
      <TodayCard icon={PiggyBank} tone="mint" label="Channel split" value={`${mtShare}% / ${100 - mtShare}%`} detail="Modern · General trade" to="/reports" />
      <TodayCard icon={Boxes} tone="sun" label="Stock value" value={formatNaira(stockValue(db, null))} to="/inventory" />
      <TodayCard icon={Wallet} tone="plum" label="Cash position" value={formatNaira(cash)} detail="confirmed payments − expenses" to="/payment" />
    </Frame>
  );
}
