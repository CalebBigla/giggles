/**
 * PARKED (Phase 1): nothing imports this file. Kept on purpose, not deleted, so it can
 * be brought back. See docs/TEMPLATE_LEFTOVERS.md.
 */
import { Link } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { CornerLink } from "@/components/dashboards/owner-overview";
import { KpiStrip, Widget, WidgetState } from "@/components/dashboards/widgets";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { useBusinessToday } from "@/hooks/use-global-filters";
import { useInventory } from "@/hooks/use-inventory";
import { useProducts } from "@/hooks/use-products";
import { useCustomerOrders, orderTotal } from "@/hooks/use-orders";
import { useSales } from "@/hooks/use-sales";
import { useCustomers } from "@/hooks/use-customers";
import { useAllCustomerPayments } from "@/hooks/use-customer-payments";
import { customerBalances, packOf, saleValue, stockFlag } from "@/lib/dashboard-metrics";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { formatCompactNaira, formatDayTime, formatNaira, formatNumber } from "@/lib/format";

const PACKS = ["Mini", "Jumbo", "Carton", "Pack"] as const;

/** Storekeeper: the orders to pick, the shelf by size and pack, and the big-store accounts served from the warehouse. */
export function StorekeeperDesk() {
  const { user } = useAuth();
  const today = useBusinessToday();
  const inventory = useInventory();
  const products = useProducts();
  const orders = useCustomerOrders();
  const sales = useSales();
  const customers = useCustomers();
  const payments = useAllCustomerPayments();

  const mine = (sales.data ?? []).filter((s) => s.salesRepId === user?.id);
  const todayValue = mine.filter((s) => s.saleDate === today).reduce((a, s) => a + saleValue(s), 0);
  const monthValue = mine.filter((s) => s.saleDate.slice(0, 7) === today.slice(0, 7)).reduce((a, s) => a + saleValue(s), 0);
  const queue = (orders.data ?? []).filter((o) => o.status === "pending").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const productOf = new Map((products.data ?? []).map((p) => [p.id, p]));
  const rows = (inventory.data ?? []).filter((r) => productOf.get(r.productId)?.productType !== "promo");
  const out = rows.filter((r) => stockFlag(r) === "out").length;
  const low = rows.filter((r) => stockFlag(r) === "low").length;
  const packs = PACKS.filter((pk) => rows.some((r) => packOf(productOf.get(r.productId)?.name ?? "") === pk));
  const balances = customerBalances(sales.data ?? [], payments.data ?? []);
  const modern = (customers.data ?? []).filter((c) => c.channel === "modern_trade" && !c.assignedRepId)
    .map((c) => ({ c, owed: balances.get(c.id) ?? 0 })).sort((a, b) => b.owed - a.owed);

  return (
    <AppShell title="Warehouse" actions={<Button asChild size="sm"><Link to="/customers">Record warehouse sale</Link></Button>}>
      <div className="space-y-4">
        <KpiStrip loading={sales.isLoading || inventory.isLoading} items={[
          { label: "Orders to fulfil", value: String(queue.length), ...(queue.length ? { tone: "warn" as const, note: "Oldest first below" } : { note: "Queue clear" }) },
          { label: "Warehouse sales today", value: formatNaira(todayValue), note: `${formatCompactNaira(monthValue)} this month` },
          { label: "Out of stock", value: String(out), note: "Products", ...(out ? { tone: "down" as const } : {}) },
          { label: "Running low", value: String(low), note: "At or below alert level", ...(low ? { tone: "warn" as const } : {}) },
        ]} />

        <div className="grid gap-4 xl:grid-cols-12">
          <Widget label="Pick queue" meta="Rep orders waiting for stock" className="xl:col-span-5" bodyClassName="px-2 pb-2" action={<CornerLink to="/orders" />}>
            <WidgetState loading={orders.isLoading} error={orders.error} empty={!queue.length} emptyText="No orders waiting.">
              <ul className="divide-y divide-border">
                {queue.slice(0, 8).map((o) => (
                  <li key={o.id}>
                    <Link to="/orders" className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-md px-2 py-2.5 hover:bg-muted">
                      <span className="min-w-0">
                        <span className="block truncate text-label font-semibold">{o.customerName}</span>
                        <span className="block truncate text-caption text-muted-foreground">{o.code} · {o.lines.length} lines · {formatDayTime(o.createdAt, today)}</span>
                      </span>
                      <span className="text-label font-semibold tabular-nums">{formatCompactNaira(orderTotal(o))}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </WidgetState>
          </Widget>

          <Widget label="Shelf" meta="Units on hand · size by pack" className="xl:col-span-7" bodyClassName="overflow-x-auto px-0 pb-1" action={<CornerLink to="/inventory" />}>
            <WidgetState loading={inventory.isLoading || products.isLoading} error={inventory.error} empty={!rows.length} emptyText="No stock recorded yet.">
              <table className="w-full min-w-[420px] text-label">
                <thead><tr className="border-b border-border text-caption text-muted-foreground">
                  <th className="px-4 py-2 text-left font-medium">Size</th>
                  {packs.map((pk) => <th key={pk} className="px-3 py-2 text-right font-medium">{pk === "Pack" ? "Pack" : pk}</th>)}
                </tr></thead>
                <tbody>
                  {PRODUCT_CATEGORIES.map((cat) => {
                    const inCat = rows.filter((r) => productOf.get(r.productId)?.category === cat);
                    if (!inCat.length) return null;
                    return (
                      <tr key={cat} className="border-b border-border last:border-0">
                        <td className="px-4 py-2 font-semibold">{cat}</td>
                        {packs.map((pk) => {
                          const cell = inCat.filter((r) => packOf(productOf.get(r.productId)?.name ?? "") === pk);
                          if (!cell.length) return <td key={pk} className="px-3 py-2 text-right text-muted-foreground/50">·</td>;
                          const qty = cell.reduce((a, r) => a + r.quantityOnHand, 0);
                          const flag = cell.some((r) => stockFlag(r) === "out") ? "out" : cell.some((r) => stockFlag(r) === "low") ? "low" : "ok";
                          return (
                            <td key={pk} className="px-3 py-2 text-right" title={cell.map((r) => productOf.get(r.productId)?.name).join(", ")}>
                              <span className={`inline-block min-w-12 rounded-md px-1.5 py-0.5 tabular-nums ${flag === "out" ? "bg-danger-soft font-semibold text-destructive" : flag === "low" ? "bg-warning-soft font-semibold text-warning" : ""}`}>{formatNumber(qty)}</span>
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </WidgetState>
          </Widget>
        </div>

        <Widget label="Big-store accounts" meta="Modern-trade customers served from the warehouse" bodyClassName="px-2 pb-2" action={<CornerLink to="/customers" />}>
          <WidgetState loading={customers.isLoading} error={customers.error} empty={!modern.length} emptyText="No warehouse customers yet.">
            <ul className="grid gap-x-6 sm:grid-cols-2">
              {modern.map(({ c, owed }) => (
                <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 border-b border-border px-2 py-2 text-label">
                  <span className="truncate">{c.name}</span>
                  <span className={`tabular-nums ${owed > 0 ? "font-semibold text-warning" : "text-muted-foreground"}`}>{owed > 0 ? `owes ${formatCompactNaira(owed)}` : "settled"}</span>
                </li>
              ))}
            </ul>
          </WidgetState>
        </Widget>
      </div>
    </AppShell>
  );
}
