import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { Json } from "@/integrations/supabase/types";

const SubmitInput = z.object({
  token: z.string().min(16).max(200),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200).regex(/[0-9]/).regex(/[a-z]/i),
  data: z.record(z.string(), z.unknown()),
});

/**
 * Final submit of an onboarding form that a team invite email opened. The invitee's
 * account already exists (locked) from the invite, so instead of signing up this sets
 * the password chosen on the form's last step, then submits the form, which links it
 * to the account and closes the link. The form link is the proof: the database finds
 * the account only while that link is still open (invite_onboarding_account). The
 * account stays locked until the Owner approves the form.
 */
export const submitInviteOnboarding = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SubmitInput.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: userId, error: findErr } = await supabaseAdmin.rpc("invite_onboarding_account", {
      p_token: data.token,
    });
    if (findErr || !userId)
      return {
        ok: false as const,
        error: findErr?.message ?? "This onboarding link can no longer be used.",
      };

    // The invitee reached the form from the invite email, which confirms the address.
    const pw = await supabaseAdmin.auth.admin.updateUserById(userId, {
      password: data.password,
      email_confirm: true,
    });
    if (pw.error) {
      console.error("updateUserById failed", pw.error.message);
      return { ok: false as const, error: "Your password could not be saved. Try again." };
    }

    const { error: submitErr } = await supabaseAdmin.rpc("submit_onboarding", {
      p_token: data.token,
      p_data: data.data as Json,
      p_email: data.email,
    });
    if (submitErr) return { ok: false as const, error: submitErr.message };
    return { ok: true as const };
  });
