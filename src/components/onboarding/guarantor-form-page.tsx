import { useEffect, useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldError } from "@/components/shared";
import { InvalidLink, PublicFrame, StatusCard } from "@/components/onboarding/onboarding-form-page";
import { GUARANTOR_INTRO } from "@/data/onboarding";
import { onboardingService } from "@/services/onboarding-service";
import { supabase } from "@/lib/supabase";

type GuarantorInfo = {
  id: string;
  employee_name: string;
  job_title: string;
  guarantor_first_name: string;
  guarantor_surname: string;
  guarantor_status: string;
};

export function GuarantorFormPage({ token }: { token: string }) {
  const [info, setInfo] = useState<GuarantorInfo | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const [f, setF] = useState({
    yearsKnown: "",
    relationship: "",
    character: "",
    comments: "",
    signature: "",
    signedDate: "",
  });
  const [err, setErr] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const { data, error } = await supabase.rpc("get_onboarding_for_guarantor", {
        p_guarantor_token: token,
      });
      if (!active) return;
      if (error || !data || !Array.isArray(data) || data.length === 0) {
        setLoadError("This guarantor link is not valid.");
        setLoading(false);
        return;
      }
      setInfo(data[0] as GuarantorInfo);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [token]);

  if (loading)
    return (
      <PublicFrame title="Opening the form…">
        <div
          className="flex items-center gap-3 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground shadow-panel"
          role="status"
        >
          <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
          Loading the guarantor form
        </div>
      </PublicFrame>
    );
  if (loadError) return <InvalidLink message={loadError} />;
  if (!info) return <InvalidLink message="This guarantor link is not valid." />;

  if (info.guarantor_status === "completed" || done) {
    return (
      <PublicFrame title="Thank you" subtitle="Your guarantor response has been received.">
        <StatusCard tone="success" title="Response received">
          Your answers are confidential and visible only to the Business Owner.
        </StatusCard>
      </PublicFrame>
    );
  }

  async function submit() {
    setErr("");
    setSaving(true);
    const r = await onboardingService.submitGuarantor(token, f);
    setSaving(false);
    if (!r.ok) {
      setErr(r.errors.form ?? "Please complete the form");
      return;
    }
    toast.success("Thank you — your response was submitted");
    setDone(true);
  }

  const Req = () => (
    <span aria-hidden="true" className="ml-0.5 text-destructive">
      *
    </span>
  );
  const T = (k: keyof typeof f, label: string, required = true) => (
    <div>
      <Label htmlFor={k} className="text-label font-medium">
        {label}
        {required ? (
          <Req />
        ) : (
          <span className="ml-1 font-normal text-muted-foreground">(optional)</span>
        )}
      </Label>
      <Textarea
        id={k}
        rows={3}
        value={f[k]}
        onChange={(e) => setF({ ...f, [k]: e.target.value })}
        className="mt-1.5 bg-card shadow-sm"
      />
    </div>
  );

  return (
    <PublicFrame
      title="Guarantor Form"
      subtitle={`Applicant: ${info.employee_name} · ${info.job_title}`}
    >
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-panel">
        <div className="space-y-3 border-b border-border bg-muted/30 p-5 sm:p-6">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive/10 px-2.5 py-1 text-caption font-semibold text-destructive">
            <ShieldAlert className="size-3.5" aria-hidden="true" />
            Confidential
          </span>
          <p className="text-sm leading-relaxed">
            Dear {info.guarantor_first_name} {info.guarantor_surname}, {GUARANTOR_INTRO}
          </p>
        </div>
        <div className="space-y-5 p-5 sm:p-6">
          <div>
            <Label htmlFor="yearsKnown" className="text-label font-medium">
              How long have you known the employee?
              <Req />
            </Label>
            <Input
              id="yearsKnown"
              value={f.yearsKnown}
              onChange={(e) => setF({ ...f, yearsKnown: e.target.value })}
              className="mt-1.5 h-11 bg-card shadow-sm"
              placeholder="e.g. 6 years"
            />
          </div>
          {T("relationship", "Nature of relationship")}
          {T("character", "Description of character")}
          {T("comments", "Additional comments", false)}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="sig" className="text-label font-medium">
                Signature (type your full name)
                <Req />
              </Label>
              <Input
                id="sig"
                autoComplete="name"
                value={f.signature}
                onChange={(e) => setF({ ...f, signature: e.target.value })}
                className="mt-1.5 h-11 bg-card shadow-sm"
              />
            </div>
            <div>
              <Label htmlFor="sd" className="text-label font-medium">
                Date
                <Req />
              </Label>
              <Input
                id="sd"
                type="date"
                value={f.signedDate}
                onChange={(e) => setF({ ...f, signedDate: e.target.value })}
                className="mt-1.5 h-11 bg-card shadow-sm"
              />
            </div>
          </div>
          <FieldError message={err} />
        </div>
        <div className="border-t border-border bg-muted/30 px-5 py-4 sm:px-6">
          <Button
            className="h-11 w-full font-semibold shadow-sm"
            onClick={submit}
            disabled={saving}
          >
            {saving && <Loader2 className="size-4 animate-spin" />}Submit response
          </Button>
        </div>
      </div>
    </PublicFrame>
  );
}
