// The swing as a picture to keep: the same lines as on screen, drawn large on one sheet.
import { figure, IRON, RIM } from "./figure";
import { around, trace, type Body, type P, type Plate } from "./plate";

const W = 1080, H = 1350, M = 72;
const GROUND = "#e4ebe5", INK = "#10231a", QUIET = "#45574d", FAINT = "#5f7a69", PALE = "#a9bbae", THEIRS = "#bccabf", MARK = "#ff4b1f";
const FACE = '"Schibsted Grotesk Variable", system-ui, "PingFang SC", "Noto Sans SC", sans-serif';

export type PosterWords = { big: string; small: string; foot: string };

/** Fits the plate's box into a frame, and says how to get from one to the other. */
export function fit(box: Plate["box"], x: number, y: number, w: number, h: number) {
  const k = Math.min(w / box.w, h / box.h);
  const dx = x + (w - box.w * k) / 2 - box.x * k;
  const dy = y + (h - box.h * k) / 2 - box.y * k;
  return { k, at: ([a, b]: P): P => [a * k + dx, b * k + dy] };
}

function golfer(c: CanvasRenderingContext2D, body: Body, k: number, at: (p: P) => P) {
  const shapes = figure(body);
  c.save();
  c.translate(...at([0, 0]));
  c.scale(k, k);
  c.lineJoin = "round";
  const rim = (d: string, w: number) => {
    c.fillStyle = c.strokeStyle = GROUND;
    c.lineWidth = w;
    c.stroke(new Path2D(d));
    c.fill(new Path2D(d));
  };
  rim(shapes.map((s) => s.d).join(""), 2 * RIM);
  for (const s of shapes) {
    if (s.rim) rim(s.rim, s.gap ?? RIM);
    c.fillStyle = s.guess ? PALE : INK;
    c.fill(new Path2D(s.d));
  }
  c.restore();
}

export async function drawPoster(plate: Plate, moment: number, words: PosterWords, behind?: Plate | null): Promise<Blob> {
  await document.fonts.load(`700 100px ${FACE}`);
  await document.fonts.load(`500 30px ${FACE}`);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  c.fillStyle = GROUND;
  c.fillRect(0, 0, W, H);
  c.lineCap = c.lineJoin = "round";

  const { k, at } = fit(around(plate.box, behind?.box), M, M, W - 2 * M, H - 2 * M - 270);
  const lines = [...(behind?.flashes ?? []).map((f) => ({ ...f, col: THEIRS })), ...plate.flashes.map((f) => ({ ...f, col: f.part === "down" ? INK : FAINT }))];
  for (const f of lines) {
    c.fillStyle = f.col;
    c.beginPath();
    c.arc(...at(f.line[1]), (f.part === "down" ? 0.009 : 0.0065) * k, 0, Math.PI * 2);
    c.fill();
  }
  c.strokeStyle = INK;
  c.lineWidth = 0.007 * k;
  for (const [a, b] of trace(plate)) {
    c.beginPath();
    c.moveTo(...at(a));
    c.lineTo(...at(b));
    c.stroke();
  }
  const body = plate.at(moment)?.body;
  if (body) golfer(c, body, k, at);
  if (plate.strike) {
    const [grip, tip] = plate.strike.line;
    const stroke = (to: P, w: number, col: string) => {
      c.strokeStyle = col;
      c.lineWidth = w * k;
      c.beginPath();
      c.moveTo(...at(grip));
      c.lineTo(...at(to));
      c.stroke();
    };
    stroke(tip, 0.023, GROUND);
    stroke(tip, 0.009, INK);
    stroke([grip[0] + (tip[0] - grip[0]) * 0.14, grip[1] + (tip[1] - grip[1]) * 0.14], 0.018, INK);
    c.save();
    c.translate(...at(tip));
    c.scale(k, k);
    c.rotate(Math.atan2(grip[0] - tip[0], tip[1] - grip[1]));
    c.fillStyle = MARK;
    c.fill(new Path2D(IRON));
    c.restore();
  }

  const text = (s: string, y: number, size: number, weight: number, col: string, tight = 0) => {
    c.fillStyle = col;
    c.letterSpacing = `${tight * size}px`;
    do c.font = `${weight} ${size}px ${FACE}`;
    while (c.measureText(s).width > W - 2 * M && --size > 20);
    c.fillText(s, M, y);
  };
  text(words.big, H - M - 118, 132, 700, INK, -0.045);
  text(words.small, H - M - 46, 32, 500, INK);
  text(words.foot, H - M, 26, 500, QUIET);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("poster"))), "image/png"));
}

/** On a phone this opens the share sheet; anywhere else the picture downloads. */
export async function givePoster(blob: Blob, name: string) {
  const file = new File([blob], name, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === "AbortError") return; // they closed the sheet
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
