import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import { Switch } from "@/components/ui/switch";
import type { User } from "@/data/mock-db";
import { useSaveEmployeePay } from "@/hooks/use-payroll";
import { formatNaira } from "@/lib/format";
import { NIGERIAN_BANKS } from "@/data/onboarding";
import { computePay, topRate, type PayProfile } from "@/lib/payroll";
import { fieldErrorsFrom } from "@/lib/supabase-helpers";
import type { TaxSettings } from "@/lib/tax";

const FIELDS = ["basic", "accountNumber", "form"] as const;
type Form = {
  basic: string;
  housing: string;
  transport: string;
  otherAllowances: string;
  annualRent: string;
  otherReliefs: string;
  pensionEnabled: boolean;
  nhfEnabled: boolean;
  active: boolean;
  employeeNumber: string;
  jobTitle: string;
  startDate: string;
  tin: string;
  pensionPfa: string;
  rsaPin: string;
  nhfNumber: string;
  bankName: string;
  accountNumber: string;
};
const toForm = (p: PayProfile | null): Form => ({
  basic: p?.basic ? String(p.basic) : "",
  housing: p?.housing ? String(p.housing) : "",
  transport: p?.transport ? String(p.transport) : "",
  otherAllowances: p?.otherAllowances ? String(p.otherAllowances) : "",
  annualRent: p?.annualRent ? String(p.annualRent) : "",
  otherReliefs: p?.otherReliefs ? String(p.otherReliefs) : "",
  pensionEnabled: p?.pensionEnabled ?? true,
  nhfEnabled: p?.nhfEnabled ?? true,
  active: p?.active ?? true,
  employeeNumber: p?.employeeNumber ?? "",
  jobTitle: p?.jobTitle ?? "",
  startDate: p?.startDate ?? "",
  tin: p?.tin ?? "",
  pensionPfa: p?.pensionPfa ?? "",
  rsaPin: p?.rsaPin ?? "",
  nhfNumber: p?.nhfNumber ?? "",
  bankName: p?.bankName ?? "",
  accountNumber: p?.accountNumber ?? "",
});
const n = (v: string) => (v.trim() === "" ? 0 : Number(v));

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string | undefined;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <div className="mt-1.5">{children}</div>
      {hint && !error && <p className="mt-1 text-caption text-muted-foreground">{hint}</p>}
      <FieldError message={error} />
    </div>
  );
}

function Toggle({
  label,
  detail,
  checked,
  onChange,
}: {
  label: string;
  detail: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-border p-3">
      <span>
        <span className="block text-label font-medium">{label}</span>
        <span className="block text-caption text-muted-foreground">{detail}</span>
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </label>
  );
}

