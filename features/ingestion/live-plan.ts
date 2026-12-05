/**
 * Pure planning rules for the live ingestion worker: which weeks a run
 * processes, which of them it may publish, and which sources are due.
 * No I/O — the worker supplies the database state.
 */
import { publicationTarget, weekContaining, type WeekWindow } from "@/features/discovery/week";

/** How many closed weeks a run will catch up on if earlier runs were missed. */
export const MAX_CATCH_UP_WEEKS = 4;
/**
 * Posts loaded for each run: wide enough that a release's first observation
 * (which fixes its deterministic id) stays in view for its whole eligibility
 * period. Must stay below the source-post retention period (180 days).
 */
export const POST_WINDOW_DAYS = 120;

export function previousWeek(w: WeekWindow): WeekWindow {
  return weekContaining(new Date(w.startUtc.getTime() - 1), w.timezone);
}

export interface WeekPlan {
  /** Weeks to run through the pipeline, oldest first (always ends with the open week). */
  weeks: WeekWindow[];
  /** Closed weeks whose Monday 09:00 publication time has passed and that are not yet published. */
  publish: WeekWindow[];
  /** The open week: scored for administrators, never published by this run. */
  current: WeekWindow;
}

/**
 * Closed weeks are processed from the first unpublished week after the most
 * recently published one (at most MAX_CATCH_UP_WEEKS back), so the pipeline's
 * "already published" set is exact for every week it publishes.
 *
 * `firstIngestionAt` is when live ingestion first ran: weeks that had already
 * ended by then are never published, so a fresh deployment does not publish
 * a run of empty historical crates.
 */
export function planWeeks(now: Date, publishedWeekIds: ReadonlySet<string>, firstIngestionAt: Date | null, tz = "Europe/London"): WeekPlan {
  const current = weekContaining(now, tz);
  const pending: WeekWindow[] = [];
  let w = previousWeek(current);
  const floor = firstIngestionAt?.getTime() ?? Number.POSITIVE_INFINITY;
  for (let i = 0; i < MAX_CATCH_UP_WEEKS && !publishedWeekIds.has(w.id) && w.endUtc.getTime() > floor; i++) {
    pending.unshift(w);
    w = previousWeek(w);
  }
  const publish = pending.filter((p) => now.getTime() >= publicationTarget(p).getTime());
  return { weeks: [...pending, current], publish, current };
}

export interface SourceSchedule {
  refreshIntervalMinutes: number;
  lastAttemptAt: string | null;
  retryAfter: string | null;
}

export function isSourceDue(s: SourceSchedule, now: Date, force = false): { due: boolean; reason: string } {
  if (s.retryAfter && now.getTime() < new Date(s.retryAfter).getTime()) return { due: false, reason: `Rate limited until ${s.retryAfter}` };
  if (force) return { due: true, reason: "Forced run" };
  if (!s.lastAttemptAt) return { due: true, reason: "Never retrieved" };
  const next = new Date(s.lastAttemptAt).getTime() + s.refreshIntervalMinutes * 60_000;
  return now.getTime() >= next ? { due: true, reason: "Refresh interval elapsed" } : { due: false, reason: `Next retrieval after ${new Date(next).toISOString()}` };
}

/** Same ordered list of (release, rank) ⇒ republishing would change nothing. */
export function sameCrate(a: Array<{ releaseKey: string; rank: number }>, b: Array<{ releaseKey: string; rank: number }>): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x.rank - y.rank);
  const sb = [...b].sort((x, y) => x.rank - y.rank);
  return sa.every((x, i) => x.releaseKey === sb[i]!.releaseKey && x.rank === sb[i]!.rank);
}
