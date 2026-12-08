import { useEffect, useState, type ReactNode } from "react";
import { needsBranchPicker, showBranches } from "@/lib/features";
import { Building2, Lock, SlidersHorizontal, Store } from "lucide-react";
import { toast } from "sonner";

import { AppShell } from "@/components/app-shell";
import { DataGate, DetailItem, FieldError, FilterSelect, Panel } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useLiveWorkspace } from "@/hooks/use-live-workspace";
import { useUpdateTenantSettings } from "@/hooks/use-tenant";
import { useUpdatePreferences } from "@/hooks/use-preferences";
import { changePassword } from "@/services/auth";
import {
  changedGeneralFields,
  getPreferences,
  runSettingsWrite,
  timezones,
  validateExpiryAlertMonths,
  validateGeneralSettings,
  validateOrganization,
  validatePassword,
  type SettingsErrors,
} from "@/lib/settings";
import { getAccessScope, useCurrentUserId } from "@/lib/session";
import { formatPrefDate } from "@/lib/audit";
import { roleLabel } from "@/lib/format";
import type { DateFormatPref, ReportPeriodPref } from "@/data/mock-db";
import { BRAND_NAME } from "@/lib/brand";

type Section = "general" | "organization" | "preferences" | "security";
const sectionMeta: Record<Section, { label: string; detail: string; Icon: typeof Store }> = {
  general: { label: "General", detail: "Business profile", Icon: Store },
  organization: { label: "Organization", detail: "Company record", Icon: Building2 },
  preferences: { label: "Preferences", detail: "Your display options", Icon: SlidersHorizontal },
  security: { label: "Security", detail: "Password and session", Icon: Lock },
};

