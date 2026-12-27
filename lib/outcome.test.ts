import { describe, it, expect } from "vitest";
import { applyOutcome, outcomeChips, type Outcome } from "./outcome";
import type { Fault } from "./analysis";

const pathFault = (): Fault => ({ title: "Over-the-top", mishit: "m", detail: "d", fix: "f", focus: "slice / swing path" });
const strikeFault = (): Fault => ({ title: "Sway", mishit: "m", detail: "d", fix: "f", focus: "strike consistency" });
const tempoFault = (): Fault => ({ title: "Rushed", mishit: "m", detail: "d", fix: "f", focus: "tempo" });

describe("applyOutcome — passthrough", () => {
  it("no outcome → faults unchanged, no note", () => {
    const faults = [pathFault()];
    const r = applyOutcome(faults, null, "R", false);
    expect(r.faults).toBe(faults);
    expect(r.note).toBeNull();
  });

  it("a flush report gets an answer but moves nothing", () => {
    const r = applyOutcome([pathFault()], "flush", "R", false);
    expect(r.note).toContain("flush");
    expect(r.faults[0].reported).toBeUndefined();
  });
});

describe("applyOutcome — slice / pull disambiguation (the honest payoff)", () => {
  it("a reported slice + a measured out-to-in path → promote + relate, no face claim", () => {
    const r = applyOutcome([strikeFault(), pathFault()], "slice", "R", false);
    expect(r.faults[0].focus).toBe("slice / swing path"); // promoted to front
    expect(r.faults[0].reported).toContain("sliced");
    expect(r.faults[0].reported).toContain("face"); // names the unseen half honestly
    expect(r.note).toBeNull();
  });

  it("a reported pull on the SAME path reads as a pull, not a slice — the separation", () => {
    const r = applyOutcome([pathFault()], "pull", "R", false);
    expect(r.faults[0].reported).toContain("pulled");
    expect(r.faults[0].reported?.toLowerCase()).toContain("same out-to-in");
    expect(r.note).toBeNull();
  });

  it("does NOT mutate the original fault object (promote clones)", () => {
    const original = pathFault();
    applyOutcome([original], "slice", "R", false);
    expect(original.reported).toBeUndefined();
  });
});

describe("applyOutcome — never invents, never reconciles a contradiction", () => {
  it("a reported slice with NO over-the-top fault fired → a hedge note, no manufactured fault", () => {
    const r = applyOutcome([], "slice", "R", false);
    expect(r.faults).toHaveLength(0);
    expect(r.note).toMatch(/didn't measure|over-the-top/i);
  });

  it("a reported hook CONTRADICTS a measured out-to-in path → hedge, never promote", () => {
    const r = applyOutcome([pathFault()], "hook", "R", false);
    expect(r.faults[0].reported).toBeUndefined(); // not promoted / annotated
    expect(r.note).toMatch(/over-the-top|settle it|down-the-line/i);
  });
});

describe("applyOutcome — strike reports", () => {
  it("a reported thin + a strike fault → promote + relate", () => {
    const r = applyOutcome([tempoFault(), strikeFault()], "thin", "R", false);
    expect(r.faults[0].focus).toBe("strike consistency");
    expect(r.faults[0].reported).toContain("thin");
    expect(r.note).toBeNull();
  });

  it("a reported fat with no strike fault → hedge note only", () => {
    const r = applyOutcome([tempoFault()], "fat", "R", false);
    expect(r.faults[0].reported).toBeUndefined();
    expect(r.note).toMatch(/didn't measure|low-point|head/i);
  });
});

describe("applyOutcome — low flight (the report the camera can't see at all)", () => {
  it("a reported low flight + a measured moving low point → relate, but hedged, never a loft claim", () => {
    const r = applyOutcome([tempoFault(), strikeFault()], "low", "R", false);
    expect(r.faults[0].focus).toBe("strike consistency"); // promoted to front
    expect(r.faults[0].reported).toContain("dynamic loft"); // names what it did NOT measure
    expect(r.faults[0].reported).toMatch(/consistent, not conclusive/i);
    expect(r.note).toBeNull();
  });

  it("a reported low flight with no strike fault → says it didn't measure it, invents nothing", () => {
    const r = applyOutcome([tempoFault()], "low", "R", false);
    expect(r.faults[0].reported).toBeUndefined();
    expect(r.note).toMatch(/won't pretend|didn't flag/i);
    expect(r.note).toMatch(/often not a fault/i); // low flight is not automatically a problem
  });

  it("never relates a low flight to a posture fault — reverse pivot causes the OPPOSITE miss", () => {
    const postureFault = (): Fault => ({ title: "Reverse pivot", mishit: "m", detail: "d", fix: "f", focus: "posture" });
    const r = applyOutcome([postureFault()], "low", "R", false);
    expect(r.faults[0].reported).toBeUndefined();
    expect(r.note).not.toBeNull();
  });
});

describe("applyOutcome — lowConf gate (the kill-switch)", () => {
  it("on a low-confidence trace, a confident report relates to NOTHING", () => {
    const r = applyOutcome([pathFault()], "slice", "R", true);
    expect(r.faults[0].reported).toBeUndefined(); // no prescription-grade annotation
    expect(r.note).toMatch(/clean enough|re-film/i);
  });
});

describe("outcomeChips — handedness-correct labels", () => {
  it("returns all eight outcomes, grouped straight → direction → height → strike", () => {
    const keys = outcomeChips("R").map((c) => c.key);
    expect(keys).toEqual<Outcome[]>(["flush", "slice", "hook", "pull", "push", "low", "thin", "fat"]);
  });

  it("a right-hander's slice curves toward the right; a left-hander's toward the left", () => {
    const r = outcomeChips("R").find((c) => c.key === "slice")!;
    const l = outcomeChips("L").find((c) => c.key === "slice")!;
    expect(r.label).toContain("右");
    expect(r.label).toContain("right");
    expect(l.label).toContain("左");
    expect(l.label).toContain("left");
  });
});

describe("applyOutcome: a hook or a push with no path measured", () => {
  it("does not blame the missing over-the-top path, which gives the opposite miss", () => {
    for (const o of ["hook", "push"] as const) {
      const r = applyOutcome([], o, "R", false);
      expect(r.note).toContain("opposite path");
      expect(r.note).not.toContain("over-the-top");
    }
    expect(applyOutcome([], "slice", "R", false).note).toContain("over-the-top");
  });
});
