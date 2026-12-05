import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { OwnerRemittancePage } from "@/components/remittances/owner-remittance-page";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/owner/remittance/")({
  head: () => ({
    meta: [
      { title: `Owner Remittance — ${BRAND_NAME}` },
      { name: "description", content: "Manage outgoing Owner remittances." },
      { property: "og:title", content: `Owner Remittance — ${BRAND_NAME}` },
      { property: "og:description", content: "Manage outgoing Owner remittances." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate
      allow={(scope) => scope.user.role === "owner"}
      title="Remittance"
      message="Owner remittances are not part of your role."
    >
      <OwnerRemittancePage />
    </RoleGate>
  ),
});
