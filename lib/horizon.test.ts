import { describe, expect, it } from "vitest";
import { demoAnalyses } from "./demo";
import { horizonBars } from "./horizon";

describe("horizonBars", () => {
  const a = demoAnalyses()[0];

  it("reads its heights off the hand-speed trace, fastest where the hands were fastest", () => {
    const h = horizonBars(a, 100)!;
    expect(h.bars).toHaveLength(100);
    expect(Math.max(...h.bars.map((b) => b.h))).toBe(1);
    const peakAt = (h.bars.findIndex((b) => b.h === 1) + 0.5) / 100;
    const t = a.times.address + peakAt * (a.times.finish - a.times.address);
    expect(Math.abs(t - a.speed!.t[a.speed!.v.indexOf(Math.max(...a.speed!.v))])).toBeLessThan(0.05);
  });

  it("puts impact where impact was, and splits the swing there", () => {
    const h = horizonBars(a, 100)!;
    expect(h.at.address).toBe(0);
    expect(h.at.finish).toBe(100);
    expect(h.at.impact).toBeCloseTo(((1.63 - 0.47) / (2.2 - 0.47)) * 100, 5);
    expect(h.bars[Math.floor(h.at.impact) - 1].part).toBe("down");
    expect(h.bars[Math.ceil(h.at.impact) + 1].part).toBe("through");
  });

  it("draws nothing when there is no trace to draw", () => {
    expect(horizonBars({ ...a, speed: null })).toBeNull();
    expect(horizonBars({ ...a, speed: { ...a.speed!, v: a.speed!.v.map(() => 0) } })).toBeNull();
  });
});
