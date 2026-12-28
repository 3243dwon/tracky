import { describe, expect, it } from "vitest";
import { POSE, pose } from "./demo";
import { BALL, BEATS, PARTS, ballSolid, bodySolid, bones, camera, clubSolid, floodAt, ghostAt, momentAt, pitchAt, project, sheet, yawAt } from "./stage";

const steps = Array.from({ length: 501 }, (_, i) => i / 500);
const far = (a: number[], b: number[]) => Math.hypot(...a.map((x, i) => x - b[i]));

describe("the front page's swing", () => {
  it("moves without a jump however slowly you scroll", () => {
    for (const map of [momentAt, yawAt, pitchAt, ghostAt, (p: number) => floodAt(p).on, (p: number) => floodAt(p).off])
      for (let i = 1; i < steps.length; i++) expect(Math.abs(map(steps[i]) - map(steps[i - 1]))).toBeLessThan(0.12);
  });

  it("reaches the ball as the page turns orange, and the top again for the finding", () => {
    expect(momentAt(BEATS.strike)).toBeCloseTo(POSE.impact, 1);
    expect(floodAt(BEATS.strike).on).toBe(0);
    expect(floodAt(0.7)).toEqual({ on: 1, off: 0 });
    expect(floodAt(BEATS.finding).off).toBe(1);
    expect(momentAt(1)).toBeCloseTo(POSE.top, 2);
    expect(ghostAt(1)).toBe(1);
  });

  it("brings the clubhead to the ball at impact", () => {
    expect(far(pose(POSE.impact).tip, BALL)).toBeLessThan(12);
    expect(far(pose(POSE.top).tip, BALL)).toBeGreaterThan(100);
  });

  it("gives every part of the body a shape, at every moment", () => {
    const count = Object.values(PARTS).reduce((a, b) => a + b);
    for (let t = 0; t <= POSE.finish; t += 0.05) {
      const { shapes } = bones(t);
      expect(shapes).toHaveLength(count);
      for (const s of shapes) expect([...s.a, ...s.b, s.ra, s.rb].every(Number.isFinite)).toBe(true);
    }
  });

  it("builds solids whose triangles all exist", () => {
    for (const solid of [bodySolid(0.4, 4), clubSolid(0.4), ballSolid(-1)]) {
      const points = solid.at.length / 6;
      expect(Number.isInteger(points)).toBe(true);
      expect(Math.max(...solid.index)).toBeLessThan(points);
    }
    const s = sheet(60);
    expect(s.at.every(Number.isFinite)).toBe(true);
  });

  it("puts the middle of the look in the middle of the picture", () => {
    const m = camera({ yaw: 0.4, pitch: 0.1, far: 700, look: [0, 100, 0], shiftX: 0, shiftY: 0 }, 1.6);
    const [x, y] = project(m, [0, 100, 0]);
    expect(x).toBeCloseTo(0.5, 3);
    expect(y).toBeCloseTo(0.5, 3);
    expect(project(m, [0, 180, 0])[1]).toBeLessThan(y);
  });
});
