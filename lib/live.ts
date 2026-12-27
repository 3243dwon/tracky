// Catches a swing as it happens in front of the camera, with nothing to press: the person is
// three metres from the screen. Stand still with both hands together and it is armed; when the
// hands go up, come down and carry on through, that was a swing.
import { analyzeSwing, L_HIP, L_SH, L_WRIST, R_HIP, R_SH, R_WRIST, type Analysis, type Frame, type LM } from "./analysis";
import { stance, type Track } from "./plate";

/** What the person has to do next. */
export type Cue = "enter" | "back" | "grip" | "still" | "swing" | "swinging";
export type Shape = { width: number; height: number };
export type Caught = { analysis: Analysis; track: Track; fps: number };

const KEEP = 8; // seconds of track held
const STILL_FOR = 0.45;
// All distances are shares of the person's height.
const STILL = 0.035;
const LEAVES = 0.07;
const UP = 0.2;
/** Fewer frames a second than this and the downswing is only three or four pictures. */
export const ROUGH_FPS = 20;

const inside = (p: LM, x: number, y: number) =>
  (p.visibility ?? 1) > 0.5 && p.x > -x && p.x < 1 + x && p.y > -y && p.y < 1 + y;

type Sample = { t: number; f: Frame; x: number; y: number };

export class Catcher {
  private past: Sample[] = [];
  private set: { x: number; y: number; tall: number } | null = null;
  private left = 0; // when the hands moved off; 0 while waiting
  private topY = Infinity;
  private lowT = 0;
  private lowY = -Infinity;
  private down = false;

  constructor(private shape: Shape) {}

  /** When the hands left the ball, while a swing is under way. */
  get since(): number | null {
    return this.left || null;
  }

  private rest() {
    this.set = null;
    this.left = 0;
    this.topY = Infinity;
    this.lowY = -Infinity;
    this.down = false;
  }

  push(f: Frame, t: number): { cue: Cue; caught?: Caught } {
    const { width, height } = this.shape;
    const x = f ? ((f[L_WRIST].x + f[R_WRIST].x) / 2) * width : NaN;
    const y = f ? ((f[L_WRIST].y + f[R_WRIST].y) / 2) * height : NaN;
    this.past.push({ t, f, x, y });
    while (this.past[0].t < t - KEEP) this.past.shift();
    if (this.left) return this.follow(t, y);

    if (!f) {
      this.rest();
      return { cue: "enter" };
    }
    if (![L_SH, R_SH].every((n) => inside(f[n], 0, 0))) {
      this.rest();
      return { cue: "enter" };
    }
    if (![L_HIP, R_HIP].every((n) => inside(f[n], 0, 0))) {
      this.rest();
      return { cue: "back" };
    }
    const { tall } = stance(f, width, height);
    const apart = Math.hypot((f[L_WRIST].x - f[R_WRIST].x) * width, (f[L_WRIST].y - f[R_WRIST].y) * height) / tall;
    const chest = ((f[L_SH].y + f[R_SH].y + f[L_HIP].y + f[R_HIP].y) / 4) * height;

    if (this.set) {
      const off = Math.hypot(x - this.set.x, y - this.set.y) / this.set.tall;
      if (off > LEAVES) {
        // Walk back to the last moment the hands were still where they started.
        const from = this.set;
        const home = this.past.findLast((s) => Math.hypot(s.x - from.x, s.y - from.y) / from.tall < STILL);
        this.left = home?.t ?? t;
        return this.follow(t, y);
      }
      return { cue: "swing" };
    }
    if (apart > 0.17 || y < chest) return { cue: "grip" };
    const recent = this.past.filter((s) => s.t >= t - STILL_FOR);
    const calm =
      t - this.past[0].t >= STILL_FOR &&
      recent.length > 3 &&
      recent.every((s) => s.f && Math.hypot(s.x - x, s.y - y) / tall < STILL);
    if (!calm) return { cue: "still" };
    this.set = { x, y, tall };
    return { cue: "swing" };
  }

