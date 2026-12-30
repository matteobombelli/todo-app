// Floating calendar dates ('YYYY-MM-DD') and times ('HH:MM'): no timezone, compared as strings.
// Arithmetic goes through day numbers (days since 1970-01-01), computed in UTC so DST never shifts them.

const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

// Years outside this range are typos, not plans: Date.UTC reads years 0–99 as 1900s, and a series
// starting centuries away costs every expansion a walk across them.
const MIN_YEAR = 1900;
const MAX_YEAR = 2199;

export function isDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const year = Number(m[1]);
  if (year < MIN_YEAR || year > MAX_YEAR) return false;
  const month = Number(m[2]);
  return month >= 1 && month <= 12 && Number(m[3]) >= 1 && Number(m[3]) <= daysInMonth(Number(m[1]), month);
}

export function isTime(s: string): boolean {
  return TIME_RE.test(s);
}

export function toDayNumber(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

export function fromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  return fromDayNumber(toDayNumber(date) + days);
}

export function daysBetween(from: string, to: string): number {
  return toDayNumber(to) - toDayNumber(from);
}

/** 0 = Monday … 6 = Sunday. */
export function weekday(date: string): number {
  return (((toDayNumber(date) + 3) % 7) + 7) % 7;
}

/** The Sunday on or before `date`: the calendar's weeks run Sunday to Saturday. */
export function weekStart(date: string): string {
  return addDays(date, -((((toDayNumber(date) + 4) % 7) + 7) % 7));
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function makeDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** The same day `n` months on, or the month's last day when it's shorter. */
export function addMonths(date: string, n: number): string {
  const total = Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 + n;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return makeDate(year, month, Math.min(Number(date.slice(8)), daysInMonth(year, month)));
}

/** Minutes since midnight. */
export function toMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

/** 'HH:MM' for minutes since midnight. */
export function fromMinutes(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** The date and time `minutes` after `date` at `time`. */
export function addMinutes(date: string, time: string, minutes: number): { date: string; time: string } {
  const total = toMinutes(time) + minutes;
  const days = Math.floor(total / 1440);
  return { date: addDays(date, days), time: fromMinutes(total - days * 1440) };
}

/** An hour after `time`, stopping at the end of the day. */
export function hourLater(time: string): string {
  return fromMinutes(Math.min(toMinutes(time) + 60, 1439));
}

// Building a formatter is the slow part, and converting a calendar's worth of events uses the same few.
const clocks = new Map<string, Intl.DateTimeFormat>();

function clockIn(timeZone: string): Intl.DateTimeFormat {
  let clock = clocks.get(timeZone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clocks.set(timeZone, clock);
  }
  return clock;
}

/** Today's date and the current time on the wall clock of an IANA timezone. */
export function nowIn(timeZone: string, at = new Date()): { date: string; time: string } {
  const parts = Object.fromEntries(clockIn(timeZone).formatToParts(at).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

/** What a clock in timezone `to` shows when one in `from` shows `time` on `date`. */
export function convertTime(date: string, time: string, from: string, to: string): { date: string; time: string } {
  if (from === to) return { date, time };
  const instant = (d: string, t: string) => toDayNumber(d) * DAY_MS + toMinutes(t) * 60_000;
  const wall = instant(date, time);
  let at = wall;
  // The second pass reads the offset again at the corrected instant, which may be across a DST change.
  for (let i = 0; i < 2; i++) {
    const shown = nowIn(from, new Date(at));
    at += wall - instant(shown.date, shown.time);
  }
  return nowIn(to, new Date(at));
}

export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
