/**
 * Outbox flusher for authenticated collections. Replays queued mutations in
 * order against a server sink; each op carries an idempotency key, so a
 * replay after a partial failure never creates duplicates (the server uses
 * unique constraints + upserts). Stops at the first failure to preserve order.
 */
import type { Cr4tesDB, QueuedMutation } from "./db";

export interface SyncSink {
  apply(op: QueuedMutation): Promise<void>;
}

export async function flushOutbox(db: Cr4tesDB, sink: SyncSink, maxAttempts = 8): Promise<{ applied: number; failed: number; remaining: number }> {
  let applied = 0;
  let failed = 0;
  const ops = await db.outbox.orderBy("id").toArray();
  for (const op of ops) {
    if (op.attempts >= maxAttempts) {
      failed++;
      continue;
    }
    try {
      await sink.apply(op);
      await db.outbox.delete(op.id!);
      applied++;
    } catch (e) {
      await db.outbox.update(op.id!, { attempts: op.attempts + 1, lastError: e instanceof Error ? e.message.slice(0, 200) : "error" });
      failed++;
      break;
    }
  }
  return { applied, failed, remaining: await db.outbox.count() };
}
