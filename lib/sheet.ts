// A finished swing as a standalone SVG, for places with no page around it.
import type { P, Plate } from "./plate";

const GROUND = "#e4ebe5", INK = "#10231a", FAINT = "#7f9788", PALE = "#a9bbae", MARK = "#ff4b1f";
const d = (l: P[]) => "M" + l.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L");

export function sheet(plate: Plate, moment: number): string {
  const path = (lines: P[][], w: number, stroke: string, fill = "none", close = "") =>
    lines.length ? `<path d="${lines.map((l) => d(l) + close).join("")}" stroke="${stroke}" stroke-width="${w}" fill="${fill}"/>` : "";
  const fan = (down: boolean) => plate.flashes.filter((f) => (f.part === "down") === down).map((f) => f.line);
  const b = plate.at(moment)?.body;
  const { x, y, w, h } = plate.box;
  const figure = b
    ? path([...b.limbs, ...(b.guess ?? []), ...b.arms], 0.082, GROUND) +
      path([b.torso], 0.092, GROUND, GROUND, "Z") +
      `<circle cx="${b.head[0].toFixed(3)}" cy="${b.head[1].toFixed(3)}" r="0.078" fill="${GROUND}"/>` +
      path(b.guess ?? [], 0.05, PALE) +
      path(b.limbs, 0.05, INK) +
      path([b.torso], 0.06, INK, INK, "Z") +
      `<circle cx="${b.head[0].toFixed(3)}" cy="${b.head[1].toFixed(3)}" r="0.062" fill="${INK}"/>` +
      path(b.arms, 0.062, GROUND) +
      path(b.arms, 0.036, INK)
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${(w * 1000).toFixed(0)}" height="${(h * 1000).toFixed(0)}" viewBox="${x} ${y} ${w} ${h}" stroke-linecap="round" stroke-linejoin="round">` +
    path(fan(false), 0.0055, FAINT) +
    path(fan(true), 0.0055, INK) +
    figure +
    (plate.strike ? path([plate.strike.line], 0.016, MARK) : "") +
    "</svg>"
  );
}
