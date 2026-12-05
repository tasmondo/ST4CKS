/**
 * Deterministic UUIDs for pipeline entities. The pipeline identifies
 * catalogue rows by stable string keys (e.g. "rel_…"); the database uses
 * UUID primary keys. Deriving one from the other makes every upsert
 * idempotent: re-running the worker on the same posts writes the same rows.
 */
import { createHash } from "node:crypto";

export function toUuid(key: string): string {
  const h = createHash("sha256").update(`cr4tes:${key}`).digest();
  h[6] = (h[6]! & 0x0f) | 0x80; // version 8 (custom, RFC 9562)
  h[8] = (h[8]! & 0x3f) | 0x80; // RFC 4122 variant
  const x = h.subarray(0, 16).toString("hex");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20, 32)}`;
}
