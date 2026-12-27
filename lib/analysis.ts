// Faithful TypeScript port of the Python swing-cv analysis
// (swing_phases.py detect_phases + analyze.py analyze/flag_faults/watch_notes).
// All math runs on normalized MediaPipe Pose landmarks (x,y in 0..1).

import { gradeTempo } from "./grade";
import { blind, placeTurns, type Turns } from "./timing";

export type LM = { x: number; y: number; z?: number; visibility?: number };
export type Frame = LM[] | null;

export const NOSE = 0;
export const L_WRIST = 15, R_WRIST = 16;
export const L_SH = 11, R_SH = 12;
export const L_HIP = 23, R_HIP = 24;
export const L_ANK = 27, R_ANK = 28;

export const PHASES = ["address", "top", "impact", "finish"] as const;
export type PhaseName = (typeof PHASES)[number];
export type Phases = Record<PhaseName, number>;

export type Metrics = {
  view: "face-on" | "down-the-line";
  tempoRatio: number;
  backswingS: number;
  downswingS: number;
  headSwayPct: number;
  headVertPct: number;
  hipSwayBackPct: number;
  hipSlideImpactPct: number;
  spineAddrDeg: number;
  spineTopDeg: number;
  spineImpactDeg: number;
  reverseSpineDeg: number;
  secondaryTiltDeg: number;
};

// `reported` is filled in only when the user has told us what the ball actually did
// (lib/outcome.ts) and it relates to this fault — e.g. a reported slice next to a
// measured out-to-in path. It is always framed as THEIR report meeting what we
// MEASURED, never as the camera reading the clubface.
// `say` is the fault as you would say it out loud: the headline over the swing.
export const SWAY = "Excess lateral sway · 横向晃动过大";
export type Fault = { title: string; mishit: string; detail: string; fix: string; focus: string; reported?: string; say?: string };

// Hand (mid-wrist) speed over the swing, in body-heights per second.
// Multiply by (standing height in m × 0.89) for m/s — nose-to-ankle ≈ 0.89 × stature.
export type SpeedAnalysis = {
  t: number[];
  v: number[];
  peak: number;
  peakT: number;
  impact: number;
};

export type SequencePeak = { name: "pelvis" | "torso" | "hands"; t: number; msBeforeImpact: number };

// Kinematic-sequence approximation from single-camera depth estimates.
// Order and timing are indicative; magnitudes are rough.
export type SequenceAnalysis = {
  t: number[];
  pelvis: number[]; // angular speed toward the target, deg/s
  torso: number[];
  hands: number[]; // body-heights/s (same series as SpeedAnalysis.v)
  peaks: SequencePeak[];
  textbook: boolean;
};

export type XFactor = { topDeg: number; peakDeg: number; peakT: number; stretchPct: number };

export type Quality = { ok: boolean; reason?: string; confidence?: "high" | "low" };

export type Analysis = {
  phases: Phases;
  times: Record<PhaseName, number>;
  metrics: Metrics;
  faults: Fault[];
  notes: string[];
  detectedPct: number;
  fps: number;
  speed: SpeedAnalysis | null;
  sequence: SequenceAnalysis | null;
  xfactor: XFactor | null;
  quality: Quality;
  /** measured with sideways and upright in the same unit; absent on swings saved before that */
  square?: true;
};

function smooth(x: number[], k = 5): number[] {
  const n = x.length;
  if (n < 3) return x.slice();
  const half = Math.floor(k / 2);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - half); j < Math.min(n, i + half + 1); j++) { s += x[j]; c++; }
    out[i] = s / c;
  }
  return out;
}

function median(a: number[]): number {
  const s = [...a].sort((p, q) => p - q);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function argmin(a: number[]): number { let b = 0; for (let i = 1; i < a.length; i++) if (a[i] < a[b]) b = i; return b; }
function argmax(a: number[]): number { let b = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[b]) b = i; return b; }


