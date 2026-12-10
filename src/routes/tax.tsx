import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { TaxPage } from "@/components/tax/tax-page";
import { BRAND_NAME } from "@/lib/brand";

const description = "Company income tax, VAT, WHT, PAYE and the yearly tax pack.";

export const Route = createFileRoute("/tax")({
  head: () => ({
    meta: [
      { title: `Tax & filing — ${BRAND_NAME}` },
      { name: "description", content: description },
      { property: "og:title", content: `Tax & filing — ${BRAND_NAME}` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate
      allow={(scope) => scope.user.role === "accountant" || scope.user.role === "owner"}
      title="Tax & filing"
      message="Tax and filing are for the accountant and the owner."
    >
      <TaxPage />
    </RoleGate>
  ),
});
