// The opening of the front page: the sample golfer as a solid body, the sheet its club sweeps
// through the air, and the scroll that moves through both. Centimetres, x to the target, y up.
import { pose, POSE, type V } from "./demo";

const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: V, b: V): V => add(a, b, -1);
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const unit = (a: V): V => mul(a, 1 / (Math.hypot(...a) || 1));
const mix = (a: V, b: V, k: number): V => add(a, sub(b, a), k);

/** A ring of a solid: its middle, and half its width along two directions. */
type Ring = { c: V; u: V; v: V };
export type Solid = { at: number[]; index: number[] };

const AROUND = 20;

/** Skin over rings, rounded off at both ends. Six numbers a corner: where it is, and which way it faces. */
function skin(out: Solid, rings: Ring[], round = true) {
  const all: { r: Ring; tip: V; k: number }[] = [];
  const cap = (r: Ring, way: V) => {
    const deep = Math.min(Math.hypot(...r.u), Math.hypot(...r.v));
    return [0.98, 0.8, 0.5].map((s) => {
      const c = Math.sqrt(1 - s * s);
      return { r: { c: add(r.c, way, deep * s), u: mul(r.u, c), v: mul(r.v, c) }, tip: way, k: s };
    });
  };
  const n = rings.length;
  if (round) all.push(...cap(rings[0], unit(sub(rings[0].c, rings[1].c))));
  for (const r of rings) all.push({ r, tip: [0, 0, 0], k: 0 });
  if (round) all.push(...cap(rings[n - 1], unit(sub(rings[n - 1].c, rings[n - 2].c))).reverse());
  const base = out.at.length / 6;
  for (const { r, tip, k } of all) {
    const [uu, vv] = [dot(r.u, r.u) || 1, dot(r.v, r.v) || 1];
    for (let i = 0; i < AROUND; i++) {
      const a = (i / AROUND) * 2 * Math.PI;
      const p = add(add(r.c, r.u, Math.cos(a)), r.v, Math.sin(a));
      const side = unit(add(mul(r.u, Math.cos(a) / uu), r.v, Math.sin(a) / vv));
      out.at.push(...p, ...unit(add(mul(side, Math.sqrt(1 - k * k)), tip, k)));
    }
  }
  for (let j = 0; j < all.length - 1; j++)
    for (let i = 0; i < AROUND; i++) {
      const [a, b] = [base + j * AROUND + i, base + j * AROUND + ((i + 1) % AROUND)];
      out.index.push(a, b, a + AROUND, b, b + AROUND, a + AROUND);
    }
}

const spline = <T,>(l: T[], i: number, k: number, get: (v: T) => number) => {
  const [a, b, c, d] = [l[Math.max(0, i - 1)], l[i], l[i + 1], l[Math.min(l.length - 1, i + 2)]].map(get);
  return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)));
};

/** A limb through some points, thicker here and thinner there. */
function limb(out: Solid, dots: [V, number][], fine = 5) {
  const rings: Ring[] = [];
  let u: V = [0, 0, 1];
  const path: [V, number][] = [];
  for (let i = 0; i < dots.length - 1; i++)
    for (let s = 0; s < fine || (i === dots.length - 2 && s === fine); s++)
      path.push([[0, 1, 2].map((n) => spline(dots, i, s / fine, (d) => d[0][n])) as V, spline(dots, i, s / fine, (d) => d[1])]);
  path.forEach(([c, r], i) => {
    const way = unit(sub(path[Math.min(path.length - 1, i + 1)][0], path[Math.max(0, i - 1)][0]));
    // Carried along from ring to ring, so that the skin never twists.
    let next = sub(u, mul(way, dot(u, way)));
    if (Math.hypot(...next) < 0.1) next = cross(way, [1, 0, 0]);
    u = unit(next);
    rings.push({ c, u: mul(u, r), v: mul(cross(way, u), r) });
  });
  skin(out, rings);
}

/** An egg, from its middle and three half axes. */
const ball = (out: Solid, c: V, u: V, v: V, w: V) =>
  skin(out, Array.from({ length: 13 }, (_, i) => {
    const a = (Math.PI * (0.02 + (0.96 * i) / 12)) - Math.PI / 2;
    return { c: add(c, w, Math.sin(a)), u: mul(u, Math.cos(a)), v: mul(v, Math.cos(a)) };
  }), false);

/** Square to the swing plane at the ball, away from the feet: the way the toe of the club points. */
const TOE: V = [0, 0.47, 0.88];

/** The golfer as soft shapes that melt into each other: a capsule each, from one ball to another. */
type Bone = { a: V; ra: number; b: V; rb: number };
/** Which of `bones` are what, in order. The painter counts on it. */
export const PARTS = { shirt: 6, trousers: 5, skin: 6, white: 5 };