export function SettingsPage() {
  const { db, isLoading, error } = useLiveWorkspace();
  const scope = getAccessScope(db, useCurrentUserId());
  const sections: Section[] = scope.canViewOrganizationSettings ? ["general", "organization", "preferences", "security"] : ["preferences", "security"];
  const [active, setActive] = useState<Section>(sections[0]!);
  const current = sections.includes(active) ? active : sections[0]!;

  return (
    <AppShell title="Settings" subtitle={scope.canManageSettings ? "Organization and account settings" : "Your account settings"}>
      <div className="mb-5"><h1 className="text-xl font-bold">Settings</h1><p className="mt-1 text-xs text-muted-foreground">Manage your business profile, preferences and account security.</p></div>
      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="grid gap-1 self-start rounded-lg border border-border bg-card p-2 shadow-panel sm:grid-cols-2 lg:grid-cols-1">
          {sections.map((s) => { const { label, detail, Icon } = sectionMeta[s]; return (
            <button key={s} onClick={() => setActive(s)} aria-current={current === s ? "page" : undefined}
              className={`flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-left transition-colors ${current === s ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
              <Icon className="size-4 shrink-0" /><span><span className="block text-sm font-semibold">{label}</span><span className={`block text-caption ${current === s ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{detail}</span></span>
            </button>); })}
        </nav>
        <div className="min-w-0">
          {error ? <DataGate isLoading={false} error={error}>{null}</DataGate>
            : isLoading ? <div className="space-y-3 rounded-lg border border-border bg-card p-5"><Skeleton className="h-5 w-40" />{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
            : current === "general" ? <GeneralSection key={db.tenant.updatedAt} />
            : current === "organization" ? <div className="space-y-4"><OrganizationSection key={db.tenant.updatedAt} /><ExpiryAlertSection key={`exp-${db.tenant.expiryAlertMonths}`} /></div>
            : current === "preferences" ? <PreferencesSection />
            : <SecuritySection />}
        </div>
      </div>
    </AppShell>
  );
}

function Field({ id, label, error, children, hint }: { id: string; label: string; error?: string | undefined; hint?: string; children: ReactNode }) {
  return <div className="min-w-0"><Label htmlFor={id} className="text-xs font-semibold">{label}</Label><div className="mt-1.5">{children}</div>{hint && !error && <p className="mt-1 text-caption text-muted-foreground">{hint}</p>}<FieldError message={error} /></div>;
}
function FormActions({ dirty, saving, onCancel }: { dirty: boolean; saving: boolean; onCancel: () => void }) {
  return <div className="flex flex-col-reverse gap-2 border-t border-border p-5 sm:flex-row sm:justify-end">
    <Button type="button" variant="secondary" disabled={!dirty || saving} onClick={onCancel}>Cancel</Button>
    <Button type="submit" disabled={!dirty || saving}>{saving ? "Saving…" : "Save Changes"}</Button>
  </div>;
}
function ReadOnlyNote() { return <p className="mx-5 mt-5 rounded-md bg-muted px-3 py-2 text-caption text-muted-foreground">Only the business owner can change these details.</p>; }

function GeneralSection() {
  const { db } = useLiveWorkspace();
  const updateTenant = useUpdateTenantSettings();
  const actorId = useCurrentUserId();
  const scope = getAccessScope(db, actorId);
  const init = { name: db.tenant.name, businessEmail: db.tenant.businessEmail, phone: db.tenant.phone, timezone: db.tenant.timezone };
  const [form, setForm] = useState(init);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState(false);
  const edit = scope.canManageSettings;
  const dirty = (Object.keys(init) as (keyof typeof init)[]).some((k) => form[k] !== init[k]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const changed = changedGeneralFields(db.tenant, form);
    const r = await runSettingsWrite(validateGeneralSettings(edit, form), async () => {
      if (!changed.length) return form;
      await updateTenant.mutateAsync({
        p_name: form.name.trim(),
        p_business_email: form.businessEmail.trim(),
        p_phone: form.phone.trim(),
        p_timezone: form.timezone,
        p_legal_name: null,
        p_expiry_alert_months: null,
      });
      return form;
    });
    setSaving(false);
    if (!r.ok) { setErrors(r.errors); toast.error(r.errors.form ?? "Please fix the highlighted fields."); return; }
    setErrors({}); toast.success("Settings saved.");
  };
  return (
    <Panel title="General" subtitle={`Business details shown across ${BRAND_NAME}`}>
      {!edit && <ReadOnlyNote />}
      <form onSubmit={submit} noValidate>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field id="s-name" label="Business name" error={errors.name}><Input id="s-name" value={form.name} disabled={!edit} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field id="s-email" label="Business email" error={errors.businessEmail}><Input id="s-email" type="email" value={form.businessEmail} disabled={!edit} onChange={(e) => setForm({ ...form, businessEmail: e.target.value })} /></Field>
          <Field id="s-phone" label="Phone number" error={errors.phone}><Input id="s-phone" value={form.phone} disabled={!edit} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field id="s-tz" label="Timezone" error={errors.timezone}>{edit ? <FilterSelect label="Timezone" className="w-full" value={form.timezone} onChange={(v) => setForm({ ...form, timezone: v })} options={timezones.map((t) => ({ value: t, label: t }))} /> : <Input id="s-tz" value={form.timezone} disabled />}</Field>
          <Field id="s-cur" label="Currency" hint="All amounts are shown in Naira."><Input id="s-cur" value="NGN — Nigerian Naira" disabled /></Field>
        </div>
        {edit && <FormActions dirty={dirty} saving={saving} onCancel={() => { setForm(init); setErrors({}); }} />}
      </form>
    </Panel>
  );
}

function OrganizationSection() {
  const { db } = useLiveWorkspace();
  const updateTenant = useUpdateTenantSettings();
  const actorId = useCurrentUserId();
  const scope = getAccessScope(db, actorId);
  const fmt = getPreferences(db, actorId).dateFormat;
  const [legalName, setLegalName] = useState(db.tenant.legalName);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState(false);
  const edit = scope.canManageSettings;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const r = await runSettingsWrite(validateOrganization(edit, { legalName }), async () => {
      if (legalName.trim() === db.tenant.legalName) return legalName;
      await updateTenant.mutateAsync({ p_name: null, p_business_email: null, p_phone: null, p_timezone: null, p_legal_name: legalName.trim(), p_expiry_alert_months: null });
      return legalName;
    });
    setSaving(false);
    if (!r.ok) { setErrors(r.errors); toast.error(r.errors.form ?? "Please fix the highlighted fields."); return; }
    setErrors({}); toast.success("Organization details saved.");
  };
  return (
    <Panel title="Organization" subtitle={`Your company's account with ${BRAND_NAME}`}>
      {!edit && <ReadOnlyNote />}
      <form onSubmit={submit} noValidate>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field id="o-name" label="Organization name" error={errors.legalName}><Input id="o-name" value={legalName} disabled={!edit} onChange={(e) => setLegalName(e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-4 sm:col-span-2 sm:grid-cols-3">
            <DetailItem label="Organization ID">{db.tenant.id.replace("tenant-", "ORG-")}</DetailItem>
            <DetailItem label="Plan">{db.tenant.plan}</DetailItem>
            <DetailItem label="Created">{formatPrefDate(db.tenant.createdAt, fmt)}</DetailItem>
          </div>
        </div>
        {edit && <FormActions dirty={legalName !== db.tenant.legalName} saving={saving} onCancel={() => { setLegalName(db.tenant.legalName); setErrors({}); }} />}
      </form>
    </Panel>
  );
}

function ExpiryAlertSection() {
  const { db } = useLiveWorkspace();
  const updateTenant = useUpdateTenantSettings();
  const actorId = useCurrentUserId();
  const scope = getAccessScope(db, actorId);
  const [months, setMonths] = useState(String(db.tenant.expiryAlertMonths));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const edit = scope.canManageSettings;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const value = Number(months);
    const r = await runSettingsWrite(validateExpiryAlertMonths(edit, value), () =>
      updateTenant.mutateAsync({ p_name: null, p_business_email: null, p_phone: null, p_timezone: null, p_legal_name: null, p_expiry_alert_months: value }));
    setSaving(false);
    if (!r.ok) { setError(r.errors.form ?? "Couldn't save"); return; }
    setError(""); toast.success("Expiry alert setting saved.");
  };
  return (
    <Panel title="Expiry alerts" subtitle="How early stock batches are flagged before they expire">
      {!edit && <ReadOnlyNote />}
      <form onSubmit={submit} noValidate>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field id="exp-months" label="Start alerts this many months before expiry" error={error}><Input id="exp-months" type="number" min={1} max={12} step={1} inputMode="numeric" value={months} disabled={!edit} onChange={(e) => setMonths(e.target.value)} /></Field>
          <p className="self-end text-xs text-muted-foreground">Alerts also escalate at 3 months, 1 month and once expired.</p>
        </div>
        {edit && <FormActions dirty={months !== String(db.tenant.expiryAlertMonths)} saving={saving} onCancel={() => { setMonths(String(db.tenant.expiryAlertMonths)); setError(""); }} />}
      </form>
    </Panel>
  );
}

const dateFormats: DateFormatPref[] = ["MMM D, YYYY", "DD/MM/YYYY", "YYYY-MM-DD"];
const reportPeriods: { value: ReportPeriodPref; label: string }[] = [{ value: "today", label: "Today" }, { value: "week", label: "Last 7 days" }, { value: "month", label: "This month" }, { value: "quarter", label: "This quarter" }];

function PreferencesSection() {
  const { db } = useLiveWorkspace();
  const updatePreferences = useUpdatePreferences();
  const actorId = useCurrentUserId();
  const saved = getPreferences(db, actorId);
  const scope = getAccessScope(db, actorId);
  const [form, setForm] = useState({ dateFormat: saved.dateFormat, defaultReportPeriod: saved.defaultReportPeriod });
  const [saving, setSaving] = useState(false);
  useEffect(() => { setForm({ dateFormat: saved.dateFormat, defaultReportPeriod: saved.defaultReportPeriod }); }, [actorId, saved.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = form.dateFormat !== saved.dateFormat || form.defaultReportPeriod !== saved.defaultReportPeriod;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const r = await runSettingsWrite(null, () =>
      updatePreferences.mutateAsync({ p_date_format: form.dateFormat, p_default_report_period: form.defaultReportPeriod }));
    setSaving(false);
    if (!r.ok) { toast.error(r.errors.form ?? "Unable to save preferences. Please try again."); return; }
    toast.success("Preferences saved.");
  };
  return (
    <Panel title="Preferences" subtitle="These apply to your account only">
      <form onSubmit={submit}>
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <Field id="p-date" label="Date format" hint={`Used in the Audit Log and Settings. Example: ${formatPrefDate(db.tenant.referenceDate, form.dateFormat)}`}>
            <FilterSelect label="Date format" className="w-full" value={form.dateFormat} onChange={(v) => setForm({ ...form, dateFormat: v as DateFormatPref })} options={dateFormats.map((f) => ({ value: f, label: formatPrefDate(db.tenant.referenceDate, f) }))} />
          </Field>
          {scope.canViewReports && <Field id="p-period" label="Default report period" hint="The date range Reports opens with.">
            <FilterSelect label="Default report period" className="w-full" value={form.defaultReportPeriod} onChange={(v) => setForm({ ...form, defaultReportPeriod: v as ReportPeriodPref })} options={reportPeriods} />
          </Field>}
        </div>
        <FormActions dirty={dirty} saving={saving} onCancel={() => setForm({ dateFormat: saved.dateFormat, defaultReportPeriod: saved.defaultReportPeriod })} />
      </form>
    </Panel>
  );
}

function SecuritySection() {
  const { db } = useLiveWorkspace();
  const actorId = useCurrentUserId();
  const { user } = getAccessScope(db, actorId);
  const empty = { current: "", next: "", confirm: "" };
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<SettingsErrors>({});
  const [saving, setSaving] = useState(false);
  const branch = db.branches.find((b) => b.id === user.branchId);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true);
    const invalid = validatePassword(form);
    if (invalid) { setSaving(false); setErrors(invalid); return; }
    const r = await changePassword({ current: form.current, next: form.next }, { id: user.id, email: user.email, tenantId: user.tenantId });
    setSaving(false);
    if (!r.ok) { setErrors(r.error === "Your current password is incorrect." ? { current: r.error } : { form: r.error }); toast.error(r.error); return; }
    setErrors({}); setForm(empty); toast.success("Password updated successfully.");
  };
  const pw = (k: keyof typeof empty, id: string, label: string, auto: string) => (
    <Field id={id} label={label} error={errors[k]} {...(k === "next" ? { hint: "At least 8 characters, with a letter and a number." } : {})}>
      <Input id={id} type="password" autoComplete={auto} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
    </Field>
  );
  return (
    <div className="space-y-5">
      <Panel title="Account" subtitle="The account you are signed in with">
        <div className="grid grid-cols-2 gap-5 p-5 sm:grid-cols-4">
          <DetailItem label="Name">{user.name}</DetailItem><DetailItem label="Email">{user.email}</DetailItem>
          <DetailItem label="Role">{roleLabel[user.role]}</DetailItem>{showBranches() && <DetailItem label="Branch">{branch?.name ?? "All branches"}</DetailItem>}
        </div>
      </Panel>
      <Panel title="Change password" subtitle="Changes your sign-in password. Your current password is checked first.">
        <form onSubmit={submit} noValidate>
          <div className="grid gap-4 p-5 sm:grid-cols-3">{pw("current", "pw-cur", "Current password", "current-password")}{pw("next", "pw-new", "New password", "new-password")}{pw("confirm", "pw-conf", "Confirm new password", "new-password")}</div>
          <FormActions dirty={Object.values(form).some(Boolean)} saving={saving} onCancel={() => { setForm(empty); setErrors({}); }} />
        </form>
      </Panel>
    </div>
  );
}