  private follow(t: number, y: number): { cue: Cue; caught?: Caught } {
    const { y: y0, tall } = this.set!;
    const up = (v: number) => (y0 - v) / tall;
    const went = t - this.left;
    if (!Number.isNaN(y)) {
      if (!this.down) {
        this.topY = Math.min(this.topY, y);
        const rise = up(this.topY);
        if (rise >= UP && up(y) < rise * 0.45) this.down = true;
      }
      if (this.down && y >= this.lowY) {
        this.lowY = y;
        this.lowT = t;
      }
    }
    const gaveUp = !this.down && went > 3.5;
    const lost = this.past.filter((s) => s.t > t - 0.6).every((s) => !s.f);
    if (gaveUp || lost) {
      this.rest();
      return { cue: "still" };
    }
    // Through and slowing at the other side, or simply finished.
    const after = this.down ? t - this.lowT : 0;
    const last = this.past.filter((s) => s.f && s.t > t - 0.15);
    const slow = last.length > 1 && Math.hypot(last[0].x - last.at(-1)!.x, last[0].y - last.at(-1)!.y) / tall < 0.03;
    if (!this.down || !((up(y) > 0.15 && after > 0.2 && slow) || after > 0.9)) return { cue: "swinging" };
    const caught = this.read();
    this.rest();
    return caught ? { cue: "still", caught } : { cue: "still" };
  }

  private read(): Caught | null {
    const cut = this.past.filter((s) => s.t >= this.left - 0.4);
    const seen = cut.flatMap((s, i) => (s.f ? [i] : []));
    const between = (a: number, b: number) => seen.filter((i) => cut[i].t >= a && cut[i].t <= b);
    const lowest = (l: number[]) => l.reduce((m, i) => (cut[i].y > cut[m].y ? i : m), l[0]);
    const highest = (l: number[]) => l.reduce((m, i) => (cut[i].y < cut[m].y ? i : m), l[0]);
    const address = between(this.left, Infinity)[0];
    const impact = lowest(between(this.lowT, this.lowT));
    if (address === undefined || impact === undefined) return null;
    const top = highest(between(cut[address].t, cut[impact].t));
    const rest = seen.filter((i) => i > impact);
    if (!(address < top && top < impact) || !rest.length) return null;
    const phases = { address, top, impact, finish: highest(rest) };

    const times = cut.map((s) => s.t);
    const span = times[times.length - 1] - times[0];
    const fps = (times.length - 1) / span;
    const track = { frames: cut.map((s) => s.f), times, width: this.shape.width, height: this.shape.height };
    const analysis = analyzeSwing(track.frames, fps, times, this.shape.width / this.shape.height, phases);
    // Live frames are few and unevenly spaced, so the turns are placed between them, and the
    // swing is timed by the clock and not by counting frames.
    const turn = (i: number) => vertex(cut[i - 1], cut[i], cut[i + 1]);
    const at = { address: Math.min(this.start(cut), times[top] - 0.05), top: turn(top), impact: turn(impact), finish: times[phases.finish] };
    const back = at.top - at.address;
    const down = at.impact - at.top;
    if (back < 0.2 || down < 0.05 || down > 1.5) return null;
    Object.assign(analysis.times, at);
    Object.assign(analysis.metrics, { backswingS: back, downswingS: down, tempoRatio: back / down });
    return { analysis, track, fps };
  }

  /**
   * The first centimetres of a backswing are too slow to tell from standing still. Speeding up
   * evenly from rest covers four times the distance in twice the time, so the moment it began is
   * as long before the first mark as the first mark is before the second.
   */
  private start(cut: Sample[]): number {
    const { x, y, tall } = this.set!;
    const pass = (far: number) => {
      const i = cut.findIndex((s) => s.t >= this.left && Math.hypot(s.x - x, s.y - y) / tall > far);
      if (i < 1) return this.left;
      const [a, b] = [cut[i - 1], cut[i]].map((s) => Math.hypot(s.x - x, s.y - y) / tall);
      return b > a ? cut[i - 1].t + ((far - a) / (b - a)) * (cut[i].t - cut[i - 1].t) : cut[i].t;
    };
    const near = pass(0.03);
    return near - Math.min(0.3, Math.max(0, pass(0.12) - near));
  }
}

/** When a height that turns round between three samples actually turned. */
function vertex(a: Sample | undefined, b: Sample, c: Sample | undefined): number {
  if (!a || !c || Number.isNaN(a.y) || Number.isNaN(c.y)) return b.t;
  const s1 = (b.y - a.y) / (b.t - a.t);
  const s2 = (c.y - b.y) / (c.t - b.t);
  if (s1 === s2) return b.t;
  const [m1, m2] = [(a.t + b.t) / 2, (b.t + c.t) / 2];
  return Math.min(c.t, Math.max(a.t, m1 + (s1 / (s1 - s2)) * (m2 - m1)));
}
