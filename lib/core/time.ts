// The app's only notion of "today" (rule 6, §2): every calendar day is a day in Europe/Rome,
// never the day of the server (Vercel runs in UTC) or of the browser.
//
// Calendar days travel as "YYYY-MM-DD" strings: a plain value with no time zone attached, the
// same shape Postgres uses for `date` columns. Instants travel as Date objects (always UTC
// inside). This module is the only bridge between the two.
//
// Built on Intl.DateTimeFormat, which ships the IANA time-zone database (summer time rules
// included) with Node and every browser: no dependency for three functions. Temporal would be
// the cleaner API, but browser support is not uniform yet.
//
// With Cache Components (ADR-0008) a Server Component may not read the clock while it is
// prerendered: call today() inside <Suspense> after `await connection()`, or in a Client
// Component, never in the static shell.

export const APP_TIME_ZONE = "Europe/Rome";

// A calendar day in Rome, e.g. "2027-01-01".
export type RomeDate = string;

// Created once and reused: building a DateTimeFormat is the expensive part.
// formatToParts is used instead of format(): the parts are read by name, so the result does
// not depend on how a locale orders or separates them. hourCycle "h23" makes midnight "00"
// (with hour12: false some engines print it as "24").
const romeParts = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

type WallClock = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

// Date and time that a clock on a wall in Rome shows at `instant`.
function romeWallClock(instant: Date): WallClock {
  assertValidInstant(instant);
  const parts: Record<string, number> = {};
  for (const part of romeParts.formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

// Calendar day in Rome of an instant: 2026-12-31T23:30Z is already "2027-01-01" in Rome.
export function toRomeDate(instant: Date): RomeDate {
  const { year, month, day } = romeWallClock(instant);
  return formatRomeDate(year, month, day);
}

// Today in Rome. `now` is injectable so tests (and callers that already hold the request
// time) can pass the instant; by default it is the current one. The server's own time zone
// never matters: only the instant is read from the clock, the day comes from Europe/Rome.
export function today(now: Date = new Date()): RomeDate {
  return toRomeDate(now);
}

// The instant (UTC) at which `date` begins in Rome: "2026-01-15" → 2026-01-14T23:00Z in
// winter (UTC+1), "2026-07-15" → 2026-07-14T22:00Z in summer (UTC+2). The day lasts until
// startOfRomeDay of the next day: 23 hours on the last Sunday of March, 25 on the last Sunday
// of October. Throws a RangeError for anything that is not a real "YYYY-MM-DD" day.
export function startOfRomeDay(date: RomeDate): Date {
  const { year, month, day } = parseRomeDate(date);

  // Step 1: read the wall-clock midnight as if it were UTC. That is the right moment shifted
  // by Rome's offset (+1 h or +2 h).
  const midnightAsUtc = utcMillis(year, month, day, 0, 0, 0);

  // Step 2: subtract the offset Rome has around that moment. It is measured twice because the
  // offset at the first guess could differ from the one at the real midnight if a summer-time
  // switch fell between the two. In Rome switches happen at 01:00 UTC (02:00 or 03:00 local),
  // never near midnight, so the second pass changes nothing today; it keeps the function
  // correct if the rules ever move.
  const firstGuess = midnightAsUtc - romeOffsetMillis(midnightAsUtc);
  return new Date(midnightAsUtc - romeOffsetMillis(firstGuess));
}

// How far ahead of UTC the clock in Rome is at `millis` (3 600 000 in winter, 7 200 000 in
// summer): the wall clock read as UTC, minus the real instant. Seconds are enough: Rome's
// offset has been whole minutes since 1893, and Intl does not expose milliseconds here.
function romeOffsetMillis(millis: number): number {
  const instant = new Date(millis);
  const wall = romeWallClock(instant);
  const wallAsUtc = utcMillis(
    wall.year,
    wall.month,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second,
  );
  const wholeSeconds = Math.floor(millis / 1000) * 1000;
  return wallAsUtc - wholeSeconds;
}

// Date.UTC maps years 0-99 to 1900-1999: setUTCFullYear does not, so every year is literal.
function utcMillis(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): number {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, second, 0);
  return date.getTime();
}

const ROME_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

// Strict "YYYY-MM-DD" of a day that exists: "2026-02-30", "2026-13-01", "2026-1-5" and
// "2026-01-15T00:00" are refused, not silently moved to another day as Date would do.
function parseRomeDate(date: RomeDate): {
  year: number;
  month: number;
  day: number;
} {
  const match = ROME_DATE_PATTERN.exec(date);
  if (!match)
    throw new RangeError(`Invalid date (expected YYYY-MM-DD): ${date}`);
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Build the day in UTC and read it back: a day that does not exist (31 April, 29 February
  // of a common year) rolls over to the next month and fails the comparison.
  const probe = new Date(utcMillis(year, month, day, 0, 0, 0));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid date (no such day): ${date}`);
  }
  return { year, month, day };
}

function formatRomeDate(year: number, month: number, day: number): RomeDate {
  const pad = (value: number, length: number) =>
    String(value).padStart(length, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

// new Date("garbage") is a Date whose time is NaN: refuse it here with a clear message
// instead of letting Intl throw a generic "Invalid time value".
function assertValidInstant(instant: Date): void {
  if (!(instant instanceof Date) || Number.isNaN(instant.getTime())) {
    throw new RangeError("Invalid instant");
  }
}