function mid(lm: LM[], i: number, j: number): [number, number] {
  return [(lm[i].x + lm[j].x) / 2, (lm[i].y + lm[j].y) / 2];
}

function tiltDeg(low: [number, number], high: [number, number]): number {
  const vx = high[0] - low[0], vy = high[1] - low[1];
  return (Math.atan2(vx, -vy) * 180) / Math.PI;
}

function bodyHeight(lm: LM[]): number {
  const ax = (lm[L_ANK].x + lm[R_ANK].x) / 2, ay = (lm[L_ANK].y + lm[R_ANK].y) / 2;
  return Math.hypot(lm[NOSE].x - ax, lm[NOSE].y - ay) || 0.1;
}

function nearest(frames: Frame[], i: number): LM[] {
  if (frames[i]) return frames[i]!;
  for (let d = 1; d < frames.length; d++) {
    if (frames[i - d]) return frames[i - d]!;
    if (frames[i + d]) return frames[i + d]!;
  }
  throw new Error("No pose detected in any frame.");
}

export function detectPhases(frames: Frame[]): Phases {
  const n = frames.length;
  if (n < 8) throw new Error("Clip too short — film a full swing (a couple of seconds).");

  const hy = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    if (f) hy[i] = (f[L_WRIST].y + f[R_WRIST].y) / 2;
  }
  const good: number[] = [];
  for (let i = 0; i < n; i++) if (!Number.isNaN(hy[i])) good.push(i);
  if (good.length < 6) throw new Error("Couldn't track your body — try a clearer, brighter clip with your full body in frame.");

  // linear interpolation over gaps
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(hy[i])) {
      let lo = -1, hi = -1;
      for (const g of good) { if (g <= i) lo = g; }
      for (const g of good) { if (g >= i) { hi = g; break; } }
      if (lo === -1) hy[i] = hy[hi];
      else if (hi === -1) hy[i] = hy[lo];
      else if (lo === hi) hy[i] = hy[lo];
      else hy[i] = hy[lo] + ((hy[hi] - hy[lo]) * (i - lo)) / (hi - lo);
    }
  }

  const s = smooth(hy, 5);
  const base = median(s.slice(0, Math.max(3, Math.floor(n / 5))));
  const amp = base - Math.min(...s);
  const thr = base - 0.25 * amp;

  const localMin: number[] = [];
  for (let i = 1; i < n - 1; i++) if (s[i] <= s[i - 1] && s[i] < s[i + 1]) localMin.push(i);

  let top = localMin.find((i) => s[i] < thr);
  if (top === undefined) top = argmin(s);
  const finish = top + 1 + argmin(s.slice(top + 1));
  const impact = top + argmax(s.slice(top, finish + 1));
  const address = argmax(s.slice(0, top + 1));
  return { address, top, impact, finish };
}

/** The two frames, from setting up to the strike, with the head furthest apart along `axis`, in order. */
export function headEnds(frames: Frame[], phases: Phases, axis: "x" | "y"): [number, number] | null {
  let lo = -1;
  let hi = -1;
  for (let i = phases.address; i <= phases.impact; i++) {
    const v = frames[i]?.[NOSE][axis];
    if (v === undefined) continue;
    if (lo < 0 || v < frames[lo]![NOSE][axis]) lo = i;
    if (hi < 0 || v > frames[hi]![NOSE][axis]) hi = i;
  }
  return lo < 0 ? null : [Math.min(lo, hi), Math.max(lo, hi)];
}

