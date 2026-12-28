// The golfer as a silhouette: limbs that narrow, a chest that turns, a neck, feet and hands,
// all worked out from the few joints a camera gives. Everything that draws a body draws this.
import type { Body, P } from "./plate";

/** One solid shape. `rim` is drawn first in the ground colour, so the shape reads over what is behind it. */
export type Shape = { d: string; rim?: string; /** how wide the rim is, if not RIM */ gap?: number; guess?: boolean };
/** How far the ground shows around an edge. */
export const RIM = 0.021;

type Dot = [P, number];
const n = (v: number) => v.toFixed(4);
const mix = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

/** The skin stretched round some circles. */
export function hull(dots: Dot[]): string {
  const STEPS = 28;
  const pts = dots.flatMap(([[x, y], r]) =>
    Array.from({ length: STEPS }, (_, i): P => [x + r * Math.cos((i * 2 * Math.PI) / STEPS), y + r * Math.sin((i * 2 * Math.PI) / STEPS)])
  );
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: P, a: P, b: P) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P[]) => {
    const out: P[] = [];
    for (const p of list) {
      while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return "M" + [...half(pts), ...half(pts.reverse())].map((p) => `${n(p[0])} ${n(p[1])}`).join("L") + "Z";
}

/** A chain of circles, each joined to the next. */
const chain = (dots: Dot[]) => dots.slice(1).map((b, i) => hull([dots[i], b])).join("");

/** The foot, pointing away from the other one. When the heel comes up the toe stays on the ground. */
function foot([x, y]: P, out: number): P {
  const down = Math.min(0.06, Math.max(0.012, -0.012 - y));
  return [x + out * Math.sqrt(0.066 ** 2 - down ** 2) * 0.62, y + down];
}

/** A cap, worn a little forward. */
function capOn([x, y]: P): Shape[] {
  const turn = (14 * Math.PI) / 180;
  const at = (a: number, b: number) => `${n(x + a * Math.cos(turn) - b * Math.sin(turn))} ${n(y + a * Math.sin(turn) + b * Math.cos(turn))}`;
  const dome = `M${at(-0.056, -0.004)}Q${at(-0.06, -0.074)} ${at(-0.004, -0.074)}Q${at(0.046, -0.074)} ${at(0.054, -0.026)}L${at(0.094, -0.018)}Q${at(0.103, -0.011)} ${at(0.088, -0.007)}Z`;
  return [{ d: dome }, { d: "", rim: `M${at(-0.012, -0.004)}L${at(0.058, -0.011)}`, gap: 0.007 }];
}

/** An iron's head, its neck at the origin and the shaft going straight up from it. */
export const IRON = "M-.007 -.024L.007 -.024L.013 -.005L.048 -.018Q.059 -.02 .057 -.005L.054 .009Q.05 .017 .036 .017L.003 .014Q-.007 .012 -.007 -.024Z";

/** The body in the order it is painted, furthest away first. */
export function figure(b: Body, cap = false): Shape[] {
  const [rs, ls, lh, rh] = b.torso;
  const [neck, seat] = [mix(rs, ls, 0.5), mix(rh, lh, 0.5)];
  const [chest, waist] = [mix(neck, seat, 0.3), mix(neck, seat, 0.68)];

  // Painted trailing leg first. Two legs that cross are told apart by a rim that starts below the hip.
  const legs = (b.guess ?? b.limbs).map(([hip, knee, ankle], i, both): Shape => {
    const out = Math.sign(ankle[0] - both[1 - i][2][0]) || 1;
    return {
      guess: !!b.guess,
      d: chain([[hip, 0.046], [knee, 0.033], [ankle, 0.021], [b.feet?.[i][1] ?? foot(ankle, out), 0.018]]),
      rim: i ? undefined : chain([[mix(hip, knee, 0.45), 0.038], [knee, 0.033], [ankle, 0.021]]),
    };
  });

  const torso: Shape = {
    d: hull([[rs, 0.031], [ls, 0.031], [chest, 0.072]]) + hull([[chest, 0.072], [waist, 0.06]]) + hull([[waist, 0.06], [rh, 0.044], [lh, 0.044]]) + hull([[neck, 0.031], [b.head, 0.026]]),
    rim: hull([[rs, 0.031], [ls, 0.031], [chest, 0.072]]) + hull([[chest, 0.072], [waist, 0.06]]),
  };
  const skull = hull([[[b.head[0], b.head[1] - 0.008], 0.051], [[b.head[0], b.head[1] + 0.02], 0.039]]);
  const head: Shape = { d: skull, rim: skull };
  const hat = cap ? capOn(b.head) : [];

  const arms = b.arms.map(([shoulder, elbow]) => {
    const d = chain([[shoulder, 0.03], [elbow, 0.023], [b.hands, 0.018]]) + hull([[b.hands, 0.025]]);
    return { shape: { d, rim: d } as Shape, reach: Math.abs(b.hands[0] - shoulder[0]) };
  });
  // Hands out to one side: the arm that crosses the chest to reach them is in front of it, the other behind.
  arms.sort((x, y) => x.reach - y.reach);
  const aside = Math.max(Math.min(rs[0], ls[0]) - b.hands[0], b.hands[0] - Math.max(rs[0], ls[0])) > 0.03;
  const behind = aside ? [arms[0].shape] : [];
  const front = aside ? [arms[1].shape] : arms.map((a) => a.shape);
  // Hands up by the ear are behind the head, not across the face.
  const high = b.hands[1] < neck[1] - 0.03;
  return [...legs.reverse(), ...behind, torso, ...(high ? [...front, head, ...hat] : [head, ...hat, ...front])];
}