export function bones(t: number) {
  const p = pose(t);
  const facing = cross(p.shoulders, p.spine);
  const seat = mix(p.lh, p.rh, 0.5);
  const waist = add(mix(seat, p.chest, 0.42), facing, 0.5);
  const waistWay = unit(mix(p.hips, p.shoulders, 0.45));
  const ribs = add(mix(seat, p.chest, 0.78), facing, 1);
  const bone = (a: V, ra: number, b: V, rb: number): Bone => ({ a, ra, b, rb });

  // The face stays on the ball until the shoulders pull it round.
  const look = unit(mix([0, -0.35, 1], facing, Math.min(1, Math.max(0, (t - 1.2) / 0.35)) * 0.85));
  const up = unit(sub(p.spine, mul(look, dot(p.spine, look))));
  const side = cross(up, look);
  const skull = add(add(p.head, up, 2.5), look, -1.2);
  const shoe = (ankle: V, toe: V) => {
    const back = unit(sub(ankle, toe));
    const heel = add(ankle, back, 2.5);
    return bone([heel[0], Math.max(3.4, heel[1] - 3.2), heel[2]], 3.9, toe, 3);
  };
  const grip = unit(sub(p.tip, p.hand));
  const hem = mix(seat, p.chest, 0.2);
  const shapes: Bone[] = [
    // a loose shirt
    bone(add(p.chest, p.shoulders, 12.5), 7.4, add(p.chest, p.shoulders, -12.5), 7.4),
    bone(add(ribs, p.shoulders, 6.6), 11, add(waist, waistWay, 5.4), 10.2),
    bone(add(ribs, p.shoulders, -6.6), 11, add(waist, waistWay, -5.4), 10.2),
    bone(add(hem, p.hips, 5.2), 10.6, add(hem, p.hips, -5.2), 10.6),
    bone(p.ls, 6.7, mix(p.ls, p.le, 0.62), 6.3),
    bone(p.rs, 6.7, mix(p.rs, p.re, 0.62), 6.3),
    // trousers
    bone(add(seat, p.hips, 5), 10.6, add(seat, p.hips, -5), 10.6),
    bone(p.lh, 9.8, p.lk, 7.3),
    bone(p.rh, 9.8, p.rk, 7.3),
    bone(p.lk, 7.3, mix(p.lk, p.la, 0.92), 5.9),
    bone(p.rk, 7.3, mix(p.rk, p.ra, 0.92), 5.9),
    // skin
    bone(p.chest, 5.4, mix(p.chest, p.head, 0.72), 4.9),
    bone(add(p.head, look, 1.6), 6.4, skull, 8.4),
    bone(mix(p.ls, p.le, 0.5), 5, p.le, 4.3),
    bone(mix(p.rs, p.re, 0.5), 5, p.re, 4.3),
    bone(p.le, 4.3, mix(p.le, p.hand, 0.92), 3),
    bone(p.re, 4.3, mix(p.re, p.hand, 0.92), 3),
    // white: the shoes, the gloves, the cap and its peak
    shoe(p.la, p.lt),
    shoe(p.ra, p.rt),
    bone(add(p.hand, grip, -3), 3.9, add(p.hand, grip, 5), 3.7),
    bone(add(skull, up, 1.6), 8.9, add(skull, up, 1.5), 8.9),
    bone(add(add(skull, up, 1.6), look, 6), 0.8, add(add(skull, up, 2.6), look, 13.5), 0.7),
  ];
  return { shapes, side, up, brow: add(skull, up, 1.2), hem: add(hem, p.spine, -5.5), spine: p.spine };
}

/** The same body as a rough mesh, `more` centimetres larger all over: where to look for it, and what its shadow is. */
export function bodySolid(t: number, more = 0): Solid {
  const out: Solid = { at: [], index: [] };
  const { shapes, side } = bones(t);
  shapes.forEach(({ a, ra, b, rb }, i) => {
    if (i === shapes.length - 1) {
      // the peak of the cap is a flat thing
      for (const k of [-5, 0, 5]) limb(out, [[add(a, side, k), ra + more], [add(b, side, k * 0.8), rb + more]], 1);
      return;
    }
    const long = sub(b, a);
    if (Math.hypot(...long) < 1) return ball(out, a, [ra + more, 0, 0], [0, 0, ra + more], [0, ra + more, 0]);
    limb(out, [[a, ra + more], [b, rb + more]], 1);
  });
  return out;
}

export function clubSolid(t: number): Solid {
  const { hand, tip } = pose(t);
  const out: Solid = { at: [], index: [] };
  const way = unit(sub(tip, hand));
  const face = unit(cross(way, TOE));
  limb(out, [[add(hand, way, -9), 1.5], [add(hand, way, 17), 1.25]], 1);
  limb(out, [[add(hand, way, 17), 0.8], [tip, 0.65]], 1);
  ball(out, add(add(tip, TOE, 3.4), way, 0.6), mul(TOE, 5.8), mul(face, 1.5), mul(way, 3.3));
  return out;
}

