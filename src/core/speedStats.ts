/**
 * How steady the connection has been, from a window of speed tests: the
 * typical result, the slow tail, how often tests reached the plan and which
 * part of the day is slowest. Pure functions with no Node or DOM imports;
 * `speedtest.history` (commands/internet.ts) calls `speedStats` so every
 * surface shows the same figures.
 */
import type * as M from "./model";

/** A part of the day needs this many tests, and two parts must qualify, before one is called slowest. */
const MIN_PART_TESTS = 3;
/** Fewer tests than this and the slow tail (10th percentile) is just the slowest test, so it is left out. */
const MIN_TAIL_TESTS = 10;

const PARTS: { id: M.DayPart; from: number }[] = [
  { id: "overnight", from: 0 },
  { id: "morning", from: 6 },
  { id: "afternoon", from: 12 },
  { id: "evening", from: 18 },
];

/** The q-th percentile (0 to 1) of the values by linear interpolation, null for none. */
export function percentile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return (s[lo] as number) + ((s[hi] as number) - (s[lo] as number)) * (pos - lo);
}

function spread(values: number[]): M.SpeedSpread {
  return {
    median: percentile(values, 0.5),
    slowTail: values.length >= MIN_TAIL_TESTS ? percentile(values, 0.1) : null,
    best: values.length ? Math.max(...values) : null,
    worst: values.length ? Math.min(...values) : null,
  };
}

/** The hour of day (0 to 23) of an instant in a time zone. An unknown zone reads as UTC. */
export function hourIn(iso: string, timeZone: string | null): number {
  const at = new Date(iso);
  try {
    const h = new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone: timeZone ?? "UTC" }).formatToParts(at).find((p) => p.type === "hour");
    return Number(h?.value ?? at.getUTCHours()) % 24;
  } catch {
    return at.getUTCHours();
  }
}

const partOf = (hour: number): M.DayPart => [...PARTS].reverse().find((p) => hour >= p.from)?.id ?? "overnight";

/** Stats over tests that already carry their rating. Null when there are no tests with a download figure. */
export function speedStats(tests: readonly M.SpeedTest[], timeZone: string | null): M.SpeedStats | null {
  const withDown = tests.filter((t) => t.downMbps !== null);
  if (withDown.length === 0) return null;
  const rated = tests.filter((t) => t.rating !== null);

  const byPart = new Map<M.DayPart, number[]>();
  for (const t of withDown) {
    const part = partOf(hourIn(t.at, timeZone));
    byPart.set(part, [...(byPart.get(part) ?? []), t.downMbps as number]);
  }
  const parts = PARTS.map((p) => ({ part: p.id, tests: byPart.get(p.id)?.length ?? 0, medianDownMbps: percentile(byPart.get(p.id) ?? [], 0.5) })).filter((p) => p.tests >= MIN_PART_TESTS);
  const sorted = [...parts].sort((a, b) => (a.medianDownMbps as number) - (b.medianDownMbps as number));
  // One part alone says nothing about a pattern.
  const slowest = sorted.length >= 2 ? (sorted[0] ?? null) : null;

  return {
    count: tests.length,
    down: spread(withDown.map((t) => t.downMbps as number)),
    up: spread(tests.flatMap((t) => (t.upMbps === null ? [] : [t.upMbps]))),
    atPlanPct: rated.length ? (rated.filter((t) => t.rating === "great").length / rated.length) * 100 : null,
    slowestPart: slowest,
  };
}
