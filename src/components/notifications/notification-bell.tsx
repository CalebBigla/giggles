import { useEffect, useState } from "react";
import { useCountUp } from "@/hooks/use-motion";
import { Link } from "@tanstack/react-router";
import { Bell, CheckCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAuth } from "@/contexts/auth-context";
import { toast } from "sonner";
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from "@/hooks/use-notifications";
import { errorMessage } from "@/components/shared";
import type { AppNotification } from "@/data/mock-db";
import { formatDayTime } from "@/lib/format";

/** Where a notification leads; every target page re-checks the role itself. */
function target(n: AppNotification) {
  // Stock requests were replaced by orders; old notifications open the orders page.
  if (n.entityType === "customer_order" || n.entityType === "stock_request") return { to: "/orders" as const };
  if (n.entityType === "onboarding") return { to: "/team" as const };
  if (n.entityType === "approval_request") return { to: "/approvals" as const };
  if (n.entityType === "stock_exchange") return { to: "/exchanges" as const };
  // The Owner reviews report requests in Approvals; the Supervisor's reports are on their home page.
  if (n.entityType === "report_request") return n.type === "report_requested" ? { to: "/approvals" as const } : { to: "/" as const };
  return { to: "/payment" as const };
}

// Unread count seen last, kept across pages (the header remounts on each page) so the
// bell rings only when something new arrives, not on every navigation.
let lastUnread: number | null = null;

export function NotificationBell() {
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const { data: mine = [], error } = useNotifications(userId);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const failed = (failure: unknown) => toast.error("Could not update notifications", { description: errorMessage(failure) });
  const sorted = [...mine].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const unread = sorted.filter((n) => !n.readAt).length;
  const referenceDate = new Date().toISOString().slice(0, 10);
  const [ring, setRing] = useState(0);
  // The badge counts up to the unread number (from the last page's count, so only changes count).
  const badge = Math.max(1, Math.round(useCountUp(unread, 600, lastUnread ?? 0)));
  useEffect(() => {
    if (lastUnread !== null && unread > lastUnread) setRing((r) => r + 1);
    lastUnread = unread;
  }, [unread]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          className="relative"
        >
          <Bell key={ring} className={`size-4 ${ring ? "ring-once" : ""}`} />
          {unread > 0 && (
            <span className="animate-in zoom-in-50 fade-in duration-300 motion-reduce:animate-none absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-caption font-bold leading-4 text-destructive-foreground">
              {badge > 9 ? "9+" : badge}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(22rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <p className="text-sm font-bold">Notifications</p>
            <p className="text-caption text-muted-foreground">{unread} unread</p>
          </div>
          {unread > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              onClick={() => markAllRead.mutate(userId, { onError: failed })}
            >
              <CheckCheck className="size-3.5" />
              Mark all read
            </Button>
          )}
        </div>
        {error ? (
          <div role="alert" className="px-4 py-10 text-center">
            <p className="text-sm font-semibold text-destructive">Could not load notifications</p>
            <p className="mt-1 text-xs text-muted-foreground">{errorMessage(error)}</p>
          </div>
        ) : sorted.length ? (
          <div className="max-h-96 divide-y divide-border overflow-y-auto">
            {sorted.slice(0, 30).map((n) => (
              <Link
                key={n.id}
                {...target(n)}
                onClick={() => { if (!n.readAt) markRead.mutate(n.id, { onError: failed }); }}
                className={`flex min-h-14 gap-3 px-4 py-3 hover:bg-muted/40 ${n.readAt ? "" : "bg-primary/5"}`}
              >
                <span
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-primary"}`}
                />
                <span className="min-w-0">
                  <span className="block text-xs font-semibold leading-snug">{n.message}</span>
                  <span className="mt-1 block text-caption text-muted-foreground">
                    {formatDayTime(n.createdAt, referenceDate)}
                  </span>
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="px-4 py-10 text-center">
            <p className="text-sm font-semibold">You're all caught up</p>
            <p className="mt-1 text-xs text-muted-foreground">New approvals and updates show here.</p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
