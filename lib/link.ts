// A swing small enough to fit in a link. What travels is the drawing and its timing: where the
// grip was, which way the club pointed, and a dozen poses of the figure. No picture, no name,
// and nothing kept on a server: the link is the only copy.
import { L_ANK, L_HIP, L_SH, L_WRIST, NOSE, R_ANK, R_HIP, R_SH, R_WRIST } from "./analysis";
import { clubLine, develop, evenly, glide, LIVE_STEP, toBody, type Body, type Marks, type P, type Plate } from "./plate";

/** A swing with nothing behind it but its picture and its four moments. */
export type Drawn = { plate: Plate; times: Marks; ratio: number; /** the camera was slow */ rough: boolean };

const VERSION = 1;
/** How many steps the way back, the way down and the way through are cut into. The way down is the quick one. */
const CLUB_CUTS = [10, 9, 9];
const BODY_CUTS = [4, 4, 3];
const MAX_S = 6;
const UPPER = [NOSE, L_SH, R_SH, 13, 14, L_HIP, R_HIP];
const LOWER = [25, 26, L_ANK, R_ANK];

const knots = (t: Marks, cuts: number[]) => {
  const ends = [t.address, t.top, t.impact, t.finish];
  return [t.address, ...cuts.flatMap((n, k) => Array.from({ length: n }, (_, i) => ends[k] + ((ends[k + 1] - ends[k]) * (i + 1)) / n))];
};

/** Numbers of a fixed range, packed bit by bit. */
class Bits {
  private at = 0;
  constructor(public bytes: Uint8Array) {}
  put(v: number, n: number) {
    for (let i = n - 1; i >= 0; i--, this.at++) if ((v >> i) & 1) this.bytes[this.at >> 3] |= 128 >> (this.at & 7);
  }
  take(n: number) {
    let v = 0;
    for (let i = 0; i < n; i++, this.at++) v = (v << 1) | ((this.bytes[this.at >> 3] >> (7 - (this.at & 7))) & 1);
    return v;
  }
  putIn(v: number, lo: number, hi: number, n: number) {
    const top = 2 ** n - 1;
    this.put(Math.round(Math.min(1, Math.max(0, (v - lo) / (hi - lo))) * top), n);
  }
  takeIn(lo: number, hi: number, n: number) {
    return lo + (this.take(n) / (2 ** n - 1)) * (hi - lo);
  }
}

const count = (l: number[]) => l.reduce((a, b) => a + b, 1);
const sizeOf = (legs: boolean) =>
  Math.ceil((8 + 3 * 12 + count(CLUB_CUTS) * 36 + count(BODY_CUTS) * (UPPER.length + (legs ? LOWER.length : 0)) * 18) / 8);

function joints(b: Body, legs: boolean): P[] {
  const [rs, ls, lh, rh] = b.torso;
  const up = [b.head, ls, rs, b.arms[0][1], b.arms[1][1], lh, rh];
  return legs ? [...up, b.limbs[0][1], b.limbs[1][1], b.limbs[0][2], b.limbs[1][2]] : up;
}

/** A slow camera leaves holes. The nearest moment that was seen stands in, if it is near enough. */
function near(plate: Plate, t: number) {
  for (let off = 0; off <= 0.2; off += 0.01) {
    const v = plate.at(t - off) ?? plate.at(t + off);
    if (v?.line) return v;
  }
  return null;
}

/** Lengths, in seconds, that a link can carry and a swing can have. The writer and the reader share it. */
const likely = (back: number, down: number, on: number) => back >= 0.15 && back <= MAX_S && down >= 0.04 && down <= 2 && on >= 0.05 && on <= MAX_S;

