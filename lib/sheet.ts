// A finished swing as a standalone SVG, for places with no page around it.
import { figure, IRON, RIM } from "./figure";
import { trace, type P, type Plate } from "./plate";

const GROUND = "#e4ebe5", INK = "#10231a", FAINT = "#5f7a69", PALE = "#a9bbae", MARK = "#ff4b1f";
const d = (l: P[]) => "M" + l.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L");

export function sheet(plate: Plate, moment: number): string {
  const path = (lines: P[][], w: number, stroke: string) => (lines.length ? `<path d="${lines.map(d).join("")}" stroke="${stroke}" stroke-width="${w}" fill="none"/>` : "");
  const tips = (down: boolean) =>
    plate.flashes
      .filter((f) => (f.part === "down") === down)
      .map(({ line: [, [cx, cy]] }) => `<circle cx="${cx.toFixed(3)}" cy="${cy.toFixed(3)}" r="${down ? 0.009 : 0.0065}" fill="${down ? INK : FAINT}"/>`)
      .join("");
  const club = (at: [P, P]) => {
    const [a, c] = at;
    const turn = (Math.atan2(a[0] - c[0], c[1] - a[1]) * 180) / Math.PI;
    return path([at], 0.023, GROUND) + path([at], 0.009, INK) + path([[a, [a[0] + (c[0] - a[0]) * 0.14, a[1] + (c[1] - a[1]) * 0.14]]], 0.018, INK) + `<path d="${IRON}" transform="translate(${c[0].toFixed(3)} ${c[1].toFixed(3)}) rotate(${turn.toFixed(1)})" fill="${MARK}"/>`;
  };
  const b = plate.at(moment)?.body;
  const { x, y, w, h } = plate.box;
  const shapes = b ? figure(b) : [];
  const rim = (at: string, w: number) => `<path d="${at}" fill="${GROUND}" stroke="${GROUND}" stroke-width="${w}"/>`;
  const golfer = shapes.length
    ? rim(shapes.map((s) => s.d).join(""), 2 * RIM) + shapes.map((s) => (s.rim ? rim(s.rim, s.gap ?? RIM) : "") + `<path d="${s.d}" fill="${s.guess ? PALE : INK}"/>`).join("")
    : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${(w * 1000).toFixed(0)}" height="${(h * 1000).toFixed(0)}" viewBox="${x} ${y} ${w} ${h}" stroke-linecap="round" stroke-linejoin="round">` +
    tips(false) +
    path(trace(plate), 0.007, INK) +
    tips(true) +
    golfer +
    (plate.strike ? club(plate.strike.line) : "") +
    "</svg>"
  );
}
