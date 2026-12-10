import { useEffect, useState, type ReactNode } from "react";
import { IconMorph } from "@/components/icon-morph";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  FileText,
  HeartHandshake,
  ImageUp,
  KeyRound,
  Loader2,
  Lock,
  PenLine,
  ShieldCheck,
  Upload,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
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
  CREDENTIAL_MAX_BYTES,
  DECLARATION_TEXT,
  guarantorStatusLabel,
  NIGERIAN_BANKS,
  PHOTO_MAX_BYTES,
  type EmployeeData,
  type EmployeeField,
  type Onboarding,
  type StoredFile,
} from "@/data/onboarding";
import { formatDate } from "@/lib/format";
import {
  guarantorUrl,
  isMarried,
  needsSecondContact,
  onboardingLinkState,
  ONBOARDING_STEPS,
  validateStep,
  type StepErrors,
} from "@/lib/onboarding";
import { onboardingService } from "@/services/onboarding-service";
import { submitInviteOnboarding } from "@/lib/onboarding-invite.functions";
import { BRAND_NAME } from "@/lib/brand";
import { BrandMark } from "@/components/brand-mark";

/**
 * Public pages opened from a link (onboarding form, guarantor form): the sign-in
 * page's brand mark and type, a slim header and a reassuring footer. `wide` gives
 * room for the step list beside the form on large screens.
 */
export function PublicFrame({
  children,
  title,
  subtitle,
  wide = false,
}: {
  children: ReactNode;
  title: string;
  subtitle?: string;
  wide?: boolean;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-card/85 backdrop-blur supports-[backdrop-filter]:bg-card/70">
        <div
          className={`mx-auto flex items-center justify-between gap-3 px-4 py-3 sm:px-6 ${wide ? "max-w-5xl" : "max-w-2xl"}`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark className="size-8" />
            <span className="text-base font-semibold tracking-tight">{BRAND_NAME}</span>
            <span aria-hidden="true" className="hidden h-4 w-px bg-border sm:block" />
            <span className="hidden text-label text-muted-foreground sm:block">
              Staff onboarding
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
            <Lock className="size-3.5 text-success" aria-hidden="true" />
            Secure form
          </span>
        </div>
      </header>
      <main
        className={`mx-auto w-full flex-1 px-4 py-6 sm:px-6 sm:py-10 page-enter ${wide ? "max-w-5xl" : "max-w-2xl"}`}
      >
        <div className="mb-6 sm:mb-8">
          <h1 className="text-2xl font-semibold tracking-tight sm:text-metric">{title}</h1>
          {subtitle && (
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
              {subtitle}
            </p>
          )}
        </div>
        {children}
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} {BRAND_NAME} · Your details are only seen by the Owner.
      </footer>
    </div>
  );
}

/** A centred status card (link unavailable, submitted, loading). */
export function StatusCard({
  tone,
  title,
  children,
}: {
  tone: "success" | "error";
  title: string;
  children: ReactNode;
}) {
  const Icon = tone === "success" ? CheckCircle2 : AlertCircle;
  return (
    <div className="rounded-xl border border-border bg-card p-6 text-center shadow-panel sm:p-8">
      <span
        className={`mx-auto grid size-12 place-items-center rounded-full ${tone === "success" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive"}`}
      >
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-section font-semibold">{title}</h2>
      <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </div>
  );
}

export function InvalidLink({ message }: { message: string }) {
  return (
    <PublicFrame title="Link unavailable">
      <StatusCard tone="error" title="This link can't be opened">
        {message}
      </StatusCard>
    </PublicFrame>
  );
}

/** Password field with a show / hide toggle. */
function PasswordInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div>
      <Label htmlFor={id} className="text-label font-medium">
        {label}
        <span aria-hidden="true" className="ml-0.5 text-destructive">
          *
        </span>
      </Label>
      <div className="relative mt-1.5">
        <Input
          id={id}
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-11 bg-card pr-11 shadow-sm"
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? "Hide password" : "Show password"}
          aria-pressed={shown}
          className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <IconMorph on={shown} off={Eye} to={EyeOff} />
        </button>
      </div>
    </div>
  );
}

/** What each step covers, for the step list and the form card's header. */
const STEP_META: { icon: LucideIcon; blurb: string }[] = [
  { icon: UserRound, blurb: "About you and how to reach you" },
  { icon: Briefcase, blurb: "Your role and a previous employer" },
  { icon: HeartHandshake, blurb: "Who we call in an emergency" },
  { icon: ShieldCheck, blurb: "ID, bank account and guarantor" },
  { icon: ImageUp, blurb: "Passport photo and credentials" },
  { icon: PenLine, blurb: "Sign the declaration and set a password" },
];

