// Three made-up swings for "See a sample". They are shaped like real ones and are always
// labelled as a sample: no video, no stills, a stick figure and nothing that could pass for a person.
import { flagFaults, type Analysis, type Frame, type LM } from "./analysis";
import type { ClubAnalysis } from "./club";

// Seconds back and down. The drawn body keeps to these, so the picture and the numbers agree.
const BACK = [0.83, 0.9, 0.78];
const DOWN = [0.33, 0.29, 0.33];
const START = 0.47;
const THROUGH = 0.57;
const SWAY = [17, 9, 7];
const HIP = [10, 5, 4];
const SLIDE = [2577, 1217, 877]; // cm x 100 of upper-body slide that measures as SWAY on the sample body

export function demoAnalyses(): Analysis[] {
  const gauss = (t: number, c: number, s: number) => Math.exp(-(((t - c) / s) ** 2));
  const n = 96;
  const fps = 30;
  const t = Array.from({ length: n }, (_, i) => i / fps);
  const variants = [
    { back: BACK[0], down: DOWN[0], sway: SWAY[0], vert: 4, peak: 3.07 },
    { back: BACK[1], down: DOWN[1], sway: SWAY[1], vert: 5, peak: 3.25 },
    { back: BACK[2], down: DOWN[2], sway: SWAY[2], vert: 4, peak: 2.87 },
  ];
  return variants.map((d) => {
    const top = START + d.back;
    const impact = top + d.down;
    const at = { address: START, top, impact, finish: impact + THROUGH };
    const v = t.map((x) => d.peak * gauss(x, impact, 0.15) + 0.9 * gauss(x, impact - 0.68, 0.35) + 0.4 * gauss(x, impact + 0.37, 0.3) + 0.05);
    const analysis: Analysis = {
      phases: { address: Math.round(at.address * fps), top: Math.round(top * fps), impact: Math.round(impact * fps), finish: Math.round(at.finish * fps) },
      times: at,
      metrics: {
        view: "face-on",
        tempoRatio: d.back / d.down,
        backswingS: d.back,
        downswingS: d.down,
        headSwayPct: d.sway,
        headVertPct: d.vert,
        hipSwayBackPct: HIP[SWAY.indexOf(d.sway)],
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
      speed: { t, v, peak: d.peak + 0.05, peakT: impact, impact: d.peak - 0.1 },
      sequence: {
        t,
        pelvis: t.map((x) => 320 * gauss(x, impact - 0.18, 0.16)),
        torso: t.map((x) => 470 * gauss(x, impact - 0.1, 0.13)),
        hands: v,
        peaks: [
          { name: "pelvis", t: impact - 0.18, msBeforeImpact: 180 },
          { name: "torso", t: impact - 0.1, msBeforeImpact: 100 },
          { name: "hands", t: impact - 0.02, msBeforeImpact: 20 },
        ],
        textbook: true,
      },
      xfactor: { topDeg: 42, peakDeg: 51, peakT: impact - 0.21, stretchPct: 21 },
      quality: { ok: true },
    };
    analysis.faults = flagFaults(analysis.metrics);
    return analysis;
  });
}

// ---------- the sample's body: key poses in centimetres, feet at 0, joined by monotone curves ----------
const KEY_T = [0, 0.3, 0.5, 0.83, 1.03, 1.16, 1.25, 1.4, 1.73];
const POSES: Record<string, [number, number][]> = {
  head: [[-2, 164], [-3, 163], [-4, 163], [-4, 162], [-3, 161], [-3, 160], [-3, 161], [1, 164], [7, 167]],
  sl: [[17, 142], [13, 139], [9, 137], [3, 136], [11, 141], [16, 146], [14, 147], [6, 147], [-4, 145]],
  sr: [[-20, 138], [-20, 141], [-18, 144], [-15, 146], [-20, 140], [-16, 136], [-9, 136], [6, 139], [15, 144]],
  hl: [[10, 93], [9, 93], [7, 93], [6, 93], [13, 94], [16, 95], [17, 95], [18, 96], [17, 96]],
  hr: [[-12, 93], [-12, 93], [-12, 94], [-11, 95], [-7, 93], [-4, 92], [-1, 92], [4, 94], [7, 95]],
  kl: [[17, 50], [14, 50], [11, 49], [9, 49], [18, 50], [20, 51], [20, 52], [20, 52], [19, 52]],
  kr: [[-18, 50], [-18, 50], [-17, 51], [-17, 51], [-13, 49], [-9, 48], [-6, 47], [0, 47], [5, 48]],
  al: Array.from({ length: 9 }, () => [23, 5] as [number, number]),
  ar: [[-23, 5], [-23, 5], [-23, 5], [-23, 5], [-22, 6], [-21, 8], [-19, 10], [-14, 13], [-11, 15]],
  hand: [[3, 80], [-24, 86], [-45, 112], [-32, 166], [-33, 112], [7, 82], [38, 100], [42, 148], [12, 168]],
  club: [[-1, 0], [58, 0], [125, 0], [255, 0], [112, 0], [-1, 0], [-78, 0], [-165, 0], [-248, 0]],
};

function curve(ys: number[], x: number): number {
  const n = KEY_T.length;
  const h = KEY_T.slice(1).map((t, i) => t - KEY_T[i]);
  const d = h.map((w, i) => (ys[i + 1] - ys[i]) / w);
  const m = ys.map((_, i) => {
    if (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0) return 0;
    const a = 2 * h[i] + h[i - 1];
    const b = h[i] + 2 * h[i - 1];
    return (a + b) / (a / d[i - 1] + b / d[i]);
  });
  const c = Math.min(KEY_T[n - 1], Math.max(0, x));
  let i = 0;
  while (i < n - 2 && c > KEY_T[i + 1]) i++;
  const s = (c - KEY_T[i]) / h[i];
  const s2 = s * s;
  const s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h[i] * m[i] + (3 * s2 - 2 * s3) * ys[i + 1] + (s3 - s2) * h[i] * m[i + 1];
}

/** Body landmarks and clubhead for sample `k`, in the shape the tracker produces. */
export function demoBody(k: number, fps = 30): { frames: Frame[]; width: number; height: number; club: ClubAnalysis } {
  const width = 360;
  const height = 640;
  const unit = 2.3;
  const norm = (x: number, y: number): LM => ({ x: (180 + x * unit) / width, y: (570 - y * unit) / height, visibility: 1 });
  const path: ClubAnalysis["path"] = [];
  const frames = Array.from({ length: Math.round(3.2 * fps) }, (_, f) => {
    const real = f / fps - START;
    // The key poses are timed 0.83 back and 0.33 down; stretch each part to this sample's own.
    const t =
      real < BACK[k] ? (real * 0.83) / BACK[k] : real < BACK[k] + DOWN[k] ? 0.83 + ((real - BACK[k]) * 0.33) / DOWN[k] : 1.16 + real - BACK[k] - DOWN[k];
    const at = (key: string): [number, number] => [curve(POSES[key].map((p) => p[0]), t), curve(POSES[key].map((p) => p[1]), t)];
    // The upper body slides off the ball by as much as the sample says its head does.
    const slide = -(SLIDE[k] / 100) * Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, t < 0.83 ? t / 0.83 : (1.4 - t) / 0.57)));
    const off = ([x, y]: [number, number]): [number, number] => [x + slide * Math.max(0, (y - 5) / 160), y];
    const hand = off(at("hand"));
    const elbow = (s: [number, number], bend: number): [number, number] => {
      const dx = hand[0] - s[0];
      const dy = hand[1] - s[1];
      const l = Math.hypot(dx, dy) || 1;
      const out = Math.sqrt(Math.max(0, 900 - (l / 2) ** 2)) * bend;
      return [s[0] + dx / 2 - (dy / l) * out, s[1] + dy / 2 + (dx / l) * out];
    };
    const sl = off(at("sl"));
    const sr = off(at("sr"));
    const head = off(at("head"));
    const lm: LM[] = Array.from({ length: 33 }, () => norm(...head));
    const put = (i: number, p: [number, number]) => (lm[i] = norm(...p));
    put(11, sl);
    put(12, sr);
    put(13, elbow(sl, t > 1.25 ? 0.55 : -0.15));
    put(14, elbow(sr, t < 1.25 ? -0.55 : -0.15));
    [15, 17, 19, 21, 16, 18, 20, 22].forEach((i) => put(i, hand));
    put(23, off(at("hl")));
    put(24, off(at("hr")));
    put(25, off(at("kl")));
    put(26, off(at("kr")));
    [27, 29, 31].forEach((i) => put(i, at("al")));
    [28, 30, 32].forEach((i) => put(i, at("ar")));
    const a = (at("club")[0] * Math.PI) / 180;
    path.push({ ...norm(hand[0] - Math.sin(a) * 79, hand[1] - Math.cos(a) * 79), conf: 1 });
    return lm;
  });
  return {
    frames,
    width,
    height,
    club: { path, coveragePct: 100, quality: 1, meanTurnDeg: 0, loopPct: NaN, peakSpeedPct: NaN, nBack: 0, nDown: 0, fault: null },
  };
}
