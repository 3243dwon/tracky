"use client";

import { useEffect, useMemo, useRef } from "react";
import type { ClubAnalysis } from "@/lib/club";
import type { Frame, Phases } from "@/lib/analysis";
import { analyzePlane, type PlaneVerdict } from "@/lib/plane";
import { drawPlaneLines } from "@/lib/draw";
import { useLang } from "./Lang";

// Draws the ideal plane line (dashed white) + your actual shaft at the top
// (pale grey, extended through the butt) over the top-of-backswing still, and reads
// where 杆尾 points vs the ball. Down-the-line only (the caller gates on view).

const VERDICT: Record<PlaneVerdict, { en: string; zh: string } | null> = {
  on: { en: "On plane", zh: "在平面上" },
  out: { en: "Outside the plane, leaning steep", zh: "偏外（偏陡倾向）" },
  in: { en: "Inside the plane, leaning laid-off", zh: "偏内（偏平倾向）" },
  na: null,
};

export default function PlaneCard({
  frames,
  club,
  phases,
  backdropUrl,
  width,
  height,
}: {
  frames: Frame[];
  club: ClubAnalysis;
  phases: Phases;
  backdropUrl: string;
  width: number;
  height: number;
}) {
  const { t, bi } = useLang();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plane = useMemo(() => analyzePlane(frames, club.path, phases, width / height), [frames, club, phases, width, height]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = width;
    canvas.height = height;
    const img = new Image();
    img.onload = () => {
      ctx.drawImage(img, 0, 0, width, height);
      if (plane && plane.ok) drawPlaneLines(ctx, plane.idealLine, plane.topShaft, plane.ball, width, height);
    };
    img.src = backdropUrl;
  }, [plane, backdropUrl, width, height]);

  const v = plane && plane.ok ? VERDICT[plane.verdict] : null;
  const gap = plane && plane.ok && Number.isFinite(plane.gapPct) ? plane.gapPct : null;

  return (
    <div>
      <canvas ref={canvasRef} className="clubcanvas" />
      {!plane || !plane.ok ? (
        <p className="note">
          {t(
            "No reliable plane on this clip. It needs a down-the-line angle with the clubhead visible at address and at the top.",
            "这段视频画不出可靠的平面。需要后方视角，且瞄球和顶点都能看到杆头。"
          )}
        </p>
      ) : (
        <>
          <div className="key">
            <span><i className="dash" /> {t("Ideal plane", "理想平面")}</span>
            <span><i className="pale" /> {t("Your shaft at the top", "你顶点时的杆身")}</span>
          </div>
          {v && (
            <h3 style={{ marginTop: 20 }}>
              {bi(v)}
              {gap != null &&
                t(`, by about ${Math.abs(gap).toFixed(0)}% of body height.`, `，约 ${Math.abs(gap).toFixed(0)}% 身高。`)}
            </h3>
          )}
          <p className="note">
            {t(
              "On plane, the butt of the club points back at the ball, the orange dot. This is a relative read of the shaft. One camera can't see the clubface.",
              "在平面上时，杆尾应指回球，也就是橙色的点。这是杆身线的相对读数，单摄像头看不到杆面。"
            )}
          </p>
        </>
      )}
    </div>
  );
}
