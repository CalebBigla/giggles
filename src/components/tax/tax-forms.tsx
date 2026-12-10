import { useEffect, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import type { Expense } from "@/data/mock-db";
import { useClassifyExpenseTax, useSaveTaxSettings, useSaveTaxYearInputs } from "@/hooks/use-tax";
import { formatDate, formatNaira } from "@/lib/format";
import { DEFAULT_PAYE_BANDS, type PayeBand } from "@/lib/payroll";
import { fieldErrorsFrom } from "@/lib/supabase-helpers";
import {
  DEFAULT_TAX_SETTINGS,
  EXPENSE_CATEGORY_LABEL,
  WHT_RATE_OPTIONS,
  type ExpenseTax,
  type TaxSettings,
  type TaxYearInputs,
} from "@/lib/tax";

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string | undefined;
  error?: string | undefined;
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
const n = (v: string) => (v.trim() === "" ? 0 : Number(v));
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

// ---------- tax settings ----------

type RateKey =
  | "vatRate"
  | "citRate"
  | "devLevyRate"
  | "smallTurnoverLimit"
  | "smallAssetsLimit"
  | "rentReliefRate"
  | "rentReliefCap"
  | "minimumWageMonthly"
  | "pensionEmployeeRate"
  | "pensionEmployerRate"
  | "nhfRate"
  | "nsitfRate"
  | "itfRate";
const SETTINGS_FIELDS = [
  "payeBands",
  "vatRate",
  "citRate",
  "devLevyRate",
  "yearEndMonth",
  "form",
] as const;

/** Company identity, VAT, company tax, PAYE bands and statutory rates. Accountant or Owner. */
export function TaxSettingsForm({ settings }: { settings: TaxSettings }) {
  const save = useSaveTaxSettings();
  const [s, setS] = useState(settings);
  const [bands, setBands] = useState<{ upTo: string; rate: string }[]>([]);
  const [errors, setErrors] = useState<Partial<Record<(typeof SETTINGS_FIELDS)[number], string>>>(
    {},
  );
  useEffect(() => {
    setS(settings);
    setBands(
      settings.payeBands.map((b) => ({
        upTo: b.upTo == null ? "" : String(b.upTo),
        rate: String(b.rate),
      })),
    );
  }, [settings]);
  const set = <K extends keyof TaxSettings>(k: K, v: TaxSettings[K]) =>
    setS((x) => ({ ...x, [k]: v }));
  const rate = (k: RateKey, label: string, hint?: string) => (
    <Field label={label} hint={hint} error={(errors as Record<string, string | undefined>)[k]}>
      <Input
        type="number"
        min="0"
        step="0.01"
        value={String(s[k])}
        onChange={(e) => set(k, n(e.target.value))}
        aria-label={label}
      />
    </Field>
  );
  const text = (
    k: "tin" | "rcNumber" | "taxOffice" | "payeState",
    label: string,
    placeholder?: string,
  ) => (
    <Field label={label}>
      <Input
        value={s[k] ?? ""}
        placeholder={placeholder}
        onChange={(e) => set(k, e.target.value)}
        aria-label={label}
      />
    </Field>
  );

  async function submit() {
    setErrors({});
    const payeBands: PayeBand[] = bands.map((b, i) => ({
      upTo: i === bands.length - 1 ? null : n(b.upTo),
      rate: n(b.rate),
    }));
    try {
      await save.mutateAsync({
        p_settings: {
          tin: s.tin ?? "",
          rcNumber: s.rcNumber ?? "",
          taxOffice: s.taxOffice ?? "",
          payeState: s.payeState,
          yearEndMonth: s.yearEndMonth,
          vatRegistered: s.vatRegistered,
          pricesIncludeVat: s.pricesIncludeVat,
          vatRate: s.vatRate,
          smallTurnoverLimit: s.smallTurnoverLimit,
          smallAssetsLimit: s.smallAssetsLimit,
          citRate: s.citRate,
          devLevyRate: s.devLevyRate,
          payeBands,
          rentReliefRate: s.rentReliefRate,
          rentReliefCap: s.rentReliefCap,
          minimumWageMonthly: s.minimumWageMonthly,
          pensionEmployeeRate: s.pensionEmployeeRate,
          pensionEmployerRate: s.pensionEmployerRate,
          nhfRate: s.nhfRate,
          nsitfRate: s.nsitfRate,
          itfRate: s.itfRate,
          itfApplies: s.itfApplies,
        },
      });
      toast.success("Tax settings saved", {
        description:
          "New payroll and the tax pack use them from now on. Saved payslips do not change.",
      });
    } catch (e) {
      setErrors(fieldErrorsFrom(e, SETTINGS_FIELDS));
    }
  }

  const card = (title: string, detail: string, children: ReactNode) => (
    <section className="rounded-[14px] border border-border bg-card p-5 shadow-panel sm:p-6">
      <h3 className="text-section font-semibold">{title}</h3>
      <p className="mb-4 mt-0.5 text-caption text-muted-foreground">{detail}</p>
      {children}
    </section>
  );
  const toggle = (label: string, checked: boolean, onChange: (v: boolean) => void) => (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border p-3 text-label">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </label>
  );

  return (
    <div className="space-y-4">
      <p className="rounded-lg border border-border bg-muted/40 p-3 text-caption text-muted-foreground">
        Defaults follow the Nigeria Tax Act 2025 (in force from 1 January 2026). Check each rate
        with NRS, your State IRS and your tax adviser before filing.{" "}
        {settings.updatedAt
          ? `Last saved ${formatDate(settings.updatedAt.slice(0, 10))}.`
          : "Not yet confirmed by anyone."}
      </p>
      {card(
        "Company",
        "As it appears on your returns.",
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {text("tin", "Company TIN")}
          {text("rcNumber", "RC number (CAC)")}
          {text("taxOffice", "NRS tax office", "e.g. MSTO Ikeja")}
          {text("payeState", "State for PAYE", "Lagos")}
          <Field label="Financial year ends in" error={errors.yearEndMonth}>
            <FilterSelect
              label="Year end"
              className="w-full"
              value={String(s.yearEndMonth)}
              onChange={(v) => set("yearEndMonth", Number(v))}
              options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))}
            />
          </Field>
        </div>,
      )}
      {card(
        "VAT",
        "Charged on goods supplied; input VAT on expenses is set per expense.",
        <div className="grid gap-3 sm:grid-cols-3">
          {toggle("Registered for VAT", s.vatRegistered, (v) => set("vatRegistered", v))}
          {toggle("Selling prices include VAT", s.pricesIncludeVat, (v) =>
            set("pricesIncludeVat", v),
          )}
          {rate("vatRate", "VAT rate (%)")}
        </div>,
      )}
      {card(
        "Company income tax",
        "Small companies (both limits met) pay 0% CIT and no development levy.",
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {rate("citRate", "CIT rate (%)")}
          {rate("devLevyRate", "Development levy (%)", "Of assessable profit")}
          {rate("smallTurnoverLimit", "Small company: turnover up to (₦)")}
          {rate("smallAssetsLimit", "Small company: fixed assets up to (₦)")}
        </div>,
      )}
      {card(
        "PAYE",
        "Yearly bands on chargeable income, after pension, NHF and reliefs.",
        <div className="space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full max-w-xl text-label">
              <thead>
                <tr className="text-left text-caption text-muted-foreground">
                  <th className="py-1.5 pr-3 font-medium">Income up to (₦ a year)</th>
                  <th className="px-3 py-1.5 font-medium">Rate (%)</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {bands.map((b, i) => (
                  <tr key={i}>
                    <td className="py-1 pr-3">
                      {i === bands.length - 1 ? (
                        <span className="text-muted-foreground">Above that</span>
                      ) : (
                        <Input
                          type="number"
                          min="0"
                          value={b.upTo}
                          aria-label={`Band ${i + 1} limit`}
                          onChange={(e) =>
                            setBands((x) =>
                              x.map((y, j) => (j === i ? { ...y, upTo: e.target.value } : y)),
                            )
                          }
                        />
                      )}
                    </td>
                    <td className="px-3 py-1">
                      <Input
                        type="number"
                        min="0"
                        max="100"
                        step="0.5"
                        value={b.rate}
                        aria-label={`Band ${i + 1} rate`}
                        onChange={(e) =>
                          setBands((x) =>
                            x.map((y, j) => (j === i ? { ...y, rate: e.target.value } : y)),
                          )
                        }
                      />
                    </td>
                    <td className="py-1">
                      {bands.length > 1 && (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Remove band ${i + 1}`}
                          onClick={() => setBands((x) => x.filter((_, j) => j !== i))}
                        >
                          <Trash2 />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <FieldError message={errors.payeBands} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                setBands((x) => [...x.slice(0, -1), { upTo: "", rate: "" }, ...x.slice(-1)])
              }
            >
              <Plus /> Add band
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                setBands(
                  DEFAULT_PAYE_BANDS.map((b) => ({
                    upTo: b.upTo == null ? "" : String(b.upTo),
                    rate: String(b.rate),
                  })),
                )
              }
            >
              Use Nigeria Tax Act 2025 bands
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {rate("rentReliefRate", "Rent relief (% of rent)")}
            {rate("rentReliefCap", "Rent relief cap (₦)")}
            {rate("minimumWageMonthly", "Minimum wage (₦/month)", "At or below: no PAYE")}
          </div>
        </div>,
      )}
      {card(
        "Pension, NHF, NSITF and ITF",
        "NHF is switched on or off per employee under Payroll → Staff pay.",
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rate("pensionEmployeeRate", "Pension, employee (%)")}
          {rate("pensionEmployerRate", "Pension, employer (%)")}
          {rate("nhfRate", "NHF (% of basic)")}
          {rate("nsitfRate", "NSITF, employer (% of gross)")}
          {rate("itfRate", "ITF, employer (% of gross)")}
          {toggle("ITF applies to this business", s.itfApplies, (v) => set("itfApplies", v))}
        </div>,
      )}
      <FieldError message={errors.form} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void submit()} disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save tax settings"}
        </Button>
        <Button
          variant="ghost"
          onClick={() =>
            setS({
              ...DEFAULT_TAX_SETTINGS,
              tin: s.tin,
              rcNumber: s.rcNumber,
              taxOffice: s.taxOffice,
              payeState: s.payeState,
              yearEndMonth: s.yearEndMonth,
            })
          }
        >
          Reset rates to the defaults
        </Button>
      </div>
    </div>
  );
}

// ---------- yearly figures ----------

/** Figures the books do not hold, for the CIT computation. */
export function YearInputsForm({ inputs }: { inputs: TaxYearInputs }) {
  const save = useSaveTaxYearInputs();
  const [f, setF] = useState(inputs);
  const [error, setError] = useState("");
  useEffect(() => setF(inputs), [inputs]);
  const money = (
    k:
      | "fixedAssets"
      | "capitalAllowances"
      | "otherIncome"
      | "addbacks"
      | "otherDeductions"
      | "whtCredits",
    label: string,
    hint: string,
  ) => (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        min="0"
        value={f[k] ? String(f[k]) : ""}
        onChange={(e) => setF((x) => ({ ...x, [k]: n(e.target.value) }))}
        aria-label={label}
      />
    </Field>
  );
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {money(
          "fixedAssets",
          "Fixed assets (₦)",
          "Cost of vehicles, equipment, furniture; for the small company test",
        )}
        {money(
          "capitalAllowances",
          "Capital allowances (₦)",
          "From your capital allowance schedule",
        )}
        {money("otherIncome", "Other income (₦)", "Income not from selling goods")}
        {money("addbacks", "Other add-backs (₦)", "Depreciation, fines, donations not allowed")}
        {money("otherDeductions", "Other allowable deductions (₦)", "Anything else the law allows")}
        {money("whtCredits", "WHT credit notes (₦)", "Tax customers deducted from your invoices")}
      </div>
      <Field label="Note">
        <Textarea
          value={f.note ?? ""}
          onChange={(e) => setF((x) => ({ ...x, note: e.target.value }))}
          aria-label="Note"
        />
      </Field>
      <FieldError message={error} />
      <Button
        variant="secondary"
        disabled={save.isPending}
        onClick={async () => {
          setError("");
          try {
            await save.mutateAsync({
              p_year: f.year,
              p_fixed_assets: f.fixedAssets,
              p_capital_allowances: f.capitalAllowances,
              p_other_income: f.otherIncome,
              p_addbacks: f.addbacks,
              p_other_deductions: f.otherDeductions,
              p_wht_credits: f.whtCredits,
              p_note: f.note?.trim() || null,
            });
            toast.success(`Figures for ${f.year} saved`);
          } catch (e) {
            setError(fieldErrorsFrom(e, [] as const).form ?? "Could not save.");
          }
        }}
      >
        {save.isPending ? "Saving…" : "Save these figures"}
      </Button>
    </div>
  );
}

// ---------- one expense ----------

const EXPENSE_FIELDS = ["vatAmount", "whtRate", "payeeName", "form"] as const;

export function ExpenseTaxDialog({
  expense,
  current,
  onClose,
}: {
  expense: Expense | null;
  current: ExpenseTax | null;
  onClose: () => void;
}) {
  const save = useClassifyExpenseTax();
  const [vat, setVat] = useState("");
  const [whtRate, setWhtRate] = useState("0");
  const [payee, setPayee] = useState("");
  const [tin, setTin] = useState("");
  const [deductible, setDeductible] = useState(true);
  const [errors, setErrors] = useState<Partial<Record<(typeof EXPENSE_FIELDS)[number], string>>>(
    {},
  );
  useEffect(() => {
    if (!expense) return;
    setVat(current?.vatAmount ? String(current.vatAmount) : "");
    setWhtRate(String(current?.whtRate ?? 0));
    setPayee(current?.payeeName ?? "");
    setTin(current?.payeeTin ?? "");
    setDeductible(current?.deductible ?? true);
    setErrors({});
  }, [expense, current]);
  const net = expense ? expense.amount - n(vat) : 0;
  const wht = Math.round(net * Number(whtRate)) / 100;
  return (
    <Dialog open={!!expense} onOpenChange={(o) => !o && !save.isPending && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tax on this expense</DialogTitle>
          <DialogDescription>
            {expense &&
              `${expense.description} · ${EXPENSE_CATEGORY_LABEL[expense.category]} · ${formatNaira(expense.amount)} on ${formatDate(expense.expenseDate)}. The expense itself does not change.`}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field
            label="VAT on the invoice (₦)"
            hint="Input VAT you can claim; leave blank if none"
            error={errors.vatAmount}
          >
            <Input
              type="number"
              min="0"
              value={vat}
              onChange={(e) => setVat(e.target.value)}
              aria-label="VAT on the invoice"
            />
          </Field>
          <Field label="WHT deducted" error={errors.whtRate}>
            <FilterSelect
              label="WHT rate"
              className="w-full"
              value={whtRate}
              onChange={setWhtRate}
              options={WHT_RATE_OPTIONS.map((o) => ({ value: String(o.rate), label: o.label }))}
            />
          </Field>
          <Field label={`Paid to${Number(whtRate) > 0 ? " *" : ""}`} error={errors.payeeName}>
            <Input value={payee} onChange={(e) => setPayee(e.target.value)} aria-label="Paid to" />
          </Field>
          <Field label="Their TIN">
            <Input value={tin} onChange={(e) => setTin(e.target.value)} aria-label="Their TIN" />
          </Field>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border p-3 text-label sm:col-span-2">
            <span>
              <span className="block font-medium">Allowed for tax</span>
              <span className="block text-caption text-muted-foreground">
                Switch off for fines, personal spending or donations the law does not allow.
              </span>
            </span>
            <Switch
              checked={deductible}
              onCheckedChange={setDeductible}
              aria-label="Allowed for tax"
            />
          </label>
        </div>
        {Number(whtRate) > 0 && (
          <p className="text-caption text-muted-foreground">
            WHT {formatNaira(wht)} on {formatNaira(net)}. Remit it to NRS by the 21st of next month.
          </p>
        )}
        <FieldError message={errors.form} />
        <DialogFooter>
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button
            disabled={save.isPending}
            onClick={async () => {
              if (!expense) return;
              setErrors({});
              try {
                await save.mutateAsync({
                  p_expense_id: expense.id,
                  p_vat_amount: n(vat),
                  p_wht_rate: Number(whtRate),
                  p_payee_name: payee.trim() || null,
                  p_payee_tin: tin.trim() || null,
                  p_deductible: deductible,
                });
                toast.success("Expense classified for tax");
                onClose();
              } catch (e) {
                setErrors(fieldErrorsFrom(e, EXPENSE_FIELDS));
              }
            }}
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
