import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Wifi, WifiOff } from "lucide-react";
import { StatusBadge } from "@/components/kit/status-badge";

/** A dashboard card in the approved design: 14px corners, title row with an optional action. */
export function DashCard({
  title,
  meta,
  action,
  children,
  className = "",
  bodyClassName = "px-5 pb-5 sm:px-6 sm:pb-6",
}: {
  title: string;
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={`flex min-w-0 flex-col rounded-[14px] border border-border bg-card shadow-panel ${className}`}
    >
      <div className="flex items-start justify-between gap-3 px-5 pb-4 pt-5 sm:px-6">
        <div className="min-w-0">
          <h2 className="truncate text-section font-semibold">{title}</h2>
          {meta && <p className="mt-0.5 truncate text-caption text-muted-foreground">{meta}</p>}
        </div>
        {action}
      </div>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

/** The small arrow in a card's corner that opens the full page. */
export function CornerLink({
  to,
  search,
  label,
}: {
  to: string;
  search?: Record<string, string>;
  label: string;
}) {
  return (
    <Link
      to={to as never}
      search={search as never}
      aria-label={label}
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground sm:size-7"
    >
      <ArrowUpRight className="size-4" />
    </Link>
  );
}

/** Online / offline, for the sync badge. */
function useOnline() {
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** The header badge: "Online · synced" or "Offline". */
export function SyncBadge() {
  const online = useOnline();
  return (
    <StatusBadge tone={online ? "success" : "warning"}>
      <span className="inline-flex items-center gap-1.5">
        {online ? (
          <Wifi className="size-3.5" aria-hidden />
        ) : (
          <WifiOff className="size-3.5" aria-hidden />
        )}
        {online ? "Online · synced" : "Offline"}
      </span>
    </StatusBadge>
  );
}
