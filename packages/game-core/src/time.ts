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

const partFormatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = partFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partFormatters.set(tz, f);
  }
  return f;
}

/** Offset of the timezone from UTC in minutes at an instant (east is positive). */
export function tzOffsetMinutes(ms: number, tz: TimeZoneSpec): number {
  if (typeof tz === 'number') return tz;
  const parts = partsFormatter(tz).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60_000);
}

/** Minutes since local midnight (0..1439) of an instant. */
export function localMinuteOfDay(ms: number, tz: TimeZoneSpec): number {
  const local = ms + tzOffsetMinutes(ms, tz) * 60_000;
  return Math.floor((((local % DAY_MS) + DAY_MS) % DAY_MS) / 60_000);
}

/** Epoch ms of a local wall-clock time ("YYYY-MM-DD" plus minutes since midnight) in the timezone. */
export function localTimeToMs(date: string, minuteOfDay: number, tz: TimeZoneSpec): number {
  const wall = toUtcMs(date) + minuteOfDay * 60_000;
  let guess = wall - tzOffsetMinutes(wall, tz) * 60_000;
  guess = wall - tzOffsetMinutes(guess, tz) * 60_000;
  return guess;
}

/** "HH:MM" to minutes since midnight, or null when malformed. */
export function parseClock(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** The Monday on or before a calendar date. */
export function weekStartOf(date: string): string {
  return addDays(date, -((dayOfWeek(date) + 6) % 7));
}