/** A titled group of fields inside a step. */
function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="border-b border-border pb-2">
        <h3 className="text-label font-semibold">{title}</h3>
        {description && <p className="mt-0.5 text-caption text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** Browser autofill hints for the applicant's own details (WCAG 1.3.5). */
const AUTOCOMPLETE: Partial<Record<EmployeeField, string>> = {
  firstName: "given-name",
  lastName: "family-name",
  middleInitial: "additional-name",
  address: "street-address",
  phone: "tel",
  email: "email",
  birthDate: "bday",
  nationality: "country-name",
};

const emptyGuarantorAnswers = {
  yearsKnown: "",
  relationship: "",
  character: "",
  comments: "",
  signature: "",
  signedDate: "",
};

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
    return () => {
      active = false;
    };
  }, [token]);
  // Each step opens at its top, so the person never lands mid-form.
  useEffect(() => {
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }, [step]);

  if (loading || !now)
    return (
      <PublicFrame title="Opening your form…">
        <div
          className="flex items-center gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-panel"
          role="status"
        >
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
          Loading your onboarding form
        </div>
      </PublicFrame>
    );
  if (loadError) return <InvalidLink message={loadError} />;
  if (done)
    return (
      <PublicFrame title="Thank you!" subtitle="Your onboarding form has been submitted.">
        <StatusCard tone="success" title="Form submitted">
          {o?.passwordSet
            ? "Your corrections were sent to the Owner for review. Once approved, you can sign in with your email and the password you set before."
            : o?.fromInvite
              ? "Your form was sent to the Owner for review. Once the Owner approves it, you can sign in with your email and the password you just set."
              : "We've sent a confirmation email to your inbox — open it and confirm your email address (check spam if you don't see it). Your account is now waiting for the Owner to review your details and your guarantor. Once approved, you can sign in with your email and the password you just set."}
        </StatusCard>
      </PublicFrame>
    );

  const state = onboardingLinkState(
    o
      ? {
          tokenRevoked: o.tokenRevoked,
          tokenUsed: o.tokenUsed,
          tokenExpiresAt: o.tokenExpiresAt,
          status: o.status,
        }
      : undefined,
    now,
  );
  if (state !== "valid" || !o || !data)
    return (
      <InvalidLink
        message={
          state === "expired"
            ? "This onboarding link has expired. Ask the Owner for a new one."
            : state === "used"
              ? "This form has already been submitted."
              : state === "revoked"
                ? "This link was revoked. Ask the Owner for a new one."
                : "This onboarding link is not valid."
        }
      />
    );

  const d = data;
  const set = (k: EmployeeField, v: string) => setData({ ...d, [k]: v });
  const refreshOnboarding = async () => {
    const fresh = await onboardingService.getInviteByToken(token);
    if (fresh) setO(fresh);
  };

  const Req = () => (
    <span aria-hidden="true" className="ml-0.5 text-destructive">
      *
    </span>
  );
  const F = ({
    k,
    label,
    type = "text",
    required = true,
    placeholder,
    inputMode,
    readOnly = false,
    hint,
  }: {
    k: EmployeeField;
    label: string;
    type?: string;
    required?: boolean;
    placeholder?: string;
    inputMode?: "numeric" | "tel" | "email";
    readOnly?: boolean;
    hint?: string;
  }) => (
    <div>
      <Label htmlFor={k} className="text-label font-medium">
        {label}
        {required ? (
          <Req />
        ) : (
          <span className="ml-1 font-normal text-muted-foreground">(optional)</span>
        )}
      </Label>
      <div className="relative mt-1.5">
        <Input
          id={k}
          type={type}
          inputMode={inputMode}
          autoComplete={AUTOCOMPLETE[k]}
          value={d[k]}
          placeholder={placeholder}
          readOnly={readOnly}
          required={required}
          onChange={(e) => set(k, e.target.value)}
          aria-invalid={!!errors[k]}
          className={`h-11 shadow-sm ${readOnly ? "bg-muted pr-10 text-muted-foreground" : "bg-card"} ${errors[k] ? "border-destructive focus-visible:ring-destructive/30" : ""}`}
        />
        {readOnly && (
          <Lock
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
        )}
      </div>
      {hint && <p className="mt-1.5 text-caption text-muted-foreground">{hint}</p>}
      <FieldError message={errors[k]} />
    </div>
  );
  const S = ({ k, label, options }: { k: EmployeeField; label: string; options: string[] }) => (
    <div>
      <Label className="text-label font-medium">
        {label}
        <Req />
      </Label>
      <div className="mt-1.5">
        <FilterSelect
          label={label}
          className="h-11 w-full bg-card shadow-sm"
          value={d[k] || "__"}
          onChange={(v) => set(k, v === "__" ? "" : v)}
          options={[
            { value: "__", label: "Select…" },
            ...options.map((x) => ({ value: x, label: x })),
          ]}
        />
      </div>
      <FieldError message={errors[k]} />
    </div>
  );
  const Contact = ({ p }: { p: "ec" | "ec2" }) => (
    <div className="grid gap-4 sm:grid-cols-3">
      {F({ k: `${p}LastName` as EmployeeField, label: "Last name" })}
      {F({ k: `${p}FirstName` as EmployeeField, label: "First name" })}
      {F({ k: `${p}MiddleInitial` as EmployeeField, label: "M.I.", required: false })}
      <div className="sm:col-span-3">
        {F({ k: `${p}Address` as EmployeeField, label: "Address" })}
      </div>
      {F({
        k: `${p}Phone` as EmployeeField,
        label: "Primary phone",
        type: "tel",
        inputMode: "tel",
      })}
      {F({
        k: `${p}AltPhone` as EmployeeField,
        label: "Alternate phone",
        type: "tel",
        inputMode: "tel",
        required: false,
      })}
      {F({ k: `${p}Relationship` as EmployeeField, label: "Relationship" })}
      {F({ k: `${p}Occupation` as EmployeeField, label: "Occupation" })}
    </div>
  );

  async function next() {
    const e = validateStep(o!, d, step);
    setErrors(e);
    if (Object.keys(e).length) {
      const labels: Partial<Record<keyof StepErrors, string>> = {
        lastName: "Last name",
        firstName: "First name",
        address: "Residential address",
        gender: "Gender",
        birthDate: "Date of birth",
        maritalStatus: "Marital status",
        nationality: "Nationality",
        stateOfOrigin: "State of origin",
        lga: "LGA",
        phone: "Phone",
        email: "Email",
        preferredEmailId: "Preferred email ID",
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
    if (!r.ok) {
      toast.error(r.errors.form ?? "Could not save");
      return;
    }
    setO(r.data);
    setReturnTo(null);
    setStep(target);
    window.scrollTo({ top: 0 });
  }
  async function onPhoto(file?: File) {
    if (!file) return;
    setErrors({});
    if (!file.type.startsWith("image/")) {
      setErrors({ photo: "Upload an image (JPG or PNG)" } as StepErrors);
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setErrors({ photo: "Photo must be 4 MB or smaller" } as StepErrors);
      return;
    }
    setSaving(true);
    const r = await onboardingService.uploadPhoto(token, o!.id, file);
    setSaving(false);
    if (!r.ok) {
      setErrors({ photo: r.errors.form } as StepErrors);
      return;
    }
    setO({ ...o!, photo: r.data });
    toast.success("Photo uploaded");
  }
  async function onCredentials(files: FileList | null) {
    if (!files?.length) return;
    const added: StoredFile[] = [];
    for (const file of Array.from(files)) {
      if (!(file.type.startsWith("image/") || file.type === "application/pdf")) {
        toast.error(`${file.name}: images or PDF only`);
        continue;
      }
      if (file.size > CREDENTIAL_MAX_BYTES) {
        toast.error(`${file.name}: must be 5 MB or smaller`);
        continue;
      }
      setSaving(true);
      const r = await onboardingService.uploadCredential(token, o!.id, file);
      setSaving(false);
      if (!r.ok) {
        toast.error(r.errors.form);
        continue;
      }
      added.push(r.data);
    }
    if (added.length) setO({ ...o!, credentials: [...o!.credentials, ...added] });
  }
  async function removeCredential(idx: number) {
    const f = o!.credentials[idx];
    if (!f) return;
    if (!f.id || !f.path) {
      toast.error("This file can't be removed right now. Reload the page and try again.");
      return;
    }
    setSaving(true);
    const r = await onboardingService.removeFile(token, f.id, f.path);
    setSaving(false);
    if (!r.ok) {
      toast.error(r.errors.form ?? "Could not remove the file");
      return;
    }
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
        toast.error(`Step ${s + 1} (${ONBOARDING_STEPS[s]}) needs a correction`, {
          description: "Fix the highlighted fields, then use “Save & return to submit”.",
        });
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
      toast.error("Your guarantor form is not complete yet", {
        description:
          "Send the link to your guarantor and wait for their response, or fill it in on their behalf.",
      });
      return;
    }
    // After a corrections request the account already exists: no new password.
    const e = validateStep(o!, d, 5, o!.passwordSet ? undefined : pw);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    // An invite's form: the account already exists, so the server sets the password.
    // After a corrections request (password already set) it is a normal resubmission.
    const r =
      o!.fromInvite && !o!.passwordSet
        ? await onboardingService.submitFromInvite(token, d, pw, sendInviteForm)
        : await onboardingService.submit(token, d, pw);
    setSaving(false);
    if (!r.ok) {
      setErrors(r.errors);
      toast.error(r.errors.form ?? "Please fix the highlighted fields");
      return;
    }
    setPw({ pw: "", confirm: "" });
    setDone(true);
  }
  async function fillGuarantorOnBehalf() {
    const e = validateStep(o!, d, 3);
    setErrors(e);
    if (Object.keys(e).length) {
      setGError("Complete the guarantor's details above first.");
      return;
    }
    const g = gAnswers;
    if (
      !g.yearsKnown.trim() ||
      !g.relationship.trim() ||
      !g.character.trim() ||
      g.signature.trim().length < 3 ||
      !g.signedDate
    ) {
      setGError("Answer every required question, then sign and date the form.");
      return;
    }
    setGError("");
    setSaving(true);
    const saved = await onboardingService.saveProgress(token, d, Math.max(step, o!.step));
    const r = saved.ok ? await onboardingService.submitGuarantorOnBehalf(token, g) : saved;
    setSaving(false);
    if (!r.ok) {
      setGError(r.errors.form ?? "Could not save the guarantor form");
      return;
    }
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
    if (!r.ok) {
      setErrors(r.errors);
      toast.error(r.errors.form ?? "Could not create the guarantor link");
      return;
    }
    await refreshOnboarding();
    toast.success("Guarantor link ready — copy it and send it to your guarantor");
  }

  const welcomeName = d.firstName ? `${d.firstName}` : "new team member";

  const meta = STEP_META[step]!;
  const StepIcon = meta.icon;
  const pct = Math.round(((step + 1) / ONBOARDING_STEPS.length) * 100);
  const upload =
    "flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-3 text-left transition-colors hover:border-primary hover:bg-primary/5 focus-within:ring-2 focus-within:ring-ring";

  return (
    <PublicFrame
      wide
      title={`Welcome, ${welcomeName}`}
      subtitle="Complete your employee data form in six short steps. Your answers are saved each time you continue, so you can come back to this link later."
    >
      {o.correctionNote && (
        <div
          role="status"
          className="mb-6 flex gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <div>
            <p>
              <b>The Owner asked for corrections:</b> {o.correctionNote}
            </p>
            <p className="mt-1 text-muted-foreground">
              Your earlier answers are kept. Open the step to fix from the step list, save it, then
              submit again from the last step.
            </p>
          </div>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
        {/* ---- Steps: a list beside the form on large screens, a progress bar on small ones ---- */}
        <nav aria-label="Onboarding steps" className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl border border-border bg-card p-4 shadow-panel lg:hidden">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-label font-semibold">
                Step {step + 1} of {ONBOARDING_STEPS.length} · {ONBOARDING_STEPS[step]}
              </p>
              <p className="text-caption text-muted-foreground">{pct}%</p>
            </div>
            <div
              className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label="Form progress"
            >
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <ol className="hidden space-y-1 lg:block">
            {ONBOARDING_STEPS.map((label, i) => {
              const current = i === step;
              const complete = i < o.step || i < step;
              const Icon = STEP_META[i]!.icon;
              return (
                <li key={label}>
                  <button
                    type="button"
                    disabled={i > o.step}
                    onClick={() => setStep(i)}
                    aria-current={current ? "step" : undefined}
                    className={`flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed ${current ? "bg-primary/10" : "hover:bg-muted/60 disabled:hover:bg-transparent"}`}
                  >
                    <span
                      className={`grid size-8 shrink-0 place-items-center rounded-full border text-caption font-semibold ${current ? "border-primary bg-primary text-primary-foreground" : complete ? "border-primary/40 bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground"}`}
                    >
                      {complete && !current ? (
                        <Check className="size-4" aria-hidden="true" />
                      ) : (
                        <Icon className="size-4" aria-hidden="true" />
                      )}
                    </span>
                    <span className="min-w-0">
                      <span
                        className={`block text-label font-semibold ${i > o.step ? "text-muted-foreground" : ""}`}
                      >
                        {label}
                      </span>
                      <span className="block text-caption text-muted-foreground">
                        {STEP_META[i]!.blurb}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        {/* ---- The current step ---- */}
        <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-panel">
          <div className="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <StepIcon className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-caption font-medium text-muted-foreground">
                Step {step + 1} of {ONBOARDING_STEPS.length}
              </p>
              <h2 className="truncate text-section font-semibold">{ONBOARDING_STEPS[step]}</h2>
            </div>
          </div>
          <div className="space-y-8 p-5 sm:p-6">
            {step === 0 && (
              <>
                <Section title="Your details" description="As they appear on your ID.">
                  <div className="grid gap-4 sm:grid-cols-3">
                    {F({ k: "lastName", label: "Last name" })}
                    {F({ k: "firstName", label: "First name" })}
                    {F({ k: "middleInitial", label: "M.I.", required: false })}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {S({ k: "gender", label: "Gender", options: ["Male", "Female"] })}
                    {F({ k: "birthDate", label: "Birth date", type: "date" })}
                    {S({
                      k: "maritalStatus",
                      label: "Marital status",
                      options: ["Single", "Married", "Divorced", "Widowed"],
                    })}
                    {F({ k: "nationality", label: "Nationality", placeholder: "Nigerian" })}
                    {F({ k: "stateOfOrigin", label: "State of origin" })}
                    {F({ k: "lga", label: "LGA" })}
                  </div>
                </Section>
                <Section title="Contact">
                  {F({ k: "address", label: "Residential address" })}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {F({
                      k: "phone",
                      label: "Phone",
                      type: "tel",
                      inputMode: "tel",
                      placeholder: "080…",
                    })}
                    {/* The invite was sent to this address: it is the sign-in email and cannot change here. */}
                    {F({
                      k: "email",
                      label: "Email",
                      type: "email",
                      inputMode: "email",
                      readOnly: !!o.fromInvite,
                      ...(o.fromInvite
                        ? { hint: "Your invite was sent here. You sign in with this email." }
                        : {}),
                    })}
                  </div>
                </Section>
                {/* Company e-mail ID is generated as firstname.surname when the form is saved (companyEmailId).
          {F({ k: "preferredEmailId", label: "Preferred company e-mail name ID", required: false, placeholder: "e.g. ngozi.umeh" })} */}
              </>
            )}
            {step === 1 && (
              <>
                <Section
                  title="Job details"
                  description="Set by the Owner. Ask them if anything here looks wrong."
                >
                  <dl className="grid grid-cols-2 gap-4 rounded-lg bg-muted/40 p-4 text-sm">
                    <div>
                      <dt className="text-caption text-muted-foreground">Job title</dt>
                      <dd className="mt-0.5 font-medium">{o.jobTitle}</dd>
                    </div>
                    <div>
                      <dt className="text-caption text-muted-foreground">Employee ID</dt>
                      <dd className="mt-0.5 font-medium">{o.employeeId}</dd>
                    </div>
                    <div>
                      <dt className="text-caption text-muted-foreground">Department</dt>
                      <dd className="mt-0.5 font-medium">{o.department}</dd>
                    </div>
                    <div>
                      <dt className="text-caption text-muted-foreground">Start date</dt>
                      <dd className="mt-0.5 font-medium">{formatDate(o.startDate)}</dd>
                    </div>
                  </dl>
                </Section>
                <Section
                  title="Previous job reference"
                  description="Someone from your last job who can speak for your work."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {F({ k: "refName", label: "Referee name" })}
                    {F({ k: "refJobTitle", label: "Referee job title" })}
                    {F({ k: "refCompany", label: "Company name" })}
                    {F({ k: "refEmail", label: "Referee email", type: "email" })}
                  </div>
                </Section>
              </>
            )}
            {step === 2 && (
              <>
                {isMarried(d) && (
                  <Section title="Spouse">
                    <div className="grid gap-4 sm:grid-cols-3">
                      {F({ k: "spouseLastName", label: "Last name" })}
                      {F({ k: "spouseFirstName", label: "First name" })}
                      {F({ k: "spouseMiddleInitial", label: "M.I.", required: false })}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      {F({ k: "spousePhone", label: "Phone", type: "tel" })}
                      {F({ k: "spouseEmail", label: "Email", type: "email", required: false })}
                    </div>
                    {F({ k: "spouseWorkAddress", label: "Work address" })}
                    {S({
                      k: "spouseIsEmergency",
                      label: "Is your spouse your first emergency contact?",
                      options: ["Yes", "No"],
                    })}
                  </Section>
                )}
                {needsSecondContact(d) ? (
                  <Section title="Second emergency contact">{Contact({ p: "ec2" })}</Section>
                ) : !isMarried(d) || d.spouseIsEmergency === "No" ? (
                  <Section
                    title="Emergency contact"
                    description="Someone we can call if something happens at work."
                  >
                    {Contact({ p: "ec" })}
                  </Section>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    Answer the question above to continue.
                  </p>
                )}
              </>
            )}
            {step === 3 && (
              <>
                <Section title="Statutory" description="Used for payroll only.">
                  {F({
                    k: "nin",
                    label: "National ID (NIN)",
                    inputMode: "numeric",
                    placeholder: "11 digits",
                  })}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {S({ k: "bankName", label: "Bank name", options: NIGERIAN_BANKS })}
                    {F({
                      k: "accountNumber",
                      label: "Account number",
                      inputMode: "numeric",
                      placeholder: "10 digits",
                    })}
                  </div>
                  <p className="text-caption text-muted-foreground">
                    For tax, pension and NHF. Leave blank what you don't have yet; the accountant can add it later.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {F({ k: "tin", label: "Tax ID (TIN)", required: false })}
                    {F({ k: "pensionPfa", label: "Pension administrator (PFA)", placeholder: "e.g. Stanbic IBTC Pension", required: false })}
                    {F({ k: "rsaPin", label: "RSA PIN", placeholder: "PEN…", required: false })}
                    {F({ k: "nhfNumber", label: "NHF number", required: false })}
                  </div>
                </Section>
                <Section
                  title="Guarantor"
                  description="Someone who knows you well and vouches for you."
                >
                  <div className="grid gap-4 sm:grid-cols-2">
                    {F({ k: "guarantorFirstName", label: "First name" })}
                    {F({ k: "guarantorSurname", label: "Surname" })}
                  </div>
                  {F({ k: "guarantorAddress", label: "Residential / office address" })}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {F({ k: "guarantorEmail", label: "Email", type: "email" })}
                    {F({ k: "guarantorPhone", label: "Phone", type: "tel" })}
                  </div>
                  <div className="space-y-4 rounded-lg border border-border bg-muted/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-label font-semibold">
                        Guarantor form
                        <span aria-hidden="true" className="ml-0.5 text-destructive">
                          *
                        </span>
                      </p>
                      <span
                        className={`status ${o.guarantorStatus === "completed" ? "status-success" : o.guarantorStatus === "sent" ? "status-warning" : "status-muted"}`}
                      >
                        {guarantorStatusLabel[o.guarantorStatus]}
                      </span>
                    </div>
                    {o.guarantorStatus === "completed" &&
                      o.guarantorResponse?.filledBy === "staff" && (
                        <p className="text-caption text-muted-foreground">
                          Filled in by you on your guarantor's behalf.
                        </p>
                      )}
                    {o.guarantorStatus !== "completed" && (
                      <>
                        <p className="text-caption text-muted-foreground">
                          Required before you can submit. Choose how it is completed:
                        </p>
                        <div
                          className="grid gap-2 sm:grid-cols-2"
                          role="radiogroup"
                          aria-label="How the guarantor form is completed"
                        >
                          {(
                            [
                              [
                                "link",
                                "Send a link to my guarantor",
                                "They answer on their own phone",
                              ],
                              ["behalf", "Fill it in on their behalf", "You answer for them now"],
                            ] as const
                          ).map(([mode, label, sub]) => (
                            <button
                              key={mode}
                              type="button"
                              role="radio"
                              aria-checked={guarantorMode === mode}
                              onClick={() => {
                                setGuarantorMode(mode);
                                setGError("");
                              }}
                              className={`rounded-lg border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${guarantorMode === mode ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border bg-card hover:border-primary/50"}`}
                            >
                              <span
                                className={`block text-label font-semibold ${guarantorMode === mode ? "text-primary" : ""}`}
                              >
                                {label}
                              </span>
                              <span className="block text-caption text-muted-foreground">
                                {sub}
                              </span>
                            </button>
                          ))}
                        </div>
                        {guarantorMode === "link" ? (
                          o.guarantorToken ? (
                            <>
                              <div className="flex gap-2">
                                <Input
                                  readOnly
                                  value={guarantorUrl(o.guarantorToken)}
                                  className="h-10 bg-card font-mono text-xs"
                                  aria-label="Guarantor link"
                                />
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() =>
                                    copyText(
                                      guarantorUrl(o.guarantorToken!),
                                      "Guarantor link copied",
                                    )
                                  }
                                >
                                  <Copy className="size-4" />
                                  Copy
                                </Button>
                              </div>
                              <p className="text-caption text-muted-foreground">
                                Send this link to your guarantor. You can continue your form
                                meanwhile and submit once they have responded.
                              </p>
                            </>
                          ) : (
                            <Button type="button" variant="secondary" onClick={sendGuarantor}>
                              Create guarantor link
                            </Button>
                          )
                        ) : (
                          <div className="space-y-4">
                            <p className="text-caption text-muted-foreground">
                              Answer as your guarantor would. The Owner will see that you filled
                              this in on their behalf.
                            </p>
                            <div>
                              <Label htmlFor="gYears" className="text-label font-medium">
                                How long has the guarantor known you?
                                <span aria-hidden="true" className="ml-0.5 text-destructive">
                                  *
                                </span>
                              </Label>
                              <Input
                                id="gYears"
                                value={gAnswers.yearsKnown}
                                placeholder="e.g. 6 years"
                                onChange={(e) =>
                                  setGAnswers({ ...gAnswers, yearsKnown: e.target.value })
                                }
                                className="mt-1.5 h-11 bg-card shadow-sm"
                              />
                            </div>
                            <div>
                              <Label htmlFor="gRel" className="text-label font-medium">
                                Nature of relationship
                                <span aria-hidden="true" className="ml-0.5 text-destructive">
                                  *
                                </span>
                              </Label>
                              <Textarea
                                id="gRel"
                                rows={2}
                                value={gAnswers.relationship}
                                onChange={(e) =>
                                  setGAnswers({ ...gAnswers, relationship: e.target.value })
                                }
                                className="mt-1.5 bg-card shadow-sm"
                              />
                            </div>
                            <div>
                              <Label htmlFor="gChar" className="text-label font-medium">
                                Description of your character
                                <span aria-hidden="true" className="ml-0.5 text-destructive">
                                  *
                                </span>
                              </Label>
                              <Textarea
                                id="gChar"
                                rows={2}
                                value={gAnswers.character}
                                onChange={(e) =>
                                  setGAnswers({ ...gAnswers, character: e.target.value })
                                }
                                className="mt-1.5 bg-card shadow-sm"
                              />
                            </div>
                            <div>
                              <Label htmlFor="gCom" className="text-label font-medium">
                                Additional comments{" "}
                                <span className="font-normal text-muted-foreground">
                                  (optional)
                                </span>
                              </Label>
                              <Textarea
                                id="gCom"
                                rows={2}
                                value={gAnswers.comments}
                                onChange={(e) =>
                                  setGAnswers({ ...gAnswers, comments: e.target.value })
                                }
                                className="mt-1.5 bg-card shadow-sm"
                              />
                            </div>
                            <div className="grid gap-4 sm:grid-cols-2">
                              <div>
                                <Label htmlFor="gSig" className="text-label font-medium">
                                  Guarantor's full name as signature
                                  <span aria-hidden="true" className="ml-0.5 text-destructive">
                                    *
                                  </span>
                                </Label>
                                <Input
                                  id="gSig"
                                  value={gAnswers.signature}
                                  onChange={(e) =>
                                    setGAnswers({ ...gAnswers, signature: e.target.value })
                                  }
                                  className="mt-1.5 h-11 bg-card shadow-sm"
                                />
                              </div>
                              <div>
                                <Label htmlFor="gDate" className="text-label font-medium">
                                  Date
                                  <span aria-hidden="true" className="ml-0.5 text-destructive">
                                    *
                                  </span>
                                </Label>
                                <Input
                                  id="gDate"
                                  type="date"
                                  value={gAnswers.signedDate}
                                  onChange={(e) =>
                                    setGAnswers({ ...gAnswers, signedDate: e.target.value })
                                  }
                                  className="mt-1.5 h-11 bg-card shadow-sm"
                                />
                              </div>
                            </div>
                            <Button type="button" onClick={fillGuarantorOnBehalf} disabled={saving}>
                              {saving && <Loader2 className="size-4 animate-spin" />}Save guarantor
                              form
                            </Button>
                          </div>
                        )}
                        <FieldError message={gError} />
                      </>
                    )}
                  </div>
                </Section>
              </>
            )}
            {step === 4 && (
              <>
                <Section
                  title="Passport photograph"
                  description="Clear background showing your full face. Image only, up to 4 MB."
                >
                  <div className="flex flex-wrap items-center gap-4">
                    {o.photo ? (
                      <img
                        src={o.photo.dataUrl}
                        alt="Your passport photograph"
                        className="size-28 rounded-lg border border-border object-cover shadow-sm"
                      />
                    ) : (
                      <div className="grid size-28 place-items-center rounded-lg border border-dashed border-border bg-muted/30 text-muted-foreground">
                        <UserRound className="size-8" aria-hidden="true" />
                      </div>
                    )}
                    <label className={upload}>
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                        <Upload className="size-4" aria-hidden="true" />
                      </span>
                      <span>
                        <span className="block text-label font-semibold">
                          {o.photo ? "Replace photo" : "Upload photo"}
                          <span aria-hidden="true" className="ml-0.5 text-destructive">
                            *
                          </span>
                        </span>
                        <span className="block text-caption text-muted-foreground">JPG or PNG</span>
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => onPhoto(e.target.files?.[0])}
                      />
                    </label>
                  </div>
                  <FieldError message={errors.photo} />
                </Section>
                <Section
                  title="Photocopies of credentials"
                  description="Certificates or other documents. Images or PDF, up to 5 MB each."
                >
                  {o.credentials.length > 0 && (
                    <ul className="space-y-2">
                      {o.credentials.map((f, i) => (
                        <li
                          key={i}
                          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-sm"
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <FileText className="size-4 shrink-0 text-primary" aria-hidden="true" />
                            <span className="truncate">{f.name}</span>
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${f.name}`}
                            onClick={() => removeCredential(i)}
                            disabled={saving}
                            className="grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="size-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <label className={upload}>
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                      <Upload className="size-4" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-label font-semibold">Add files</span>
                      <span className="block text-caption text-muted-foreground">
                        You can choose several at once
                      </span>
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="image/*,application/pdf"
                      className="sr-only"
                      onChange={(e) => {
                        onCredentials(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </label>
                </Section>
              </>
            )}
            {step === 5 && (
              <>
                <Section title="Declaration">
                  <blockquote className="rounded-lg border-l-4 border-primary bg-muted/40 p-4 text-sm leading-relaxed">
                    {DECLARATION_TEXT}
                  </blockquote>
                  <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3.5 text-sm transition-colors hover:bg-muted/40">
                    <Checkbox
                      checked={d.declarationAccepted === "yes"}
                      onCheckedChange={(c) => set("declarationAccepted", c ? "yes" : "")}
                      className="mt-0.5"
                    />
                    <span className="font-medium">
                      I accept this declaration
                      <span aria-hidden="true" className="ml-0.5 text-destructive">
                        *
                      </span>
                    </span>
                  </label>
                  <FieldError message={errors.declarationAccepted} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    {F({ k: "signature", label: "Signature (type your full name)" })}
                    {F({ k: "signedDate", label: "Date", type: "date" })}
                  </div>
                </Section>
                {o.passwordSet ? (
                  <p className="flex items-center gap-2 rounded-lg bg-muted/40 p-3.5 text-sm text-muted-foreground">
                    <KeyRound className="size-4 shrink-0" aria-hidden="true" />
                    Your account already exists. Keep using the password you set before.
                  </p>
                ) : (
                  <Section
                    title="Set your account password"
                    description="At least 8 characters with letters and numbers. You sign in with it once the Owner approves your form."
                  >
                    <div className="grid gap-4 sm:grid-cols-2">
                      <PasswordInput
                        id="pw"
                        label="Password"
                        value={pw.pw}
                        onChange={(v) => setPw({ ...pw, pw: v })}
                      />
                      <PasswordInput
                        id="pw2"
                        label="Confirm password"
                        value={pw.confirm}
                        onChange={(v) => setPw({ ...pw, confirm: v })}
                      />
                    </div>
                  </Section>
                )}
                <FieldError message={errors.password} />
                <FieldError message={errors.form} />
              </>
            )}
          </div>
          {/* ---- Actions ---- */}
          <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/30 px-5 py-4 sm:px-6">
            <Button
              variant="ghost"
              disabled={step === 0}
              onClick={() => {
                setReturnTo(null);
                setStep(step - 1);
              }}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back
            </Button>
            <p className="hidden items-center gap-1.5 text-caption text-muted-foreground md:flex">
              <CheckCircle2 className="size-3.5 text-success" aria-hidden="true" />
              Saved each time you continue
            </p>
            {step < 5 ? (
              <Button onClick={next} disabled={saving} className="shadow-sm">
                {saving && <Loader2 className="size-4 animate-spin" />}
                {returnTo !== null ? "Save & return to submit" : "Save & continue"}
                {!saving && <ArrowRight className="size-4" aria-hidden="true" />}
              </Button>
            ) : (
              <Button onClick={submit} disabled={saving} className="shadow-sm">
                {saving ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Check className="size-4" />
                )}
                Submit form
              </Button>
            )}
          </div>
        </div>
      </div>
    </PublicFrame>
  );
}
