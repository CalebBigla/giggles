import { Loader2, LogIn } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { OpenVisitCard } from "@/components/visits/visit-flow";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useOpenVisit, useStartVisit } from "@/hooks/use-visits";
import { getAccessScope, useCurrentUserId } from "@/lib/session";

/**
 * The visit on a customer's page: check in here, or the open visit with Raise order,
 * Cash collected and Check out. Same flow as Visits; no location is sent.
 */
export function VisitPanel({
  customerId,
  customerName,
}: {
  customerId: string;
  customerName: string;
}) {
  const { db } = useLiveWorkspace();
  const scope = getAccessScope(db, useCurrentUserId());
  const { data: open, isLoading } = useOpenVisit();
  const { start, busy } = useStartVisit();

  if (isLoading) return null;
  if (open?.customerId === customerId) {
    return (
      <div className="mb-5">
        <OpenVisitCard db={db} scope={scope} visit={open} />
      </div>
    );
  }
  return (
    <section
      aria-label="Visit"
      className="mb-5 flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-panel sm:flex-row sm:items-center sm:justify-between sm:p-5"
    >
      {open ? (
        <>
          <p className="text-label text-muted-foreground">
            You're checked in at{" "}
            {db.customers.find((c) => c.id === open.customerId)?.name ?? "another customer"}. Check
            out there first.
          </p>
          <Button asChild variant="secondary" className="min-h-12 sm:min-h-9">
            <Link to="/visits">Go to my visit</Link>
          </Button>
        </>
      ) : (
        <>
          <p className="text-label text-muted-foreground">
            At {customerName} now? Check in to raise their order.
          </p>
          <Button
            className="min-h-12 text-base sm:min-h-9 sm:text-sm"
            onClick={() => start(customerId, customerName)}
            disabled={busy}
          >
            {busy ? <Loader2 className="animate-spin" /> : <LogIn />}
            Check in
          </Button>
        </>
      )}
    </section>
  );
}
