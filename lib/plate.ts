// The swing as one multi-flash photograph: the camera stays open, a light fires at even
// steps, and every flash leaves one line where the club was. Even steps in time mean the
// gaps between lines are speed, which is the whole reason to draw it.
import { headEnds, L_ANK, L_HIP, L_SH, L_WRIST, NOSE, R_ANK, R_HIP, R_SH, R_WRIST, type Analysis, type Frame, type LM } from "./analysis";

export type P = [number, number];
/** A body in units of its own height: feet at y = 0, up is negative. */
export type Body = { head: P; /** ankle to toe, where the toes were seen */ feet?: P[][]; torso: P[]; limbs: P[][]; arms: P[][]; hands: P; /** legs the camera never saw, drawn pale */ guess?: P[][] };
export type Part = "back" | "down" | "through";
export type Flash = { t: number; part: Part; line: [P, P] };
export type Plate = {
  start: number;
  end: number;
  /** seconds between flashes */
  step: number;
  /** lines are the shaft, or the arms when the club could not be traced, or a pretend club */
  of: "club" | "arms" | "pretend";
  flashes: Flash[];
  strike: Flash | null;
  box: { x: number; y: number; w: number; h: number };
  at: (t: number) => { body: Body; line: [P, P] | null } | null;
  /** the body at the two frames that the head's travel was measured between, sideways and up */
  ends?: { sway: [Body, Body] | null; lift: [Body, Body] | null };
};
export type Track = { frames: Frame[]; times: number[]; width: number; height: number };

const L_ELB = 13, R_ELB = 14, L_KNEE = 25, R_KNEE = 26;
const USED = [NOSE, L_SH, R_SH, L_ELB, R_ELB, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANK, R_ANK];
/** Longest hole in the track that a body may be drawn across, in seconds. */
const MAX_GAP = 0.1;

/** A pretend swing is caught live, often by a slow camera, and drawn at even steps in between. */
const LIVE_GAP = 0.15;
export const LIVE_STEP = 1 / 60;
const CLUB = 0.46;

const mix = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const mid = (a: P, b: P) => mix(a, b, 0.5);

/** Where a body stands in a picture, in pixels: its height, and the ground between its feet. */
export type Stance = { tall: number; footY: number; midX: number; legs: boolean };

/** A laptop camera rarely sees the feet. Then the height comes from head to hip, and no legs are drawn. */
export function stance(f: LM[], width: number, height: number, legs = legsSeen(f)): Stance {
  const mx = (a: number, b: number) => ((f[a].x + f[b].x) / 2) * width;
  if (legs) {
    const footY = Math.max(f[L_ANK].y, f[R_ANK].y) * height;
    return { legs, footY, midX: mx(L_ANK, R_ANK), tall: (footY - f[NOSE].y * height) * 1.08 };
  }
  const hipY = ((f[L_HIP].y + f[R_HIP].y) / 2) * height;
  const tall = (hipY - f[NOSE].y * height) / 0.41;
  return { legs, footY: hipY + 0.51 * tall, midX: mx(L_HIP, R_HIP), tall };
}

export const legsSeen = (f: LM[]) =>
  [L_KNEE, R_KNEE, L_ANK, R_ANK].every((n) => (f[n].visibility ?? 1) > 0.4 && f[n].y < 1.02);

/** Straight legs down to the ground, for a body seen only from the waist up. */
const guessLegs = (l: P, r: P): P[][] => {
  const out = Math.sign(l[0] - r[0]) || 1;
  return [
    [l, [l[0] + out * 0.02, l[1] / 2], [l[0] + out * 0.045, -0.03]],
    [r, [r[0] - out * 0.02, r[1] / 2], [r[0] - out * 0.045, -0.03]],
  ];
};

/** The drawn figure, from the joints it is made of. */
export function toBody(p: Record<number, P>, legs = true): Body {
  return {
    head: p[NOSE],
    hands: mid(p[L_WRIST], p[R_WRIST]),
    torso: [p[R_SH], p[L_SH], p[L_HIP], p[R_HIP]],
    limbs: legs
      ? [
          [p[L_HIP], p[L_KNEE], p[L_ANK]],
          [p[R_HIP], p[R_KNEE], p[R_ANK]],
        ]
      : [],
    guess: legs ? undefined : guessLegs(p[L_HIP], p[R_HIP]),
    arms: [
      [p[L_SH], p[L_ELB], p[L_WRIST]],
      [p[R_SH], p[R_ELB], p[R_WRIST]],
    ],
  };
}

/** The line of the arms, from between the shoulders to the hands. */
const reachOf = (b: Body): P => {
  const chest = mid(b.arms[0][0], b.arms[1][0]);
  return [b.hands[0] - chest[0], b.hands[1] - chest[1]];
};

