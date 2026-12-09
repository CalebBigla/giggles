import { useEffect, useState, type ReactNode } from "react";
import { Check, Copy, Eye, EyeOff, FileText, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { FieldError, FilterSelect } from "@/components/shared";
import { copyText } from "@/components/team/onboarding-panel";
import {
  CREDENTIAL_MAX_BYTES, DECLARATION_TEXT, guarantorStatusLabel, NIGERIAN_BANKS, PHOTO_MAX_BYTES,
  type EmployeeData, type EmployeeField, type Onboarding, type StoredFile,
} from "@/data/onboarding";
import { formatDate } from "@/lib/format";
import { guarantorUrl, isMarried, needsSecondContact, onboardingLinkState, ONBOARDING_STEPS, validateStep, type StepErrors } from "@/lib/onboarding";
import { onboardingService } from "@/services/onboarding-service";
import { submitInviteOnboarding } from "@/lib/onboarding-invite.functions";
import { BRAND_NAME } from "@/lib/brand";

export function PublicFrame({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: string }) {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-4">
          <span className="text-lg font-extrabold text-primary">{BRAND_NAME}</span>
          <span className="text-caption text-muted-foreground">Staff onboarding</span>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 py-6">
        <h1 className="text-xl font-bold">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        <div className="mt-5">{children}</div>
      </main>
    </div>
  );
}
export function InvalidLink({ message }: { message: string }) {
  return <PublicFrame title="Link unavailable"><div className="rounded-lg border border-border bg-card p-6 text-sm text-muted-foreground">{message}</div></PublicFrame>;
}

/** Password field with a show / hide toggle. */
function PasswordInput({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <Label htmlFor={id} className="text-xs">{label} *</Label>
      <div className="relative mt-1.5">
        <Input id={id} type={shown ? "text" : "password"} autoComplete="new-password" value={value} onChange={(e) => onChange(e.target.value)} className="h-10 pr-10" />
        <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown}
          className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground hover:text-foreground">
          {shown ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
    </div>
  );
}

const emptyGuarantorAnswers = { yearsKnown: "", relationship: "", character: "", comments: "", signature: "", signedDate: "" };

