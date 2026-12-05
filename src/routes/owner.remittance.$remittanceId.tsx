import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { OwnerRemittancePage } from "@/components/remittances/owner-remittance-page";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/owner/remittance/$remittanceId")({
  head: () => ({ meta: [
    { title: `Remittance Details — ${BRAND_NAME}` },
    { name: "description", content: "Review an outgoing Owner remittance and its details." },
    { property: "og:title", content: `Remittance Details — ${BRAND_NAME}` },
    { property: "og:description", content: "Review an outgoing Owner remittance and its details." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: OwnerRemittanceDetailRoute,
});

function OwnerRemittanceDetailRoute() {
  const { remittanceId } = Route.useParams();
  return (
    <RoleGate
      allow={(scope) => scope.user.role === "owner"}
      title="Remittance"
      message="Owner remittances are not part of your role."
    >
      <OwnerRemittancePage remittanceId={remittanceId} />
    </RoleGate>
  );
}