/** With no club in the hands, a line of a club's length carries straight on from the arms. */
export function pretendClub(b: Body): [P, P] {
  const [dx, dy] = reachOf(b);
  const k = CLUB / (Math.hypot(dx, dy) || 1);
  return [b.hands, [b.hands[0] + dx * k, b.hands[1] + dy * k]];
}

/** One frame where the tracker lost the hands puts them somewhere they can't have been. Skip over it. */
function calmHands(lines: [P, P][]): [P, P][] {
  return lines.map((l, i) => {
    const [a, b] = [lines[i - 1], lines[i + 1]];
    if (!a || !b) return l;
    const between: [P, P] = [mid(a[0], b[0]), mid(a[1], b[1])];
    const gone = Math.hypot(l[0][0] - between[0][0], l[0][1] - between[0][1]);
    const span = Math.hypot(b[0][0] - a[0][0], b[0][1] - a[0][1]);
    return gone > 0.1 + 0.6 * span ? between : l;
  });
}

/** The nearest run of values to `v` that goes the way of `sign`, turns round at `at`, and comes back. */
export function oneTurn(v: number[], w: number[], sign: number, at: number): number[] {
  // Pool neighbours that go the wrong way until none do.
  const rising = (l: number[], k: number[]) => {
    const pools: { sum: number; w: number; n: number }[] = [];
    l.forEach((x, i) => {
      pools.push({ sum: x * k[i], w: k[i], n: 1 });
      while (pools.length > 1 && pools.at(-2)!.sum / pools.at(-2)!.w > pools.at(-1)!.sum / pools.at(-1)!.w) {
        const b = pools.pop()!;
        const a = pools.at(-1)!;
        a.sum += b.sum;
        a.w += b.w;
        a.n += b.n;
      }
    });
    return pools.flatMap((p) => Array<number>(p.n).fill(p.sum / p.w));
  };
  const up = v.map((x) => x * sign);
  const back = rising(up.slice(0, at + 1), w.slice(0, at + 1));
  const down = rising(up.slice(at).reverse(), w.slice(at).reverse()).reverse();
  return [...back, ...down.slice(1)].map((x) => x * sign);
}

/**
 * The pretend club through a whole swing. A live camera gives a dozen to thirty uneven looks a
 * second, so the grip and the angle are steadied over neighbouring frames and then carried
 * smoothly from one to the next. Arms pointing at the camera look short and their angle is
 * mostly noise, so they count for less. And a club turns once: back until the top, then through.
 */
export function pretendPath(ts: number[], lines: [P, P][], reach: number[], top: number): (t: number) => [P, P] {
  lines = calmHands(lines);
  // The hands go back to one side and the club goes up on that side. Knowing which way it turns
  // settles what a slow camera leaves open: a quarter turn one way, or three quarters the other.
  const back = lines.filter((_, i) => ts[i] <= top).map(([h]) => h[0] - lines[0][0][0]);
  const way = back.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0) > 0 ? -1 : 1;
  const whole = 2 * Math.PI;
  let turn = 0;
  const raw = lines.map(([h, tip], i) => {
    let a = Math.atan2(tip[1] - h[1], tip[0] - h[0]);
    if (i) {
      const sign = ts[i] <= top ? way : -way;
      const ahead = (((sign * (a - turn)) % whole) + whole) % whole; // 0 to a full turn, the way it is going
      a = turn + sign * (ahead > 0.7 * whole ? ahead - whole : ahead);
    }
    turn = a;
    return [h[0], h[1], a];
  });
  const steady = (from: number[][], width: number, trust: number[]) =>
    from.map((_, i) => {
      const w = [0, 0, 0];
      const s = [0, 0, 0];
      from.forEach((v, j) => {
        const near = Math.exp(-(((ts[j] - ts[i]) / width) ** 2) / 2);
        v.forEach((x, n) => {
          const k = near * (n === 2 ? trust[j] : 1);
          w[n] += k;
          s[n] += x * k;
        });
      });
      return s.map((x, n) => x / w[n]);
    });
  const trust = reach.map((r) => 0.02 + r * r);
  const once = steady(raw, 0.035, trust);
  const furthest = once.reduce((m, v, i) => (Math.abs(ts[i] - top) < 0.12 && (m < 0 || way * v[2] > way * once[m][2]) ? i : m), -1);
  const angles = oneTurn(once.map((v) => v[2]), trust, way, Math.max(0, furthest));
  const calm = steady(once.map((v, i) => [v[0], v[1], angles[i]]), 0.03, trust);
  const at = glide(ts, calm);
  return (t) => clubLine(at(t));
}