/** The ball: where the club meets it, then away towards the target. */
export function ballSolid(since: number): Solid {
  const out: Solid = { at: [], index: [] };
  const c = add(BALL, [1, 0.32, 0.06], Math.max(0, since) * 1500);
  ball(out, c, [2.6, 0, 0], [0, 0, 2.6], [0, 2.6, 0]);
  return out;
}
export const BALL: V = (() => {
  const { tip } = pose(POSE.impact);
  return [tip[0] + 3, 2.6, tip[2] + 3];
})();

/** The air the club went through: for every moment, a line from below the grip to the clubhead. */
export function sheet(per = 300): Solid & { stride: number } {
  const at: number[] = [];
  const index: number[] = [];
  const n = Math.round(POSE.finish * per);
  const edge = Array.from({ length: n + 1 }, (_, i) => {
    const { hand, tip } = pose(i / per);
    return { from: mix(hand, tip, 0.22), tip };
  });
  edge.forEach(({ from, tip }, i) => {
    const [a, b] = [edge[Math.max(0, i - 1)], edge[Math.min(n, i + 1)]];
    const facing = unit(cross(sub(tip, from), sub(b.tip, a.tip)));
    at.push(...from, ...facing, 0, i / per, ...tip, ...facing, 1, i / per);
    if (i < n) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  });
  return { at, index, stride: 8 };
}

/** Column by column, as the graphics card wants it. */
export type Matrix = number[];
export type View = { yaw: number; pitch: number; far: number; look: V; shiftX: number; shiftY: number };

export function camera({ yaw, pitch, far, look, shiftX, shiftY }: View, aspect: number): Matrix {
  const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
  const back: V = [sy * cp, sp, cy * cp];
  const right: V = [cy, 0, -sy];
  const up = cross(back, right);
  const eye = add(look, back, far);
  const f = 1 / Math.tan((28 * Math.PI) / 360);
  const [near, end] = [50, 6000];
  const [a, b] = [(end + near) / (near - end), (2 * end * near) / (near - end)];
  const row = (v: V, k: number, shift: number) => [0, 1, 2].map((n) => v[n] * k - back[n] * shift).concat(-dot(v, eye) * k + dot(back, eye) * shift);
  const [x, y] = [row(right, f / aspect, shiftX), row(up, f, shiftY)];
  const z = [...mul(back, a), -a * dot(back, eye) + b];
  const w = [...mul(back, -1), dot(back, eye)];
  return [0, 1, 2, 3].flatMap((n) => [x[n], y[n], z[n], w[n]]);
}

/** Where a point lands on the screen, from 0 to 1 across and down. */
export function project(m: Matrix, [x, y, z]: V): [number, number] {
  const at = (n: number) => m[n] * x + m[n + 4] * y + m[n + 8] * z + m[n + 12];
  return [0.5 + at(0) / at(3) / 2, 0.5 - at(1) / at(3) / 2];
}

// ---------- the scroll ----------
/** Where each part of the story starts, as a share of the scroll. */
export const BEATS = { open: 0, back: 0.11, down: 0.42, strike: 0.6, finding: 0.79 };

const ease = (k: number) => k * k * (3 - 2 * k);
/** A smooth way through [scroll, value] pairs. */
export function along(keys: [number, number][], p: number): number {
  if (p <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [[a, x], [b, y]] = [keys[i - 1], keys[i]];
    if (p <= b) return x + (y - x) * ease((p - a) / (b - a));
  }
  return keys[keys.length - 1][1];
}

const line = (keys: [number, number][], p: number) => {
  const i = Math.max(1, keys.findIndex(([a]) => p <= a));
  const [[a, x], [b, y]] = p >= keys[keys.length - 1][0] ? [keys[keys.length - 1], keys[keys.length - 1]] : [keys[i - 1], keys[i]];
  return b > a ? x + ((y - x) * Math.min(1, Math.max(0, (p - a) / (b - a)))) : y;
};

/** The moment of the swing at a point of the scroll. Even while it swings, so the scroll sets the pace. */
export const momentAt = (p: number) =>
  line([[0, POSE.finish], [0.1, 0], [0.15, 0], [0.37, POSE.top], [0.42, POSE.top], [0.6, POSE.impact], [0.68, POSE.impact + 0.02], [0.8, POSE.finish], [0.83, POSE.finish], [0.9, POSE.top], [1, POSE.top]], p);
export const yawAt = (p: number) => along([[0, -0.34], [0.12, 0.1], [0.38, -0.95], [0.6, -0.12], [0.72, 0.5], [0.8, 0.3], [0.9, 0], [1, 0]], p);
export const pitchAt = (p: number) => along([[0, 0.1], [0.12, 0.04], [0.38, 0.2], [0.6, 0.03], [0.72, 0.14], [0.9, 0.02], [1, 0.02]], p);
/** The orange that spreads from the ball, then the daylight that follows it, each as a share of the screen. */
export const floodAt = (p: number) => ({ on: along([[0.6, 0], [0.655, 1]], p), off: along([[0.735, 0], [0.79, 1]], p) });
/** The earlier body and the gap between the two heads. */
export const ghostAt = (p: number) => along([[0.87, 0], [0.92, 1]], p);