export function computeMetrics(frames: Frame[], phases: Phases, fps: number): Metrics {
  const a = nearest(frames, phases.address);
  const t = nearest(frames, phases.top);
  const im = nearest(frames, phases.impact);
  const f = nearest(frames, phases.finish);

  const scale = bodyHeight(a);
  const hipA = mid(a, L_HIP, R_HIP), hipF = mid(f, L_HIP, R_HIP);
  const tgt = hipF[0] - hipA[0] >= 0 ? 1 : -1;
  const swAddr = Math.abs(a[L_SH].x - a[R_SH].x);
  const view: Metrics["view"] = swAddr / scale > 0.15 ? "face-on" : "down-the-line";

  const spine = (fr: LM[]) => tiltDeg(mid(fr, L_HIP, R_HIP), mid(fr, L_SH, R_SH)) * tgt;
  const spineAddr = spine(a), spineTop = spine(t), spineImpact = spine(im);

  const hipx = (fr: LM[]) => mid(fr, L_HIP, R_HIP)[0];
  const hipSwayBack = ((hipx(t) - hipx(a)) * tgt) / scale * 100;
  const hipSlideImpact = ((hipx(im) - hipx(a)) * tgt) / scale * 100;

  const travel = (axis: "x" | "y") => {
    const e = headEnds(frames, phases, axis);
    return e ? (Math.abs(frames[e[0]]![NOSE][axis] - frames[e[1]]![NOSE][axis]) / scale) * 100 : 0;
  };
  const headSway = travel("x");
  const headVert = travel("y");

  const backS = (phases.top - phases.address) / fps;
  const downS = (phases.impact - phases.top) / fps;

  return {
    view,
    tempoRatio: downS > 0 ? backS / downS : NaN,
    backswingS: backS,
    downswingS: downS,
    headSwayPct: headSway,
    headVertPct: headVert,
    hipSwayBackPct: hipSwayBack,
    hipSlideImpactPct: hipSlideImpact,
    spineAddrDeg: spineAddr,
    spineTopDeg: spineTop,
    spineImpactDeg: spineImpact,
    reverseSpineDeg: spineTop - spineAddr,
    secondaryTiltDeg: spineAddr - spineImpact,
  };
}