/** A club from its grip and the way it points. */
export const clubLine = ([x, y, a]: number[]): [P, P] => [
  [x, y],
  [x + CLUB * Math.cos(a), y + CLUB * Math.sin(a)],
];

/** A smooth way through rows of numbers taken at uneven times. */
export function glide(ts: number[], rows: number[][]): (t: number) => number[] {
  const slope = (i: number, n: number) => {
    const [a, b] = [Math.max(0, i - 1), Math.min(ts.length - 1, i + 1)];
    return b > a ? (rows[b][n] - rows[a][n]) / (ts[b] - ts[a]) : 0;
  };
  return (t) => {
    let j = ts.findIndex((x) => x >= t);
    if (j < 0) j = ts.length - 1;
    const i = Math.max(0, j - 1);
    const len = ts[j] - ts[i];
    const u = len ? Math.min(1, Math.max(0, (t - ts[i]) / len)) : 0;
    return rows[0].map(
      (_, n) =>
        (1 + 2 * u) * (1 - u) ** 2 * rows[i][n] +
        u * (1 - u) ** 2 * len * slope(i, n) +
        u * u * (3 - 2 * u) * rows[j][n] +
        u * u * (u - 1) * len * slope(j, n)
    );
  };
}

// Toe positions are optional. Compact links only contain ankles.
function feet(f: LM[], g: LM[], pt: (p: LM) => P, k: number): P[][] | undefined {
  const both = [L_ANK, R_ANK].map((ankle) => [ankle, ankle + 4].map((n) => mix(pt(f[n]), pt(g[n]), k)));
  const sure = [L_ANK + 4, R_ANK + 4].every((n) => (f[n].visibility ?? 1) > 0.4 && (g[n].visibility ?? 1) > 0.4);
  return sure && both.every(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.16) ? both : undefined;
}

/** One tracked frame as a figure standing at `s`. */
export function bodyAt(f: LM[], width: number, height: number, s: Stance): Body {
  const pt = (p: LM): P => [(p.x * width - s.midX) / s.tall, (p.y * height - s.footY) / s.tall];
  const body = toBody(Object.fromEntries(USED.map((n) => [n, pt(f[n])])), s.legs);
  if (s.legs) body.feet = feet(f, f, pt, 0);
  return body;
}

export function makePlate(a: Analysis, src: Track, club: ({ x: number; y: number } | null)[] | "pretend" | null): Plate | null {
  const pretend = club === "pretend";
  const maxGap = pretend ? LIVE_GAP : MAX_GAP;
  const { frames, times, width, height } = src;
  const { address, top, finish } = a.times;
  if (!(finish > address)) return null;
  const seen = times.flatMap((t, i) => (frames[i] && t >= address - maxGap && t <= finish + maxGap ? [i] : []));
  if (seen.length < 4) return null;

  const legs = seen.filter((i) => legsSeen(frames[i]!)).length > seen.length / 2;
  const anchor = legs ? seen.find((i) => legsSeen(frames[i]!))! : seen[0];
  const { footY, midX, tall } = stance(frames[anchor]!, width, height, legs);
  if (!(tall > 0)) return null;
  const pt = (p: { x: number; y: number }): P => [(p.x * width - midX) / tall, (p.y * height - footY) / tall];

  const path = pretend ? null : (club as ({ x: number; y: number } | null)[] | null);
  const bodies = pretend ? seen.map((i) => bodyAt(frames[i]!, width, height, { footY, midX, tall, legs })) : [];
  const swung = pretend
    ? pretendPath(
        seen.map((i) => times[i]),
        bodies.map(pretendClub),
        bodies.map((b) => Math.min(1, Math.hypot(...reachOf(b)) / 0.25)),
        top
      )
    : null;
  const useClub = !!path && seen.filter((i) => path[i]).length > seen.length / 2;
  const at: Plate["at"] = (t) => {
    let hi = seen.findIndex((i) => times[i] >= t);
    if (hi < 0) hi = seen.length - 1;
    const j = seen[hi];
    const i = seen[Math.max(0, times[j] > t ? hi - 1 : hi)];
    const gap = times[j] - times[i];
    if (gap > maxGap || Math.abs(times[i] - t) > maxGap) return null; // no body where none was tracked
    const k = gap > 0 ? (t - times[i]) / gap : 0;
    const f = frames[i]!;
    const g = frames[j]!;
    const p = Object.fromEntries(USED.map((n) => [n, mix(pt(f[n]), pt(g[n]), k)])) as Record<number, P>;
    const hands = mid(p[L_WRIST], p[R_WRIST]);
    const c0 = path?.[i];
    const c1 = path?.[j];
    // Both hands belong on the pretend club, whichever of them the camera lost for a moment.
    if (swung) p[L_WRIST] = p[R_WRIST] = swung(t)[0];
    const body = toBody(p, legs);
    if (legs) body.feet = feet(f, g, pt, k);
    let line: [P, P] | null = null;
    if (swung) line = swung(t);
    else if (!useClub) line = [mid(p[L_SH], p[R_SH]), hands];
    else if (c0 && c1) line = [hands, mix(pt(c0), pt(c1), k)];
    return { line, body };
  };

  const inside = seen.filter((i) => times[i] >= address && times[i] <= finish);
  const when = pretend ? evenly(address, finish) : inside.map((i) => times[i]);
  const steps = inside.slice(1).map((i, k) => times[i] - times[inside[k]]).sort((x, y) => x - y);
  const ends = (axis: "x" | "y"): [Body, Body] | null => {
    const e = headEnds(frames, a.phases, axis)?.map((i) => at(times[i])?.body);
    return e?.[0] && e[1] ? [e[0], e[1]] : null;
  };
  const plate = develop(at, a.times, when, inside.map((i) => times[i]), {
    step: pretend ? LIVE_STEP : (steps[Math.floor(steps.length / 2)] ?? 0),
    of: pretend ? "pretend" : useClub ? "club" : "arms",
  });
  return { ...plate, ends: { sway: ends("x"), lift: ends("y") } };
}

