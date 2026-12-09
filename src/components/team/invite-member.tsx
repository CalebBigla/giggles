import { useEffect, useState, type FormEvent } from "react";
import { Loader2, Mail, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError, FilterSelect, Panel } from "@/components/shared";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { useRevokeInvite, useSendInvite, useTeamInvites } from "@/hooks/use-team-invites";
import { roleLabel, formatDate } from "@/lib/format";
import type { AccessScope } from "@/lib/session";
import { isEnabled } from "@/lib/features";

type InviteRole = "manager" | "storekeeper" | "sales_rep";

/**
 * Invite by email: name, email, phone, role. With onboarding on, the email opens the staff
 * onboarding form (password on its last step) and the Owner approves the submitted form;
 * otherwise the person sets a password from the email.
 */
export function InviteMemberDialog({ open, onOpenChange, scope }: { open: boolean; onOpenChange: (o: boolean) => void; scope: AccessScope }) {
  const roles: InviteRole[] = scope.user.role === "owner" ? ["manager", "storekeeper", "sales_rep"] : ["storekeeper", "sales_rep"];
  const [form, setForm] = useState({ name: "", email: "", phone: "", role: "sales_rep" as InviteRole });
  const [error, setError] = useState("");
  const key = useIdempotencyKey(open);
  const send = useSendInvite();
  const withForm = isEnabled("onboarding");
  useEffect(() => { if (open) { setForm({ name: "", email: "", phone: "", role: "sales_rep" }); setError(""); } }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const [first = "", ...rest] = form.name.trim().split(/\s+/);
    if (!first || !form.email.trim()) return setError("Name and email are required.");
    try {
      await send.mutateAsync({ firstName: first, lastName: rest.join(" "), email: form.email.trim().toLowerCase(), phone: form.phone.trim(), role: form.role, idempotencyKey: key });
      toast.success(`Invite sent to ${form.email.trim()}`, withForm
        ? { description: "They fill in the onboarding form from the email. Their account opens once the Owner approves it." }
        : scope.user.role === "owner" ? undefined : { description: "The Owner confirms their account after they sign up." });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the invite.");
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !send.isPending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Invite team member</DialogTitle>
          <DialogDescription>
            {withForm
              ? "They get an email with the staff onboarding form, where they also set their password. They can sign in once the Owner approves the form."
              : <>They get an email to set their password.{scope.user.role !== "owner" && " The Owner confirms their account before they can sign in."}</>}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3" noValidate>
          <div><Label htmlFor="inv-name">Full name *</Label><Input id="inv-name" className="mt-1.5" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ngozi Umeh" /></div>
          <div><Label htmlFor="inv-email">Email *</Label><Input id="inv-email" type="email" className="mt-1.5" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
          <div><Label htmlFor="inv-phone">Phone</Label><Input id="inv-phone" type="tel" className="mt-1.5" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0803 000 0000" /></div>
          <div><Label>Role *</Label><div className="mt-1.5"><FilterSelect label="Role" className="w-full" value={form.role} onChange={(v) => setForm({ ...form, role: v as InviteRole })} options={roles.map((r) => ({ value: r, label: roleLabel[r] }))} /></div></div>
          <FieldError message={error} />
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={send.isPending}>{send.isPending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}Send invite</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Invites not yet accepted, with Revoke. */
export function PendingInvites() {
  const { data = [] } = useTeamInvites();
  const revoke = useRevokeInvite();
  const pending = data.filter((i) => !i.usedAt && !i.revokedAt);
  if (!pending.length) return null;
  return (
    <Panel title="Pending invites" className="mb-5 overflow-hidden">
      <ul className="divide-y divide-border">
        {pending.map((i) => (
          <li key={i.id} className="flex items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-label font-medium">{i.firstName} {i.lastName} · {roleLabel[i.role as InviteRole]}</p>
              <p className="truncate text-caption text-muted-foreground">{i.email} · {new Date(i.expiresAt) < new Date() ? "Expired" : `Expires ${formatDate(i.expiresAt.slice(0, 10))}`}</p>
            </div>
            <Button size="sm" variant="ghost" disabled={revoke.isPending}
              onClick={() => revoke.mutate(i.id, { onSuccess: () => toast.success("Invite revoked"), onError: () => toast.error("Could not revoke") })}>
              <X className="size-4" />Revoke
            </Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
