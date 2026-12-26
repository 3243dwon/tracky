import { describe, expect, it } from "vitest";
import { demoAnalyses, demoBody } from "./demo";
import { swingStrip } from "./strip";

const a = demoAnalyses()[0];
const body = { ...demoBody(0), times: a.speed!.t };

describe("swingStrip", () => {
  it("places each body at the moment it happened", () => {
    const figs = swingStrip(a, body, body.club.path, 14);
    const at = Object.fromEntries(figs.filter((f) => f.phase).map((f) => [f.phase, f.x]));
    expect(at.address).toBe(0);
    expect(at.finish).toBe(1);
    // The backswing takes longer than the downswing, so it takes more of the row.
    expect(at.top).toBeGreaterThan(at.impact - at.top);
    expect(figs.length).toBeGreaterThan(8);
  });

  it("falls back to the four positions, evenly spaced, when there is no room", () => {
    const figs = swingStrip(a, body, null, 0);
    expect(figs.map((f) => f.phase)).toEqual(["address", "top", "impact", "finish"]);
    expect(figs.map((f) => f.x)).toEqual([0, 1 / 3, 2 / 3, 1]);
    expect(figs.every((f) => f.club === null)).toBe(true);
  });

  it("leaves a gap where the body was not tracked, and draws nothing with no body at all", () => {
    const holes = { ...body, frames: body.frames.map((f, i) => (i > 16 && i < 36 ? null : f)) };
    expect(swingStrip(a, holes, null, 14).length).toBeLessThan(swingStrip(a, body, null, 14).length);
    expect(swingStrip(a, { ...body, frames: body.frames.map(() => null) }, null, 14)).toEqual([]);
  });
});
