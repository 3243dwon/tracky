"use client";

import { useState, useEffect } from "react";
import type { Analysis } from "@/lib/analysis";
import { gradeHandSpeed } from "@/lib/grade";
import type { Club } from "@/lib/pace";
import { bhToMph } from "@/lib/units";
import Fig from "./Fig";
import { useLang } from "./Lang";
import { useInView } from "./useInView";
import { useWidth } from "./useWidth";

export default function SpeedChart({
  analysis,
  heightCm,
  onHeightCm,
  club,
}: {
  analysis: Analysis;
  heightCm: number;
  onHeightCm: (v: number) => void;
  club?: Club | null;
}) {
  const { t, bi } = useLang();
  const { ref, inView } = useInView<HTMLDivElement>(0.25);
  const { ref: box, width: W } = useWidth<HTMLDivElement>();
  // Local editable buffer so you can actually TYPE a height: the field holds raw
  // keystrokes and only clamps to 120–220 on blur/Enter. Clamping on every keystroke
  // snapped "180" to 120 the instant you hit "1".
  const [heightBuf, setHeightBuf] = useState(String(heightCm));
  useEffect(() => {
    setHeightBuf(String(heightCm));
  }, [heightCm]);
  const commitHeight = () => {
    const n = parseInt(heightBuf, 10);
    const v = Number.isNaN(n) ? heightCm : Math.min(220, Math.max(120, n));
    onHeightCm(v);
    setHeightBuf(String(v));
  };
  const sp = analysis.speed;
  if (!sp) return null;

  const t0 = Math.max(sp.t[0], analysis.times.address - 0.15);
  const t1 = Math.min(sp.t[sp.t.length - 1], analysis.times.finish + 0.2);
  const H = 220;
  const padL = 32;
  const padR = 8;
  const padT = 22;
  const padB = 12;

  const pts: [number, number][] = [];
  let vmax = 0;
  for (let i = 0; i < sp.t.length; i++) {
    if (sp.t[i] < t0 || sp.t[i] > t1) continue;
    const mph = bhToMph(sp.v[i], heightCm);
    pts.push([sp.t[i], mph]);
    if (mph > vmax) vmax = mph;
  }
  if (pts.length < 4) return null;
  vmax = Math.max(vmax * 1.15, 1);

  const X = (s: number) => padL + ((s - t0) / (t1 - t0)) * (W - padL - padR);
  const Y = (v: number) => H - padB - (v / vmax) * (H - padT - padB);

  const line = pts.map(([s, v], i) => `${i ? "L" : "M"}${X(s).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${X(pts[pts.length - 1][0]).toFixed(1)},${Y(0)} L${X(pts[0][0]).toFixed(1)},${Y(0)} Z`;

  const peakMph = bhToMph(sp.peak, heightCm);
  const impactMph = bhToMph(sp.impact, heightCm);
  const gridVals = [vmax * 0.75, vmax * 0.5, vmax * 0.25].map((v) => Math.round(v));
  const hsg = gradeHandSpeed(sp.peak, club);

  // Top reads leftwards of its line and impact rightwards, so the two can't collide.
  const marker = (s: number, label: string, side: "start" | "end") =>
    s >= t0 && s <= t1 ? (
      <g>
        <line x1={X(s)} y1={padT - 8} x2={X(s)} y2={H - padB} className="vline" />
        <text x={X(s) + (side === "start" ? 6 : -6)} y={padT - 4} textAnchor={side} className="strong">
          {label}
        </text>
      </g>
    ) : null;

  return (
    <div ref={ref}>
      <div ref={box}>
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={t("Hand speed over the swing, in mph", "整次挥杆的手部速度，单位 mph")}>
          {gridVals.map((v) => (
            <g key={v}>
              <line x1={padL} y1={Y(v)} x2={W - padR} y2={Y(v)} className="grid" />
              <text x={padL - 8} y={Y(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          <line x1={padL} y1={Y(0)} x2={W - padR} y2={Y(0)} className="grid" />
          <text x={padL - 8} y={Y(0) + 4} textAnchor="end">
            0
          </text>
          {marker(analysis.times.top, t("Top", "顶点"), "end")}
          {marker(analysis.times.impact, t("Impact", "触球"), "start")}
          <path d={area} fill="rgba(255,255,255,0.4)" />
          <path
            d={line}
            className="trace"
            pathLength={100}
            style={{ strokeDasharray: 100, strokeDashoffset: inView ? 0 : 100, transition: "stroke-dashoffset 0.8s cubic-bezier(.16,1,.3,1)" }}
          />
          <circle cx={X(analysis.times.impact)} cy={Y(impactMph)} r="6" className="strike" />
        </svg>
      </div>

      <div className="figs three" style={{ marginTop: 28 }}>
        <Fig
          k={t("Peak, rough", "峰值，粗略")}
          v={`~${peakMph.toFixed(0)}`}
          unit="mph"
          grade={hsg ? { level: hsg.level, word: bi(hsg) } : null}
        />
        <Fig k={t("At impact, rough", "触球瞬间，粗略")} v={`~${impactMph.toFixed(0)}`} unit="mph" />
        <div className="fig">
          <div className="k">{t("Your height sets the mph", "用身高换算 mph")}</div>
          <div className="height">
            <input
             
              type="number"
              inputMode="numeric"
              min={120}
              max={220}
              value={heightBuf}
              onChange={(e) => setHeightBuf(e.target.value)}
              onBlur={commitHeight}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              aria-label={t("Your height in centimetres", "你的身高（厘米）")}
            />
            <span>cm</span>
          </div>
          <input
            type="range"
            min={120}
            max={220}
            step={1}
            value={heightCm}
            onChange={(e) => onHeightCm(Number(e.target.value))}
            aria-label={t("Adjust your height in centimetres", "调整你的身高（厘米）")}
          />
        </div>
      </div>
    </div>
  );
}
