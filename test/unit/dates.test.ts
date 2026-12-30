import { describe, expect, it } from "vitest";
import { convertTime, weekStart } from "../../shared/dates";

describe("weekStart", () => {
  it("returns the Sunday on or before the date", () => {
    expect(weekStart("2026-09-20")).toBe("2026-09-20");
    expect(weekStart("2026-09-23")).toBe("2026-09-20");
    expect(weekStart("2026-09-26")).toBe("2026-09-20");
    expect(weekStart("2026-01-01")).toBe("2025-12-28");
  });
});

describe("convertTime", () => {
  const LA = "America/Los_Angeles";
  const NY = "America/New_York";

  it("reads one zone's clock on another's, crossing midnight either way", () => {
    expect(convertTime("2026-09-10", "15:00", NY, LA)).toEqual({ date: "2026-09-10", time: "12:00" });
    expect(convertTime("2026-09-10", "22:30", LA, NY)).toEqual({ date: "2026-09-11", time: "01:30" });
    expect(convertTime("2026-01-01", "09:00", "Asia/Tokyo", LA)).toEqual({ date: "2025-12-31", time: "16:00" });
    expect(convertTime("2026-09-10", "12:00", LA, "Asia/Kolkata")).toEqual({ date: "2026-09-11", time: "00:30" });
    expect(convertTime("2026-09-10", "15:00", LA, LA)).toEqual({ date: "2026-09-10", time: "15:00" });
  });

  it("uses the offsets of the day itself", () => {
    // London leaves summer time a week before New York does: four hours apart, then five again.
    expect(convertTime("2026-10-28", "12:00", NY, "Europe/London")).toEqual({ date: "2026-10-28", time: "16:00" });
    expect(convertTime("2026-11-04", "12:00", NY, "Europe/London")).toEqual({ date: "2026-11-04", time: "17:00" });
    // The hours around New York's change at 02:00 on Nov 1.
    expect(convertTime("2026-11-01", "00:30", NY, "UTC")).toEqual({ date: "2026-11-01", time: "04:30" });
    expect(convertTime("2026-11-01", "03:30", NY, "UTC")).toEqual({ date: "2026-11-01", time: "08:30" });
  });
});
