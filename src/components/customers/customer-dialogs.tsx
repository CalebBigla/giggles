import { useEffect, useState } from "react";
import { needsBranchPicker, showBranches } from "@/lib/features";
import { toast } from "sonner";

import { FieldError, FilterSelect } from "@/components/shared";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Customer, CustomerPaymentMethod } from "@/data/mock-db";
import { getCustomerOrders, getCustomersForScope } from "@/lib/customer-calculations";
import { formatNaira } from "@/lib/format";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useCreateCustomer, useCustomerAccounts, useReassignCustomers, useSetCustomerCreditLimit, useUpdateCustomer } from "@/hooks/use-customers";
import { useRecordCustomerPayment, useRecordReceivedPayment, useRecordWarehousePayment } from "@/hooks/use-customer-payments";
import { useIdempotencyKey } from "@/hooks/use-idempotency-key";
import { useCustomerOrders } from "@/hooks/use-orders";
import { getAccessScope } from "@/lib/session";
import {
  runWrite,
  validateCreditLimit,
  validateCustomerPayment,
  validateReceivedPayment,
  validateCustomerWrite,
  type CustomerInput,
  type FieldErrors,
} from "@/lib/validation";

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string | undefined;
  children: React.ReactNode;
}) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <div className="mt-1.5">{children}</div>
      <FieldError message={error} />
    </div>
  );
}

const blank: CustomerInput = { name: "", contactPerson: "", phone: "", email: "", address: "", channel: "" };

export const CHANNEL_OPTIONS = [
  { value: "general_trade", label: "General trade" },
  { value: "modern_trade", label: "Modern trade" },
];

