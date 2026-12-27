// Catches a swing as it happens in front of the camera, with nothing to press: the person is
// three metres from the screen. Stand still with both hands together and it is armed; when the
// hands go up, come down and carry on through, that was a swing.
import { analyzeSwing, L_HIP, L_SH, L_WRIST, R_HIP, R_SH, R_WRIST, type Analysis, type Frame, type LM } from "./analysis";
import { stance, type Track } from "./plate";
import { blind, placeTurns } from "./timing";

/** What the person has to do next. */
export type Cue = "enter" | "back" | "grip" | "still" | "swing" | "swinging";
export type Shape = { width: number; height: number };
/** `missed` is a swing whose timing fell in a moment the tracker lost. */
export type Seen = { cue: Cue; caught?: Caught; missed?: boolean };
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
  private downT = 0;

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

  push(f: Frame, t: number): Seen {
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

  private follow(t: number, y: number): Seen {
    const { y: y0, tall } = this.set!;
    const up = (v: number) => (y0 - v) / tall;
    const went = t - this.left;
    if (!Number.isNaN(y)) {
      if (!this.down) {
        this.topY = Math.min(this.topY, y);
        const rise = up(this.topY);
        if (rise >= UP && up(y) < rise * 0.45) {
          this.down = true;
          this.downT = t;
        }
      }
      // Standing still at the bottom must not count as still going down.
      if (this.down && y > this.lowY + 0.002 * tall) {
        this.lowY = y;
        this.lowT = t;
      }
    }
    // A waggle goes out and comes home. Settled again, the wait for the real one starts over.
    if (!this.down && went > STILL_FOR && up(this.topY) < UP) {
      const rest = this.past.filter((s) => s.t >= t - STILL_FOR && s.f);
      const { x: x0 } = this.set!;
      if (rest.length > 3 && rest.every((s) => Math.hypot(s.x - x0, s.y - y0) / tall < STILL)) {
        const home = this.set;
        this.rest();
        this.set = home;
        return { cue: "swing" };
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
    if (!this.down || !((up(y) > 0.15 && after > 0.2 && slow) || after > 0.9 || t - this.downT > 2)) return { cue: "swinging" };
    const caught = this.read();
    this.rest();
    if (caught === "missed") return { cue: "still", missed: true };
    return caught ? { cue: "still", caught } : { cue: "still" };
  }

  /** A swing takes both hands to one side and out the other. Scratching your nose doesn't. */
  private across(cut: Sample[], seen: number[], p: { address: number; top: number; impact: number }): boolean {
    const { x, tall } = this.set!;
    const furthest = (l: number[]) => l.reduce((m, i) => (Math.abs(cut[i].x - x) > Math.abs(m) ? cut[i].x - x : m), 0) / tall;
    const back = furthest(seen.filter((i) => i >= p.address && i <= p.top));
    const through = furthest(seen.filter((i) => i > p.impact));
    const { width, height } = this.shape;
    const apart = seen
      .filter((i) => i >= p.address && i <= p.impact)
      .map((i) => Math.hypot((cut[i].f![L_WRIST].x - cut[i].f![R_WRIST].x) * width, (cut[i].f![L_WRIST].y - cut[i].f![R_WRIST].y) * height) / tall)
      .sort((a, b) => a - b);
    return back * through < 0 && Math.min(Math.abs(back), Math.abs(through)) > 0.07 && apart[apart.length >> 1] < 0.2;
  }

  private read(): Caught | "missed" | null {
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
    if (!this.across(cut, seen, phases)) return null;

    const times = cut.map((s) => s.t);
    const span = times[times.length - 1] - times[0];
    const fps = (times.length - 1) / span;
    const track = { frames: cut.map((s) => s.f), times, width: this.shape.width, height: this.shape.height };
    const at = placeTurns(cut, phases, this.set!.tall, this.set);
    const back = at.top - at.address;
    const down = at.impact - at.top;
    if (back < 0.2 || down < 0.05 || down > 1.5) return null;
    // It was a swing, but part of the timing happened out of sight. Better none than a wrong one.
    if (blind(cut, at)) return "missed";
    const analysis = analyzeSwing(track.frames, fps, times, this.shape.width / this.shape.height, { phases, times: at });
    return { analysis, track, fps };
  }
}