export function flagFaults(m: Metrics): Fault[] {
  const f: Fault[] = [];
  // Hip sway is only meaningful face-on (it's a target-line metric); on a down-the-line
  // clip the horizontal number is noise, so the hip arm of this fault is gated to face-on
  // — head vertical/lateral travel still fires from any view.
  const swayFired = m.headSwayPct > 15 || (m.view === "face-on" && Math.abs(m.hipSwayBackPct) > 18);
  if (swayFired)
    f.push({
      title: SWAY,
      say: "You slide off the ball. · 你滑离了球。",
      mishit: "The bottom of your swing slides with you, so the club meets the ground somewhere new each time. That is your fat one, then your thin one. 挥杆的最低点跟着你平移，每次触地的位置都不一样。打肥和打薄就是这么来的。",
      detail: m.view === "face-on"
          ? `Your head moved ${m.headSwayPct.toFixed(0)}% of your height and your hips ${Math.abs(m.hipSwayBackPct).toFixed(0)}%. Under about 10% is steady. 你的头移动了身高的 ${m.headSwayPct.toFixed(0)}%，髋移动了 ${Math.abs(m.hipSwayBackPct).toFixed(0)}%。约 10% 以内算稳。`
          : `Your head moved ${m.headSwayPct.toFixed(0)}% of your height. Under about 10% is steady. 你的头移动了身高的 ${m.headSwayPct.toFixed(0)}%。约 10% 以内算稳。`,
      fix: "Stand a stick or a chair just outside your back hip. Swing without touching it. 在后侧髋外侧立一根杆或一把椅子，挥杆时别碰到它。",
      focus: "strike consistency",
    });
  if (m.headVertPct > 12)
    f.push({
      title: "Head lifts or dips through the swing · 挥杆中头部上下起伏",
      say: "Your head goes up and down. · 你的头上下动。",
      mishit: "When your head rises or drops, the bottom of the swing goes with it. You top one and thin the next. 头一上一下，挥杆的最低点也跟着动。这一球剃头，下一球打薄。",
      detail: `Your head moved ${m.headVertPct.toFixed(0)}% of your height up and down. Under about 8% is steady. 你的头上下移动了身高的 ${m.headVertPct.toFixed(0)}%。约 8% 以内算稳。`,
      fix: "Pick a height for your chest at address and keep it there until the ball has gone. 瞄球时记住胸口的高度，球飞走之前都别变。",
      focus: "strike consistency",
    });
  if (gradeTempo(m.tempoRatio)?.en === "rushed")
    f.push({
      title: "Rushed transition · 过渡太急（抢节奏）",
      say: "You rush the top. · 你在顶点太急。",
      mishit: "You start down before the backswing has finished, so your hands do the work your hips should have started. Speed and a square face both leak. 上杆还没做完你就开始下杆，本该由髋带动的力，变成了手在抢。速度和杆面都会漏掉。",
      detail: `Going back took ${m.tempoRatio.toFixed(1)} times as long as coming down. Smooth is near 3. 上杆用时是下杆的 ${m.tempoRatio.toFixed(1)} 倍。流畅约为 3 倍。`,
      fix: "Count one, two going back and one coming down. Let the club stop at the top before you go. 上杆数「一、二」，下杆数「一」。让球杆在顶点停一下再下来。",
      focus: "tempo",
    });
  // Hips sliding past the ball at impact — a target-line (face-on) metric like the sway
  // arm above, so it's gated to face-on. Suppressed when the sway fault already fired, so
  // one swing never carries two overlapping "you moved laterally" flags (the app's own
  // "one focus per session" rule). It's a contact killer, so it lives with the strike
  // faults and relates to a reported thin/fat via applyOutcome's STRIKE_FOCUS match.
  if (!swayFired && m.view === "face-on" && m.hipSlideImpactPct > 22)
    f.push({
      title: "Hips slide past the ball instead of turning · 髋部侧滑过球（而非转动）",
      say: "Your hips slide instead of turning. · 你的髋在滑，没有转。",
      mishit: "Your hips drift toward the target through the strike, and your hands get left behind. That gives you pushes, thin ones and lost speed. 触球时髋朝目标平移，手被落在后面。结果是推球、打薄和丢速度。",
      detail: `Your hips were about ${m.hipSlideImpactPct.toFixed(0)}% of your height past where they started. It is an estimate from the front, so check it by eye. 触球时髋比起始位置多移了身高的约 ${m.hipSlideImpactPct.toFixed(0)}%。这是正面视角的估算，请自己再看一眼。`,
      fix: "Put a chair or your bag just outside your front hip. Turn without bumping it. 在前侧髋外侧放一把椅子或球包，转身时别撞到它。",
      focus: "strike consistency",
    });
  // Posture faults — the teacher pass. These are the two spine signals that were only
  // ever hedged watch-notes (watchNotes below), promoted to a fault WITH a drill, but
  // only when the view can actually see the move and the angle clears a clear bar (the
  // softer/borderline cases stay notes, so nothing double-shows). Spine angle is a
  // depth-sensitive single-camera estimate, so the copy frames each as a checkpoint,
  // and the UI still withholds the drill on a low-confidence track (page.tsx `!lowConf`).
  // Early extension — torso stands up and the hips thrust toward the ball through impact —
  // reads down-the-line; face-on the same number is normal side-bend, so we don't fault it there.
  if (m.view === "down-the-line" && m.secondaryTiltDeg > 20)
    f.push({
      title: "Standing up out of posture (early extension) · 起身离位（early extension，提前伸展）",
      say: "You stand up through the ball. · 触球时你站起来了。",
      mishit: "Your hips push toward the ball and your chest lifts, so your arms run out of room. That gives you thin ones and shanks. 髋顶向球，胸口抬起，手臂就没了空间。结果是打薄和 shank。",
      detail: `Your spine rose about ${m.secondaryTiltDeg.toFixed(0)}° from address to impact. Under about 10° is good. One camera guesses at this, so check it by eye. 从瞄球到触球，脊柱抬起约 ${m.secondaryTiltDeg.toFixed(0)}°。约 10° 以内算好。单摄像头只能估算，请自己再看一眼。`,
      fix: "Set up with your backside just touching a chair. Keep touching it until the ball has gone. 站位时让臀部轻贴一把椅子，球飞走之前一直贴着。",
      focus: "posture",
    });
  // Reverse pivot — upper body tilting toward the target at the top — reads face-on;
  // down-the-line that lateral lean is lost to depth, so we only fault it face-on.
  if (m.view === "face-on" && m.reverseSpineDeg > 14)
    f.push({
      title: "Reverse pivot — leaning toward the target at the top · 反向重心（顶点倒向目标）",
      say: "You lean the wrong way at the top. · 顶点时你倒向了目标。",
      mishit: "At the top you tip toward the target, so you fall back coming down. That gives you weak, high ones. 顶点时上身倒向目标，下杆时就会往后倒。结果是又高又没力的球。",
      detail: `Your spine leans about ${m.reverseSpineDeg.toFixed(0)}° toward the target at the top. It should tip slightly away. One camera guesses at this, so check it by eye. 顶点时脊柱约倒向目标 ${m.reverseSpineDeg.toFixed(0)}°，本应略微偏离目标。单摄像头只能估算，请自己再看一眼。`,
      fix: "Swing back at half speed and stop at the top. If the weight is not in your back heel, start again. 用一半速度上杆，在顶点停住。重心不在后脚跟，就重来。",
      focus: "posture",
    });
  return f;
}

