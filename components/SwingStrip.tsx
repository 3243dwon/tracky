"use client";

import { useMemo } from "react";
import type { Analysis } from "@/lib/analysis";
import type { ClubAnalysis } from "@/lib/club";
import type { Extraction } from "@/lib/pose";
import { swingStrip } from "@/lib/strip";
import { PHASE_NAME } from "./BigLine";
import { useLang } from "./Lang";
import { useWidth } from "./useWidth";

// The picture on the page is the swing: the tracked body at a dozen moments, spaced by time.
// Long gaps are the backswing, the crowd is the downswing, and the orange one is the strike.
const HEAD = 0.055; // radius, as a share of body height
// From the bottom of the head circle to the middle of the shoulders.
function neck(head: [number, number], base: [number, number], d: (l: [number, number][]) => string): string {
  const dx = base[0] - head[0];
  const dy = base[1] - head[1];
  const l = Math.hypot(dx, dy);
  return l > HEAD ? d([[head[0] + (dx / l) * HEAD, head[1] + (dy / l) * HEAD], base]) : "";
}

export default function SwingStrip({
  analysis,
  extraction,
  club,
  note,
}: {
  analysis: Analysis;
  extraction: Pick<Extraction, "frames" | "times" | "width" | "height">;
  club: ClubAnalysis | null;
  note?: React.ReactNode;
}) {
  const { t, bi } = useLang();
  const { ref, width: W } = useWidth<HTMLDivElement>(1000);
  const wide = W >= 640;
  const H = wide ? Math.min(250, W * 0.24) : Math.min(180, W * 0.46); // one body, head to heel
  const pad = H * (wide ? 0.42 : 0.26);
  const inner = W - pad * 2;
  // A weak club trace would draw a shaft that wasn't there.
  const path = club && club.coveragePct >= 45 && club.quality >= 0.4 ? club.path : null;
  const room = wide ? inner / (H * 0.3) : 0;
  const figs = useMemo(() => swingStrip(analysis, extraction, path, room), [analysis, extraction, path, room]);
  if (!figs.length) return null;

  const air = H * 0.42; // hands and club go above the head
  const base = air + H;
  // Later figures stand in front, except that nothing hides the strike.
  const order = figs.map((f, i) => ({ f, i })).sort((a, b) => Number(a.f.phase === "impact") - Number(b.f.phase === "impact"));

  return (
    <div className="strip" ref={ref}>
      <svg
        viewBox={`0 0 ${W} ${base + 52}`}
        height={base + 52}
        role="img"
        aria-label={t("The tracked body from address to finish, spaced by time", "从瞄球到收杆追踪到的身体，按时间排列")}
      >
        {order.map(({ f, i }) => {
          const x = pad + f.x * inner;
          const d = (l: [number, number][]) => "M" + l.map(([a, b]) => `${(x + a * H).toFixed(1)} ${(base + b * H).toFixed(1)}`).join("L");
          return (
            <g key={i} className={f.phase === "impact" ? "impact" : f.phase ? undefined : "between"} style={{ "--i": i } as React.CSSProperties}>
              {f.club && <path d={d(f.club)} strokeWidth={H * 0.007} />}
              <path d={f.lines.map(d).join("") + neck(f.head, f.neck, d)} strokeWidth={H * (f.phase ? 0.02 : 0.013)} />
              <circle cx={x + f.head[0] * H} cy={base + f.head[1] * H} r={H * HEAD} strokeWidth={H * (f.phase ? 0.02 : 0.013)} />
            </g>
          );
        })}
        {figs
          .filter((f) => f.phase)
          .map((f) => (
            <g key={f.phase} style={{ stroke: "none", fill: "none" }}>
              <text className="b" x={pad + f.x * inner} y={base + 28} textAnchor="middle">
                {bi(PHASE_NAME[f.phase!])}
              </text>
              <text x={pad + f.x * inner} y={base + 47} textAnchor="middle">
                {f.t.toFixed(2)}s
              </text>
            </g>
          ))}
      </svg>
      {note && <p className="note">{note}</p>}
    </div>
  );
}
