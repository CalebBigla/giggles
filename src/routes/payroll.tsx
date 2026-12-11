import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { PayrollPage } from "@/components/payroll/payroll-page";
import { BRAND_NAME } from "@/lib/brand";

const description = "Staff pay, PAYE, pension, NHF and payslips.";

export const Route = createFileRoute("/payroll")({
  head: () => ({
    meta: [
      { title: `Payroll — ${BRAND_NAME}` },
      { name: "description", content: description },
      { property: "og:title", content: `Payroll — ${BRAND_NAME}` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate
      allow={(scope) => scope.user.role === "accountant" || scope.user.role === "owner"}
      title="Payroll"
      message="Payroll is for the accountant and the owner. Your own payslips are under My payslips."
    >
      <PayrollPage />
    </RoleGate>
  ),
});