export function watchNotes(m: Metrics): string[] {
  const notes: string[] = [];
  // These two are the SOFT tier of the posture signals — the confident cases (right view
  // past a clear angle) become teacher faults in flagFaults; here we keep only what's left:
  // the borderline band, or the right number seen from the view that can't stand behind it.
  if (Math.abs(m.secondaryTiltDeg) > 15 && !(m.view === "down-the-line" && m.secondaryTiltDeg > 20))
    notes.push(
      `Your spine angle changed ${Math.abs(m.secondaryTiltDeg).toFixed(0)}° from address to impact. That can mean standing up through the ball. Film from behind to be sure. 从瞄球到触球，脊柱角度变化了 ${Math.abs(m.secondaryTiltDeg).toFixed(0)}°，可能是触球时站起来了。从后方拍一段再确认。`
    );
  if (m.reverseSpineDeg > 10 && !(m.view === "face-on" && m.reverseSpineDeg > 14))
    notes.push(
      `Your upper body may lean toward the target at the top, by about ${m.reverseSpineDeg.toFixed(0)}°. Film from the front to be sure. 顶点时上半身可能倒向目标约 ${m.reverseSpineDeg.toFixed(0)}°。从正面拍一段再确认。`
    );
  return notes;
}

// Linear interpolation over NaN gaps (two-pointer, O(n)).
export function interpNaN(a: number[]): number[] {
  const n = a.length;
  const out = a.slice();
  let prev = -1;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(out[i])) continue;
    if (prev === -1 && i > 0) for (let j = 0; j < i; j++) out[j] = out[i];
    else if (prev >= 0 && i - prev > 1)
      for (let j = prev + 1; j < i; j++) out[j] = out[prev] + ((out[i] - out[prev]) * (j - prev)) / (i - prev);
    prev = i;
  }
  if (prev >= 0) for (let j = prev + 1; j < n; j++) out[j] = out[prev];
  return out;
}

/** Two parts of the body that peaked on the same frame: too close to put in order. */
export const tiedPeaks = (peaks: SequencePeak[]) => peaks.some((p, i) => i > 0 && p.t === peaks[i - 1].t);

