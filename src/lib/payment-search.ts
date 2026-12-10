/** Which tab the page opens on, from the link (e.g. the Accountant dashboard). */
export type PaymentSearch = { tab?: "customers" | "hand-ins" | "walk-ins" | undefined; state?: string | undefined };
export function validatePaymentSearch(search: Record<string, unknown>): PaymentSearch {
  return {
    tab: search["tab"] === "customers" || search["tab"] === "hand-ins" || search["tab"] === "walk-ins" ? search["tab"] : undefined,
    state: typeof search["state"] === "string" ? search["state"] : undefined,
  };
}

