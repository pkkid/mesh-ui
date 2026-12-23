import { describe, expect, it } from "vitest";
import type * as M from "./model";
import { hourIn, percentile, speedStats } from "./speedStats";

const t = (at: string, down: number | null, up: number | null = 100, rating: M.SpeedTest["rating"] = null): M.SpeedTest => ({ at, downMbps: down, upMbps: up, rating });

describe("percentile", () => {
  it("interpolates and handles none and one", () => {
    expect(percentile([], 0.5)).toBeNull();
    expect(percentile([7], 0.1)).toBe(7);
    expect(percentile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(percentile([4, 1, 3, 2], 0)).toBe(1);
    expect(percentile([10, 20, 30, 40, 50, 60, 70, 80, 90, 100], 0.1)).toBeCloseTo(19);
  });
});

describe("hourIn", () => {
  it("reads the hour in the given zone", () => {
    expect(hourIn("2026-11-12T02:30:00Z", "America/Los_Angeles")).toBe(18);
    expect(hourIn("2026-11-12T02:30:00Z", null)).toBe(2);
    expect(hourIn("2026-11-12T00:30:00Z", "Not/AZone")).toBe(0);
  });
});

describe("speedStats", () => {
  it("is null with no download figures", () => {
    expect(speedStats([], "UTC")).toBeNull();
    expect(speedStats([t("2026-11-01T10:00:00Z", null)], "UTC")).toBeNull();
  });

  it("gives median, best, worst, and no slow tail under 10 tests", () => {
    const s = speedStats([t("2026-11-01T10:00:00Z", 900), t("2026-11-02T10:00:00Z", 100), t("2026-11-03T10:00:00Z", 500)], "UTC");
    expect(s).toMatchObject({ count: 3, down: { median: 500, best: 900, worst: 100, slowTail: null }, up: { median: 100 }, atPlanPct: null, slowestPart: null });
  });

  it("gives the slow tail from 10 tests and the share at plan from the ratings", () => {
    const tests = Array.from({ length: 10 }, (_, i) => t(`2026-11-${String(i + 1).padStart(2, "0")}T10:00:00Z`, (i + 1) * 100, 50, i < 7 ? "great" : "below_plan"));
    const s = speedStats(tests, "UTC");
    expect(s?.down.slowTail).toBeCloseTo(190);
    expect(s?.atPlanPct).toBe(70);
  });

  it("names the slowest part of the day only when two parts have 3 tests or more", () => {
    const evening = [1, 2, 3].map((d) => t(`2026-11-0${d}T20:00:00Z`, 300));
    const morning = [1, 2, 3].map((d) => t(`2026-11-0${d}T08:00:00Z`, 800));
    expect(speedStats([...evening, ...morning], "UTC")?.slowestPart).toEqual({ part: "evening", tests: 3, medianDownMbps: 300 });
    expect(speedStats(evening, "UTC")?.slowestPart).toBeNull();
    expect(speedStats([...evening, ...morning.slice(0, 2)], "UTC")?.slowestPart).toBeNull();
  });

  it("uses the network time zone for the part of the day", () => {
    // 04:00 UTC is 20:00 the evening before in Los Angeles.
    const night = [1, 2, 3].map((d) => t(`2026-11-0${d}T04:00:00Z`, 200));
    const day = [1, 2, 3].map((d) => t(`2026-11-0${d}T20:00:00Z`, 700));
    expect(speedStats([...night, ...day], "America/Los_Angeles")?.slowestPart?.part).toBe("evening");
    expect(speedStats([...night, ...day], "UTC")?.slowestPart?.part).toBe("overnight");
  });
});
