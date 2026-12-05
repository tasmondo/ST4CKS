import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Constant-time bearer check for internal cron endpoints. Fails closed when no secret is configured. */
export function verifyCronSecret(header: string | null, secret: string | null): boolean {
  if (!secret || secret.length < 16 || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