/** Packs a pretend swing. Null when part of it was never seen, or it is no swing. */
export function pack(plate: Plate, t: Marks, rough: boolean): string | null {
  const steps = [t.top - t.address, t.impact - t.top, t.finish - t.impact].map((s) => Math.round((s / MAX_S) * 4095) * (MAX_S / 4095));
  if (!likely(steps[0], steps[1], steps[2])) return null;
  const bodies = knots(t, BODY_CUTS).map((x) => near(plate, x)?.body);
  const lines = knots(t, CLUB_CUTS).map((x) => near(plate, x)?.line);
  if (bodies.some((b) => !b) || lines.some((l) => !l)) return null;
  const legs = !bodies[0]!.guess;
  const w = new Bits(new Uint8Array(sizeOf(legs)));
  w.put(VERSION, 4);
  w.put(legs ? 1 : 0, 1);
  w.put(rough ? 1 : 0, 1);
  w.put(0, 2);
  for (const s of [t.top - t.address, t.impact - t.top, t.finish - t.impact]) w.putIn(s, 0, MAX_S, 12);
  let a = 0;
  lines.forEach((l, i) => {
    const [h, tip] = l!;
    const raw = Math.atan2(tip[1] - h[1], tip[0] - h[0]);
    a = i ? raw + 2 * Math.PI * Math.round((a - raw) / (2 * Math.PI)) : raw;
    w.putIn(h[0], -1, 1, 12);
    w.putIn(h[1], -1.5, 0.5, 12);
    w.putIn(a, -12, 12, 12);
  });
  for (const b of bodies)
    for (const [x, y] of joints(b!, legs)) {
      w.putIn(x, -0.8, 0.8, 9);
      w.putIn(y, -1.3, 0.1, 9);
    }
  return btoa(String.fromCharCode(...w.bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Opens a link. Anything that isn't a swing comes back as null. */
export function unpack(code: string | null | undefined): Drawn | null {
  if (!code || code.length > 1000 || !/^[\w-]+$/.test(code)) return null;
  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(code.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const r = new Bits(bytes);
  if (bytes.length < 1 || r.take(4) !== VERSION) return null;
  const legs = r.take(1) === 1;
  const rough = r.take(1) === 1;
  r.take(2);
  if (bytes.length !== sizeOf(legs)) return null;
  const [back, down, on] = [0, 0, 0].map(() => r.takeIn(0, MAX_S, 12));
  if (!likely(back, down, on)) return null;
  const times: Marks = { address: 0, top: back, impact: back + down, finish: back + down + on };

  const clubT = knots(times, CLUB_CUTS);
  const club = glide(clubT, clubT.map(() => [r.takeIn(-1, 1, 12), r.takeIn(-1.5, 0.5, 12), r.takeIn(-12, 12, 12)]));
  const names = legs ? [...UPPER, ...LOWER] : UPPER;
  const bodyT = knots(times, BODY_CUTS);
  const pose = glide(bodyT, bodyT.map(() => names.flatMap(() => [r.takeIn(-0.8, 0.8, 9), r.takeIn(-1.3, 0.1, 9)])));
  const at: Plate["at"] = (t) => {
    const line = clubLine(club(t));
    const v = pose(t);
    const p: Record<number, P> = Object.fromEntries(names.map((n, i) => [n, [v[2 * i], v[2 * i + 1]]]));
    p[L_WRIST] = p[R_WRIST] = line[0];
    return { line, body: toBody(p, legs) };
  };
  const when = evenly(0, times.finish);
  return { plate: develop(at, times, when, when, { step: LIVE_STEP, of: "pretend" }), times, ratio: back / down, rough };
}

/** The same swing from the other side, for laying a left-hander over a right-hander. */
export function flip({ plate, ...rest }: Drawn): Drawn {
  const m = ([x, y]: P): P => [-x, y];
  const line = (l: [P, P]): [P, P] => [m(l[0]), m(l[1])];
  const body = (b: Body): Body => ({
    head: m(b.head),
    hands: m(b.hands),
    torso: b.torso.map(m),
    limbs: b.limbs.map((l) => l.map(m)),
    arms: b.arms.map((l) => l.map(m)),
    guess: b.guess?.map((l) => l.map(m)),
    feet: b.feet?.map((l) => l.map(m)),
  });
  return {
    ...rest,
    plate: {
      ...plate,
      flashes: plate.flashes.map((f) => ({ ...f, line: line(f.line) })),
      strike: plate.strike && { ...plate.strike, line: line(plate.strike.line) },
      box: { ...plate.box, x: -plate.box.x - plate.box.w },
      at: (t) => {
        const v = plate.at(t);
        return v && { body: body(v.body), line: v.line && line(v.line) };
      },
    },
  };
}

/** Which side the hands go back to: -1 or 1. */
export const sideOf = (plate: Plate, top: number) => Math.sign((plate.at(top)?.body.hands[0] ?? 0) - (plate.at(plate.start)?.body.hands[0] ?? 0)) || 1;

/** How one swing went next to another: the rhythm first, then how long it took to reach the ball. */
export function against(mine: Times, theirs: Times): { en: string; zh: string } {
  const gap = mine.back / mine.down - theirs.back / theirs.down;
  // Two readings can each be a couple of tenths out, so less than this is no difference.
  if (Math.abs(gap) > 0.35) {
    // A ratio has two halves. Name the one that made the difference.
    const back = Math.abs(Math.log(mine.back / theirs.back)) >= Math.abs(Math.log(mine.down / theirs.down));
    if (gap < 0) return back ? { en: "Shorter going back.", zh: "你上杆更短。" } : { en: "Slower coming down.", zh: "你下杆更慢。" };
    return back ? { en: "Longer going back.", zh: "你上杆更长。" } : { en: "Quicker coming down.", zh: "你下杆更快。" };
  }
  const pace = (mine.back + mine.down) / (theirs.back + theirs.down);
  if (pace < 0.88) return { en: "Same rhythm, quicker.", zh: "节奏一样，你更快。" };
  if (pace > 1.14) return { en: "Same rhythm, slower.", zh: "节奏一样，你更慢。" };
  return { en: "In step.", zh: "完全合拍。" };
}

/** Seconds going back and coming down. */
export type Times = { back: number; down: number };
export const timesOf = ({ address, top, impact }: Marks): Times => ({ back: top - address, down: impact - top });
