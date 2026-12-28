import { describe, expect, it } from "vitest";
import { analyzeSwing, type Frame, type LM } from "./analysis";
import { demoAnalyses, demoBody } from "./demo";
import { Catcher, type Caught, type Cue } from "./live";
import { makePlate } from "./plate";

const hold = (f: Frame, n: number): Frame[] => Array.from({ length: n }, () => f);

/** The sample golfer in front of the camera: still, swing, still. */
function film(i: number, fps: number, change: (f: LM[], k: number) => Frame = (f) => f) {
  const b = demoBody(i, 60);
  const every = 60 / fps;
  const swing = b.frames.filter((_, k) => k % every === 0);
  const all = [...hold(swing[0], fps), ...swing, ...hold(swing.at(-1)!, fps)];
  const c = new Catcher(b);
  const caught: Caught[] = [];
  const cues: Cue[] = [];
  all.forEach((f, k) => {
    const r = c.push(f && change(f, k), k / fps + 100);
    if (cues.at(-1) !== r.cue) cues.push(r.cue);
    if (r.caught) caught.push(r.caught);
  });
  return { caught, cues };
}

describe("Catcher", () => {
  it.each([0, 1, 2])("catches sample swing %i once and times it", (i) => {
    const { caught, cues } = film(i, 30);
    expect(caught).toHaveLength(1);
    expect(cues.slice(0, 3)).toEqual(["still", "swing", "swinging"]);
    const m = caught[0].analysis.metrics;
    const truth = demoAnalyses()[i].metrics;
    expect(Math.abs(m.tempoRatio - truth.tempoRatio)).toBeLessThan(0.25);
    expect(Math.abs(m.downswingS - truth.downswingS)).toBeLessThan(0.05);
  });

  it("draws the swing it caught, with a pretend club that carries on from the arms", () => {
    const { analysis, track } = film(0, 30).caught[0];
    const p = makePlate(analysis, track, "pretend")!;
    expect(p.of).toBe("pretend");
    expect(p.flashes.length).toBeGreaterThan(80);
    expect(p.strike).not.toBeNull();
  });

  it("works at a laptop, where the legs are out of the picture, and draws none", () => {
    const { caught } = film(0, 30, (f) => f.map((p, n) => (n >= 25 ? { ...p, visibility: 0.05 } : p)));
    expect(caught).toHaveLength(1);
    const p = makePlate(caught[0].analysis, caught[0].track, "pretend")!;
    expect(p.at(caught[0].analysis.times.impact)!.body.limbs).toEqual([]);
  });

  it("asks for what is missing: a person, some distance, both hands together", () => {
    const f = demoBody(0, 60).frames[0]!;
    const with_ = (over: Record<number, Partial<LM>>) => f.map((p, n) => ({ ...p, ...over[n] }));
    const size = demoBody(0, 60);
    expect(new Catcher(size).push(null, 1).cue).toBe("enter");
    expect(new Catcher(size).push(with_({ 23: { visibility: 0.1 } }), 1).cue).toBe("back");
    expect(new Catcher(size).push(with_({ 15: { x: 0.95 } }), 1).cue).toBe("grip");
  });

  it("does not call a raised pair of hands a swing", () => {
    const f = demoBody(0, 60).frames[0]!;
    const raised = f.map((p, n) => (n === 15 || n === 16 ? { ...p, y: p.y - 0.3 } : p));
    const c = new Catcher(demoBody(0, 60));
    const got = [...hold(f, 30), ...hold(raised, 150)].map((x, k) => c.push(x, k / 30));
    expect(got.some((r) => r.caught)).toBe(false);
    expect(got.at(-1)!.cue).not.toBe("swinging");
  });
});

