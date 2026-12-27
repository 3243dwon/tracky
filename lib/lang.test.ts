import { describe, expect, it } from "vitest";
import { flagFaults, watchNotes, type Metrics } from "./analysis";
import { clubFault, type ClubAnalysis } from "./club";
import { applyOutcome, outcomeChips, type Outcome } from "./outcome";
import { BiError, splitBilingual, toBi } from "./lang";

const CJK = /[\u3400-\u9fff]/;

// Every threshold crossed, so every fault the library can write is in the list.
const bad = (view: Metrics["view"]): Metrics => ({
  view, tempoRatio: 1.4, backswingS: 0.5, downswingS: 0.36, headSwayPct: 22, headVertPct: 18,
  hipSwayBackPct: 25, hipSlideImpactPct: 40, spineAddrDeg: 40, spineTopDeg: 60, spineImpactDeg: 5,
  reverseSpineDeg: 20, secondaryTiltDeg: 35,
});
const club = { path: [], coveragePct: 90, quality: 0.9, meanTurnDeg: 5, loopPct: 14, peakSpeedPct: 9, nBack: 9, nDown: 9, fault: null } as ClubAnalysis;

describe("splitBilingual", () => {
  it("splits every fault, note and outcome the library writes, leaving no Chinese in the English", () => {
    const faults = [...flagFaults(bad("face-on")), ...flagFaults(bad("down-the-line")), clubFault(club, "R")!, clubFault(club, "L")!];
    const strings = faults.flatMap((f) => [f.title, f.mishit, f.detail, f.fix]);
    for (const v of ["face-on", "down-the-line"] as const) strings.push(...watchNotes({ ...bad(v), secondaryTiltDeg: 17, reverseSpineDeg: 12 }));
    for (const o of ["slice", "hook", "pull", "push", "thin", "fat", "low"] as Outcome[])
      for (const list of [[], faults])
        for (const lowConf of [true, false]) {
          const r = applyOutcome(list, o, "R", lowConf);
          if (r.note) strings.push(r.note);
          for (const f of r.faults) if (f.reported) strings.push(f.reported);
        }
    expect(strings.length).toBeGreaterThan(40);
    for (const s of strings) {
      const { en, zh } = splitBilingual(s);
      expect(en, s).not.toMatch(CJK);
      expect(en.length, s).toBeGreaterThan(8);
      expect(zh, s).toMatch(CJK);
      expect(en, s).not.toMatch(/[·\s]$/);
      // Nothing is lost: the two halves are the whole string minus the separator.
      expect((en + zh).replace(/[\s·]/g, ""), s).toBe(s.replace(/[\s·]/g, ""));
    }
  });

  it("keeps a string that has only one language", () => {
    expect(splitBilingual("no clear backswing")).toEqual({ en: "no clear backswing", zh: "no clear backswing" });
  });

  it("gives every outcome chip a side in both languages", () => {
    const slice = outcomeChips("R").find((c) => c.key === "slice")!;
    expect(slice.en).toContain("right");
    expect(slice.zh).toContain("右");
    expect(outcomeChips("L").find((c) => c.key === "slice")!.en).toContain("left");
  });
});

describe("toBi", () => {
  it("keeps both halves of a BiError and repeats a plain one", () => {
    expect(toBi(new BiError("a", "甲"))).toEqual({ en: "a", zh: "甲" });
    expect(toBi(new Error("x"))).toEqual({ en: "x", zh: "x" });
  });

  it("never shows a raw event when a download fails", () => {
    expect(toBi({ type: "error" }).en).toMatch(/didn't load/);
  });
});

describe("toBi", () => {
  it("turns the browser's fetch words into something a person can act on", () => {
    for (const m of ["Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource."])
      expect(toBi(new TypeError(m)).en).toContain("Check your connection");
    expect(toBi(new Error("Something else")).en).toBe("Something else");
  });
});
