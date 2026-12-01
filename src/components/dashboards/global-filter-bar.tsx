import { CalendarRange } from "lucide-react";
import { Input } from "@/components/ui/input";
import { FilterSelect } from "@/components/shared";
import { useProducts } from "@/hooks/use-products";
import { useGlobalFilters } from "@/hooks/use-global-filters";
import { PRODUCT_CATEGORIES } from "@/lib/product-categories";
import { periodLabel, type PeriodPreset } from "@/lib/dashboard-filters";
import { formatShortDate } from "@/lib/format";

const PRESETS: PeriodPreset[] = ["today", "7d", "30d", "month", "custom"];

/** Period · Product · Category · Channel, shared by the Owner and manager dashboards and both reports. */
export function GlobalFilterBar() {
  const { filters, range, set } = useGlobalFilters();
  const { data: products = [] } = useProducts();
  const productOptions = products.filter((p) => p.productType !== "promo" && (!filters.category || p.category === filters.category));
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
      <div className="inline-flex rounded-lg border border-border bg-card p-0.5" role="radiogroup" aria-label="Period">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={filters.period === p}
            onClick={() => set(p === "custom" ? { period: p, from: range.from, to: range.to } : { period: p, from: undefined, to: undefined })}
            className={`h-8 rounded-md px-2.5 text-caption font-semibold transition-colors duration-150 ${filters.period === p ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
          >
            {periodLabel[p]}
          </button>
        ))}
      </div>
      {filters.period === "custom" ? (
        <div className="flex items-center gap-1.5">
          <Input type="date" aria-label="From" className="h-9 w-[9.5rem]" value={range.from} max={range.to} onChange={(e) => e.target.value && set({ period: "custom", from: e.target.value, to: range.to })} />
          <span className="text-caption text-muted-foreground">to</span>
          <Input type="date" aria-label="To" className="h-9 w-[9.5rem]" value={range.to} min={range.from} onChange={(e) => e.target.value && set({ period: "custom", from: range.from, to: e.target.value })} />
        </div>
      ) : (
        <span className="hidden items-center gap-1.5 text-caption tabular-nums text-muted-foreground sm:inline-flex">
          <CalendarRange className="size-3.5" />{range.from === range.to ? formatShortDate(range.from) : `${formatShortDate(range.from)} – ${formatShortDate(range.to)}`}
        </span>
      )}
      <div className="ml-auto flex flex-wrap gap-2">
        <FilterSelect label="Category" className="h-9 w-full sm:w-36" value={filters.category ?? "all"}
          onChange={(v) => set({ category: v === "all" ? undefined : v, product: undefined })}
          options={[{ value: "all", label: "All categories" }, ...PRODUCT_CATEGORIES.map((c) => ({ value: c, label: c }))]} />
        <FilterSelect label="Product" className="h-9 w-full sm:w-56" value={filters.product ?? "all"}
          onChange={(v) => set({ product: v === "all" ? undefined : v })}
          options={[{ value: "all", label: "All products" }, ...productOptions.map((p) => ({ value: p.id, label: p.name }))]} />
        <FilterSelect label="Channel" className="h-9 w-full sm:w-44" value={filters.channel ?? "all"}
          onChange={(v) => set({ channel: v === "all" ? undefined : (v as "modern_trade" | "general_trade") })}
          options={[{ value: "all", label: "All channels" }, { value: "general_trade", label: "General trade · open markets" }, { value: "modern_trade", label: "Modern trade · big stores" }]} />
      </div>
    </div>
  );
}