export function OnboardingFormPage({ token }: { token: string }) {
  const [o, setO] = useState<Onboarding | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [now, setNow] = useState<string | null>(null);
  const [data, setData] = useState<EmployeeData | null>(null);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<StepErrors>({});
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ pw: "", confirm: "" });
  const [done, setDone] = useState(false);
  // Set when Submit sends the member back to fix one earlier step: saving that step
  // returns straight to the final step instead of walking through the steps between.
  const [returnTo, setReturnTo] = useState<number | null>(null);
  // Guarantor form: sent to the guarantor as a link, or filled in here on their behalf.
  const [guarantorMode, setGuarantorMode] = useState<"link" | "behalf">("link");
  const [gAnswers, setGAnswers] = useState(emptyGuarantorAnswers);
  const [gError, setGError] = useState("");
  const sendInviteForm = useServerFn(submitInviteOnboarding);

  useEffect(() => setNow(new Date().toISOString()), []);
  // Load the invite from Supabase by the raw token (hashed server-side by the RPC).
  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const loaded = await onboardingService.getInviteByToken(token);
      if (!active) return;
      if (!loaded) {
        setLoadError("This onboarding link is not valid, has expired, or has already been used.");
        setLoading(false);
        return;
      }
      setO(loaded);
      setData(loaded.data);
      setStep(Math.min(loaded.step, 5));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [token]);

  if (loading || !now) return <PublicFrame title="Loading…"><Loader2 className="size-5 animate-spin" /></PublicFrame>;
  if (loadError) return <InvalidLink message={loadError} />;
  if (done) return <PublicFrame title="Thank you!" subtitle="Your onboarding form has been submitted."><div className="rounded-lg border border-border bg-card p-6 text-sm">{o?.passwordSet
    ? "Your corrections were sent to the Owner for review. Once approved, you can sign in with your email and the password you set before."
    : o?.fromInvite
    ? "Your form was sent to the Owner for review. Once the Owner approves it, you can sign in with your email and the password you just set."
    : "We've sent a confirmation email to your inbox — open it and confirm your email address (check spam if you don't see it). Your account is now waiting for the Owner to review your details and your guarantor. Once approved, you can sign in with your email and the password you just set."}</div></PublicFrame>;

  const state = onboardingLinkState(o ? {
    tokenRevoked: o.tokenRevoked,
    tokenUsed: o.tokenUsed,
    tokenExpiresAt: o.tokenExpiresAt,
    status: o.status
  } : undefined, now);
  if (state !== "valid" || !o || !data) return <InvalidLink message={state === "expired" ? "This onboarding link has expired. Ask the Owner for a new one." : state === "used" ? "This form has already been submitted." : state === "revoked" ? "This link was revoked. Ask the Owner for a new one." : "This onboarding link is not valid."} />;

  const d = data;
  const set = (k: EmployeeField, v: string) => setData({ ...d, [k]: v });
  const refreshOnboarding = async () => {
    const fresh = await onboardingService.getInviteByToken(token);
    if (fresh) setO(fresh);
  };

  const F = ({ k, label, type = "text", required = true, placeholder, inputMode, readOnly = false, hint }: { k: EmployeeField; label: string; type?: string; required?: boolean; placeholder?: string; inputMode?: "numeric" | "tel" | "email"; readOnly?: boolean; hint?: string }) => (
    <div><Label htmlFor={k} className="text-xs">{label}{required ? " *" : ""}</Label><Input id={k} type={type} inputMode={inputMode} value={d[k]} placeholder={placeholder} readOnly={readOnly} onChange={(e) => set(k, e.target.value)} className={`mt-1.5 h-10${readOnly ? " bg-muted text-muted-foreground" : ""}`} aria-invalid={!!errors[k]} />{hint && <p className="mt-1 text-caption text-muted-foreground">{hint}</p>}<FieldError message={errors[k]} /></div>
  );
  const S = ({ k, label, options }: { k: EmployeeField; label: string; options: string[] }) => (
    <div><Label className="text-xs">{label} *</Label><div className="mt-1.5"><FilterSelect label={label} className="h-10 w-full" value={d[k] || "__"} onChange={(v) => set(k, v === "__" ? "" : v)} options={[{ value: "__", label: "Select…" }, ...options.map((x) => ({ value: x, label: x }))]} /></div><FieldError message={errors[k]} /></div>
  );
  const Contact = ({ p }: { p: "ec" | "ec2" }) => (
    <div className="grid gap-3 sm:grid-cols-3">
      {F({ k: `${p}LastName` as EmployeeField, label: "Last name" })}{F({ k: `${p}FirstName` as EmployeeField, label: "First name" })}{F({ k: `${p}MiddleInitial` as EmployeeField, label: "M.I.", required: false })}
      <div className="sm:col-span-3">{F({ k: `${p}Address` as EmployeeField, label: "Address" })}</div>
      {F({ k: `${p}Phone` as EmployeeField, label: "Primary phone", type: "tel", inputMode: "tel" })}{F({ k: `${p}AltPhone` as EmployeeField, label: "Alternate phone", type: "tel", inputMode: "tel", required: false })}{F({ k: `${p}Relationship` as EmployeeField, label: "Relationship" })}
      {F({ k: `${p}Occupation` as EmployeeField, label: "Occupation" })}
    </div>
  );

  async function next() {
    const e = validateStep(o!, d, step);
    setErrors(e);
    if (Object.keys(e).length) {
      const labels: Partial<Record<keyof StepErrors, string>> = {
        lastName: "Last name", firstName: "First name", address: "Residential address",
        gender: "Gender", birthDate: "Date of birth", maritalStatus: "Marital status",
        nationality: "Nationality", stateOfOrigin: "State of origin", lga: "LGA",
        phone: "Phone", email: "Email", preferredEmailId: "Preferred email ID",
      };
      const details = Object.entries(e)
        .map(([field, message]) => `${labels[field as keyof StepErrors] ?? field}: ${message}`)
        .join(" · ");
      toast.error("Please correct the highlighted fields", { description: details });
      return;
    }
    setSaving(true);
    const target = returnTo ?? step + 1;
    const r = await onboardingService.saveProgress(token, d, Math.max(target, o!.step));
    setSaving(false);
    if (!r.ok) { toast.error(r.errors.form ?? "Could not save"); return; }
    setO(r.data);
    setReturnTo(null);
    setStep(target);
    window.scrollTo({ top: 0 });
  }
  async function onPhoto(file?: File) {
    if (!file) return;
    setErrors({});
    if (!file.type.startsWith("image/")) { setErrors({ photo: "Upload an image (JPG or PNG)" } as StepErrors); return; }
    if (file.size > PHOTO_MAX_BYTES) { setErrors({ photo: "Photo must be 4 MB or smaller" } as StepErrors); return; }
    setSaving(true);
    const r = await onboardingService.uploadPhoto(token, o!.id, file);
    setSaving(false);
    if (!r.ok) { setErrors({ photo: r.errors.form } as StepErrors); return; }
    setO({ ...o!, photo: r.data });
    toast.success("Photo uploaded");
  }
  async function onCredentials(files: FileList | null) {
    if (!files?.length) return;
    const added: StoredFile[] = [];
    for (const file of Array.from(files)) {
      if (!(file.type.startsWith("image/") || file.type === "application/pdf")) { toast.error(`${file.name}: images or PDF only`); continue; }
      if (file.size > CREDENTIAL_MAX_BYTES) { toast.error(`${file.name}: must be 5 MB or smaller`); continue; }
      setSaving(true);
      const r = await onboardingService.uploadCredential(token, o!.id, file);
      setSaving(false);
      if (!r.ok) { toast.error(r.errors.form); continue; }
      added.push(r.data);
    }
    if (added.length) setO({ ...o!, credentials: [...o!.credentials, ...added] });
  }
  async function removeCredential(idx: number) {
    const f = o!.credentials[idx];
    if (!f) return;
    if (!f.id || !f.path) { toast.error("This file can't be removed right now. Reload the page and try again."); return; }
    setSaving(true);
    const r = await onboardingService.removeFile(token, f.id, f.path);
    setSaving(false);
    if (!r.ok) { toast.error(r.errors.form ?? "Could not remove the file"); return; }
    setO({ ...o!, credentials: o!.credentials.filter((_, j) => j !== idx) });
    toast.success("File removed");
  }
  async function submit() {
    // Earlier steps were checked when the member left them; if one is still
    // incomplete (e.g. an older saved draft), open that step with the fields
    // highlighted and come back here once it is saved.
    for (let s = 0; s < 5; s++) {
      const earlier = validateStep(o!, d, s);
      if (Object.keys(earlier).length) {
        setErrors(earlier);
        setReturnTo(5);
        setStep(s);
        window.scrollTo({ top: 0 });
        toast.error(`Step ${s + 1} (${ONBOARDING_STEPS[s]}) needs a correction`, { description: "Fix the highlighted fields, then use “Save & return to submit”." });
        return;
      }
    }
    // The guarantor may have answered through their link since this page loaded.
    const fresh = await onboardingService.getInviteByToken(token);
    if (fresh) setO(fresh);
    if ((fresh ?? o!).guarantorStatus !== "completed") {
      setReturnTo(5);
      setStep(3);
      window.scrollTo({ top: 0 });
      toast.error("Your guarantor form is not complete yet", { description: "Send the link to your guarantor and wait for their response, or fill it in on their behalf." });
      return;
    }
    // After a corrections request the account already exists: no new password.
    const e = validateStep(o!, d, 5, o!.passwordSet ? undefined : pw);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    // An invite's form: the account already exists, so the server sets the password.
    // After a corrections request (password already set) it is a normal resubmission.
    const r = o!.fromInvite && !o!.passwordSet
      ? await onboardingService.submitFromInvite(token, d, pw, sendInviteForm)
      : await onboardingService.submit(token, d, pw);
    setSaving(false);
    if (!r.ok) { setErrors(r.errors); toast.error(r.errors.form ?? "Please fix the highlighted fields"); return; }
    setPw({ pw: "", confirm: "" });
    setDone(true);
  }
  async function fillGuarantorOnBehalf() {
    const e = validateStep(o!, d, 3);
    setErrors(e);
    if (Object.keys(e).length) { setGError("Complete the guarantor's details above first."); return; }
    const g = gAnswers;
    if (!g.yearsKnown.trim() || !g.relationship.trim() || !g.character.trim() || g.signature.trim().length < 3 || !g.signedDate) {
      setGError("Answer every required question, then sign and date the form.");
      return;
    }
    setGError("");
    setSaving(true);
    const saved = await onboardingService.saveProgress(token, d, Math.max(step, o!.step));
    const r = saved.ok ? await onboardingService.submitGuarantorOnBehalf(token, g) : saved;
    setSaving(false);
    if (!r.ok) { setGError(r.errors.form ?? "Could not save the guarantor form"); return; }
    setO(r.data);
    setGAnswers(emptyGuarantorAnswers);
    toast.success("Guarantor form saved");
  }
  async function sendGuarantor() {
    const e = validateStep(o!, d, 3);
    setErrors(e);
    if (Object.keys(e).length) return;
    await onboardingService.saveProgress(token, d, step);
    const r = await onboardingService.sendGuarantor(token);
    if (!r.ok) { setErrors(r.errors); toast.error(r.errors.form ?? "Could not create the guarantor link"); return; }
    await refreshOnboarding();
    toast.success("Guarantor link ready — copy it and send it to your guarantor");
  }

  const welcomeName = d.firstName ? `${d.firstName}` : "new team member";

  return (
    <PublicFrame title={`Welcome, ${welcomeName}`} subtitle="Complete your employee data form. Your progress is saved each time you continue.">
      {o.correctionNote && <div className="mb-4 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs"><p><b>The Owner asked for corrections:</b> {o.correctionNote}</p><p className="mt-1 text-muted-foreground">Your earlier answers are kept. Use the step bar or Back to open the step to fix, save it, then submit again from the last step.</p></div>}
      <ol className="mb-5 flex gap-1.5" aria-label="Progress">
        {ONBOARDING_STEPS.map((s, i) => (
          <li key={s} className="flex-1"><button type="button" disabled={i > o.step} onClick={() => setStep(i)} className={`h-1.5 w-full rounded-full ${i <= step ? "bg-primary" : "bg-muted"}`} aria-label={s} /></li>
        ))}
      </ol>
      <p className="mb-3 text-xs font-semibold text-muted-foreground">Step {step + 1} of {ONBOARDING_STEPS.length} · {ONBOARDING_STEPS[step]}</p>
      <div className="space-y-4 rounded-lg border border-border bg-card p-5">
        {step === 0 && <>
          <div className="grid gap-3 sm:grid-cols-3">{F({ k: "lastName", label: "Last name" })}{F({ k: "firstName", label: "First name" })}{F({ k: "middleInitial", label: "M.I.", required: false })}</div>
          {F({ k: "address", label: "Residential address" })}
          <div className="grid gap-3 sm:grid-cols-2">
            {S({ k: "gender", label: "Gender", options: ["Male", "Female"] })}
            {F({ k: "birthDate", label: "Birth date", type: "date" })}
            {F({ k: "phone", label: "Phone", type: "tel", inputMode: "tel", placeholder: "080…" })}
            {/* The invite was sent to this address: it is the sign-in email and cannot change here. */}
            {F({ k: "email", label: "Email", type: "email", inputMode: "email", readOnly: !!o.fromInvite, ...(o.fromInvite ? { hint: "Your invite was sent here. You sign in with this email." } : {}) })}
            {S({ k: "maritalStatus", label: "Marital status", options: ["Single", "Married", "Divorced", "Widowed"] })}
            {F({ k: "nationality", label: "Nationality", placeholder: "Nigerian" })}
            {F({ k: "stateOfOrigin", label: "State of origin" })}
            {F({ k: "lga", label: "LGA" })}
          </div>
          {/* Company e-mail ID is generated as firstname.surname when the form is saved (companyEmailId).
          {F({ k: "preferredEmailId", label: "Preferred company e-mail name ID", required: false, placeholder: "e.g. ngozi.umeh" })} */}
        </>}
        {step === 1 && <>
          <p className="text-xs font-semibold">Job details (set by the Owner)</p>
          <div className="grid grid-cols-2 gap-3 rounded-md bg-muted/40 p-3 text-sm">
            <div><p className="text-caption text-muted-foreground">Job title</p><p className="font-medium">{o.jobTitle}</p></div>
            <div><p className="text-caption text-muted-foreground">Employee ID</p><p className="font-medium">{o.employeeId}</p></div>
            <div><p className="text-caption text-muted-foreground">Department</p><p className="font-medium">{o.department}</p></div>
            <div><p className="text-caption text-muted-foreground">Start date</p><p className="font-medium">{formatDate(o.startDate)}</p></div>
          </div>
          <p className="pt-2 text-xs font-semibold">Previous job reference</p>
          <div className="grid gap-3 sm:grid-cols-2">{F({ k: "refName", label: "Referee name" })}{F({ k: "refJobTitle", label: "Referee job title" })}{F({ k: "refCompany", label: "Company name" })}{F({ k: "refEmail", label: "Referee email", type: "email" })}</div>
        </>}
        {step === 2 && <>
          {isMarried(d) && <>
            <p className="text-xs font-semibold">Family — spouse</p>
            <div className="grid gap-3 sm:grid-cols-3">{F({ k: "spouseLastName", label: "Last name" })}{F({ k: "spouseFirstName", label: "First name" })}{F({ k: "spouseMiddleInitial", label: "M.I.", required: false })}</div>
            <div className="grid gap-3 sm:grid-cols-2">{F({ k: "spousePhone", label: "Phone", type: "tel" })}{F({ k: "spouseEmail", label: "Email", type: "email", required: false })}</div>
            {F({ k: "spouseWorkAddress", label: "Work address" })}
            {S({ k: "spouseIsEmergency", label: "Is your spouse your first emergency contact?", options: ["Yes", "No"] })}
          </>}
          {needsSecondContact(d) ? <><p className="pt-2 text-xs font-semibold">Second emergency contact</p>{Contact({ p: "ec2" })}</>
            : (!isMarried(d) || d.spouseIsEmergency === "No") ? <><p className="pt-2 text-xs font-semibold">Emergency contact</p>{Contact({ p: "ec" })}</>
            : <p className="text-xs text-muted-foreground">Answer the question above to continue.</p>}
        </>}
        {step === 3 && <>
          <p className="text-xs font-semibold">Statutory</p>
          {F({ k: "nin", label: "National ID (NIN)", inputMode: "numeric", placeholder: "11 digits" })}
          <div className="grid gap-3 sm:grid-cols-2">{S({ k: "bankName", label: "Bank name", options: NIGERIAN_BANKS })}{F({ k: "accountNumber", label: "Account number", inputMode: "numeric", placeholder: "10 digits" })}</div>
          <p className="pt-2 text-xs font-semibold">Guarantor</p>
          <div className="grid gap-3 sm:grid-cols-2">{F({ k: "guarantorFirstName", label: "First name" })}{F({ k: "guarantorSurname", label: "Surname" })}</div>
          {F({ k: "guarantorAddress", label: "Residential / office address" })}
          <div className="grid gap-3 sm:grid-cols-2">{F({ k: "guarantorEmail", label: "Email", type: "email" })}{F({ k: "guarantorPhone", label: "Phone", type: "tel" })}</div>
          <div className="space-y-3 rounded-md border border-border p-3">
            <p className="text-xs">Guarantor form *: <b>{guarantorStatusLabel[o.guarantorStatus]}</b>
              {o.guarantorStatus === "completed" && o.guarantorResponse?.filledBy === "staff" && " (filled in by you on your guarantor's behalf)"}
            </p>
            {o.guarantorStatus !== "completed" && <>
              <p className="text-caption text-muted-foreground">Required before you can submit. Choose how it is completed:</p>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="How the guarantor form is completed">
                {([["link", "Send a link to my guarantor"], ["behalf", "Fill it in on their behalf"]] as const).map(([mode, label]) => (
                  <button key={mode} type="button" role="radio" aria-checked={guarantorMode === mode} onClick={() => { setGuarantorMode(mode); setGError(""); }}
                    className={`rounded-md border px-3 py-2 text-left text-xs font-semibold ${guarantorMode === mode ? "border-primary bg-primary/5 text-primary" : "border-border"}`}>{label}</button>
                ))}
              </div>
              {guarantorMode === "link" ? (
                o.guarantorToken ? <>
                  <div className="flex gap-2"><Input readOnly value={guarantorUrl(o.guarantorToken)} className="h-9 font-mono text-xs" /><Button type="button" size="sm" variant="secondary" onClick={() => copyText(guarantorUrl(o.guarantorToken!), "Guarantor link copied")}><Copy className="size-4" />Copy</Button></div>
                  <p className="text-caption text-muted-foreground">Send this link to your guarantor. You can continue your form meanwhile and submit once they have responded.</p>
                </> : <Button type="button" size="sm" variant="secondary" onClick={sendGuarantor}>Create guarantor link</Button>
              ) : (
                <div className="space-y-3">
                  <p className="text-caption text-muted-foreground">Answer as your guarantor would. The Owner will see that you filled this in on their behalf.</p>
                  <div><Label htmlFor="gYears" className="text-xs">How long has the guarantor known you? *</Label><Input id="gYears" value={gAnswers.yearsKnown} placeholder="e.g. 6 years" onChange={(e) => setGAnswers({ ...gAnswers, yearsKnown: e.target.value })} className="mt-1.5 h-10" /></div>
                  <div><Label htmlFor="gRel" className="text-xs">Nature of relationship *</Label><Textarea id="gRel" rows={2} value={gAnswers.relationship} onChange={(e) => setGAnswers({ ...gAnswers, relationship: e.target.value })} className="mt-1.5" /></div>
                  <div><Label htmlFor="gChar" className="text-xs">Description of your character *</Label><Textarea id="gChar" rows={2} value={gAnswers.character} onChange={(e) => setGAnswers({ ...gAnswers, character: e.target.value })} className="mt-1.5" /></div>
                  <div><Label htmlFor="gCom" className="text-xs">Additional comments</Label><Textarea id="gCom" rows={2} value={gAnswers.comments} onChange={(e) => setGAnswers({ ...gAnswers, comments: e.target.value })} className="mt-1.5" /></div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><Label htmlFor="gSig" className="text-xs">Guarantor's full name as signature *</Label><Input id="gSig" value={gAnswers.signature} onChange={(e) => setGAnswers({ ...gAnswers, signature: e.target.value })} className="mt-1.5 h-10" /></div>
                    <div><Label htmlFor="gDate" className="text-xs">Date *</Label><Input id="gDate" type="date" value={gAnswers.signedDate} onChange={(e) => setGAnswers({ ...gAnswers, signedDate: e.target.value })} className="mt-1.5 h-10" /></div>
                  </div>
                  <Button type="button" size="sm" onClick={fillGuarantorOnBehalf} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />}Save guarantor form</Button>
                </div>
              )}
              <FieldError message={gError} />
            </>}
          </div>
        </>}
        {step === 4 && <>
          <div>
            <p className="text-xs font-semibold">Passport photograph *</p>
            <p className="text-caption text-muted-foreground">Clear background showing your full face. Image only, up to 4 MB.</p>
            <div className="mt-2 flex items-center gap-4">
              {o.photo ? <img src={o.photo.dataUrl} alt="Your passport photograph" className="size-28 rounded-md border border-border object-cover" /> : <div className="grid size-28 place-items-center rounded-md border border-dashed border-border text-caption text-muted-foreground">No photo</div>}
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-semibold"><Upload className="size-4" />{o.photo ? "Replace" : "Upload"}<input type="file" accept="image/*" className="sr-only" onChange={(e) => onPhoto(e.target.files?.[0])} /></label>
            </div>
            <FieldError message={errors.photo} />
          </div>
          <div>
            <p className="text-xs font-semibold">Photocopies of credentials</p>
            <p className="text-caption text-muted-foreground">Images or PDF, up to 5 MB each. You can add several.</p>
            <ul className="mt-2 space-y-1">{o.credentials.map((f, i) => (
              <li key={i} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-xs"><span className="flex items-center gap-2 truncate"><FileText className="size-4 shrink-0" />{f.name}</span>
                <button type="button" aria-label={`Remove ${f.name}`} onClick={() => removeCredential(i)} disabled={saving}><X className="size-4" /></button></li>
            ))}</ul>
            <label className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-xs font-semibold"><Upload className="size-4" />Add files<input type="file" multiple accept="image/*,application/pdf" className="sr-only" onChange={(e) => { onCredentials(e.target.files); e.target.value = ""; }} /></label>
          </div>
        </>}
        {step === 5 && <>
          <p className="rounded-md bg-muted/40 p-3 text-sm leading-relaxed">{DECLARATION_TEXT}</p>
          <label className="flex items-start gap-2 text-sm"><Checkbox checked={d.declarationAccepted === "yes"} onCheckedChange={(c) => set("declarationAccepted", c ? "yes" : "")} className="mt-0.5" />I accept this declaration *</label>
          <FieldError message={errors.declarationAccepted} />
          <div className="grid gap-3 sm:grid-cols-2">{F({ k: "signature", label: "Signature (type your full name)" })}{F({ k: "signedDate", label: "Date", type: "date" })}</div>
          {o.passwordSet ? (
            <p className="pt-2 text-xs text-muted-foreground">Your account already exists — keep using the password you set before.</p>
          ) : <>
            <p className="pt-2 text-xs font-semibold">Set your account password</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <PasswordInput id="pw" label="Password" value={pw.pw} onChange={(v) => setPw({ ...pw, pw: v })} />
              <PasswordInput id="pw2" label="Confirm password" value={pw.confirm} onChange={(v) => setPw({ ...pw, confirm: v })} />
            </div>
          </>}
          <FieldError message={errors.password} />
          <FieldError message={errors.form} />
        </>}
      </div>
      <div className="mt-4 flex justify-between gap-2">
        <Button variant="secondary" disabled={step === 0} onClick={() => { setReturnTo(null); setStep(step - 1); }}>Back</Button>
        {step < 5 ? <Button onClick={next} disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />}{returnTo !== null ? "Save & return to submit" : "Save & continue"}</Button>
          : <Button onClick={submit} disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}Submit form</Button>}
      </div>
    </PublicFrame>
  );
}
