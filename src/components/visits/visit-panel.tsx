import { useState } from "react";
import { Loader2, LogIn, LogOut, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FilterSelect, Panel } from "@/components/shared";
import { currentPosition, useCheckIn, useCheckOut, useOpenVisit } from "@/hooks/use-visits";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import type { VisitOutcome } from "@/lib/rpc";

export const outcomeLabel: Record<VisitOutcome, string> = { order_taken: "Order taken", no_order: "No order", follow_up: "Follow-up" };

/** Rep check-in / check-out on a customer's page. */
export function VisitPanel({ customerId, customerName }: { customerId: string; customerName: string }) {
  const { data: open } = useOpenVisit();
  const checkIn = useCheckIn();
  const checkOut = useCheckOut();
  const [outcome, setOutcome] = useState<VisitOutcome>("order_taken");
  const [note, setNote] = useState("");
  const [locating, setLocating] = useState(false);
  const inKey = useIdempotencyKey(!open);
  const outKey = useIdempotencyKey(!!open);
  const here = open?.customerId === customerId;

  const doCheckIn = async () => {
    setLocating(true);
    const pos = await currentPosition();
    setLocating(false);
    if (pos.denied) toast.warning("Location not available · visit saved without it");
    checkIn.mutate(
      { p_customer_id: customerId, p_lat: pos.lat, p_lng: pos.lng, p_accuracy: pos.accuracy, p_client_time: new Date().toISOString(), p_idempotency_key: inKey },
      { onSuccess: () => toast.success(`Checked in at ${customerName}`), onError: (e) => toast.error(e.message) },
    );
  };
  const doCheckOut = async () => {
    if (!open) return;
    setLocating(true);
    const pos = await currentPosition();
    setLocating(false);
    checkOut.mutate(
      { p_visit_id: open.id, p_lat: pos.lat, p_lng: pos.lng, p_outcome: outcome, p_note: note.trim() || null, p_client_time: new Date().toISOString(), p_idempotency_key: outKey },
      { onSuccess: () => { toast.success("Checked out"); setNote(""); }, onError: (e) => toast.error(e.message) },
    );
  };
  const busy = locating || checkIn.isPending || checkOut.isPending;

  return (
    <Panel title="Visit" className="mb-5">
      <div className="space-y-3 p-5">
        {!open && (
          <Button className="h-14 w-full text-base" onClick={() => void doCheckIn()} disabled={busy}>
            {busy ? <Loader2 className="size-5 animate-spin" /> : <LogIn className="size-5" />}Check in
          </Button>
        )}
        {open && !here && <p className="text-sm text-muted-foreground">You're checked in at another customer. Check out there first.</p>}
        {here && (
          <>
            <p className="flex items-center gap-2 text-sm"><MapPin className="size-4 text-primary" />Checked in at {new Date(open.checkInAt).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" })}</p>
            <FilterSelect label="Outcome" className="w-full" value={outcome} onChange={(v) => setOutcome(v as VisitOutcome)}
              options={(Object.keys(outcomeLabel) as VisitOutcome[]).map((k) => ({ value: k, label: outcomeLabel[k] }))} />
            <Textarea aria-label="Visit note" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button variant="secondary" className="h-14 w-full text-base" onClick={() => void doCheckOut()} disabled={busy}>
              {busy ? <Loader2 className="size-5 animate-spin" /> : <LogOut className="size-5" />}Check out
            </Button>
          </>
        )}
      </div>
    </Panel>
  );
}