/** Set a staff member's monthly pay, statutory choices and identifiers, with a live payslip preview. */
export function PayProfileDialog({
  open,
  onOpenChange,
  staff,
  profile,
  settings,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: User | null;
  profile: PayProfile | null;
  settings: TaxSettings;
}) {
  const save = useSaveEmployeePay();
  const [f, setF] = useState<Form>(toForm(profile));
  const [errors, setErrors] = useState<Partial<Record<(typeof FIELDS)[number], string>>>({});
  useEffect(() => {
    if (open) {
      setF(toForm(profile));
      setErrors({});
    }
  }, [open, profile]);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));

  const preview = useMemo(
    () =>
      computePay(
        {
          basic: n(f.basic),
          housing: n(f.housing),
          transport: n(f.transport),
          otherAllowances: n(f.otherAllowances),
          pensionEnabled: f.pensionEnabled,
          nhfEnabled: f.nhfEnabled,
          annualRent: n(f.annualRent),
          otherReliefs: n(f.otherReliefs),
        },
        settings,
      ),
    [f, settings],
  );

  async function submit() {
    if (!staff) return;
    setErrors({});
    try {
      await save.mutateAsync({
        p_user_id: staff.id,
        p_profile: {
          active: f.active,
          basic: n(f.basic),
          housing: n(f.housing),
          transport: n(f.transport),
          otherAllowances: n(f.otherAllowances),
          annualRent: n(f.annualRent),
          otherReliefs: n(f.otherReliefs),
          pensionEnabled: f.pensionEnabled,
          nhfEnabled: f.nhfEnabled,
          employeeNumber: f.employeeNumber,
          jobTitle: f.jobTitle,
          startDate: f.startDate || null,
          tin: f.tin,
          pensionPfa: f.pensionPfa,
          rsaPin: f.rsaPin,
          nhfNumber: f.nhfNumber,
          bankName: f.bankName,
          accountNumber: f.accountNumber.trim(),
        },
      });
      toast.success(`Pay saved for ${staff.name}`, {
        description: "It is used from the next payroll you prepare.",
      });
      onOpenChange(false);
    } catch (e) {
      setErrors(fieldErrorsFrom(e, FIELDS));
    }
  }

  const money = (k: keyof Form, label: string, hint?: string) => (
    <Field
      label={label}
      error={k === "basic" ? errors.basic : undefined}
      {...(hint ? { hint } : {})}
    >
      <Input
        type="number"
        inputMode="decimal"
        min="0"
        value={f[k] as string}
        onChange={(e) => set(k, e.target.value as never)}
        aria-label={label}
      />
    </Field>
  );
  const text = (k: keyof Form, label: string, placeholder?: string) => (
    <Field label={label} error={k === "accountNumber" ? errors.accountNumber : undefined}>
      <Input
        value={f[k] as string}
        placeholder={placeholder}
        onChange={(e) => set(k, e.target.value as never)}
        aria-label={label}
      />
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => !save.isPending && onOpenChange(o)}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {profile ? "Edit pay" : "Set up pay"} · {staff?.name}
          </DialogTitle>
          <DialogDescription>
            Monthly amounts. Bank details, job title and start date fill in from the staff
            onboarding form when left blank.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 lg:grid-cols-[1fr_260px]">
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-2">
              {money("basic", "Basic salary (₦/month) *")}
              {money("housing", "Housing allowance (₦/month)")}
              {money("transport", "Transport allowance (₦/month)")}
              {money("otherAllowances", "Other allowances (₦/month)")}
            </section>
            <section className="grid gap-3 sm:grid-cols-2">
              <Toggle
                label="National Housing Fund (NHF)"
                detail={`${settings.nhfRate}% of basic salary. On by default; switch off for this employee only.`}
                checked={f.nhfEnabled}
                onChange={(v) => set("nhfEnabled", v)}
              />
              <Toggle
                label="Pension"
                detail={`Employee ${settings.pensionEmployeeRate}%, employer ${settings.pensionEmployerRate}% of basic, housing and transport.`}
                checked={f.pensionEnabled}
                onChange={(v) => set("pensionEnabled", v)}
              />
            </section>
            <section className="grid gap-3 sm:grid-cols-2">
              {money(
                "annualRent",
                "Rent paid (₦/year)",
                `Rent relief: ${settings.rentReliefRate}% of rent, up to ${formatNaira(settings.rentReliefCap)}.`,
              )}
              {money(
                "otherReliefs",
                "Other reliefs (₦/year)",
                "Life insurance, NHIS, mortgage interest, with proof.",
              )}
            </section>
            <section className="grid gap-3 sm:grid-cols-2">
              {text("tin", "Tax ID (TIN)")}
              {text("employeeNumber", "Staff number")}
              {text("pensionPfa", "Pension administrator (PFA)", "e.g. Stanbic IBTC Pension")}
              {text("rsaPin", "RSA PIN", "PEN…")}
              {text("nhfNumber", "NHF number")}
              {text("jobTitle", "Job title")}
              <Field label="Bank">
                <FilterSelect
                  label="Bank"
                  className="w-full"
                  value={f.bankName || "none"}
                  onChange={(v) => set("bankName", v === "none" ? "" : v)}
                  options={[
                    { value: "none", label: "From onboarding form" },
                    ...NIGERIAN_BANKS.map((b) => ({ value: b, label: b })),
                  ]}
                />
              </Field>
              {text("accountNumber", "Account number", "10 digits")}
              <Field label="Start date">
                <Input
                  type="date"
                  value={f.startDate}
                  onChange={(e) => set("startDate", e.target.value)}
                  aria-label="Start date"
                />
              </Field>
            </section>
            {profile && (
              <Toggle
                label="On the payroll"
                detail="Switch off when the staff member leaves. Past payslips stay."
                checked={f.active}
                onChange={(v) => set("active", v)}
              />
            )}
          </div>

          <aside className="h-fit rounded-xl border border-border bg-muted/30 p-4 text-label lg:sticky lg:top-0">
            <p className="font-semibold">Payslip preview</p>
            <p className="text-caption text-muted-foreground">With today's rates</p>
            <dl className="mt-3 space-y-1.5 tabular-nums">
              {(
                [
                  ["Gross pay", preview.gross, ""],
                  ["Pension", -preview.pensionEmployee, ""],
                  ["NHF", -preview.nhf, ""],
                  ["PAYE", -preview.paye, ""],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd>{formatNaira(v)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-2 border-t border-border pt-2 font-semibold">
                <dt>Net pay</dt>
                <dd>{formatNaira(preview.net)}</dd>
              </div>
            </dl>
            <p className="mt-3 text-caption text-muted-foreground">
              Yearly chargeable income {formatNaira(preview.annualChargeable)}
              {preview.paye > 0
                ? ` · top band ${topRate(preview.annualChargeable, settings.payeBands)}%`
                : ""}
              .
              {preview.gross > 0 &&
                preview.gross <= settings.minimumWageMonthly &&
                " At or below the minimum wage: no PAYE."}
            </p>
            <p className="mt-2 text-caption text-muted-foreground">
              Employer pays on top: pension {formatNaira(preview.pensionEmployer)}, NSITF{" "}
              {formatNaira(preview.nsitf)}
              {preview.itf > 0 ? `, ITF ${formatNaira(preview.itf)}` : ""}.
            </p>
          </aside>
        </div>

        <FieldError message={errors.form} />
        <DialogFooter>
          <Button variant="secondary" disabled={save.isPending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={save.isPending || !(n(f.basic) > 0) || !staff}
            onClick={() => void submit()}
          >
            {save.isPending ? "Saving…" : "Save pay"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
