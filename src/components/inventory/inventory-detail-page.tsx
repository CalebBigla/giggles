import { useState } from "react";
import { showBranches } from "@/lib/features";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Plus, SlidersHorizontal } from "lucide-react";

import { AppShell, RestrictedNotice } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { DataGate, DetailItem, EmptyState, Panel, StockStatusBadge } from "@/components/shared";
import { OrderStatusBadge } from "@/components/orders/orders-page";
import { useCustomerOrders } from "@/hooks/use-orders";
import { AddStockDialog } from "@/components/inventory/add-stock-dialog";
import { AdjustStockDialog } from "@/components/inventory/adjust-stock-dialog";
import { MovementList } from "@/components/inventory/movement-list";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { canSeeBranch, getAccessScope, useCurrentUserId } from "@/lib/session";
import { getInventoryMovements, getInventoryRows, resolveInventory } from "@/lib/inventory-calculations";
import { formatDayTime, formatNaira, formatNumber, formatUnits } from "@/lib/format";

export function InventoryDetailPage({ inventoryId }: { inventoryId: string }) {
  const { db, isLoading, error } = useLiveWorkspace({ movements: true });
  const userId = useCurrentUserId();
  const scope = getAccessScope(db, userId);
  const [addOpen, setAddOpen] = useState(false);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const { data: orders = [] } = useCustomerOrders();
  const record = db.inventory.find((i) => i.id === inventoryId);
  const row = record ? resolveInventory(db, record) : null;

  if (isLoading || error) {
    return <AppShell title="Inventory item"><DataGate isLoading={isLoading} error={error}>{null}</DataGate></AppShell>;
  }
  if (!row || !canSeeBranch(scope, row.branch.id)) {
    return <AppShell title="Inventory item"><RestrictedNotice message={row ? "This inventory record is outside your access." : "This inventory record does not exist."} /><div className="mt-4 text-center"><Button variant="secondary" asChild><Link to="/inventory"><ArrowLeft className="size-4" />Back to inventory</Link></Button></div></AppShell>;
  }
  const { product, branch, available, status } = row;
  const movements = getInventoryMovements(db, { productId: product.id, branchId: branch.id });
  // Orders waiting to be fulfilled hold this product's units (the reserved figure).
  const openOrders = orders.filter((o) => o.status === "pending" && o.branchId === branch.id && o.lines.some((l) => l.productId === product.id));
  const otherBranches = getInventoryRows(db, { branchIds: scope.branchIds }).filter((r) => r.product.id === product.id);

  return (
    <AppShell title={product.name} subtitle={showBranches() ? `${branch.name} · ${product.sku}` : product.sku}
      actions={scope.canManageStock && <div className="flex gap-2">
        <Button variant="secondary" onClick={() => setAdjustOpen(true)}><SlidersHorizontal className="size-4" /><span className="hidden sm:inline">Adjust</span></Button>
        <Button onClick={() => setAddOpen(true)}><Plus className="size-4" /><span className="hidden sm:inline">Add Stock</span></Button>
      </div>}>
      <Link to="/inventory" className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />Inventory</Link>
      <div className="mb-5 mt-2 flex flex-wrap items-center gap-3"><h1 className="text-xl font-bold">{product.name}</h1><StockStatusBadge status={status} /></div>

      <section className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel title="Current stock" subtitle={`Last updated ${formatDayTime(row.record.lastUpdated, db.tenant.referenceDate)}`}>
          <div className="grid grid-cols-2 gap-5 p-5 sm:grid-cols-3">
            <DetailItem label="On hand"><span className="text-2xl font-bold">{formatNumber(row.record.quantityOnHand)}</span></DetailItem>
            <DetailItem label="Available"><span className="text-2xl font-bold text-primary">{formatNumber(available)}</span></DetailItem>
            <DetailItem label="Low-stock threshold"><span className="text-2xl font-bold">{row.record.lowStockThreshold}</span></DetailItem>
          </div>
          <div className="mx-5 mb-5 h-2 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${status === "in_stock" ? "bg-success" : status === "low_stock" ? "bg-warning" : "bg-destructive"}`} style={{ width: `${Math.min((available / Math.max(row.record.reorderLevel * 2, 1)) * 100, 100)}%` }} /></div>
          <p className="mx-5 -mt-3 mb-5 text-caption text-muted-foreground">Reorder level {row.record.reorderLevel} · stock value {formatNaira(row.value)} at selling price</p>
        </Panel>
        <Panel title="Product information">
          <div className="grid grid-cols-2 gap-5 p-5">
            <DetailItem label="Product">{product.name}</DetailItem>
            <DetailItem label="SKU"><span className="font-mono text-xs">{product.sku}</span></DetailItem>
            <DetailItem label="Category">{product.category}</DetailItem>
            <DetailItem label="Unit">{product.unit}</DetailItem>
            <DetailItem label="Selling price">{formatNaira(product.unitPrice)}</DetailItem>
            {scope.canSeeCost && <DetailItem label="Unit cost">{product.unitCost === null ? "Not set" : formatNaira(product.unitCost)}</DetailItem>}
            {showBranches() && <DetailItem label="Branch"><Link to="/branches/$branchId" params={{ branchId: branch.id }} className="hover:text-primary">{branch.name}</Link></DetailItem>}
            <DetailItem label="Location">{branch.location}</DetailItem>
          </div>
        </Panel>
      </section>

      <section className="mt-4 grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Panel title="Stock movement history" subtitle={`${movements.length} movements recorded`}>
          <MovementList db={db} movements={movements.slice(0, 40)} />
        </Panel>
        <div className="space-y-4">
          <Panel title="Held for orders" subtitle={`${formatUnits(row.record.quantityReserved)} reserved until fulfilled`}>
            {openOrders.length ? <div className="divide-y divide-border">{openOrders.map((o) => (
              <Link key={o.id} to="/orders" search={{ status: "pending" }} className="flex items-center justify-between gap-3 px-5 py-3 text-xs hover:bg-muted/60">
                <div className="min-w-0"><p className="font-semibold">{o.code} · {o.customerName}</p><p className="text-caption text-muted-foreground">{formatUnits(o.lines.filter((l) => l.productId === product.id).reduce((n, l) => n + l.quantity, 0))} · {db.users.find((u) => u.id === o.repId)?.name ?? "Sales rep"} · {formatDayTime(o.createdAt, db.tenant.referenceDate)}</p></div>
                <OrderStatusBadge status={o.status} />
              </Link>))}</div> : <EmptyState title="Nothing held." detail="No orders are waiting for this product." />}
          </Panel>
          {showBranches() && otherBranches.length > 1 && <Panel title="Stock across branches">
            <div className="divide-y divide-border">{otherBranches.map((r) => (
              <Link key={r.record.id} to="/inventory/$inventoryId" params={{ inventoryId: r.record.id }} className={`flex items-center justify-between px-5 py-3 text-xs hover:bg-muted/60 ${r.record.id === inventoryId ? "bg-muted" : ""}`}>
                <span className="font-semibold">{r.branch.name}</span><span className="flex items-center gap-2"><strong>{formatUnits(r.available)}</strong><StockStatusBadge status={r.status} /></span>
              </Link>))}</div>
          </Panel>}
        </div>
      </section>

      <AddStockDialog open={addOpen} onOpenChange={setAddOpen} scope={scope} defaults={{ branchId: branch.id, productId: product.id }} />
      <AdjustStockDialog record={adjustOpen ? row.record : null} productName={product.name} onClose={() => setAdjustOpen(false)} />
    </AppShell>
  );
}