export function computeSpeed(frames: Frame[], times: number[], phases: Phases): SpeedAnalysis | null {
  const n = frames.length;
  if (n < 7 || times.length !== n) return null;
  const scale = bodyHeight(nearest(frames, phases.address));
  const xs = new Array<number>(n).fill(NaN);
  const ys = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    if (f) {
      xs[i] = (f[L_WRIST].x + f[R_WRIST].x) / 2;
      ys[i] = (f[L_WRIST].y + f[R_WRIST].y) / 2;
    }
  }
  const px = smooth(interpNaN(xs), 3);
  const py = smooth(interpNaN(ys), 3);
  const v = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const dt = times[i + 1] - times[i - 1];
    if (dt > 0) v[i] = Math.hypot(px[i + 1] - px[i - 1], py[i + 1] - py[i - 1]) / dt / scale;
  }
  v[0] = v[1];
  v[n - 1] = v[n - 2];
  const sv = smooth(v, 3);
  let pi = phases.address;
  for (let i = phases.address; i <= Math.min(phases.finish, n - 1); i++) if (sv[i] > sv[pi]) pi = i;
  return { t: times.slice(), v: sv, peak: sv[pi], peakT: times[pi], impact: sv[phases.impact] };
}

// Rotation of a left-right landmark pair about the vertical axis, from (x, z).
// MediaPipe z is a monocular depth estimate — usable for order/trend, not exact degrees.
function rotationDeg(frames: Frame[], iL: number, iR: number): number[] | null {
  const n = frames.length;
  const raw = new Array<number>(n).fill(NaN);
  let valid = 0;
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    if (f && f[iL].z !== undefined && f[iR].z !== undefined) {
      raw[i] = Math.atan2(f[iR].z! - f[iL].z!, f[iR].x - f[iL].x);
      valid++;
    }
  }
  if (valid < n * 0.6) return null;
  let prevI = -1;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(raw[i])) continue;
    if (prevI >= 0) {
      let d = raw[i] - raw[prevI];
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      raw[i] = raw[prevI] + d;
    }
    prevI = i;
  }
  return smooth(interpNaN(raw), 5).map((r) => (r * 180) / Math.PI);
}

export function computeSequence(
  frames: Frame[],
  times: number[],
  phases: Phases,
  hands: SpeedAnalysis | null
): { sequence: SequenceAnalysis | null; xfactor: XFactor | null } {
  const none = { sequence: null, xfactor: null };
  if (!hands) return none;
  const n = frames.length;
  const sh = rotationDeg(frames, L_SH, R_SH);
  const hip = rotationDeg(frames, L_HIP, R_HIP);
  if (!sh || !hip) return none;

  // Sign-normalize so the backswing coil reads positive regardless of handedness/camera side.
  const turn = sh[phases.top] - sh[phases.address];
  if (Math.abs(turn) < 25) return none; // too little visible rotation to trust
  const s = turn > 0 ? 1 : -1;
  const shN = sh.map((a) => (a - sh[phases.address]) * s);
  const hipN = hip.map((a) => (a - hip[phases.address]) * s);

  // Post-smoothing jumps mean the depth estimate was garbage in this clip.
  for (let i = 1; i < n; i++)
    if (Math.abs(shN[i] - shN[i - 1]) > 65 || Math.abs(hipN[i] - hipN[i - 1]) > 65) return none;

  // Angular speed toward the target (positive during the downswing).
  const omega = (a: number[]) => {
    const o = new Array<number>(n).fill(0);
    for (let i = 1; i < n - 1; i++) {
      const dt = times[i + 1] - times[i - 1];
      if (dt > 0) o[i] = -(a[i + 1] - a[i - 1]) / dt;
    }
    o[0] = o[1];
    o[n - 1] = o[n - 2];
    return smooth(o, 3);
  };
  const wP = omega(hipN);
  const wT = omega(shN);

  const lo = Math.max(phases.address, phases.top - 2);
  const hi = Math.min(n - 1, phases.impact + 2);
  const peakIn = (arr: number[]) => {
    let b = lo;
    for (let i = lo; i <= hi; i++) if (arr[i] > arr[b]) b = i;
    return b;
  };
  const pP = peakIn(wP);
  const pT = peakIn(wT);
  const pH = peakIn(hands.v);
  if (wP[pP] < 60 || wT[pT] < 60) return none; // no real downswing rotation signal

  const tImpact = times[phases.impact];
  const peaks: SequencePeak[] = [
    { name: "pelvis" as const, t: times[pP], msBeforeImpact: Math.round((tImpact - times[pP]) * 1000) },
    { name: "torso" as const, t: times[pT], msBeforeImpact: Math.round((tImpact - times[pT]) * 1000) },
    { name: "hands" as const, t: times[pH], msBeforeImpact: Math.round((tImpact - times[pH]) * 1000) },
  ].sort((a, b) => a.t - b.t);
  // Peaks on the same frame have no order, so a tie is never called the textbook one.
  const textbook =
    peaks[0].name === "pelvis" && peaks[1].name === "torso" && peaks[2].name === "hands" && !tiedPeaks(peaks);

  const sequence: SequenceAnalysis = { t: times.slice(), pelvis: wP, torso: wT, hands: hands.v, peaks, textbook };

  // X-factor: shoulder–hip separation. Top value vs peak in the early downswing —
  // the stretch (not the static top number) is what separates skill levels in the research.
  const xf = shN.map((a, i) => a - hipN[i]);
  const xfTop = xf[phases.top];
  let xPeakI = phases.top;
  const xHi = Math.min(n - 1, phases.top + Math.max(2, Math.ceil((phases.impact - phases.top) * 0.7)));
  for (let i = phases.top; i <= xHi; i++) if (xf[i] > xf[xPeakI]) xPeakI = i;
  const xfactor: XFactor | null =
    xfTop > 12
      ? { topDeg: xfTop, peakDeg: xf[xPeakI], peakT: times[xPeakI], stretchPct: ((xf[xPeakI] - xfTop) / xfTop) * 100 }
      : null;

  return { sequence, xfactor };
}

