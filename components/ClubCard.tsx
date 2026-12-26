"use client";

import { useEffect, useRef } from "react";
import type { ClubAnalysis } from "@/lib/club";
import type { Phases } from "@/lib/analysis";
import { drawClubArc } from "@/lib/draw";
import { useLang } from "./Lang";

// Renders the traced clubhead arc over the impact still and explains the read.
// Honest by construction: if the trace is weak/jittery we say the read is
// unreliable rather than calling a fault.
export default function ClubCard({
  club,
  phases,
  impactUrl,
  width,
  height,
}: {
  club: ClubAnalysis;
  phases: Phases;
  impactUrl: string;
  width: number;
  height: number;
}) {
  const { t } = useLang();
  const canvasRef = useRef<HTMLCanvasElement>(null);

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
      drawClubArc(ctx, club.path, phases.address, phases.top, phases.impact, width, height);
    };
    img.src = impactUrl;
  }, [club, phases, impactUrl, width, height]);

  const weak = club.coveragePct < 45 || club.quality < 0.4;
  const loopKnown = Number.isFinite(club.loopPct);
  const overTop = loopKnown && club.loopPct > 0;

  return (
    <div>
      <canvas ref={canvasRef} className="clubcanvas" />
      <div className="key">
        <span><i className="dash" /> {t("Backswing", "上杆")}</span>
        <span><i /> {t("Downswing", "下杆")}</span>
        <span>
          {t(`${club.coveragePct.toFixed(0)}% tracked, quality ${club.quality.toFixed(2)} of 1`, `追踪到 ${club.coveragePct.toFixed(0)}%，质量 ${club.quality.toFixed(2)}/1`)}
        </span>
      </div>
      {weak ? (
        <p className="note">
          {t(
            "Weak trace on this clip, so don't read the line. It needs a steady phone, a plain background and the whole club in frame. The body numbers still hold.",
            "这段视频的轨迹偏弱，这条线不可靠。需要手机稳定、背景干净、整支球杆入镜。身体数据依然有效。"
          )}
        </p>
      ) : (
        <>
          {loopKnown && (
            <h3 style={{ marginTop: 20 }}>
              {overTop
                ? t(
                    `Downswing about ${club.loopPct.toFixed(0)}% of body height outside the backswing. That leans over the top.`,
                    `下杆比上杆偏外约 ${club.loopPct.toFixed(0)}% 身高，有过顶倾向。`
                  )
                : t("Downswing stays inside the backswing. That leans in-to-out.", "下杆走在上杆内侧，有由内向外的倾向。")}
            </h3>
          )}
          <p className="note">
            {t("A relative read. One camera can't give club speed or face angle.", "仅为相对读数。单摄像头给不了杆头速度或杆面角度。")}
            {Number.isFinite(club.peakSpeedPct) &&
              t(
                ` The clubhead peaks at ${club.peakSpeedPct.toFixed(0)}% of body height per frame near impact.`,
                `触球附近杆头峰值为每帧 ${club.peakSpeedPct.toFixed(0)}% 身高。`
              )}
          </p>
        </>
      )}
    </div>
  );
}
