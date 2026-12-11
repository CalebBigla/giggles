import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { MyPayslipsPage } from "@/components/payroll/my-payslips-page";
import { BRAND_NAME } from "@/lib/brand";

const description = "Your payslips and pay details.";

export const Route = createFileRoute("/payslips")({
  head: () => ({
    meta: [
      { title: `My payslips — ${BRAND_NAME}` },
      { name: "description", content: description },
      { property: "og:title", content: `My payslips — ${BRAND_NAME}` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate allow={() => true} title="My payslips" message="">
      <MyPayslipsPage />
    </RoleGate>
  ),
});
