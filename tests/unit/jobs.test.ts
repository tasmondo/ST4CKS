import { InMemoryJobQueue } from "@/lib/scheduling/jobs";

describe("job queue", () => {
  it("is idempotent per key, claims by priority, and recovers expired leases", () => {
    let now = 0;
    const q = new InMemoryJobQueue(() => now);
    const a = q.enqueue("ingest", { s: 1 }, { idempotencyKey: "ingest:src1:2026-W49" });
    const again = q.enqueue("ingest", { s: 1 }, { idempotencyKey: "ingest:src1:2026-W49" });
    expect(again.id).toBe(a.id);
    q.enqueue("publish", {}, { idempotencyKey: "publish:2026-W49", priority: 10 });
    const claimed = q.claim("w1", 1, 1000);
    expect(claimed[0]!.type).toBe("publish");
    expect(q.claim("w2", 5, 1000).map((j) => j.id)).toEqual([a.id]);
    // w2 crashes; lease expires; w3 picks it up
    now = 2000;
    const re = q.claim("w3", 5, 1000);
    expect(re.map((j) => j.id)).toContain(a.id);
    expect(q.complete(a.id, "w2")).toBe(false); // stale owner cannot complete
    expect(q.complete(a.id, "w3")).toBe(true);
  });
  it("retries with exponential backoff and stops at maxAttempts", () => {
    let now = 0;
    const q = new InMemoryJobQueue(() => now);
    const j = q.enqueue("t", {}, { idempotencyKey: "k", maxAttempts: 3 });
    q.claim("w", 1);
    q.fail(j.id, "w", "503", { retryable: true, baseDelayMs: 1000 });
    expect(j.status).toBe("retrying");
    expect(j.runAt).toBe(1000);
    expect(q.claim("w", 1)).toHaveLength(0); // not due yet
    now = 1000;
    q.claim("w", 1);
    q.fail(j.id, "w", "503", { retryable: true, baseDelayMs: 1000 });
    expect(j.runAt).toBe(3000);
    now = 3000;
    q.claim("w", 1);
    q.fail(j.id, "w", "503", { retryable: true, baseDelayMs: 1000 });
    expect(j.status).toBe("failed");
  });
  it("non-retryable failures fail immediately", () => {
    const q = new InMemoryJobQueue(() => 0);
    const j = q.enqueue("t", {}, { idempotencyKey: "k2" });
    q.claim("w", 1);
    q.fail(j.id, "w", "401 permission revoked", { retryable: false });
    expect(j.status).toBe("failed");
  });
});
