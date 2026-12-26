// Three made-up swings for "See a sample". They are shaped like real ones and are
// always labelled as a sample: no video, no stills, nothing that could pass for a person.
import type { Analysis } from "./analysis";

export function demoAnalyses(): Analysis[] {
  const gauss = (t: number, c: number, s: number) => Math.exp(-(((t - c) / s) ** 2));
  const n = 96;
  const fps = 30;
  const t = Array.from({ length: n }, (_, i) => i / fps);
  const variants = [
    { tempo: 2.7, back: 0.83, down: 0.31, sway: 6, vert: 4, peak: 2.6 },
    { tempo: 3.1, back: 0.9, down: 0.29, sway: 9, vert: 5, peak: 2.45 },
    { tempo: 2.4, back: 0.78, down: 0.33, sway: 7, vert: 4, peak: 2.75 },
  ];
  return variants.map((d) => {
    const v = t.map((x) => d.peak * gauss(x, 1.63, 0.15) + 0.9 * gauss(x, 0.95, 0.35) + 0.4 * gauss(x, 2.0, 0.3) + 0.05);
    const analysis: Analysis = {
      phases: { address: 14, top: 39, impact: 49, finish: 66 },
      times: { address: 0.47, top: 1.3, impact: 1.63, finish: 2.2 },
      metrics: {
        view: "face-on",
        tempoRatio: d.tempo,
        backswingS: d.back,
        downswingS: d.down,
        headSwayPct: d.sway,
        headVertPct: d.vert,
        hipSwayBackPct: 9,
        hipSlideImpactPct: 15,
        spineAddrDeg: 48,
        spineTopDeg: 42,
        spineImpactDeg: 34,
        reverseSpineDeg: -6,
        secondaryTiltDeg: 14,
      },
      faults: [],
      notes: [],
      detectedPct: 100,
      fps,
      speed: { t, v, peak: d.peak + 0.05, peakT: 1.63, impact: d.peak - 0.1 },
      sequence: {
        t,
        pelvis: t.map((x) => 320 * gauss(x, 1.45, 0.16)),
        torso: t.map((x) => 470 * gauss(x, 1.53, 0.13)),
        hands: v,
        peaks: [
          { name: "pelvis", t: 1.45, msBeforeImpact: 180 },
          { name: "torso", t: 1.53, msBeforeImpact: 100 },
          { name: "hands", t: 1.61, msBeforeImpact: 20 },
        ],
        textbook: true,
      },
      xfactor: { topDeg: 42, peakDeg: 51, peakT: 1.42, stretchPct: 21 },
      quality: { ok: true },
    };
    return analysis;
  });
}