// Gate for long-video windows: did this segment actually contain a swing?
export function swingQuality(frames: Frame[], phases: Phases, fps: number): Quality {
  const n = frames.length;
  const span = Math.max(1, phases.finish - phases.address + 1);
  let det = 0;
  for (let i = phases.address; i <= phases.finish; i++) if (frames[i]) det++;
  // Loosened from 0.4: a small/occluded golfer at a range legitimately drops below
  // 40% detected frames; detectPhases already interpolates gaps and the derived
  // analyses (speed/sequence) suppress garbage via their own validity checks.
  if (det / span < 0.3) return { ok: false, reason: "body tracking too patchy" };
  const back = (phases.top - phases.address) / fps;
  const down = (phases.impact - phases.top) / fps;
  // Backswing ceiling raised to 6s so a slow-mo (120/240fps) clip — where the whole
  // swing plays back stretched — isn't rejected. The downswing ceiling is RELATIVE
  // (a real downswing is quicker than the backswing) so it's slow-mo-invariant, but
  // ABSOLUTELY CAPPED at 3s: a mislocated 'top' inflates `back`, and without the cap that
  // would loosen this gate onto the exact non-swing it should reject. The real backstop for
  // a low-energy non-swing is the hand-rise check below, not this clause.
  if (back < 0.25 || back > 6.0) return { ok: false, reason: "no clear backswing" };
  if (down < 0.06 || down > Math.min(3.0, Math.max(1.3, back * 0.95)))
    return { ok: false, reason: "no clear downswing" };
  const hy = new Array<number>(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const f = frames[i];
    if (f) hy[i] = (f[L_WRIST].y + f[R_WRIST].y) / 2;
  }
  const sig = smooth(interpNaN(hy), 5);
  const scale = bodyHeight(nearest(frames, phases.address));
  // Loosened from 0.22: down-the-line wrist occlusion + the 5-wide smoother + NaN
  // interpolation systematically under-measure the top-of-backswing rise. 0.16 of
  // body height is still a clearly upward hand path a stationary person can't fake.
  const rise = (sig[phases.address] - sig[phases.top]) / scale;
  if (rise < 0.16) return { ok: false, reason: "hands never rose like a swing" };
  // Confidence: require clean tracking, a clear rise, and real swing tempo — backswing
  // distinctly longer than downswing (~2-3:1). That ratio test is scale-invariant (slow-mo
  // still reads high) and, unlike `down < back`, isn't auto-satisfied when a mislocated top
  // balloons `back`: a down≈back motion (waggle / walk-up / bad top) reads LOW even when both
  // times are large. Low-confidence makes the UI hedge and drop the prescriptive drills.
  const confidence: "high" | "low" = det / span >= 0.4 && rise >= 0.22 && back > down * 1.5 ? "high" : "low";
  return { ok: true, confidence };
}

