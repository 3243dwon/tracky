import { L_ANK, L_HIP, L_WRIST, NOSE, PHASES, R_ANK, R_HIP, R_WRIST, L_SH, R_SH, type Analysis, type Frame, type PhaseName } from "./analysis";

type P = [number, number];
/** One tracked moment, in units of body height, feet at y = 0 and up as negative. */
export type Figure = { t: number; x: number; phase: PhaseName | null; lines: P[][]; head: P; neck: P; club: P[] | null };

const L_ELB = 13, R_ELB = 14, L_KNEE = 25, R_KNEE = 26;
const BONES = [
  [R_SH, L_SH, L_HIP, R_HIP, R_SH],
  [L_HIP, L_KNEE, L_ANK],
  [R_HIP, R_KNEE, R_ANK],
  [L_SH, L_ELB, L_WRIST],
  [R_SH, R_ELB, R_WRIST],
];

function nearest(frames: Frame[], i: number): number {
  for (let d = 0; d < frames.length; d++) {
    if (frames[i - d]) return i - d;
    if (frames[i + d]) return i + d;
  }
  return -1;
}

/**
 * The swing as a row of the bodies that were tracked. Each stands at the moment it happened,
 * `x` from 0 (address) to 1 (finish), so a quick downswing crowds together. `room` is how many
 * figures fit across. With too little for the timing to show, the four positions share the
 * width evenly instead.
 */
export function swingStrip(
  a: Analysis,
  src: { frames: Frame[]; times: number[]; width: number; height: number },
  club: ({ x: number; y: number } | null)[] | null,
  room: number
): Figure[] {
  const { frames, times, width, height } = src;
  const base = frames[nearest(frames, a.phases.address)];
  const t0 = a.times.address;
  const t1 = a.times.finish;
  if (!base || !(t1 > t0)) return [];

  const footY = Math.max(base[L_ANK].y, base[R_ANK].y) * height;
  const midX = ((base[L_ANK].x + base[R_ANK].x) / 2) * width;
  const tall = (footY - base[NOSE].y * height) * 1.08;
  if (!(tall > 0)) return [];
  const pt = (p: { x: number; y: number }): P => [(p.x * width - midX) / tall, (p.y * height - footY) / tall];

  const picks: { i: number; phase: PhaseName | null }[] = [];
  PHASES.forEach((phase, k) => {
    picks.push({ i: a.phases[phase], phase });
    const next = PHASES[k + 1];
    if (!next || room < 8) return;
    const from = a.phases[phase];
    const span = a.phases[next] - from;
    const n = Math.floor(((a.times[next] - a.times[phase]) / (t1 - t0)) * room) - 1;
    for (let j = 1; j <= n; j++) picks.push({ i: Math.round(from + (span * j) / (n + 1)), phase: null });
  });

  const out: Figure[] = [];
  picks.forEach(({ i, phase }, k) => {
    const at = nearest(frames, i);
    const f = at < 0 ? null : frames[at];
    if (!f || (!phase && at !== i)) return; // never stand a neighbour's body in an untracked gap
    const hands: P = pt({ x: (f[L_WRIST].x + f[R_WRIST].x) / 2, y: (f[L_WRIST].y + f[R_WRIST].y) / 2 });
    const c = club?.[at];
    out.push({
      t: phase ? a.times[phase] - t0 : times[i] - t0,
      x: room < 8 ? k / 3 : Math.min(1, Math.max(0, (times[i] - t0) / (t1 - t0))),
      phase,
      lines: BONES.map((b) => b.map((j) => pt(f[j]))),
      head: pt(f[NOSE]),
      neck: pt({ x: (f[L_SH].x + f[R_SH].x) / 2, y: (f[L_SH].y + f[R_SH].y) / 2 }),
      club: c ? [hands, pt(c)] : null,
    });
  });
  return out;
}
