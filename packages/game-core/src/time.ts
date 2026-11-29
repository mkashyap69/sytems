/**
 * Calendar-day helpers. Time is always passed in as epoch milliseconds.
 * A timezone is either an IANA name ("Europe/Berlin") or a fixed UTC offset in minutes.
 */
export type TimeZoneSpec = string | number;

export const DAY_MS = 86_400_000;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Local calendar date "YYYY-MM-DD" of an instant in the given timezone. */
export function localDate(ms: number, tz: TimeZoneSpec): string {
  if (typeof tz === 'number') {
    return new Date(ms + tz * 60_000).toISOString().slice(0, 10);
  }
  const parts = formatterFor(tz).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function toUtcMs(date: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

/** Add whole calendar days to a "YYYY-MM-DD" date (pure calendar arithmetic, DST-free). */
export function addDays(date: string, n: number): string {
  return new Date(toUtcMs(date) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole calendar days from a to b (b - a). */
export function diffDays(a: string, b: string): number {
  return Math.round((toUtcMs(b) - toUtcMs(a)) / DAY_MS);
}

/** 0 = Sunday .. 6 = Saturday. */
export function dayOfWeek(date: string): number {
  return new Date(toUtcMs(date)).getUTCDay();
}

export function isWeekend(date: string): boolean {
  const d = dayOfWeek(date);
  return d === 0 || d === 6;
}