/**
 * MediaPipe gives x as a share of the picture's width and y as a share of its height, so on a
 * portrait clip a sideways centimetre counts for 1.8 upright ones. Put both (and z, which
 * follows x) in the same unit before measuring anything. `aspect` is width / height.
 */
export function squared(frames: Frame[], aspect: number): Frame[] {
  if (aspect === 1) return frames;
  return frames.map((f) => f && f.map((p) => ({ ...p, x: p.x * aspect, ...(p.z === undefined ? null : { z: p.z * aspect }) })));
}

const handsOf = (frames: Frame[], ts: number[]) =>
  frames.map((f, i) => ({
    t: ts[i],
    x: f ? (f[L_WRIST].x + f[R_WRIST].x) / 2 : NaN,
    y: f ? (f[L_WRIST].y + f[R_WRIST].y) / 2 : NaN,
  }));

/** The key frames, moved off standing still and refined against the raw hands. */
function findTurns(frames: Frame[], ts: number[]): { phases: Phases; times: Turns } {
  const rough = detectPhases(frames);
  const hands = handsOf(frames, ts);
  // Five-frame smoothing rounds a fast turn off to one side; the real one is a frame or two away.
  const around = (i: number, sign: number) => {
    let best = i;
    for (let j = Math.max(1, i - 2); j <= Math.min(frames.length - 1, i + 2); j++)
      if (frames[j] && (!frames[best] || sign * hands[j].y > sign * hands[best].y)) best = j;
    return best;
  };
  const top = around(rough.top, -1);
  const impact = around(rough.impact, 1);
  if (!(rough.address < top && top < impact && impact <= rough.finish))
    return { phases: rough, times: { address: ts[rough.address], top: ts[rough.top], impact: ts[rough.impact] } };
  const times = placeTurns(hands, { address: rough.address, top, impact }, bodyHeight(nearest(frames, rough.address)));
  let address = 0;
  for (let i = 0; i < top; i++) if (Math.abs(ts[i] - times.address) < Math.abs(ts[address] - times.address)) address = i;
  return { phases: { address, top, impact, finish: rough.finish }, times };
}

export function analyzeSwing(raw: Frame[], fps: number, times?: number[], aspect = 1, found?: { phases: Phases; times: Turns }): Analysis {
  const frames = squared(raw, aspect);
  const det = frames.filter(Boolean).length;
  const ts = times && times.length === frames.length ? times : frames.map((_, i) => i / fps);
  const { phases, times: at } = found ?? findTurns(frames, ts);
  const quality = swingQuality(frames, phases, fps);
  if (quality.ok && blind(handsOf(frames, ts), at)) quality.confidence = "low";
  const metrics = computeMetrics(frames, phases, fps);
  // Timed by the clock, between frames, and not by counting frames.
  metrics.backswingS = at.top - at.address;
  metrics.downswingS = at.impact - at.top;
  metrics.tempoRatio = metrics.downswingS > 0 ? metrics.backswingS / metrics.downswingS : NaN;
  const speed = computeSpeed(frames, ts, phases);
  const { sequence, xfactor } = computeSequence(frames, ts, phases, speed);
  return {
    phases,
    times: {
      ...at,
      finish: ts[phases.finish],
    },
    metrics,
    faults: flagFaults(metrics),
    notes: watchNotes(metrics),
    detectedPct: (100 * det) / frames.length,
    fps,
    speed,
    sequence,
    xfactor,
    quality,
    square: true,
  };
}
