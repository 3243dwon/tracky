import { describe, expect, it } from "vitest";
import { demoAnalyses, demoBody } from "./demo";
import { against, flip, pack, sideOf, unpack } from "./link";
import { makePlate, type P } from "./plate";

const swing = (i: number, legs = true) => {
  const a = demoAnalyses()[i];
  const b = demoBody(i, 60);
  const frames = legs ? b.frames : b.frames.map((f) => f && f.map((p, n) => (n >= 25 ? { ...p, visibility: 0.05 } : p)));
  return { a, plate: makePlate(a, { ...b, frames, times: b.frames.map((_, k) => k / 60) }, "pretend")! };
};
const far = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe("a swing in a link", () => {
  it.each([
    [0, true],
    [1, true],
    [2, false],
  ])("comes out as it went in: swing %i, legs seen %s", (i, legs) => {
    const { a, plate } = swing(i, legs);
    const code = pack(plate, a.times, true)!;
    expect(code.length).toBeLessThan(600);
    const out = unpack(code)!;
    expect(out.rough).toBe(true);
    expect(out.ratio).toBeCloseTo((a.times.top - a.times.address) / (a.times.impact - a.times.top), 1);
    expect(!!out.plate.at(0.5)!.body.guess).toBe(!legs);
    for (let t = 0; t <= out.times.finish; t += 1 / 60) {
      const was = plate.at(a.times.address + t);
      const is = out.plate.at(t)!;
      if (!was) continue;
      // A twentieth of a body height at the far end of the club, less for the body itself.
      expect(far(was.line![1], is.line![1])).toBeLessThan(0.05);
      expect(far(was.body.head, is.body.head)).toBeLessThan(0.02);
    }
  });

  it("still packs when a slow camera missed a moment, but not when it missed a part", () => {
    const a = demoAnalyses()[0];
    const b = demoBody(0, 60);
    const without = (from: number, to: number) =>
      makePlate(a, { ...b, frames: b.frames.map((f, k) => (k > from && k < to ? null : f)), times: b.frames.map((_, k) => k / 60) }, "pretend")!;
    const top = Math.round(a.times.top * 60);
    expect(unpack(pack(without(top - 8, top + 8), a.times, true))).not.toBeNull();
    expect(pack(without(top - 30, top + 15), a.times, true)).toBeNull();
  });

  it("turns anything else away", () => {
    const { a, plate } = swing(0);
    const code = pack(plate, a.times, false)!;
    for (const bad of [undefined, null, "", "hello", "<script>", code.slice(0, -4), `${code}AAAA`, "A".repeat(code.length), "_".repeat(code.length), "A".repeat(5000)]) expect(unpack(bad)).toBeNull();
  });

  it("can be turned round for someone who swings from the other side", () => {
    const { a, plate } = swing(0);
    const one = unpack(pack(plate, a.times, false))!;
    const other = flip(one);
    expect(sideOf(other.plate, one.times.top)).toBe(-sideOf(one.plate, one.times.top));
    expect(other.plate.at(0.4)!.body.head[0]).toBeCloseTo(-one.plate.at(0.4)!.body.head[0]);
  });
});

it("never writes a link that its own reader turns away", () => {
  const { a, plate } = swing(0);
  for (const on of [0.01, 0.038, 0.049, 0.0495, 0.05, 0.051, 0.1]) {
    const code = pack(plate, { ...a.times, finish: a.times.impact + on }, false);
    expect(code === null || unpack(code) !== null).toBe(true);
  }
});

describe("against", () => {
  const split = (ratio: number, toBall: number) => ({ back: (toBall * ratio) / (ratio + 1), down: toBall / (ratio + 1) });
  const say = (ratio: number, toBall: number) => against(split(ratio, toBall), split(3, 1.2)).en;
  it("calls a difference only when it is bigger than the reading's own error", () => {
    expect(say(3.2, 1.2)).toBe("In step.");
    expect(say(2.8, 0.9)).toBe("Same rhythm, quicker.");
    expect(say(2.8, 1.6)).toBe("Same rhythm, slower.");
  });
  it("names the half of the swing that differed", () => {
    const them = { back: 0.9, down: 0.3 };
    expect(against({ back: 0.6, down: 0.3 }, them).en).toBe("Shorter going back.");
    expect(against({ back: 1.2, down: 0.3 }, them).en).toBe("Longer going back.");
    expect(against({ back: 0.8, down: 0.2 }, them).en).toBe("Quicker coming down.");
    expect(against({ back: 0.95, down: 0.42 }, them).en).toBe("Slower coming down.");
  });
});
