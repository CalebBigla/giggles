import { createFileRoute, notFound } from "@tanstack/react-router";
import { isEnabled } from "@/lib/features";
import { GuarantorFormPage } from "@/components/onboarding/guarantor-form-page";
import { BRAND_NAME } from "@/lib/brand";

export const Route = createFileRoute("/guarantor/$token")({
  beforeLoad: () => {
    if (!isEnabled("onboarding")) throw notFound();
  },
  head: () => ({
    meta: [
      { title: `Guarantor Form — ${BRAND_NAME}` },
      { name: "description", content: `Confidential guarantor form for a ${BRAND_NAME} applicant.` },
      { property: "og:title", content: `Guarantor Form — ${BRAND_NAME}` },
      { property: "og:description", content: "Confidential guarantor reference." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GuarantorRoute,
});

function GuarantorRoute() {
  const { token } = Route.useParams();
  return <GuarantorFormPage token={token} />;
}
