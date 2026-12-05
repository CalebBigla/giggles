import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";

export function OperationalMetric({ icon: Icon, label, value, detail, tone = "neutral" }: {
  icon: LucideIcon; label: string; value: string; detail: string; tone?: "neutral" | "success" | "warning" | "danger";
}) {
  const chips = { neutral: "bg-muted text-foreground", success: "bg-success-soft text-success", warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-destructive" };
  return <article className="min-w-0 rounded-xl border border-border bg-card p-5 shadow-panel transition-colors duration-150 hover:border-muted-foreground/40">
    <div className="flex items-center justify-between gap-2"><p className="text-sm font-semibold text-muted-foreground">{label}</p><span className={`grid size-9 shrink-0 place-items-center rounded-lg ${chips[tone]}`}><Icon aria-hidden className="size-4" /></span></div>
    <p className="mt-5 break-words text-3xl font-extrabold leading-tight tabular-nums">{value}</p>
    <p className="mt-2 text-xs text-muted-foreground">{detail}</p>
  </article>;
}

/** Stable, static skeletons: no prolonged or pulsing animation. */
export function OperationalSkeleton({ rep = false }: { rep?: boolean }) {
  return <div role="status" aria-label="Loading dashboard" className="space-y-6">
    <span className="sr-only">Loading dashboard</span>
    <div className={`grid gap-4 ${rep ? "grid-cols-1" : "grid-cols-2 xl:grid-cols-5"}`}>
      {Array.from({ length: rep ? 1 : 5 }, (_, i) => <div key={i} className="rounded-xl border border-border bg-card p-5"><Skeleton className="h-4 w-24 animate-none" /><Skeleton className="mt-6 h-9 w-28 animate-none" /><Skeleton className="mt-3 h-3 w-32 animate-none" /></div>)}
    </div>
    {[0, 1, 2].map((i) => <div key={i} className="rounded-xl border border-border bg-card p-5"><Skeleton className="h-5 w-40 animate-none" />{[0, 1, 2].map((j) => <Skeleton key={j} className="mt-5 h-10 w-full animate-none" />)}</div>)}
  </div>;
}