import { createFileRoute, redirect } from "@tanstack/react-router";
import { isEnabled } from "@/lib/features";
import { RoleGate } from "@/components/app-shell";
import { ExchangesPage } from "@/components/exchanges/exchanges-page";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/exchanges")({
  beforeLoad: () => {
    if (!isEnabled("exchanges")) throw redirect({ to: "/" });
  },
  head: () => ({
    meta: [
      { title: `Exchanges — ${BRAND_NAME}` },
      { name: "description", content: "Customer exchanges: requested by the rep, approved and fulfilled by the storekeeper." },
      { property: "og:title", content: `Exchanges — ${BRAND_NAME}` },
      { property: "og:description", content: "Customer exchanges: requested by the rep, approved and fulfilled by the storekeeper." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate allow={(s) => s.user.role !== "supervisor"} title="Exchanges" message="Exchanges are not part of your role.">
      <ExchangesPage />
    </RoleGate>
  ),
});
