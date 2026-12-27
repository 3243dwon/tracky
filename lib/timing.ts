// When a swing began, turned and struck, placed between frames. The camera and the video reader
// share this, so the same swing gets the same tempo either way. All windows are shares of the
// downswing, so a slow-motion clip reads like a normal one.

/** The hands at one moment, in any unit that is the same across and up. */
export type Hand = { t: number; x: number; y: number };
export type Turns = { address: number; top: number; impact: number };

const known = (h: Hand | undefined): h is Hand => !!h && !Number.isNaN(h.y);

/** When a height turned round: the tip of the parabola that best fits the samples about it. */
export function turnTime(hands: Hand[], i: number, reach: number): number {
  const mid = hands[i].t;
  let near = hands.filter((h) => known(h) && Math.abs(h.t - mid) <= reach);
  if (near.length < 4) near = [hands[i - 1], hands[i], hands[i + 1]].filter(known);
  if (near.length < 3) return mid;
  // Least squares for y = a + bt + ct², with t measured from the middle sample.
  const s = [0, 0, 0, 0, 0];
  const r = [0, 0, 0];
  for (const h of near) {
    const t = h.t - mid;
    for (let p = 0; p < 5; p++) s[p] += t ** p;
    for (let p = 0; p < 3; p++) r[p] += h.y * t ** p;
  }
  const det = (a: number[][]) =>
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const b = det([[s[0], r[0], s[2]], [s[1], r[1], s[3]], [s[2], r[2], s[4]]]);
  const c = det([[s[0], s[1], r[0]], [s[1], s[2], r[1]], [s[2], s[3], r[2]]]);
  const tip = -b / (2 * c);
  return Number.isFinite(tip) ? mid + Math.min(near.at(-1)!.t - mid, Math.max(near[0].t - mid, tip)) : mid;
}

/** Where the hands waited: the last still stretch before the top, while they were low. */
export function restingPlace(hands: Hand[], top: number, down: number, tall: number): { x: number; y: number } | null {
  const before = hands.slice(0, top).filter(known);
  if (!before.length) return null;
  const low = Math.max(...before.map((h) => h.y));
  const line = low - 0.4 * (low - hands[top].y);
  for (let end = before.length - 1; end > 0; end--) {
    const part = before.filter((h, i) => i <= end && h.t >= before[end].t - 0.75 * down);
    if (part.length < 3 || part[0] === before[0] && before[end].t - before[0].t < 0.6 * down) continue;
    const x = part.reduce((m, h) => m + h.x, 0) / part.length;
    const y = part.reduce((m, h) => m + h.y, 0) / part.length;
    if (part.every((h) => h.y > line && Math.hypot(h.x - x, h.y - y) < 0.02 * tall)) return { x, y };
  }
  return null;
}

/**
 * The first centimetres of a backswing are too slow to tell from standing still. Speeding up
 * evenly from rest covers four times the distance in twice the time, so the moment it began is
 * as long before the first mark as the first mark is before the second.
 */
function takeaway(hands: Hand[], home: { x: number; y: number }, top: number, down: number, tall: number): number {
  const seen = hands.slice(0, top + 1).filter(known);
  const far = seen.map((h, i) => {
    const l = seen.slice(Math.max(0, i - 1), i + 2);
    return l.reduce((m, q) => m + Math.hypot(q.x - home.x, q.y - home.y), 0) / l.length / tall;
  });
  const pass = (mark: number) => {
    let i = far.length - 1;
    while (i > 0 && far[i - 1] > mark) i--;
    if (i === 0) return seen[0].t;
    return seen[i - 1].t + ((mark - far[i - 1]) / (far[i] - far[i - 1])) * (seen[i].t - seen[i - 1].t);
  };
  const near = pass(0.03);
  return Math.max(seen[0].t, near - Math.min(0.9 * down, Math.max(0, pass(0.12) - near)));
}

/**
 * Some swings wait at the top. The wait belongs to the backswing, so the downswing is timed from
 * when the hands leave, and not from whichever frame of the wait happened to be highest. Null
 * when there was no wait, and the turn is a point.
 */
function leavesTop(hands: Hand[], rough: { address: number; top: number; impact: number }, tall: number): number | null {
  const peak = hands[rough.top];
  const near = (h: Hand) => !known(h) || Math.hypot(h.x - peak.x, h.y - peak.y) < 0.03 * tall;
  let a = rough.top;
  let b = rough.top;
  while (a > 0 && near(hands[a - 1])) a--;
  while (b < rough.impact && near(hands[b + 1])) b++;
  // Slowing into the top and out of it takes up to half a downswing on its own.
  if (hands[b].t - hands[a].t < 0.55 * (hands[rough.impact].t - hands[b].t)) return null;
  const wait = hands.slice(a, b + 1).filter(known);
  const x = wait.reduce((m, h) => m + h.x, 0) / wait.length;
  const y = wait.reduce((m, h) => m + h.y, 0) / wait.length;
  const after = hands.slice(rough.top, rough.impact + 1).filter(known);
  const far = after.map((h) => Math.hypot(h.x - x, h.y - y) / tall);
  const pass = (mark: number) => {
    let i = far.length - 1;
    while (i > 0 && far[i - 1] > mark) i--;
    return i === 0 ? after[0].t : after[i - 1].t + ((mark - far[i - 1]) / (far[i] - far[i - 1])) * (after[i].t - after[i - 1].t);
  };
  // The same reasoning as for the takeaway: twice as long covers four times as far.
  return pass(0.04) - Math.max(0, pass(0.16) - pass(0.04));
}

/** Places the three moments, given roughly which samples they fall on. */
export function placeTurns(
  hands: Hand[],
  rough: { address: number; top: number; impact: number },
  tall: number,
  home: { x: number; y: number } | null = null
): Turns {
  const down = hands[rough.impact].t - hands[rough.top].t;
  const top = leavesTop(hands, rough, tall) ?? turnTime(hands, rough.top, 0.2 * down);
  const impact = turnTime(hands, rough.impact, 0.2 * down);
  const from = home ?? restingPlace(hands, rough.top, down, tall);
  // Already moving when the film starts: then the lowest the hands were is the best there is.
  const address = from ? takeaway(hands, from, rough.top, down, tall) : hands[rough.address].t;
  return { address: Math.min(address, top), top, impact };
}

/**
 * Whether the hands were out of sight in a part the timing hangs on: setting off, or anywhere from
 * the top to the strike. A long hole there moves the moment itself, and the tempo with it. The
 * middle of the backswing times nothing, so a hole there does no harm. A hole that hides the strike
 * makes the hands look lowest just before it, so the watch goes on for a while past the strike.
 */
export function blind(hands: Hand[], { address, top, impact }: Turns): boolean {
  const seen = hands.filter(known).map((h) => h.t);
  const steps = hands.slice(1).map((h, i) => h.t - hands[i].t).sort((a, b) => a - b);
  const step = steps[steps.length >> 1] ?? 0;
  const long = Math.max(1.9 * step, 0.25 * (impact - top));
  const matters = [
    [address - 1.5 * step, address + 0.35 * (top - address)],
    [top - 0.25 * (impact - top) - step, impact + 0.5 * (impact - top) + 1.5 * step],
  ];
  return seen.slice(1).some((b, i) => b - seen[i] > long && matters.some(([from, to]) => b > from && seen[i] < to));
}
