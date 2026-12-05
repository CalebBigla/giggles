import { z } from "zod";
import type { DemoOwnerMarker } from "./demo-switch-policy";

const MarkerSchema = z.object({
  ownerId: z.string().uuid(), tenantId: z.string().uuid(), currentUserId: z.string().uuid(),
  sessionId: z.string().uuid(), expiresAt: z.number().finite().positive(),
}).strict();
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const decode = (value: string) => Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
const keyFor = (secret: string) => crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);

export async function signDemoMarker(marker: DemoOwnerMarker, secret: string): Promise<string> {
  const payload = encode(new TextEncoder().encode(JSON.stringify(MarkerSchema.parse(marker))));
  const signature = await crypto.subtle.sign("HMAC", await keyFor(secret), new TextEncoder().encode(payload));
  return `${payload}.${encode(new Uint8Array(signature))}`;
}

export async function verifyDemoMarker(value: string | undefined, secret: string): Promise<DemoOwnerMarker | null> {
  if (!value || value.length > 2048) return null;
  try {
    const [payload, signature, extra] = value.split(".");
    if (!payload || !signature || extra !== undefined) return null;
    const valid = await crypto.subtle.verify("HMAC", await keyFor(secret), decode(signature), new TextEncoder().encode(payload));
    if (!valid) return null;
    const parsed = MarkerSchema.safeParse(JSON.parse(new TextDecoder().decode(decode(payload))));
    return parsed.success ? parsed.data : null;
  } catch { return null; }
}