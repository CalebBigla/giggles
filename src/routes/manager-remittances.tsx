import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { ManagerRemittancesReview } from "@/components/payments/manager-remittances-review";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/manager-remittances")({
  head: () => ({
    meta: [
      { title: `Manager Remittances — ${BRAND_NAME}` },
      {
        name: "description",
        content: "Review and confirm remittances submitted by branch managers.",
      },
      { property: "og:title", content: `Manager Remittances — ${BRAND_NAME}` },
      {
        property: "og:description",
        content: "Review and confirm remittances submitted by branch managers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate
      allow={(scope) => scope.canConfirmPayments}
      title="Manager Remittances"
      message="Only the owner reviews manager remittances."
    >
      <ManagerRemittancesReview />
    </RoleGate>
  ),
});
