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
// cm that the head and the hips slide back, set so that the drawn body measures as SWAY and HIP
const SLIDE = [28.3, 15.4, 11.9];
const HIP_SLIDE = [14, 6, 5];

export function demoAnalyses(fps = 30): Analysis[] {
  const gauss = (t: number, c: number, s: number) => Math.exp(-(((t - c) / s) ** 2));
  const n = Math.round(3.2 * fps);
  const t = Array.from({ length: n }, (_, i) => i / fps);
  const variants = [
    { back: BACK[0], down: DOWN[0], sway: SWAY[0], vert: 5, peak: 3.07 },
    { back: BACK[1], down: DOWN[1], sway: SWAY[1], vert: 5, peak: 3.25 },
    { back: BACK[2], down: DOWN[2], sway: SWAY[2], vert: 5, peak: 2.87 },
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

// ---------- the sample's body: a golfer in three dimensions, seen from the front ----------
// x to the target, y up, z towards the camera, in centimetres. The turn, the bend and the length
// of every bone are worked out here, so a joint is only ever where a body could put it.
export type V = [number, number, number];
const KEY_T = [0, 0.3, 0.5, 0.83, 0.93, 1.03, 1.1, 1.16, 1.22, 1.3, 1.45, 1.73];
const KEYS = {
  arm: [0, -34, -82, -148, -132, -91, -48, 4, 44, 84, 131, 158], // round the swing plane, degrees
  club: [0, -42, -140, -262, -240, -182, -108, 0, 78, 165, 245, 300], // it hangs back as the arms start down
  chest: [0, 30, 62, 94, 86, 56, 20, -18, -46, -72, -98, -118], // turn away from the target
  hips: [0, 10, 26, 46, 38, 12, -14, -36, -54, -68, -84, -98],
  across: [0, -1, -2, -1, 3, 7, 10, 12, 13, 15, 17, 18], // the hips, along the target line
  up: [0, 0, -1, -1, -4, -5, -4, -3, -1, 0, 0, 0],
  bend: [30, 30, 30, 29, 31, 32, 31, 28, 24, 18, 9, 2], // the spine, towards the ball
  lean: [4, 4, 3, 2, 5, 9, 12, 14, 14, 12, 8, 4], // the spine, away from the target
  heel: [0, 0, 0, 0, 0, 1, 3, 6, 9, 12, 15, 16],
};
const ARM = 57, SHAFT = 98;

const rad = (deg: number) => (deg * Math.PI) / 180;
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const go = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: V): V => go([0, 0, 0], a, 1 / (Math.hypot(...a) || 1));
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** `v` turned about `axis`, which it stands square to. */
const spin = (v: V, axis: V, deg: number): V => go(go([0, 0, 0], v, Math.cos(rad(deg))), cross(axis, v), Math.sin(rad(deg)));

/** The joint between two bones that run from `a` to `b`, bent towards `pole`. */
function between(a: V, b: V, l1: number, l2: number, pole: V): V {
  const way = go(b, a, -1);
  const len = Math.min(Math.hypot(...way), (l1 + l2) * 0.999);
  const u = unit(way);
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  return go(go(a, u, x), unit(go(pole, u, -dot(pole, u))), Math.sqrt(Math.max(0, l1 * l1 - x * x)));
}

/** Every joint of the golfer, `t` seconds after setting off on the 0.83 and 0.33 clock. */
function golfer(t: number) {
  const k = (name: keyof typeof KEYS) => curve(KEYS[name], t);
  const [bend, lean, heel, arm] = [rad(k("bend")), rad(k("lean")), k("heel"), k("arm")];
  const seat: V = [k("across"), 91 + k("up"), -6];
  const spine = unit([-Math.sin(lean), Math.cos(lean) * Math.cos(bend), Math.sin(bend)]);
  const chest = go(seat, spine, 48);
  const square = unit(go([1, 0, 0], spine, -spine[0]));
  const shoulders = spin(square, spine, -k("chest"));
  const hips = spin([1, 0, 0], [0, 1, 0], -k("hips"));
  const [ls, rs] = [go(chest, shoulders, 19), go(chest, shoulders, -19)];
  const [lh, rh] = [go(seat, hips, 10), go(seat, hips, -10)];

  // The leading arm stays long on the way back, the other one on the way through.
  const around = (down: V, deg: number) => go(go([0, 0, 0], down, Math.cos(rad(deg))), [1, 0, 0], Math.sin(rad(deg)));
  const reach = go(chest, around([0, -0.8, 0.6], arm), 58);
  const held = (s: V) => go(s, unit(go(reach, s, -1)), ARM);
  const through = Math.min(1, Math.max(0, (arm - 20) / 50));
  let hand = go(go([0, 0, 0], held(ls), 1 - through), held(rs), through);
  // Both hands are on the club, so it can be no further away than the shorter reach allows.
  for (let n = 0; n < 8; n++)
    for (const s of [ls, rs]) {
      const way = go(hand, s, -1);
      if (Math.hypot(...way) > 57.9) hand = go(s, unit(way), 57.9);
    }
  const tip = go(hand, around([0, -0.88, 0.47], k("club")), SHAFT);

  // The elbows point down, except at the ball, where they point at the camera and hardly show.
  const low = Math.min(1, Math.abs(arm) / 60);
  const la: V = [25, 7, 0];
  let ra: V = [-27 + heel * 0.35, 7 + heel, heel * 0.4];
  const leg = go(ra, rh, -1);
  if (Math.hypot(...leg) > 85.9) ra = go(rh, unit(leg), 85.9);
  return {
    spine, shoulders, hips, chest, seat,
    head: go(go(chest, unit([spine[0], spine[1], spine[2] * 0.8]), 25), [0, 0, 3]),
    ls, rs, lh, rh, la, ra, hand, tip,
    le: between(ls, hand, 30, 28, [0.3, -low, 1.1 - low]),
    re: between(rs, hand, 30, 28, [-0.3 * low, -low, 1.2 - low]),
    lk: between(lh, la, 43, 43, [0.5, 0, 1]),
    rk: between(rh, ra, 43, 43, [heel * 0.05 - 0.4, 0, 1]),
  };
}

/** How far the body has slid off the ball at each height: the head by what the sample measures, the hips by theirs. */
function slide(k: number, t: number): (y: number) => number {
  const off = Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, t < 0.83 ? t / 0.83 : (1.4 - t) / 0.57)));
  return (y) => {
    const [hip, top] = [HIP_SLIDE[k] * Math.min(1, Math.max(0, (y - 7) / 86)), Math.max(0, (Math.min(y, 164) - 93) / 71)];
    return off * (hip + (SLIDE[k] - hip) * top);
  };
}

