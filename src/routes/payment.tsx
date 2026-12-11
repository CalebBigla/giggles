import { createFileRoute } from "@tanstack/react-router";
import { RoleGate } from "@/components/app-shell";
import { PaymentPage } from "@/components/payments/payment-page";
import { validatePaymentSearch } from "@/lib/payment-search";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/payment")({
  validateSearch: validatePaymentSearch,
  head: () => ({
    meta: [
      { title: `Payment — ${BRAND_NAME}` },
      { name: "description", content: "Submit, review and reconcile sales payments." },
      { property: "og:title", content: `Payment — ${BRAND_NAME}` },
      { property: "og:description", content: "Submit, review and reconcile sales payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RoleGate
      allow={(scope) =>
        scope.user.role === "sales_rep" ||
        scope.user.role === "manager" ||
        scope.user.role === "owner" ||
        scope.user.role === "accountant"
      }
      title="Payment"
      message="Payment reconciliation is not part of your role."
    >
      <PaymentPage />
    </RoleGate>
  ),
});
