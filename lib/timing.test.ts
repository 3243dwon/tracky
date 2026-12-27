import { describe, expect, it } from "vitest";
import { analyzeSwing, type Frame } from "./analysis";
import { demoAnalyses, demoBody } from "./demo";
import { Catcher } from "./live";

// The three sample swings have known timings. Film them the ways people do: slow cameras and
// fast ones, standing still first, and a tracker that shakes.
const TRUTH = demoAnalyses().map((a) => a.metrics);
const FINE = 240;

function film(i: number, fps: number, wait: number, shake: number, seed: number) {
  const b = demoBody(i, FINE);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * shake;
  const frames: Frame[] = [];
  const times: number[] = [];
  const late = ((seed % 7) / 7) / fps; // the shutter never lines up with the swing
  for (let t = late; t < b.frames.length / FINE + 2 * wait; t += 1 / fps) {
    const f = b.frames[Math.max(0, Math.min(b.frames.length - 1, Math.round((t - wait) * FINE)))]!;
    frames.push(f.map((p) => ({ ...p, x: p.x + rnd(), y: p.y + rnd() })));
    times.push(t);
  }
  return { frames, times, width: b.width, height: b.height };
}

const cases = [0, 1, 2].flatMap((i) => [0.5, 2].flatMap((wait) => [0, 0.003].flatMap((shake) => [11, 23, 37, 59].map((seed) => ({ i, wait, shake, seed })))));

/** Average and worst distance from the true tempo. */
function error(read: (c: (typeof cases)[number]) => number) {
  const off = cases.map((c) => Math.abs(read(c) - TRUTH[c.i].tempoRatio));
  return { mean: off.reduce((a, b) => a + b) / off.length, worst: Math.max(...off) };
}

describe("tempo against swings of known timing", () => {
  it.each([
    [24, 0.1, 0.25],
    [30, 0.1, 0.25],
    [60, 0.1, 0.25],
  ])("a video at %i frames a second", (fps, mean, worst) => {
    const e = error((c) => {
      const v = film(c.i, fps, c.wait, c.shake, c.seed);
      return analyzeSwing(v.frames, fps, v.times, v.width / v.height).metrics.tempoRatio;
    });
    expect(e.mean).toBeLessThan(mean);
    expect(e.worst).toBeLessThan(worst);
  });

  it.each([
    [15, 0.15, 0.3],
    [30, 0.1, 0.25],
  ])("a live camera at %i frames a second", (fps, mean, worst) => {
    const e = error((c) => {
      const v = film(c.i, fps, Math.max(1, c.wait), c.shake, c.seed);
      const catcher = new Catcher(v);
      return v.frames.map((f, k) => catcher.push(f, v.times[k])).find((r) => r.caught)?.caught?.analysis.metrics.tempoRatio ?? NaN;
    });
    expect(e.mean).toBeLessThan(mean);
    expect(e.worst).toBeLessThan(worst);
  });
});

describe("what is not a swing", () => {
  const b = demoBody(0, 60);
  const still = b.frames[0]!;
  const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : (1 - Math.cos(Math.PI * u)) / 2);
  /** Both hands, or one, straight up and back down. */
  const lift = (height: number, one: boolean) => {
    const c = new Catcher(b);
    let caught = 0;
    for (let t = 0; t < 5; t += 1 / 30) {
      const up = height * (t < 2 ? ease((t - 1) / 0.6) : 1 - ease((t - 2) / 0.5));
      const f = still.map((p, n) => (n === 15 || (n === 16 && !one) ? { ...p, y: p.y - up } : p));
      if (c.push(f, t).caught) caught++;
    }
    return caught;
  };
  it.each([[0.17, false], [0.33, false], [0.33, true]])("hands up by %f and down again, one hand: %s", (h, one) => {
    expect(lift(h, one)).toBe(0);
  });
});