/** When the first sample sets off, turns, strikes and stops, on the clock that `pose` keeps. */
export const POSE = { top: BACK[0], impact: BACK[0] + DOWN[0], finish: BACK[0] + DOWN[0] + THROUGH };

/** The first sample's joints in three dimensions, `t` seconds after setting off: the body that `demoBody` flattens. */
export function pose(t: number) {
  const g = golfer(t);
  const away = slide(0, t);
  const at = (v: V): V => [v[0] - away(v[1]), v[1], v[2]];
  const hand = at(g.hand);
  return {
    ...g, hand,
    tip: [g.tip[0] + hand[0] - g.hand[0], g.tip[1], g.tip[2]] as V, // the club goes with the hands, whole
    head: at(g.head), chest: at(g.chest), seat: at(g.seat), ls: at(g.ls), rs: at(g.rs), lh: at(g.lh), rh: at(g.rh),
    le: at(g.le), re: at(g.re), lk: at(g.lk), rk: at(g.rk), la: at(g.la), ra: at(g.ra),
    lt: [37, 3, 12] as V, rt: [-37, 3, 14] as V,
  };
}

/** A monotone curve through the key values. */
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
    const g = golfer(t);
    const away = slide(k, t);
    const seen = (v: V): [number, number] => [v[0] - away(v[1]), v[1]];
    const lm: LM[] = Array.from({ length: 33 }, () => norm(...seen(g.head)));
    const put = (at: number[], v: V) => at.forEach((i) => (lm[i] = norm(...seen(v))));
    put([11], g.ls);
    put([12], g.rs);
    put([13], g.le);
    put([14], g.re);
    put([15, 17, 19, 21, 16, 18, 20, 22], g.hand);
    put([23], g.lh);
    put([24], g.rh);
    put([25], g.lk);
    put([26], g.rk);
    put([27, 29], g.la);
    put([28, 30], g.ra);
    put([31], [37, 3, 12]); // the toes never leave the ground
    put([32], [-37, 3, 14]);
    // The club goes with the hands, whole.
    const slid = seen(g.hand)[0] - g.hand[0];
    path.push({ ...norm(g.tip[0] + slid, g.tip[1]), conf: 1 });
    return lm;
  });
  return {
    frames,
    width,
    height,
    club: { path, coveragePct: 100, quality: 1, meanTurnDeg: 0, loopPct: NaN, peakSpeedPct: NaN, nBack: 0, nDown: 0, fault: null },
  };
}
