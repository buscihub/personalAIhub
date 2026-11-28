import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APP_TIME_ZONE,
  startOfRomeDay,
  toRomeDate,
  today,
} from "@/lib/core/time";

// Rule 6 (§2) and §4: "today" is the day in Europe/Rome, around midnight and across the
// summer-time switches. 2026: summer time starts on Sunday 29 March (02:00 → 03:00, a 23-hour
// day) and ends on Sunday 25 October (03:00 → 02:00, a 25-hour day).

const utc = (iso: string) => new Date(iso);
const HOUR = 60 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
});

describe("APP_TIME_ZONE", () => {
  it("is Europe/Rome", () => {
    expect(APP_TIME_ZONE).toBe("Europe/Rome");
  });
});

describe("toRomeDate", () => {
  it("23:30 UTC on 31 December is already 1 January in Rome", () => {
    expect(toRomeDate(utc("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });

  it("changes day exactly at Rome midnight, in winter (UTC+1)", () => {
    expect(toRomeDate(utc("2026-01-14T22:59:59.999Z"))).toBe("2026-01-14");
    expect(toRomeDate(utc("2026-01-14T23:00:00.000Z"))).toBe("2026-01-15");
  });

  it("changes day exactly at Rome midnight, in summer (UTC+2)", () => {
    expect(toRomeDate(utc("2026-07-14T21:59:59.999Z"))).toBe("2026-07-14");
    expect(toRomeDate(utc("2026-07-14T22:00:00.000Z"))).toBe("2026-07-15");
  });

  it("stays on the same day across the switch to summer time", () => {
    // 01:00 UTC is the jump 02:00 → 03:00 in Rome.
    expect(toRomeDate(utc("2026-03-29T00:59:59Z"))).toBe("2026-03-29");
    expect(toRomeDate(utc("2026-03-29T01:00:00Z"))).toBe("2026-03-29");
    // Last instant of the 23-hour day: 23:59:59 in Rome is 21:59:59 UTC.
    expect(toRomeDate(utc("2026-03-29T21:59:59Z"))).toBe("2026-03-29");
    expect(toRomeDate(utc("2026-03-29T22:00:00Z"))).toBe("2026-03-30");
  });

  it("stays on the same day across the switch back to standard time", () => {
    // 01:00 UTC is the step back 03:00 → 02:00 in Rome: 02:30 happens twice, same day.
    expect(toRomeDate(utc("2026-10-25T00:30:00Z"))).toBe("2026-10-25");
    expect(toRomeDate(utc("2026-10-25T01:30:00Z"))).toBe("2026-10-25");
    // Last instant of the 25-hour day: 23:59:59 in Rome is 22:59:59 UTC.
    expect(toRomeDate(utc("2026-10-25T22:59:59Z"))).toBe("2026-10-25");
    expect(toRomeDate(utc("2026-10-25T23:00:00Z"))).toBe("2026-10-26");
  });

  it("refuses an invalid Date", () => {
    expect(() => toRomeDate(new Date("not a date"))).toThrow(RangeError);
  });
});

describe("today", () => {
  it("uses the injected instant", () => {
    expect(today(utc("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
    expect(today(utc("2026-06-30T21:59:59Z"))).toBe("2026-06-30");
  });

  it("without arguments reads the current instant, not the server's day", () => {
    vi.useFakeTimers();
    // On a UTC server this is still 31 December; in Rome it is already New Year.
    vi.setSystemTime(utc("2026-12-31T23:30:00Z"));
    expect(today()).toBe("2027-01-01");
  });
});

describe("startOfRomeDay", () => {
  it("in winter, midnight in Rome is 23:00 UTC of the day before", () => {
    expect(startOfRomeDay("2026-01-15").toISOString()).toBe(
      "2026-01-14T23:00:00.000Z",
    );
  });

  it("in summer, midnight in Rome is 22:00 UTC of the day before", () => {
    expect(startOfRomeDay("2026-07-15").toISOString()).toBe(
      "2026-07-14T22:00:00.000Z",
    );
  });

  it("the day of the switch to summer time lasts 23 hours", () => {
    const start = startOfRomeDay("2026-03-29");
    const end = startOfRomeDay("2026-03-30");
    expect(start.toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect(end.getTime() - start.getTime()).toBe(23 * HOUR);
  });

  it("the day of the switch back to standard time lasts 25 hours", () => {
    const start = startOfRomeDay("2026-10-25");
    const end = startOfRomeDay("2026-10-26");
    expect(start.toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(end.toISOString()).toBe("2026-10-25T23:00:00.000Z");
    expect(end.getTime() - start.getTime()).toBe(25 * HOUR);
  });

  it("crosses the year boundary", () => {
    expect(startOfRomeDay("2027-01-01").toISOString()).toBe(
      "2026-12-31T23:00:00.000Z",
    );
  });

  it.each([
    "2026-01-15",
    "2026-03-29",
    "2026-03-30",
    "2026-10-25",
    "2026-10-26",
    "2024-02-29",
  ])("is the first instant of %s in Rome", (date) => {
    const start = startOfRomeDay(date);
    expect(toRomeDate(start)).toBe(date);
    expect(toRomeDate(new Date(start.getTime() - 1))).not.toBe(date);
  });

  it.each([
    "",
    "not a date",
    "2026-1-5",
    "26-01-15",
    "2026/01/15",
    "2026-01-15T00:00",
    " 2026-01-15",
    "2026-00-10",
    "2026-13-01",
    "2026-01-00",
    "2026-01-32",
    "2026-04-31",
    "2026-02-30",
    "2025-02-29",
  ])("refuses %j", (date) => {
    expect(() => startOfRomeDay(date)).toThrow(RangeError);
  });
});
