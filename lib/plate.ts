// The swing as one multi-flash photograph: the camera stays open, a light fires at even
// steps, and every flash leaves one line where the club was. Even steps in time mean the
// gaps between lines are speed, which is the whole reason to draw it.
import { L_ANK, L_HIP, L_SH, L_WRIST, NOSE, R_ANK, R_HIP, R_SH, R_WRIST, type Analysis, type Frame } from "./analysis";

export type P = [number, number];
/** A body in units of its own height: feet at y = 0, up is negative. */
export type Body = { head: P; torso: P[]; limbs: P[][]; arms: P[][]; hands: P };
export type Part = "back" | "down" | "through";
export type Flash = { t: number; part: Part; line: [P, P] };
export type Plate = {
  start: number;
  end: number;
  /** seconds between flashes */
  step: number;
  /** lines are the shaft, or the arms when the club could not be traced */
  of: "club" | "arms";
  flashes: Flash[];
  strike: Flash | null;
  box: { x: number; y: number; w: number; h: number };
  at: (t: number) => { body: Body; line: [P, P] | null } | null;
};
export type Track = { frames: Frame[]; times: number[]; width: number; height: number };

const L_ELB = 13, R_ELB = 14, L_KNEE = 25, R_KNEE = 26;
const USED = [NOSE, L_SH, R_SH, L_ELB, R_ELB, L_WRIST, R_WRIST, L_HIP, R_HIP, L_KNEE, R_KNEE, L_ANK, R_ANK];
/** Longest hole in the track that a body may be drawn across, in seconds. */
const MAX_GAP = 0.1;

const mix = (a: P, b: P, k: number): P => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const mid = (a: P, b: P) => mix(a, b, 0.5);

export function makePlate(a: Analysis, src: Track, club: ({ x: number; y: number } | null)[] | null): Plate | null {
  const { frames, times, width, height } = src;
  const { address, top, impact, finish } = a.times;
  if (!(finish > address)) return null;
  const seen = times.flatMap((t, i) => (frames[i] && t >= address - MAX_GAP && t <= finish + MAX_GAP ? [i] : []));
  if (seen.length < 4) return null;

  const base = frames[seen[0]]!;
  const footY = Math.max(base[L_ANK].y, base[R_ANK].y) * height;
  const midX = ((base[L_ANK].x + base[R_ANK].x) / 2) * width;
  const tall = (footY - base[NOSE].y * height) * 1.08;
  if (!(tall > 0)) return null;
  const pt = (p: { x: number; y: number }): P => [(p.x * width - midX) / tall, (p.y * height - footY) / tall];

  const useClub = !!club && seen.filter((i) => club[i]).length > seen.length / 2;
  const at: Plate["at"] = (t) => {
    let hi = seen.findIndex((i) => times[i] >= t);
    if (hi < 0) hi = seen.length - 1;
    const j = seen[hi];
    const i = seen[Math.max(0, times[j] > t ? hi - 1 : hi)];
    const gap = times[j] - times[i];
    if (gap > MAX_GAP || Math.abs(times[i] - t) > MAX_GAP) return null; // no body where none was tracked
    const k = gap > 0 ? (t - times[i]) / gap : 0;
    const f = frames[i]!;
    const g = frames[j]!;
    const p = Object.fromEntries(USED.map((n) => [n, mix(pt(f[n]), pt(g[n]), k)])) as Record<number, P>;
    const hands = mid(p[L_WRIST], p[R_WRIST]);
    const c0 = club?.[i];
    const c1 = club?.[j];
    let line: [P, P] | null = null;
    if (!useClub) line = [mid(p[L_SH], p[R_SH]), hands];
    else if (c0 && c1) line = [hands, mix(pt(c0), pt(c1), k)];
    return {
      line,
      body: {
        head: p[NOSE],
        hands,
        torso: [p[R_SH], p[L_SH], p[L_HIP], p[R_HIP]],
        limbs: [
          [p[L_HIP], p[L_KNEE], p[L_ANK]],
          [p[R_HIP], p[R_KNEE], p[R_ANK]],
        ],
        arms: [
          [p[L_SH], p[L_ELB], p[L_WRIST]],
          [p[R_SH], p[R_ELB], p[R_WRIST]],
        ],
      },
    };
  };

  const inside = seen.filter((i) => times[i] >= address && times[i] <= finish);
  const flash = (t: number): Flash | null => {
    const line = at(t)?.line;
    return line ? { t, line, part: t <= top ? "back" : t <= impact ? "down" : "through" } : null;
  };
  const flashes = inside.flatMap((i) => flash(times[i]) ?? []);
  const steps = inside.slice(1).map((i, k) => times[i] - times[inside[k]]).sort((x, y) => x - y);
  const strike = flash(impact);

  const pts: P[] = [...flashes, ...(strike ? [strike] : [])].flatMap((f) => f.line);
  for (const i of inside) {
    const b = at(times[i])!.body;
    pts.push([b.head[0], b.head[1] - 0.08], ...b.limbs.flat(), ...b.arms.flat());
  }
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const pad = 0.04;
  const x = Math.min(...xs) - pad;
  const y = Math.min(...ys) - pad;
  return {
    start: address,
    end: finish,
    step: steps[Math.floor(steps.length / 2)] ?? 0,
    of: useClub ? "club" : "arms",
    flashes,
    strike,
    box: { x, y, w: Math.max(...xs) + pad - x, h: Math.max(0.03, ...ys) + pad - y },
    at,
  };
}
