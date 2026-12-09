import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isEnabled } from "@/lib/features";
import { newLinkToken, sha256Hex } from "@/lib/link-token";

const InviteInput = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().max(80),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(30),
  role: z.enum(["manager", "storekeeper", "sales_rep"]),
  idempotencyKey: z.string().uuid(),
  redirectTo: z.string().url().max(500),
});

/**
 * Creates the invite as the signed-in caller (the database checks their role),
 * then sends the sign-up email. The email carries only the invite id and token
 * hash; the signup trigger gives the account its role from the invite row.
 *
 * With the onboarding module on, the invite also creates the staff onboarding form
 * and the email opens it (/onboard/<link>): the account stays locked until the
 * Owner approves the submitted form. Only the link's hash is stored; the link
 * itself goes only into the email.
 */
export const inviteTeamMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => InviteInput.parse(d))
  .handler(async ({ data, context }) => {
    const withForm = isEnabled("onboarding");
    const formLink = withForm ? newLinkToken() : null;
    const formHash = formLink ? await sha256Hex(formLink) : null;
    const { data: invite, error } = await context.supabase.rpc("create_team_invite", {
      p_first_name: data.firstName,
      p_last_name: data.lastName,
      p_email: data.email,
      p_phone: data.phone,
      p_role: data.role,
      p_idempotency_key: data.idempotencyKey,
      ...(formHash ? { p_onboarding_token_hash: formHash } : {}),
    });
    if (error || !invite)
      return { ok: false as const, error: error?.message ?? "Could not create the invite" };
    const row = invite as {
      id: string;
      email: string;
      tokenHash: string;
      onboardingTokenHash?: string | null;
    };
    // A repeated request returns the first result, whose form link this call does not hold.
    if (formHash && row.onboardingTokenHash !== formHash) {
      return {
        ok: false as const,
        error: "This invite was already started. Close this dialog and send the invite again.",
      };
    }
    const redirectTo = formLink
      ? `${new URL(data.redirectTo).origin}/onboard/${formLink}`
      : data.redirectTo;
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const sent = await supabaseAdmin.auth.admin.inviteUserByEmail(row.email, {
      data: { team_invite_id: row.id, team_invite_token_hash: row.tokenHash },
      redirectTo,
    });
    if (sent.error) {
      console.error("inviteUserByEmail failed", sent.error.message);
      return {
        ok: false as const,
        error: formLink
          ? "The email could not be sent. Close this dialog and send the invite again."
          : "The invite was saved but the email could not be sent. Try Resend.",
      };
    }
    return { ok: true as const, email: row.email };
  });
