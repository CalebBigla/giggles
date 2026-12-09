/** One-time link tokens (onboarding form links). Only the SHA-256 hash is ever stored. */

/** A random link token: 40 hex characters from two random UUIDs. */
export const newLinkToken = () =>
  crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8);

/** SHA-256 hex hash, matching the database hash_token() function. */
export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
