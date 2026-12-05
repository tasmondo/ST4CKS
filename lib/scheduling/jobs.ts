/**
 * Database-backed job queue semantics (spec §15), implemented here as an
 * in-memory reference used in demo mode and tests. The Postgres
 * implementation (supabase/migrations: claim_jobs / complete_job / fail_job)
 * mirrors these rules with `FOR UPDATE SKIP LOCKED` for atomic claiming.
 */
export type JobStatus = "pending" | "running" | "succeeded" | "retrying" | "failed" | "cancelled";

export interface Job<P = unknown> {
  id: string;
  type: string;
  status: JobStatus;
  priority: number;
  payload: P;
  runAt: number;
  attempts: number;
  maxAttempts: number;
  leaseExpiresAt: number | null;
  leaseOwner: string | null;
  idempotencyKey: string;
  errorSummary: string | null;
  createdAt: number;
  completedAt: number | null;
}

export class InMemoryJobQueue {
  private jobs = new Map<string, Job>();
  private seq = 0;
  constructor(private clock: () => number = () => Date.now()) {}

  enqueue<P>(type: string, payload: P, opts: { idempotencyKey: string; priority?: number; runAt?: number; maxAttempts?: number }): Job<P> {
    for (const j of this.jobs.values()) {
      if (j.idempotencyKey === opts.idempotencyKey && j.status !== "cancelled") return j as Job<P>;
    }
    const now = this.clock();
    const job: Job<P> = {
      id: `job_${++this.seq}`,
      type,
      status: "pending",
      priority: opts.priority ?? 0,
      payload,
      runAt: opts.runAt ?? now,
      attempts: 0,
      maxAttempts: opts.maxAttempts ?? 5,
      leaseExpiresAt: null,
      leaseOwner: null,
      idempotencyKey: opts.idempotencyKey,
      errorSummary: null,
      createdAt: now,
      completedAt: null,
    };
    this.jobs.set(job.id, job as Job);
    return job;
  }

  /** Atomically claim up to `limit` due jobs; expired leases are recovered. */
  claim(owner: string, limit: number, leaseMs = 60_000): Job[] {
    const now = this.clock();
    for (const j of this.jobs.values()) {
      if (j.status === "running" && j.leaseExpiresAt !== null && j.leaseExpiresAt <= now) {
        j.status = j.attempts >= j.maxAttempts ? "failed" : "retrying";
        j.errorSummary = j.errorSummary ?? "Lease expired";
        j.leaseOwner = null;
        j.leaseExpiresAt = null;
      }
    }
    const due = [...this.jobs.values()]
      .filter((j) => (j.status === "pending" || j.status === "retrying") && j.runAt <= now)
      .sort((a, b) => b.priority - a.priority || a.runAt - b.runAt || a.createdAt - b.createdAt)
      .slice(0, limit);
    for (const j of due) {
      j.status = "running";
      j.attempts += 1;
      j.leaseOwner = owner;
      j.leaseExpiresAt = now + leaseMs;
    }
    return due;
  }

  complete(id: string, owner: string): boolean {
    const j = this.jobs.get(id);
    if (!j || j.status !== "running" || j.leaseOwner !== owner) return false;
    j.status = "succeeded";
    j.completedAt = this.clock();
    j.leaseOwner = null;
    j.leaseExpiresAt = null;
    return true;
  }

  fail(id: string, owner: string, error: string, opts: { retryable: boolean; baseDelayMs?: number }): boolean {
    const j = this.jobs.get(id);
    if (!j || j.status !== "running" || j.leaseOwner !== owner) return false;
    j.errorSummary = error.slice(0, 500);
    j.leaseOwner = null;
    j.leaseExpiresAt = null;
    if (opts.retryable && j.attempts < j.maxAttempts) {
      j.status = "retrying";
      j.runAt = this.clock() + (opts.baseDelayMs ?? 30_000) * 2 ** (j.attempts - 1);
    } else {
      j.status = "failed";
      j.completedAt = this.clock();
    }
    return true;
  }

  cancel(id: string): void {
    const j = this.jobs.get(id);
    if (j && (j.status === "pending" || j.status === "retrying")) j.status = "cancelled";
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  all(): Job[] {
    return [...this.jobs.values()];
  }
}