export type Marks = { address: number; top: number; impact: number; finish: number };

/** The moments a pretend swing is drawn at. */
export const evenly = (from: number, to: number) =>
  Array.from({ length: Math.floor((to - from) / LIVE_STEP) + 1 }, (_, i) => from + i * LIVE_STEP);

/** Fires the flashes, and finds the sheet that holds them and every body in `stood`. */
export function develop(at: Plate["at"], { address, top, impact, finish }: Marks, when: number[], stood: number[], kind: Pick<Plate, "step" | "of">): Plate {
  const flash = (t: number): Flash | null => {
    const line = at(t)?.line;
    return line ? { t, line, part: t <= top ? "back" : t <= impact ? "down" : "through" } : null;
  };
  const flashes = when.flatMap((t) => flash(t) ?? []);
  const strike = flash(impact);
  const pts: P[] = [...flashes, ...(strike ? [strike] : [])].flatMap((f) => f.line);
  for (const t of stood) {
    const b = at(t)!.body;
    pts.push([b.head[0], b.head[1] - 0.08], ...b.limbs.flat(), ...(b.feet ?? []).flat(), ...(b.guess ?? []).flat(), ...b.arms.flat());
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const pad = 0.065;
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return {
    start: address,
    end: finish,
    ...kind,
    flashes,
    strike,
    box: { x, y, w: Math.max(...xs) + pad - x, h: Math.max(0.03, ...ys) + pad - y },
    at,
  };
}

/** A sheet that holds both. */
export function around(a: Plate["box"], b?: Plate["box"] | null): Plate["box"] {
  if (!b) return a;
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/**
 * A short mark along the shaft for every moment of the downswing, shrinking away as the club nears
 * the ball. They show which way the club was pointing without joining moments that were never seen.
 */
export function trace(plate: Plate): [P, P][] {
  if (plate.of === "arms") return [];
  const strike = plate.strike?.t ?? plate.end;
  let last: P | null = null;
  return plate.flashes
    .filter(({ part, line: [, tip] }) => {
      // At the top the club hardly moves, and a mark for each moment would be a smudge.
      if (part !== "down" || (last && Math.hypot(tip[0] - last[0], tip[1] - last[1]) < 0.05)) return false;
      last = tip;
      return true;
    })
    .map(({ t, line: [grip, tip] }) => [tip, mix(tip, grip, 0.22 * Math.max(0, Math.min(1, (strike - t) / 0.085)))]);
}

/** How fast the hands are going at each moment, as a share of their fastest. */
export function handPace(plate: Plate): (t: number) => number {
  const WIN = 0.025;
  const at = (t: number) => {
    const a = plate.at(Math.max(plate.start, t - WIN));
    const b = plate.at(Math.min(plate.end, t + WIN));
    if (!a || !b) return 0;
    const len = Math.min(plate.end, t + WIN) - Math.max(plate.start, t - WIN);
    return Math.hypot(b.body.hands[0] - a.body.hands[0], b.body.hands[1] - a.body.hands[1]) / len;
  };
  const top = Math.max(1e-6, ...plate.flashes.map((f) => at(f.t)));
  return (t) => Math.min(1, at(t) / top);
}
