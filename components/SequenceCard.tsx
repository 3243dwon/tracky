"use client";

import { tiedPeaks, type Analysis } from "@/lib/analysis";
import Fig from "./Fig";
import { useLang } from "./Lang";
import { useWidth } from "./useWidth";

// Three traces told apart by line style as well as tone, in the order the body should fire.
const STYLE: Record<string, { stroke: string; dash?: string; width: number }> = {
  pelvis: { stroke: "#6b7177", dash: "1 6", width: 3 },
  torso: { stroke: "#6b7177", dash: "10 6", width: 2.5 },
  hands: { stroke: "var(--ink)", width: 3 },
};
const NAME: Record<string, { en: string; zh: string }> = {
  pelvis: { en: "Pelvis", zh: "骨盆" },
  torso: { en: "Torso", zh: "躯干" },
  hands: { en: "Hands", zh: "手" },
};

export default function SequenceCard({ analysis }: { analysis: Analysis }) {
  const { t, bi } = useLang();
  const { ref, width: W } = useWidth<HTMLDivElement>();
  const seq = analysis.sequence;
  if (!seq) return null;

  const t0 = Math.max(seq.t[0], analysis.times.top - 0.45);
  const t1 = Math.min(seq.t[seq.t.length - 1], analysis.times.impact + 0.12);
  const H = 190;
  const padX = 6;
  const padT = 26;
  const padB = 8;

  const idx: number[] = [];
  for (let i = 0; i < seq.t.length; i++) if (seq.t[i] >= t0 && seq.t[i] <= t1) idx.push(i);
  if (idx.length < 5) return null;

  const X = (s: number) => padX + ((s - t0) / (t1 - t0)) * (W - padX * 2);
  const Y = (r: number) => H - padB - r * (H - padT - padB);

  // Each trace is scaled to its own peak: this chart is about timing, not size.
  const tracePath = (vals: number[]) => {
    let m = 0;
    for (const i of idx) if (vals[i] > m) m = vals[i];
    if (m <= 0) return null;
    return idx.map((i, k) => `${k ? "L" : "M"}${X(seq.t[i]).toFixed(1)},${Y(Math.max(0, vals[i]) / m).toFixed(1)}`).join(" ");
  };
  const paths = (["pelvis", "torso", "hands"] as const).map((key) => ({ key, d: tracePath(seq[key]) }));
  if (paths.some((p) => !p.d)) return null;

  const xf = analysis.xfactor;
  const ix = X(analysis.times.impact);

  return (
    <div>
      <div ref={ref}>
        <svg className="chart" viewBox={`0 0 ${W} ${H}`} height={H} role="img" aria-label={t("When pelvis, torso and hands reach top speed", "骨盆、躯干和手各自何时达到最快")}>
          <line x1={padX} x2={W - padX} y1={Y(0)} y2={Y(0)} className="grid" />
          <line x1={ix} y1={padT - 8} x2={ix} y2={H - padB} className="vline" />
          <text x={ix} y={padT - 12} textAnchor="middle" className="strong">
            {t("Impact", "触球")}
          </text>
          {paths.map((p) => (
            <path
              key={p.key}
              d={p.d!}
              className="trace"
              style={{ stroke: STYLE[p.key].stroke, strokeDasharray: STYLE[p.key].dash, strokeWidth: STYLE[p.key].width }}
            />
          ))}
          <circle cx={ix} cy={Y(0)} r="6" className="strike" />
        </svg>
      </div>

      <ol className="order">
        {seq.peaks.map((p) => (
          <li key={p.name}>
            <svg viewBox="0 0 40 4" aria-hidden="true">
              <path d="M2 2H38" stroke={STYLE[p.name].stroke} strokeWidth="3" strokeLinecap="round" strokeDasharray={STYLE[p.name].dash} />
            </svg>
            <span>{bi(NAME[p.name])}</span>
            <span>
              {Math.max(0, p.msBeforeImpact)} ms {t("before impact", "（触球前）")}
            </span>
          </li>
        ))}
      </ol>

      {xf && (
        <div className="figs three">
          <Fig k={t("Shoulder–hip turn at top", "顶点肩髋差（X-factor）")} v={`${xf.topDeg.toFixed(0)}°`} />
          <Fig k={t("Peak in the downswing", "下杆峰值")} v={`${xf.peakDeg.toFixed(0)}°`} />
          <Fig k={t("Stretch", "拉伸")} v={`${xf.stretchPct >= 0 ? "+" : ""}${xf.stretchPct.toFixed(0)}%`} />
        </div>
      )}
      <p className="note" style={{ marginTop: 24 }}>
        {tiedPeaks(seq.peaks)
          ? t(
              "Two of these peaked on the same frame, so the order is too close to call.",
              "其中两个在同一帧达到最快，先后分不出来。"
            )
          : seq.textbook
          ? t("Pelvis, torso, hands: the textbook order.", "骨盆、躯干、手：教科书式的顺序。")
          : t(
              "Not the textbook order, and neither are about 75% of PGA swings. What matters is whether yours repeats.",
              "不是教科书式的顺序，约 75% 的 PGA 球员也不是。关键是你自己的顺序能不能重复。"
            )}{" "}
        {t(
          "In the research the turn at the top doesn't separate skill levels, but the stretch does: about +19% for elite players, +13% for the rest. All of this is depth guessed from one camera. Read it as a rough guide.",
          "研究里，顶点的角度区分不了水平，拉伸可以：高手约 +19%，其他人约 +13%。这些都来自单摄像头的深度估算，只作粗略参考。"
        )}
      </p>
    </div>
  );
}
