// The swing as a picture to keep: the same lines as on screen, drawn large on one sheet.
import { around, type Body, type P, type Plate } from "./plate";

const W = 1080, H = 1350, M = 72;
const GROUND = "#e4ebe5", INK = "#10231a", QUIET = "#45574d", FAINT = "#7f9788", PALE = "#a9bbae", THEIRS = "#bccabf", MARK = "#ff4b1f";
const FACE = '"Schibsted Grotesk Variable", system-ui, "PingFang SC", "Noto Sans SC", sans-serif';

export type PosterWords = { big: string; small: string; foot: string };

/** Fits the plate's box into a frame, and says how to get from one to the other. */
export function fit(box: Plate["box"], x: number, y: number, w: number, h: number) {
  const k = Math.min(w / box.w, h / box.h);
  const dx = x + (w - box.w * k) / 2 - box.x * k;
  const dy = y + (h - box.h * k) / 2 - box.y * k;
  return { k, at: ([a, b]: P): P => [a * k + dx, b * k + dy] };
}

function figure(c: CanvasRenderingContext2D, body: Body, k: number, at: (p: P) => P) {
  const line = (l: P[], w: number, col: string) => {
    c.strokeStyle = col;
    c.lineWidth = w * k;
    c.beginPath();
    l.map(at).forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
    c.stroke();
  };
  // A rim of ground first, so the lines behind stop short of the body.
  for (const l of [...body.limbs, ...(body.guess ?? []), ...body.arms]) line(l, 0.082, GROUND);
  line([...body.torso, body.torso[0]], 0.092, GROUND);
  line([body.head, body.head], 0.156, GROUND);
  for (const l of body.guess ?? []) line(l, 0.05, PALE);
  for (const l of body.limbs) line(l, 0.05, INK);
  c.fillStyle = INK;
  c.beginPath();
  body.torso.map(at).forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p)));
  c.closePath();
  c.fill();
  c.strokeStyle = INK;
  c.lineWidth = 0.06 * k;
  c.stroke();
  c.beginPath();
  c.arc(...at(body.head), 0.062 * k, 0, 7);
  c.fill();
  for (const l of body.arms) line(l, 0.062, GROUND);
  for (const l of body.arms) line(l, 0.036, INK);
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
    c.strokeStyle = f.col;
    c.lineWidth = Math.max(2.5, 0.0055 * k);
    c.beginPath();
    c.moveTo(...at(f.line[0]));
    c.lineTo(...at(f.line[1]));
    c.stroke();
  }
  const body = plate.at(moment)?.body;
  if (body) figure(c, body, k, at);
  if (plate.strike) {
    c.strokeStyle = MARK;
    c.lineWidth = 0.016 * k;
    c.beginPath();
    c.moveTo(...at(plate.strike.line[0]));
    c.lineTo(...at(plate.strike.line[1]));
    c.stroke();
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
