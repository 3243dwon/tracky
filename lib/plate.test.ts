import { describe, expect, it } from "vitest";
import { computeMetrics, squared } from "./analysis";
import { demoAnalyses, demoBody } from "./demo";
import { handPace, makePlate, trace } from "./plate";

const a = demoAnalyses()[0];
const b = demoBody(0, 60);
const track = { ...b, times: b.frames.map((_, i) => i / 60) };

describe("makePlate", () => {
  const plate = makePlate(a, track, b.club.path)!;

  it("leaves one line a flash, evenly spaced in time, from address to finish", () => {
    expect(plate.of).toBe("club");
    expect(plate.step).toBeCloseTo(1 / 60, 5);
    expect(plate.flashes.length).toBeGreaterThan(100);
    expect(plate.flashes[0].t).toBeGreaterThanOrEqual(a.times.address);
    expect(plate.flashes.at(-1)!.t).toBeLessThanOrEqual(a.times.finish);
  });

  it("spreads the lines where the club is fast", () => {
    const gap = (part: string) => {
      const l = plate.flashes.filter((f) => f.part === part).map((f) => f.line[1]);
      return l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0) / (l.length - 1);
    };
    expect(gap("down")).toBeGreaterThan(2 * gap("back"));
  });

  it("draws the head's travel from the two frames it was measured between, club or no club", () => {
    for (const fps of [30, 60]) {
      const b = demoBody(0, fps);
      const at = demoAnalyses(fps)[0];
      const src = { ...b, times: b.frames.map((_, i) => i / fps) };
      const m = computeMetrics(squared(b.frames, b.width / b.height), at.phases, fps);
      const path = b.club.path.map((p, i) => (Math.abs(i / fps - at.times.top) < 0.12 ? null : p));
      const [f, g] = makePlate(at, src, path)!.ends!.sway!;
      // The picture's unit is the height to the crown, the measurement's is to the nose.
      expect(Math.abs(f.head[0] - g.head[0]) * 108).toBeCloseTo(m.headSwayPct, 0);
      expect(m.headSwayPct).toBeCloseTo(at.metrics.headSwayPct, 0);
      expect(m.headVertPct.toFixed(0)).toBe(at.metrics.headVertPct.toFixed(0));
    }
  });

  it("marks the shaft on the way down only, shrinking to nothing at the ball", () => {
    const long = trace(plate).map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]));
    expect(long.length).toBeGreaterThan(8);
    expect(long.length).toBeLessThanOrEqual(plate.flashes.filter((f) => f.part === "down").length);
    expect(long[0]).toBeGreaterThan(0.08);
    expect(long.at(-1)!).toBeLessThan(0.03);
    expect(trace(makePlate(a, track, null)!)).toEqual([]);
  });

  it("keeps the sample's toes on the ground as the back heel rises", () => {
    const feet = (t: number) => plate.at(t)!.body.feet!;
    for (const { t } of plate.flashes) feet(t).forEach(([, toe], i) => expect(toe[1]).toBeCloseTo(feet(a.times.address)[i][1][1], 2));
    expect(feet(a.times.finish)[1][0][1]).toBeLessThan(feet(a.times.address)[1][0][1] - 0.04);
  });

  it("draws the arms when the club could not be traced", () => {
    expect(makePlate(a, track, null)!.of).toBe("arms");
  });

  it("draws no body across a hole in the track, and nothing when nobody was tracked", () => {
    const holes = { ...track, frames: track.frames.map((f, i) => (i > 40 && i < 70 ? null : f)) };
    expect(makePlate(a, holes, null)!.at(0.92)).toBeNull();
    expect(makePlate(a, { ...track, frames: track.frames.map(() => null) }, null)).toBeNull();
  });

  it("puts the hands at their fastest on the way down, and nearly still at the top", () => {
    const pace = handPace(plate);
    const fastest = plate.flashes.reduce((m, f) => (pace(f.t) > pace(m.t) ? f : m));
    expect(fastest.part).toBe("down");
    expect(pace(fastest.t)).toBe(1);
    expect(pace(a.times.top)).toBeLessThan(0.2);
  });
});
