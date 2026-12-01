import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, FilterSelect } from "@/components/shared";
import type { Customer } from "@/data/mock-db";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { useRecordWarehouseSale } from "@/hooks/use-sales";
import { getAvailableStock } from "@/lib/inventory-calculations";
import { formatNaira } from "@/lib/format";

type Line = { productId: string; quantity: string };

/** Storekeeper sells from warehouse stock to this customer (pickup or delivery). */
export function WarehouseSaleDialog({ open, onOpenChange, customer, branchId }: {
  open: boolean; onOpenChange: (o: boolean) => void; customer: Customer; branchId: string;
}) {
  const { db } = useLiveWorkspace();
  const record = useRecordWarehouseSale();
  const key = useIdempotencyKey(open);
  const [lines, setLines] = useState<Line[]>([{ productId: "", quantity: "1" }]);
  const [error, setError] = useState("");
  useEffect(() => { if (open) { setLines([{ productId: "", quantity: "1" }]); setError(""); } }, [open]);

  const products = db.products.filter((p) => p.status === "active" && p.productType !== "promo"
    && db.inventory.some((i) => i.branchId === branchId && i.productId === p.id));
  const price = (id: string) => db.products.find((p) => p.id === id)?.unitPrice ?? 0;
  const total = lines.reduce((t, l) => t + price(l.productId) * (Number(l.quantity) || 0), 0);

  const save = async () => {
    const items = lines.filter((l) => l.productId).map((l) => ({ product_id: l.productId, quantity: Number(l.quantity) }));
    if (!items.length) return setError("Add at least one product");
    const short = lines.find((l) => l.productId && Number(l.quantity) > getAvailableStock(db, l.productId, branchId));
    if (short) return setError(`Not enough ${db.products.find((p) => p.id === short.productId)?.name ?? "stock"} in the warehouse`);
    try {
      await record.mutateAsync({
        p_sale_date: db.tenant.referenceDate, p_customer_id: customer.id, p_walk_in_name: null, p_walk_in_phone: null,
        p_items: items, p_idempotency_key: key,
      });
      toast.success(`Sale recorded · ${formatNaira(total)}`);
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record the sale");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !record.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Warehouse sale</DialogTitle>
          <DialogDescription>{customer.name}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {lines.map((l, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_5rem_auto] items-end gap-2">
              <div>
                <Label className="text-xs">Product</Label>
                <div className="mt-1.5">
                  <FilterSelect label={`Product ${i + 1}`} className="w-full" value={l.productId || "none"}
                    onChange={(v) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, productId: v === "none" ? "" : v } : x)))}
                    options={[{ value: "none", label: "Choose" }, ...products.map((p) => ({ value: p.id, label: `${p.name} · ${getAvailableStock(db, p.id, branchId)} left` }))]} />
                </div>
              </div>
              <div>
                <Label className="text-xs" htmlFor={`ws-q-${i}`}>Qty</Label>
                <Input id={`ws-q-${i}`} type="number" min="1" inputMode="numeric" className="mt-1.5" value={l.quantity}
                  onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
              </div>
              <Button variant="ghost" size="icon" aria-label="Remove line" disabled={lines.length === 1}
                onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
            </div>
          ))}
          <Button variant="secondary" size="sm" onClick={() => setLines((ls) => [...ls, { productId: "", quantity: "1" }])}><Plus className="size-4" />Add product</Button>
          <p className="flex items-center justify-between rounded-xl bg-muted px-4 py-3 text-sm"><span>Total</span><span className="font-bold tabular-nums">{formatNaira(total)}</span></p>
          <FieldError message={error} />
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => void save()} disabled={record.isPending}>{record.isPending && <Loader2 className="size-4 animate-spin" />}Record sale</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
