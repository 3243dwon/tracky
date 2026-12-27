"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Analysis } from "@/lib/analysis";
import { L_WRIST, R_WRIST } from "@/lib/analysis";
import type { Extraction } from "@/lib/pose";
import { drawPose, drawGeometry, drawTrail } from "@/lib/draw";
import { useLang } from "./Lang";

// A saved swing has no video, only a run of small stills. This steps through them with a
// slider, with the body and the path of the hands drawn on.
export default function StillPlayer({ extraction, analysis }: { extraction: Extraction; analysis: Analysis }) {
  const { t } = useLang();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { scrubs, frames, times, width, height } = extraction;
  const [k, setK] = useState(() => {
    const i = scrubs.findIndex((s) => s.idx >= analysis.phases.impact);
    return i < 0 ? 0 : i;
  });

  const trail = useMemo(
    () => frames.map((f) => (f ? ([(f[L_WRIST].x + f[R_WRIST].x) / 2, (f[L_WRIST].y + f[R_WRIST].y) / 2] as [number, number]) : null)),
    [frames]
  );

  useEffect(() => {
    const c = canvasRef.current;
    const s = scrubs[k];
    if (!c || !s) return;
    let live = true;
    const img = new Image();
    img.onload = () => {
      const ctx = c.getContext("2d");
      if (!live || !ctx) return;
      c.width = 720;
      c.height = Math.round((720 * height) / Math.max(1, width));
      ctx.drawImage(img, 0, 0, c.width, c.height);
      drawTrail(ctx, trail, s.idx, c.width, c.height);
      const f = frames[s.idx];
      if (f) {
        drawPose(ctx, f, c.width, c.height);
        drawGeometry(ctx, f, c.width, c.height);
      }
    };
    img.src = s.url;
    return () => {
      live = false;
    };
  }, [k, scrubs, frames, trail, width, height]);

  if (scrubs.length < 2) return null;
  const at = times[scrubs[k].idx] - analysis.times.address;

  return (
    <div className="player" style={{ maxWidth: `calc(62vh * ${(width / Math.max(1, height)).toFixed(4)})`, minWidth: "min(100%, 280px)" }}>
      <div className="stage" style={{ aspectRatio: `${width} / ${height}`, cursor: "default" }}>
        <canvas ref={canvasRef} />
      </div>
      <div className="controls">
        <input
          type="range"
          min={0}
          max={scrubs.length - 1}
          step={1}
          value={k}
          onChange={(e) => setK(Number(e.target.value))}
          aria-label={t("Position in the swing", "挥杆进度")}
        />
        <span className="time">{at.toFixed(2)}s</span>
      </div>
    </div>
  );
}
