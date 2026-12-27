import { describe, expect, it } from "vitest";
import { analyzeSwing, type Frame } from "./analysis";
import { demoBody } from "./demo";
import { Catcher } from "./live";

// The sample golfer, slowed and hurried to swings of known timing, and filmed the ways people do:
// slow cameras and fast ones, standing still first, and a tracker that shakes.
const FINE = 240;
const BODY = demoBody(0, FINE);
const [START, BACK, DOWN] = [0.47, 0.83, 0.33]; // of the sample itself, in seconds

type Swing = { back: number; wait: number; down: number };
const KINDS: Record<string, Swing[]> = {
  "Usual, 2.4 to 3.1": [{ back: 0.83, wait: 0, down: 0.33 }, { back: 0.9, wait: 0, down: 0.29 }, { back: 0.78, wait: 0, down: 0.33 }],
  "Quick, 1.5": [{ back: 0.6, wait: 0, down: 0.4 }, { back: 0.5, wait: 0, down: 0.33 }],
  "Slow, 3.7": [{ back: 1.1, wait: 0, down: 0.3 }],
  "Pause at the top": [{ back: 0.83, wait: 0.15, down: 0.33 }, { back: 0.83, wait: 0.3, down: 0.33 }],
};
const truth = (s: Swing) => (s.back + s.wait) / s.down;

function film(s: Swing, fps: number, still: number, shake: number, seed: number) {
  let n = seed;
  const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * shake;
  const sample = (t: number) => {
    if (t < 0) return 0;
    if (t < s.back) return START + (BACK * t) / s.back;
    if (t < s.back + s.wait) return START + BACK;
    const d = t - s.back - s.wait;
    return START + BACK + (d < s.down ? (DOWN * d) / s.down : DOWN + d - s.down);
  };
  const frames: Frame[] = [];
  const times: number[] = [];
  // The shutter never lines up with the swing.
  for (let t = (seed % 7) / 7 / fps; t < still + truth(s) * s.down + s.down + 2; t += 1 / fps) {
    const f = BODY.frames[Math.min(BODY.frames.length - 1, Math.round(sample(t - still) * FINE))]!;
    frames.push(f.map((p) => ({ ...p, x: p.x + rnd(), y: p.y + rnd() })));
    times.push(t);
  }
  return { frames, times, width: BODY.width, height: BODY.height };
}

const video = (v: ReturnType<typeof film>, fps: number) => analyzeSwing(v.frames, fps, v.times, v.width / v.height).metrics.tempoRatio;
const live = (v: ReturnType<typeof film>) => {
  const c = new Catcher(v);
  return v.frames.map((f, k) => c.push(f, v.times[k])).find((r) => r.caught)?.caught?.analysis.metrics.tempoRatio ?? NaN;
};

/** Average and worst distance from the true tempo, over waits, shakes and shutters. */
function error(swings: Swing[], read: (v: ReturnType<typeof film>) => number, fps: number) {
  const off = swings.flatMap((s) =>
    [1, 2].flatMap((still) => [0, 0.003].flatMap((shake) => [11, 23, 37, 59].map((seed) => Math.abs(read(film(s, fps, still, shake, seed)) - truth(s)))))
  );
  return { mean: off.reduce((a, b) => a + b) / off.length, worst: Math.max(...off) };
}

// The README prints these numbers. Set PRINT=1 to see them.
describe("tempo against swings of known timing", () => {
  it.each(Object.keys(KINDS))("%s", (kind) => {
    const cells: string[] = [];
    for (const [name, fps, mean, worst] of [
      ["video", 30, 0.25, 0.4],
      ["video", 60, 0.25, 0.4],
      ["live", 15, 0.3, 0.5],
      ["live", 30, 0.25, 0.4],
    ] as const) {
      const e = error(KINDS[kind], name === "live" ? live : (v) => video(v, fps), fps);
      cells.push(`${e.mean.toFixed(2)}, ${e.worst.toFixed(2)}`);
      expect(e.mean).toBeLessThan(mean);
      expect(e.worst).toBeLessThan(worst);
    }
    if (process.env.PRINT) console.log(`| ${kind} | ${cells.join(" | ")} |`);
  });
});

it("still catches the swing after a waggle", () => {
  const v = film(KINDS["Usual, 2.4 to 3.1"][0], 30, 5, 0, 7);
  for (const settle of [0.3, 1, 2, 2.5, 3]) {
    const frames = v.frames.map((f, k) => {
      const t = v.times[k] - (5 - settle - 0.6); // a waggle, over 0.6 s, that ends `settle` before the swing
      const out = t > 0 && t < 0.6 ? 0.1 * Math.sin((Math.PI * t) / 0.6) : 0;
      return f!.map((p, n) => (n === 15 || n === 16 ? { ...p, x: p.x - out } : p));
    });
    expect(Math.abs(live({ ...v, frames }) - 2.5)).toBeLessThan(0.3);
  }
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
