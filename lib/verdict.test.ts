import { describe, expect, it } from "vitest";
import { daysAgo } from "./ago";
import { demoAnalyses } from "./demo";
import { headline, refreshWords } from "./verdict";

const [sway, clean] = demoAnalyses();

describe("headline", () => {
  it("says the fault in plain words, in one language at a time", () => {
    const h = headline(sway, sway.faults[0]);
    expect(h.en).toBe("You slide off the ball.");
    expect(h.zh).toBe("你滑离了球。");
  });
  it("falls back to tempo when nothing is wrong", () => {
    expect(headline(clean, clean.faults[0]).en).toBe("3.1\u00a0to\u00a01. Smooth.");
  });
  it("never names a fault on a rough track", () => {
    const rough = { ...sway, quality: { ok: true, confidence: "low" as const } };
    expect(headline(rough, sway.faults[0]).en).toBe("Too rough to call.");
  });
});

describe("refreshWords", () => {
  it("rewords a stored fault without adding or dropping any", () => {
    const old = { ...sway, faults: [{ ...sway.faults[0], fix: "old words", say: undefined }, { ...sway.faults[0], title: "Retired fault" }] };
    const r = refreshWords(old);
    expect(r.faults).toHaveLength(2);
    expect(r.faults[0].fix).toBe(sway.faults[0].fix);
    expect(r.faults[1].title).toBe("Retired fault");
    expect(refreshWords({ ...sway, faults: [] }).faults).toEqual([]);
  });
});

describe("daysAgo", () => {
  it("counts calendar days", () => {
    const morning = new Date(2026, 5, 10, 8).getTime();
    expect(daysAgo(new Date(2026, 5, 9, 23).getTime(), morning).en).toBe("yesterday");
    expect(daysAgo(morning, morning).en).toBe("today");
    expect(daysAgo(new Date(2026, 5, 1, 8).getTime(), morning).en).toBe("9 days ago");
  });
});