describe("the pretend club", () => {
  // Which way it turns is knowable even when the frames are far apart.
  it.each([12, 15, 20, 30])("goes back one way and through the other at %i frames a second", (fps) => {
    for (const i of [0, 1, 2]) {
      const { analysis, track } = film(i, fps).caught[0];
      const p = makePlate(analysis, track, "pretend")!;
      const turn = (part: string) => {
        const a = p.flashes.filter((f) => f.part === part).map(({ line: [h, tip] }) => Math.atan2(tip[1] - h[1], tip[0] - h[0]));
        const steps = a.slice(1).map((x, k) => Math.atan2(Math.sin(x - a[k]), Math.cos(x - a[k])));
        return { sum: steps.reduce((m, x) => m + x, 0), wrong: (s: number) => steps.filter((x) => x * s < -0.02).length };
      };
      const back = turn("back");
      const down = turn("down");
      expect(Math.abs(back.sum)).toBeGreaterThan(1.5);
      expect(back.sum * down.sum).toBeLessThan(0);
      expect(back.wrong(Math.sign(back.sum)) + down.wrong(Math.sign(down.sum))).toBeLessThan(4);
    }
  });
});

describe("losing sight of the hands", () => {
  const gone = (from: number, n: number) => film(0, 30, (f, k) => (k - 30 >= from && k - 30 < from + n ? null : f));
  it("gives no tempo when the turn at the top was out of sight", () => {
    // The top is at frame 39 of the swing.
    for (const from of [35, 37, 38, 39]) expect(gone(from, 5).caught).toHaveLength(0);
  });
  it("reads straight across a single dropped frame", () => {
    const { caught } = gone(39, 1);
    expect(caught).toHaveLength(1);
    expect(Math.abs(caught[0].analysis.metrics.tempoRatio - 2.5)).toBeLessThan(0.3);
  });
  it("never gives a confident wrong tempo, wherever the hands go missing and for however long", () => {
    // Losing the strike itself makes the hands look lowest just before it.
    const at60 = (from: number, n: number) => film(0, 60, (f, k) => (k - 60 >= from && k - 60 < from + n ? null : f)).caught[0]?.analysis;
    const b = demoBody(0, 60);
    const video = (from: number, n: number) =>
      analyzeSwing(b.frames.map((f, i) => (i >= from && i < from + n ? null : f)), 60, undefined, b.width / b.height);
    expect(at60(94, 9)).toBeUndefined();
    const [live, clean] = [at60(0, 0)!.metrics.tempoRatio, video(0, 0).metrics.tempoRatio];
    for (const n of [1, 3, 6, 9, 13, 17])
      for (let from = 24; from < 125; from++) {
        const got = at60(from, n);
        if (got) expect(Math.abs(got.metrics.tempoRatio / live - 1), `camera, ${n} from ${from}`).toBeLessThan(0.17);
        const v = video(from, n);
        if (v.quality.confidence !== "low") expect(Math.abs(v.metrics.tempoRatio / clean - 1), `video, ${n} from ${from}`).toBeLessThan(0.17);
      }
  });
  it("calls a video reading rough for the same reason", () => {
    const b = demoBody(0, 30);
    const read = (from: number, n: number) =>
      analyzeSwing(b.frames.map((f, i) => (i >= from && i < from + n ? null : f)), 30, undefined, b.width / b.height).quality.confidence;
    expect(read(0, 0)).toBe("high");
    expect(read(38, 5)).toBe("low");
  });
});

it("lets go of hands that went up and came straight back down, and catches the swing after", () => {
  const b = demoBody(0, 30);
  const still = b.frames[0]!;
  const c = new Catcher(b);
  const lift = (up: number) => still.map((p, n) => (n === 15 || n === 16 ? { ...p, y: p.y - up } : p));
  let t = 0;
  const go = (f: Frame) => c.push(f, (t += 1 / 30));
  for (let i = 0; i < 30; i++) go(still);
  for (let i = 0; i < 20; i++) go(lift(0.33 * Math.sin((Math.PI * i) / 19)));
  let cue: Cue = "enter";
  for (let i = 0; i < 90; i++) cue = go(still).cue;
  expect(cue).toBe("swing");
  expect(b.frames.filter((f) => go(f).caught)).toHaveLength(1);
});
