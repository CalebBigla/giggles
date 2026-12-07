/** Giggles runs one warehouse: the tenant's first active branch, used wherever a branch is needed. */
import { useLiveWorkspace } from "@/hooks/use-live-workspace";

export function useWarehouse() {
  const { db, isLoading } = useLiveWorkspace();
  const warehouse = [...db.branches].filter((b) => b.status === "active").sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null;
  return { warehouse, warehouseId: warehouse?.id ?? null, isLoading };
}
