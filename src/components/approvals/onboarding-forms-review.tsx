import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/shared";
import { OnboardingStatusBadge } from "@/components/team/onboarding-panel";
import { OnboardingReviewDialog } from "@/components/team/onboarding-review";
import { usePendingOnboardings } from "@/hooks/use-onboardings";
import { formatDate } from "@/lib/format";
import { fullName } from "@/lib/onboarding";
import type { AccessScope } from "@/lib/session";

/**
 * Owner's Approvals: submitted staff onboarding forms waiting for her decision (the same
 * list and review as the Team page). Approving gives the role and opens the account.
 */
export function OnboardingFormsReview({ scope }: { scope: AccessScope }) {
  const { data: pending = [] } = usePendingOnboardings(scope.user.tenantId);
  const [reviewing, setReviewing] = useState<string | null>(null);
  if (!pending.length) return null;
  return (
    <>
      <Panel
        title="Staff onboarding forms"
        subtitle={`${pending.length} form${pending.length !== 1 ? "s" : ""} waiting for you. Their accounts open once you approve.`}
        className="mb-5 overflow-hidden"
      >
        <ul className="divide-y divide-border">
          {pending.map((o) => (
            <li key={o.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{fullName(o.data) || o.employeeId}</p>
                <p className="truncate text-caption text-muted-foreground">
                  {o.jobTitle} · Submitted{" "}
                  {o.submittedAt ? formatDate(o.submittedAt.slice(0, 10)) : "—"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <OnboardingStatusBadge status={o.status} />
                <Button size="sm" variant="secondary" onClick={() => setReviewing(o.id)}>
                  <Eye className="size-4" />
                  Review
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>
      <OnboardingReviewDialog
        onboardingId={reviewing}
        onClose={() => setReviewing(null)}
        scope={scope}
      />
    </>
  );
}
