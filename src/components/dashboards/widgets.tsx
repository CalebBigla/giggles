/** Building blocks of the Giggles dashboards: flat cards with a small-caps label, joined KPI strips, bar rows. */
import type { ReactNode } from "react";
import { CountUp } from "@/components/count-up";
import { AlertTriangle, Loader2 } from "lucide-react";
import { errorMessage } from "@/components/shared";

export function Widget({ label, meta, action, children, className = "", bodyClassName = "p-4" }: {
  label: string; meta?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string;
}) {
  return (
    <section className={`flex min-w-0 flex-col rounded-xl border border-border bg-card ${className}`}>
      <div className="flex min-h-11 items-center justify-between gap-3 px-4 pt-3">
        <div className="min-w-0">
          <h2 className="truncate text-[0.72rem] font-bold uppercase tracking-[0.12em] text-muted-foreground">{label}</h2>
          {meta && <p className="truncate text-caption text-muted-foreground/80">{meta}</p>}
        </div>
        {action}
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/** One card split into equal cells: label, figure, a short note. */
export function KpiStrip({ items, loading }: { items: { label: string; value: string; note?: ReactNode; tone?: "up" | "down" | "warn" }[]; loading?: boolean }) {
  return (
    <section aria-label="Key figures" className="grid overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-2 lg:[grid-template-columns:repeat(var(--n),minmax(0,1fr))]" style={{ ["--n" as string]: items.length }}>
      {items.map((k, i) => (
        <div key={k.label} className={`min-w-0 px-4 py-3.5 ${i > 0 ? "border-t border-border sm:border-t-0 sm:[&:nth-child(n+3)]:border-t lg:border-l lg:[&:nth-child(n+3)]:border-t-0" : ""} ${i % 2 === 1 ? "sm:border-l" : ""}`}>
          <p className="truncate text-caption font-medium text-muted-foreground">{k.label}</p>
          <p className="mt-1 truncate text-[1.35rem] font-bold leading-tight tracking-tight tabular-nums">{loading ? <span className="inline-block h-6 w-24 animate-pulse rounded bg-muted" /> : <CountUp text={k.value} />}</p>
          <p className={`mt-0.5 min-h-4 truncate text-caption tabular-nums ${k.tone === "up" ? "text-success" : k.tone === "down" ? "text-destructive" : k.tone === "warn" ? "text-warning" : "text-muted-foreground"}`}>{loading ? "" : k.note}</p>
        </div>
      ))}
    </section>
  );
}

/** Horizontal bar with label and value; share is 0–100. */
export function BarRow({ label, value, share, sub, accent = false }: { label: ReactNode; value: string; share: number; sub?: ReactNode; accent?: boolean }) {
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between gap-3 text-label">
        <span className="min-w-0 truncate">{label}</span>
        <span className="shrink-0 font-semibold tabular-nums">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={`fill-slide h-full rounded-full ${accent ? "bg-primary" : "bg-foreground/70"}`} style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
      </div>
      {sub && <p className="mt-0.5 text-caption tabular-nums text-muted-foreground">{sub}</p>}
    </div>
  );
}

/** Loading / error / empty states inside a widget body. */
export function WidgetState({ loading, error, empty, emptyText, children }: { loading?: boolean; error?: unknown; empty?: boolean; emptyText: string; children: ReactNode }) {
  if (loading) return <div className="flex h-full min-h-24 items-center justify-center gap-2 text-caption text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading</div>;
  if (error) return <div role="alert" className="flex min-h-24 items-center justify-center gap-2 px-2 text-center text-caption text-destructive"><AlertTriangle className="size-4 shrink-0" />{errorMessage(error)}</div>;
  if (empty) return <div className="flex h-full min-h-24 items-center justify-center px-2 text-center text-caption text-muted-foreground">{emptyText}</div>;
  return <>{children}</>;
}

export const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);
export function change(cur: number, prev: number): { text: string; tone?: "up" | "down" } {
  if (prev <= 0) return { text: cur > 0 ? "No sales in previous period" : "—" };
  const d = ((cur - prev) / prev) * 100;
  return { text: `${d >= 0 ? "+" : ""}${d.toFixed(1)}% vs previous period`, tone: d >= 0 ? "up" : "down" };
}
