import { describe, expect, it } from "vitest";
import { playbackRateFor } from "./pose";

describe("playbackRateFor", () => {
  it("leaves a fast device at full speed", () => {
    expect(playbackRateFor([12, 14, 13], 1 / 30)).toBe(1);
  });
  it("slows the video so a slow engine sees every sample", () => {
    const rate = playbackRateFor([230, 250, 240], 1 / 30);
    expect(rate).toBeLessThan(0.1 + 1e-9);
    // time the video takes to reach the next sample must cover the engine's work
    expect(1000 / 30 / rate).toBeGreaterThan(240);
  });
  it("never asks for less than browsers allow, or for more than it is running at", () => {
    expect(playbackRateFor([5000], 1 / 30)).toBe(0.0625);
    expect(playbackRateFor([1], 1 / 30, 0.25)).toBe(0.25);
  });
});