export function CustomerFormDialog({
  open,
  onOpenChange,
  actorId,
  customer,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  actorId: string;
  customer?: Customer | undefined;
  onSaved?: (c: Customer) => void;
}) {
  const { db } = useLiveWorkspace();
  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer();
  const [form, setForm] = useState<CustomerInput>(blank);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setForm(
      customer
        ? {
            name: customer.name,
            contactPerson: customer.contactPerson,
            phone: customer.phone,
            email: customer.email,
            address: customer.address,
            channel: customer.channel,
          }
        : blank,
    );
    setErrors({});
  }, [open, customer]);
  const set =
    (k: keyof CustomerInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = async () => {
    setBusy(true);
    const fields = {
      p_name: form.name.trim(),
      p_contact_person: form.contactPerson.trim(),
      p_phone: form.phone.trim(),
      p_email: form.email.trim() || null,
      p_address: form.address.trim(),
      p_channel: (form.channel || "general_trade") as "modern_trade" | "general_trade",
    };
    const result = await runWrite(validateCustomerWrite(db, getAccessScope(db, actorId), form, customer), () =>
      customer
        ? updateCustomer.mutateAsync({ p_customer_id: customer.id, ...fields })
        : createCustomer.mutateAsync(fields),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    toast.success(customer ? "Customer updated" : "Customer added");
    onSaved?.(result.data);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{customer ? "Edit customer" : "Add customer"}</DialogTitle>
          <DialogDescription>Customers buy on account.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Name or business name *" error={errors.name}>
              <Input value={form.name} onChange={set("name")} aria-label="Customer name" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Channel *" error={errors.channel}>
              <FilterSelect label="Channel" className="w-full" value={form.channel || "none"}
                onChange={(v) => setForm((f) => ({ ...f, channel: v === "none" ? "" : (v as "modern_trade" | "general_trade") }))}
                options={[{ value: "none", label: "Choose a channel" }, ...CHANNEL_OPTIONS]} />
            </Field>
          </div>
          <Field label="Contact person" error={errors.contactPerson}>
            <Input
              value={form.contactPerson}
              onChange={set("contactPerson")}
              aria-label="Contact person"
            />
          </Field>
          <Field label="Phone *" error={errors.phone}>
            <Input value={form.phone} onChange={set("phone")} aria-label="Phone" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Email" error={errors.email}>
              <Input type="email" value={form.email} onChange={set("email")} aria-label="Email" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Address" error={errors.address}>
              <Textarea value={form.address} onChange={set("address")} aria-label="Address" />
            </Field>
          </div>
        </div>
        <FieldError message={errors.form} />
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={save}>
            {busy ? "Saving…" : customer ? "Save changes" : "Add customer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RecordCustomerPaymentDialog({
  open,
  onOpenChange,
  actorId,
  customer,
  orderId: presetOrderId,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  actorId: string;
  /** Leave out to let the Accountant or Owner pick the customer (Payments page). */
  customer?: Customer | null;
  /** Migration 0070: record an instalment against this delivered order (Money desk). */
  orderId?: string | null;
}) {
  const { db } = useLiveWorkspace();
  const recordPayment = useRecordCustomerPayment();
  const recordWarehousePayment = useRecordWarehousePayment();
  const recordReceivedPayment = useRecordReceivedPayment();
  const actorScope = getAccessScope(db, actorId);
  // Who is recording: a rep (their collection), the warehouse, or the Accountant/Owner
  // (money that reached the company account, confirmed as it is recorded).
  const mode = actorScope.canConfirmPayments ? "received" : actorScope.user.role === "storekeeper" ? "warehouse" : "rep";
  const idempotencyKey = useIdempotencyKey(open);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<CustomerPaymentMethod>("cash");
  const [reference, setReference] = useState("");
  const [orderId, setOrderId] = useState("none");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(db.tenant.referenceDate);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [pickedId, setPickedId] = useState("");
  const pickable = customer ? [] : getCustomersForScope(db, actorScope).filter((c) => c.status === "active");
  const target = customer ?? pickable.find((c) => c.id === pickedId) ?? null;
  const { accounts } = useCustomerAccounts(db, getAccessScope(db, actorId));
  const openOrders = (target ? getCustomerOrders(accounts, target.id) : []).filter((o) => o.paymentStatus !== "paid");
  const orderRecords = useCustomerOrders(open);
  const orderCode = (id: string) => (orderRecords.data ?? []).find((o) => o.id === id)?.code ?? "Order";
  const presetOrder = presetOrderId ? openOrders.find((o) => o.orderId === presetOrderId) : undefined;
  useEffect(() => {
    if (!open) return;
    setPickedId("");
    // An instalment on a chosen order starts at what is left on it.
    setAmount(presetOrder ? String(Math.round((presetOrder.total - presetOrder.paid) * 100) / 100) : "");
    setMethod("cash");
    setReference("");
    setOrderId(presetOrderId ?? "none");
    setNote("");
    setDate(db.tenant.referenceDate);
    setErrors({});
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    setBusy(true);
    const input = {
      customerId: target?.id ?? "",
      amount: Number(amount),
      method,
      reference,
      paymentDate: date,
      note,
      ...(orderId !== "none" ? { orderId } : {}),
    };
    const isStorekeeper = mode === "warehouse";
    const result = await runWrite(
      mode === "received" ? validateReceivedPayment(db, actorScope, input) : validateCustomerPayment(db, actorScope, input),
      () =>
      mode === "received"
        ? recordReceivedPayment.mutateAsync({
            p_customer_id: input.customerId,
            p_amount: input.amount,
            p_method: input.method,
            p_reference: input.reference.trim() || null,
            p_payment_date: input.paymentDate,
            p_note: input.note.trim() || null,
            p_idempotency_key: idempotencyKey,
            p_order_id: input.orderId ?? null,
          })
        : isStorekeeper
        ? recordWarehousePayment.mutateAsync({
            p_customer_id: input.customerId,
            p_amount: input.amount,
            p_method: input.method,
            p_reference: input.reference.trim() || null,
            p_payment_date: input.paymentDate,
            p_note: input.note.trim() || null,
            p_idempotency_key: idempotencyKey,
          })
        : recordPayment.mutateAsync({
        p_customer_id: input.customerId,
        p_amount: input.amount,
        p_method: input.method,
        p_reference: input.reference.trim() || null,
        p_payment_date: input.paymentDate,
        p_order_id: input.orderId ?? null,
        p_note: input.note.trim() || null,
        p_idempotency_key: idempotencyKey,
      }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    if (mode === "received")
      toast.success("Payment recorded · confirmed", input.orderId
        ? { description: "It comes off the order, the customer's debt and what the rep owes." }
        : {});
    else if (isStorekeeper)
      toast.success("Payment recorded · awaiting the accountant's confirmation", {
        description: "It comes off the customer's debt once the accountant confirms it.",
      });
    else
      toast.success("Cash recorded · with you", {
        description: "Remit it to the accountant from your Today screen. It counts once the accountant confirms it.",
      });
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{presetOrderId ? "Record a payment on this order" : mode === "received" ? "Record payment received" : "Record payment"}</DialogTitle>
          <DialogDescription>
            {mode === "received"
              ? `${target ? `${target.name}. ` : ""}Cash the rep handed you, or a transfer into the company account. Record part payments as they come. It is confirmed as you record it, and the rep is told.`
              : mode === "warehouse"
                ? `${target?.name ?? ""}. Comes off the customer's debt once the accountant confirms it.`
                : `${target?.name ?? ""}. Cash you collected stays with you until you remit it to the accountant. It comes off the customer's debt, and counts as your sales, once the accountant confirms it. Transfers go straight into the company account; the accountant records them.`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {!customer && (
            <div className="sm:col-span-2">
              <Field label="Customer *" error={errors.customerId}>
                <FilterSelect
                  label="Customer"
                  className="w-full"
                  value={pickedId || "none"}
                  onChange={(v) => setPickedId(v === "none" ? "" : v)}
                  options={[{ value: "none", label: "Choose a customer" }, ...pickable.map((c) => ({ value: c.id, label: c.name }))]}
                />
              </Field>
            </div>
          )}
          <Field label="Amount (₦) *" error={errors.amount}>
            <Input
              type="number"
              min="0"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-label="Amount"
            />
          </Field>
          <Field label="Date *" error={errors.paymentDate}>
            <Input
              type="date"
              max={db.tenant.referenceDate}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="Payment date"
            />
          </Field>
          {/* Phase 3 flow (0066): reps record cash only. */}
          {mode === "rep" ? (
            <Field label="Method" error={errors.method}>
              <Input value="Cash" readOnly aria-label="Method" />
            </Field>
          ) : (
          <Field label="Method *" error={errors.method}>
            <FilterSelect
              label="Method"
              className="w-full"
              value={method}
              onChange={(v) => setMethod(v as CustomerPaymentMethod)}
              options={[
                { value: "cash", label: "Cash" },
                { value: "transfer", label: "Transfer" },
              ]}
            />
          </Field>
          )}
          <Field label={`${mode === "received" ? "Bank reference" : "Reference"}${method === "transfer" ? " *" : ""}`} error={errors.reference}>
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              aria-label="Reference"
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label={presetOrderId ? "Order" : "Link to order (optional)"} error={errors.orderId}>
              {presetOrder ? (
                <Input
                  readOnly
                  aria-label="Order"
                  value={`${orderCode(presetOrder.orderId)} · ${formatNaira(presetOrder.total)} · ${formatNaira(presetOrder.total - presetOrder.paid)} left`}
                />
              ) : (
                <FilterSelect
                  label="Order"
                  className="w-full"
                  value={orderId}
                  onChange={setOrderId}
                  options={[
                    { value: "none", label: "Apply to oldest unpaid orders" },
                    ...openOrders.map((o) => ({
                      value: o.orderId,
                      label: `${orderCode(o.orderId)} · ${formatNaira(o.total - o.paid)} due`,
                    })),
                  ]}
                />
              )}
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Note">
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
            </Field>
          </div>
        </div>
        <FieldError message={(customer ? errors.customerId : undefined) ?? errors.form} />
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy || !target || !(Number(amount) > 0)} onClick={save}>
            {busy ? "Saving…" : mode === "received" ? "Record as confirmed" : "Record payment"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CreditLimitDialog({
  open,
  onOpenChange,
  actorId,
  customer,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  actorId: string;
  customer: Customer;
}) {
  const { db } = useLiveWorkspace();
  const setCreditLimit = useSetCustomerCreditLimit();
  const [value, setValue] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setValue(customer.creditLimit ? String(customer.creditLimit) : "");
      setErrors({});
    }
  }, [open, customer]);
  const save = async () => {
    setBusy(true);
    const limit = value === "" ? null : Number(value);
    const result = await runWrite(validateCreditLimit(db, getAccessScope(db, actorId), limit), () =>
      // A zero limit clears it, as before.
      setCreditLimit.mutateAsync({ p_customer_id: customer.id, p_credit_limit: limit ? limit : null }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    toast.success("Credit limit updated");
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Credit limit</DialogTitle>
          <DialogDescription>Leave empty for no limit.</DialogDescription>
        </DialogHeader>
        <Field label="Limit (₦)" error={errors.creditLimit ?? errors.form}>
          <Input
            type="number"
            min="0"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Credit limit"
          />
        </Field>
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Owner moves a customer to another active rep. Only the customer and its ledger move. */
export function ReassignCustomerDialog({
  open,
  onOpenChange,
  customer,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  customer: Customer;
}) {
  const { db } = useLiveWorkspace();
  const reassign = useReassignCustomers();
  const [repId, setRepId] = useState("none");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setRepId("none");
    setErrors({});
  }, [open]);
  const reps = db.users.filter(
    (u) => u.role === "sales_rep" && u.status === "active" && u.id !== customer.assignedRepId,
  );
  const save = async () => {
    if (repId === "none") {
      setErrors({ form: "Choose a sales representative" });
      return;
    }
    setBusy(true);
    const result = await runWrite(null, () =>
      reassign.mutateAsync({ p_customer_ids: [customer.id], p_rep_id: repId }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    toast.success(`${customer.name} reassigned`);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Reassign customer</DialogTitle>
          <DialogDescription>
            The new rep takes over {customer.name}'s details and ledger. Past sales and targets stay
            with the rep who made them.
          </DialogDescription>
        </DialogHeader>
        <Field label="New sales representative *" error={errors.form ?? errors.repId}>
          <FilterSelect
            label="New sales representative"
            className="w-full"
            value={repId}
            onChange={setRepId}
            options={[
              { value: "none", label: reps.length ? "Select a rep" : "No other active reps" },
              ...reps.map((u) => ({
                value: u.id,
                label: showBranches() ? `${u.name} · ${db.branches.find((b) => b.id === u.branchId)?.name ?? "No branch"}` : u.name,
              })),
            ]}
          />
        </Field>
        <DialogFooter>
          <Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={busy || !reps.length} onClick={save}>
            {busy ? "Saving…" : "Reassign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
