import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { VisitsPage } from "@/components/visits/visits-page";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/visits")({
  head: () => ({ meta: [
    { title: `Visits — ${BRAND_NAME}` },
    { name: "description", content: "Customer visits by rep and day." },
    { property: "og:title", content: `Visits — ${BRAND_NAME}` },
    { property: "og:description", content: "Customer visits by rep and day." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: () => (
    <RoleGate allow={(s) => ["owner", "manager", "sales_rep"].includes(s.user.role)} title="Visits" message="Visits are not part of your role.">
      <VisitsPage />
    </RoleGate>
  ),
});
