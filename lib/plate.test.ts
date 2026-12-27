import { describe, expect, it } from "vitest";
import { demoAnalyses, demoBody } from "./demo";
import { handPace, makePlate, nearest } from "./plate";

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

  it("draws the arms when the club could not be traced", () => {
    expect(makePlate(a, track, null)!.of).toBe("arms");
  });

  it("draws no body across a hole in the track, and nothing when nobody was tracked", () => {
    const holes = { ...track, frames: track.frames.map((f, i) => (i > 40 && i < 70 ? null : f)) };
    expect(makePlate(a, holes, null)!.at(0.92)).toBeNull();
    expect(makePlate(a, { ...track, frames: track.frames.map(() => null) }, null)).toBeNull();
  });

  it("finds the moment under a pointer, and stays on the way down when a line from the way back is as near", () => {
    for (const f of plate.flashes.filter((_, i) => i % 7 === 0)) {
      const [a, b] = f.line;
      const p: [number, number] = [(a[0] + 3 * b[0]) / 4, (a[1] + 3 * b[1]) / 4];
      expect(Math.abs(nearest(plate, p, f.t) - f.t)).toBeLessThan(0.02);
    }
  });

  it("takes the line under the pointer, however far off in time it is", () => {
    for (const f of plate.flashes.filter((_, i) => i % 7 === 0)) {
      const tip = f.line[1];
      const t = nearest(plate, tip, f.t > 1.1 ? plate.start : plate.end);
      const got = plate.flashes.find((g) => g.t === t)!.line;
      const [dx, dy] = [got[1][0] - got[0][0], got[1][1] - got[0][1]];
      expect(Math.abs((tip[0] - got[0][0]) * dy - (tip[1] - got[0][1]) * dx) / Math.hypot(dx, dy)).toBeLessThan(0.031);
    }
  });

  it("puts the hands at their fastest on the way down, and nearly still at the top", () => {
    const pace = handPace(plate);
    const fastest = plate.flashes.reduce((m, f) => (pace(f.t) > pace(m.t) ? f : m));
    expect(fastest.part).toBe("down");
    expect(pace(fastest.t)).toBe(1);
    expect(pace(a.times.top)).toBeLessThan(0.2);
  });
});
