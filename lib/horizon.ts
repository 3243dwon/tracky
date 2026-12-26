import { PHASES, type Analysis, type PhaseName } from "./analysis";

export type HorizonBar = { h: number; part: "back" | "down" | "through" };
export type Horizon = { bars: HorizonBar[]; at: Record<PhaseName, number> };

// Resample the hand-speed trace into evenly spaced bars from address to finish, with the
// height as a share of the fastest moment, and say how far along (%) each position sits.
// Nothing is smoothed or invented: a bar is the trace read at that moment.
export function horizonBars(a: Analysis, n = 96): Horizon | null {
  const sp = a.speed;
  const t0 = a.times.address;
  const t1 = a.times.finish;
  if (!sp || sp.t.length < 4 || !(t1 > t0)) return null;

  let k = 0;
  const raw = Array.from({ length: n }, (_, i) => {
    const t = t0 + ((i + 0.5) / n) * (t1 - t0);
    while (k < sp.t.length - 2 && sp.t[k + 1] < t) k++;
    const span = sp.t[k + 1] - sp.t[k];
    const f = span > 0 ? Math.min(1, Math.max(0, (t - sp.t[k]) / span)) : 0;
    const v = sp.v[k] + (sp.v[k + 1] - sp.v[k]) * f;
    const part: HorizonBar["part"] = t < a.times.top ? "back" : t <= a.times.impact ? "down" : "through";
    return { v: Number.isFinite(v) ? Math.max(0, v) : 0, part };
  });
  const max = Math.max(...raw.map((r) => r.v));
  if (!(max > 0)) return null;

  const at = Object.fromEntries(PHASES.map((p) => [p, ((a.times[p] - t0) / (t1 - t0)) * 100])) as Record<PhaseName, number>;
  return { bars: raw.map((r) => ({ h: r.v / max, part: r.part })), at };
}
