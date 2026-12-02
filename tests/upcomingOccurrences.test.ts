import { describe, expect, it } from "vitest";
import { upcomingOccurrences } from "../src/domain/calendar";
import type { CalendarEventRecord } from "../src/domain/types";

function ev(
  path: string,
  date: string,
  extra: Partial<CalendarEventRecord> = {},
): CalendarEventRecord {
  return {
    path,
    title: path,
    kind: "evento",
    date,
    allDay: true,
    recurrence: "none",
    status: "open",
    properties: {},
    ...extra,
  } as CalendarEventRecord;
}

const today = new Date(2026, 11, 30); // 30 dic 2026

describe("upcomingOccurrences", () => {
  it("lista desde hoy en orden y cruza de mes/año", () => {
    const events = [
      ev("b", "2027-01-02"),
      ev("a", "2026-12-30", { allDay: false, time: "10:00" }),
      ev("old", "2026-12-29"),
      ev("lejos", "2027-01-20"),
    ];
    const out = upcomingOccurrences(events, today, 7, 10);
    expect(out.map((o) => [o.event.path, o.occurrenceDate])).toEqual([
      ["a", "2026-12-30"],
      ["b", "2027-01-02"],
    ]);
  });

  it("omite los cerrados y respeta el límite", () => {
    const events = [
      ev("hecho", "2026-12-30", { status: "done" }),
      ev("x", "2026-12-31"),
      ev("y", "2026-12-31"),
      ev("z", "2027-01-01"),
    ];
    const out = upcomingOccurrences(events, today, 7, 2);
    expect(out.map((o) => o.event.path)).toEqual(["x", "y"]);
  });

  it("expande recurrencias", () => {
    const events = [ev("diario", "2026-12-01", { recurrence: "daily" })];
    expect(upcomingOccurrences(events, today, 3, 10)).toHaveLength(3);
  });
});
