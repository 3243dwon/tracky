import type { LM } from "./analysis";
import { L_SH, R_SH, L_HIP, R_HIP } from "./analysis";

// What gets drawn over someone's video. White carries the body and the path, orange marks the
// live point and the downswing, and every line sits on a dark casing so it reads on grass,
// sky or a white wall alike.
const WHITE = "rgba(255,255,255,0.95)";
const PALE = "#dfe3e6";
const MARK = "#ff4b1f";
const CASING = "rgba(17,17,17,0.55)";

function cased(ctx: CanvasRenderingContext2D, color: string, width: number, trace: () => void, dash: number[] = []) {
  ctx.beginPath();
  trace();
  ctx.setLineDash([]);
  ctx.strokeStyle = CASING;
  ctx.lineWidth = width + Math.max(2, width * 0.7);
  ctx.stroke();
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = CASING;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

// 33-landmark skeleton connections (same map as the Python tool).
export const POSE_CONNECTIONS: [number, number][] = [
  [0, 2], [2, 7], [0, 5], [5, 8],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [15, 17], [15, 19], [15, 21], [16, 18], [16, 20], [16, 22],
  [11, 12], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28],
  [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
];

export function drawPose(ctx: CanvasRenderingContext2D, lm: LM[], w: number, h: number): void {
  const unit = Math.max(1.5, w / 300);
  ctx.lineCap = "round";
  cased(ctx, WHITE, unit, () => {
    for (const [a, b] of POSE_CONNECTIONS) {
      ctx.moveTo(lm[a].x * w, lm[a].y * h);
      ctx.lineTo(lm[b].x * w, lm[b].y * h);
    }
  });
}

// Hand-path tracer: mid-wrist trail up to the current frame. Older segments fade, and the
// hands themselves are the one orange point.
export function drawTrail(
  ctx: CanvasRenderingContext2D,
  pts: ([number, number] | null)[],
  upto: number,
  w: number,
  h: number
): void {
  const last = Math.min(upto, pts.length - 1);
  if (last < 1) return;
  const unit = Math.max(2, Math.round(w / 260));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let j = 1; j <= last; j++) {
    const a = pts[j - 1];
    const b = pts[j];
    if (!a || !b) continue;
    const r = j / last;
    ctx.strokeStyle = `rgba(255,255,255,${(0.1 + 0.8 * Math.pow(r, 1.5)).toFixed(3)})`;
    ctx.lineWidth = unit * (0.6 + 1.4 * r);
    ctx.beginPath();
    ctx.moveTo(a[0] * w, a[1] * h);
    ctx.lineTo(b[0] * w, b[1] * h);
    ctx.stroke();
  }
  const tip = pts[last];
  if (tip) dot(ctx, tip[0] * w, tip[1] * h, unit * 2.4, MARK);
}

// Clubhead arc: backswing dashed white, downswing solid orange, so an over-the-top loop (the
// downswing coming down outside the backswing) shows by line style as well as colour.
export function drawClubArc(
  ctx: CanvasRenderingContext2D,
  path: ({ x: number; y: number } | null)[],
  address: number,
  top: number,
  impact: number,
  w: number,
  h: number
): void {
  const unit = Math.max(2, w / 200);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const seg = (lo: number, hi: number) => () => {
    let started = false;
    for (let i = lo; i <= hi; i++) {
      const p = path[i];
      if (!p) continue;
      if (started) ctx.lineTo(p.x * w, p.y * h);
      else ctx.moveTo(p.x * w, p.y * h);
      started = true;
    }
  };
  cased(ctx, WHITE, unit, seg(address, top), [unit * 3, unit * 3]);
  cased(ctx, MARK, unit * 1.4, seg(top, impact));
}

type Ln = { x1: number; y1: number; x2: number; y2: number };
type P2 = { x: number; y: number };

// Swing-plane reference lines: the IDEAL plane (dashed white, anchored at the ball) and
// your ACTUAL shaft at the top extended through the butt (solid pale grey, where 杆尾
// points). The orange dot is the ball the butt should point back at.
export function drawPlaneLines(
  ctx: CanvasRenderingContext2D,
  ideal: Ln,
  topShaft: Ln,
  ball: P2,
  w: number,
  h: number
): void {
  const unit = Math.max(2, w / 300);
  const line = (l: Ln) => () => {
    ctx.moveTo(l.x1 * w, l.y1 * h);
    ctx.lineTo(l.x2 * w, l.y2 * h);
  };
  ctx.save();
  ctx.lineCap = "round";
  cased(ctx, WHITE, unit, line(ideal), [unit * 4, unit * 4]);
  cased(ctx, PALE, unit * 2, line(topShaft));
  dot(ctx, ball.x * w, ball.y * h, unit * 2.4, MARK);
  ctx.restore();
}

// Spine, shoulder and hip lines: the geometry the metrics use, heavier than the skeleton.
export function drawGeometry(ctx: CanvasRenderingContext2D, lm: LM[], w: number, h: number): void {
  const unit = Math.max(2, w / 150);
  const mid = (a: number, b: number): [number, number] => [((lm[a].x + lm[b].x) / 2) * w, ((lm[a].y + lm[b].y) / 2) * h];
  ctx.lineCap = "round";
  cased(ctx, PALE, unit, () => {
    ctx.moveTo(...mid(L_HIP, R_HIP));
    ctx.lineTo(...mid(L_SH, R_SH));
    for (const [i, j] of [[L_SH, R_SH], [L_HIP, R_HIP]] as [number, number][]) {
      ctx.moveTo(lm[i].x * w, lm[i].y * h);
      ctx.lineTo(lm[j].x * w, lm[j].y * h);
    }
  });
}
