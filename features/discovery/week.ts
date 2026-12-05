/**
 * Discovery-week boundaries.
 *
 * Weeks open Monday 00:00 and close the following Monday 00:00 (exclusive),
 * evaluated in the configured IANA timezone (default Europe/London), and are
 * stored as UTC instants. DST is handled by resolving local wall-clock times
 * through Intl rather than assuming a fixed offset — so a week spanning the
 * last Sunday of October is 169 hours long and one spanning the last Sunday
 * of March is 167 hours long.
 */
export const DEFAULT_TIMEZONE = "Europe/London";

interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 1 = Monday … 7 = Sunday
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const fmtCache = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    fmtCache.set(tz, f);
  }
  return f;
}

export function localParts(instant: Date, tz: string = DEFAULT_TIMEZONE): LocalParts {
  const parts = Object.fromEntries(formatter(tz).formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS[parts.weekday as string] ?? 1,
  };
}

/** Offset (ms) of `tz` relative to UTC at `instant`. */
function offsetAt(instant: Date, tz: string): number {
  const p = localParts(instant, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * Convert a local wall-clock time in `tz` to a UTC instant. For times that do
 * not exist (spring-forward gap) the later valid instant is returned; for
 * ambiguous times (fall-back) the earlier instant is returned. Week boundaries
 * at 00:00 are never ambiguous in Europe/London, but the function is general.
 */
export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  tz: string = DEFAULT_TIMEZONE,
): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const o1 = offsetAt(new Date(guess), tz);
  let candidate = guess - o1;
  const o2 = offsetAt(new Date(candidate), tz);
  if (o2 !== o1) candidate = guess - o2;
  return new Date(candidate);
}

export interface WeekWindow {
  id: string; // e.g. "2026-W49"
  startUtc: Date;
  endUtc: Date; // exclusive
  timezone: string;
  localStartDate: string; // YYYY-MM-DD (Monday)
  localEndDate: string; // YYYY-MM-DD (Sunday, inclusive display)
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** ISO-8601 week id for a calendar date (Monday-based). */
export function isoWeekId(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${pad(week)}`;
}

function addCalendarDays(year: number, month: number, day: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

/** The discovery week containing `instant`. */
export function weekContaining(instant: Date, tz: string = DEFAULT_TIMEZONE): WeekWindow {
  const p = localParts(instant, tz);
  const monday = addCalendarDays(p.year, p.month, p.day, -(p.weekday - 1));
  return weekStartingOn(monday.year, monday.month, monday.day, tz);
}

export function weekStartingOn(year: number, month: number, day: number, tz: string = DEFAULT_TIMEZONE): WeekWindow {
  const next = addCalendarDays(year, month, day, 7);
  const sunday = addCalendarDays(year, month, day, 6);
  return {
    id: isoWeekId(year, month, day),
    startUtc: zonedTimeToUtc(year, month, day, 0, 0, tz),
    endUtc: zonedTimeToUtc(next.year, next.month, next.day, 0, 0, tz),
    timezone: tz,
    localStartDate: `${year}-${pad(month)}-${pad(day)}`,
    localEndDate: `${sunday.year}-${pad(sunday.month)}-${pad(sunday.day)}`,
  };
}

export function weekFromId(id: string, tz: string = DEFAULT_TIMEZONE): WeekWindow {
  const m = /^(\d{4})-W(\d{2})$/.exec(id);
  if (!m) throw new Error(`Invalid week id: ${id}`);
  const year = Number(m[1]);
  const week = Number(m[2]);
  // ISO week 1 contains Jan 4th.
  const jan4 = new Date(Date.UTC(year, 0, 4));
  const jan4Day = jan4.getUTCDay() || 7;
  const monday = new Date(Date.UTC(year, 0, 4 - (jan4Day - 1) + (week - 1) * 7));
  return weekStartingOn(monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate(), tz);
}

export function isWithinWeek(instant: Date, w: WeekWindow): boolean {
  const t = instant.getTime();
  return t >= w.startUtc.getTime() && t < w.endUtc.getTime();
}

/** Local calendar date (YYYY-MM-DD) of an instant in tz. */
export function localDate(instant: Date, tz: string = DEFAULT_TIMEZONE): string {
  const p = localParts(instant, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Whole days between two YYYY-MM-DD calendar dates (b − a). */
export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.split("-").map(Number) as [number, number, number];
  const [by, bm, bd] = b.split("-").map(Number) as [number, number, number];
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "30 Nov – 6 Dec 2026" */
export function formatWeekRange(w: Pick<WeekWindow, "localStartDate" | "localEndDate">): string {
  const [sy, sm, sd] = w.localStartDate.split("-").map(Number) as [number, number, number];
  const [ey, em, ed] = w.localEndDate.split("-").map(Number) as [number, number, number];
  const left = sy === ey ? `${sd} ${MONTHS[sm - 1]}` : `${sd} ${MONTHS[sm - 1]} ${sy}`;
  return `${left} – ${ed} ${MONTHS[em - 1]} ${ey}`;
}

/** Monday 09:00 local publication target for a week (the Monday after it closes). */
export function publicationTarget(w: WeekWindow): Date {
  const [y, m, d] = w.localStartDate.split("-").map(Number) as [number, number, number];
  const next = addCalendarDays(y, m, d, 7);
  return zonedTimeToUtc(next.year, next.month, next.day, 9, 0, w.timezone);
}
