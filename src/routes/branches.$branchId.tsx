import { createFileRoute, redirect } from "@tanstack/react-router";
import { isEnabled } from "@/lib/features";
import { RoleGate } from "@/components/app-shell";
import { BranchDetailsPage } from "@/components/branches/branch-details-page";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/branches/$branchId")({
  beforeLoad: () => {
    if (!isEnabled("multiBranch")) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: `Branch details — ${BRAND_NAME}` },
      { name: "description", content: "Branch revenue, target achievement, staff, sales and inventory health." },
      { property: "og:title", content: `Branch details — ${BRAND_NAME}` },
      { property: "og:description", content: "A complete operational view of a single branch." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: BranchDetails,
});

function BranchDetails() {
  const { branchId } = Route.useParams();
  return <RoleGate allow={(s) => s.canViewBranches} title="Branch" message="Branch management is not part of your role."><BranchDetailsPage branchId={branchId} /></RoleGate>;
}
