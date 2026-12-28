"use client";

import type { Analysis } from "@/lib/analysis";
import type { SwingResult } from "@/lib/swing";
import { bhToMph } from "@/lib/units";
import { useLang } from "./Lang";
import { Mini } from "./Plate";

type Row = {
  en: string;
  zh: string;
  unit: string;
  digits: number;
  get: (a: Analysis) => number;
};

function mean(a: number[]): number {
  return a.reduce((s, v) => s + v, 0) / a.length;
}
function sd(a: number[]): number {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) * (v - m), 0) / (a.length - 1));
}

export default function ConsistencyCard({
  swings,
  numbers,
  current,
  heightCm,
  onSelect,
}: {
  swings: SwingResult[];
  /** what each is called elsewhere on the page, counting from 1 */
  numbers: number[];
  current: number;
  heightCm: number;
  onSelect: (i: number) => void;
}) {
  const { t, bi } = useLang();
  const analyses = swings.map((s) => s.analysis);
  if (analyses.length < 2) return null;

  const rows: Row[] = [
    { en: "Tempo", zh: "节奏", unit: ":1", digits: 1, get: (a) => a.metrics.tempoRatio },
    { en: "Backswing", zh: "上杆", unit: "s", digits: 2, get: (a) => a.metrics.backswingS },
    { en: "Downswing", zh: "下杆", unit: "s", digits: 2, get: (a) => a.metrics.downswingS },
    { en: "Head sway", zh: "头部横向", unit: "%", digits: 0, get: (a) => a.metrics.headSwayPct },
    { en: "Head vertical", zh: "头部上下", unit: "%", digits: 0, get: (a) => a.metrics.headVertPct },
    { en: "Hip sway (back)", zh: "髋部后移", unit: "%", digits: 0, get: (a) => a.metrics.hipSwayBackPct },
    { en: "Peak hand speed", zh: "手部峰值速度", unit: "mph", digits: 0, get: (a) => (a.speed ? bhToMph(a.speed.peak, heightCm) : NaN) },
  ];

  const table = rows
    .map((r) => {
      const vals = analyses.map((a) => r.get(a));
      if (vals.some((v) => !Number.isFinite(v))) return null;
      const m = mean(vals);
      const s = sd(vals);
      const cv = Math.abs(m) > 0.15 ? s / Math.abs(m) : 0;
      return { ...r, vals, m, s, cv };
    })
    .filter(Boolean) as (Row & { vals: number[]; m: number; s: number; cv: number })[];

  if (!table.length) return null;
  const worst = table.reduce((b, r) => (r.cv > b.cv ? r : b), table[0]);
  const enough = analyses.length >= 3;

  return (
    <div>
      <ol className="shots three">
        {swings.map((s, i) => (
          <li key={s.id}>
            <button className={numbers[i] - 1 === current ? "shot on" : "shot"} aria-pressed={numbers[i] - 1 === current} onClick={() => onSelect(i)}>
              <Mini analysis={s.analysis} track={s.extraction} club={s.club} />
              <span>{t(`Swing ${numbers[i]}, ${s.analysis.metrics.tempoRatio.toFixed(1)} to 1`, `第 ${numbers[i]} 次，${s.analysis.metrics.tempoRatio.toFixed(1)} 比 1`)}</span>
            </button>
          </li>
        ))}
      </ol>
      <p style={{ marginTop: 24, maxWidth: "64ch" }}>
        {!enough
          ? t("Two swings is a difference, not a spread. Film at least three.", "两次只是差值，不是离散度。至少拍三次。")
          : worst.cv > 0.08
            ? t(
                `${worst.en} changes the most from swing to swing, ±${(worst.cv * 100).toFixed(0)}% across ${analyses.length}.`,
                `${worst.zh}波动最大，${analyses.length} 次挥杆里 ±${(worst.cv * 100).toFixed(0)}%。`
              )
            : t(
                "Your swings repeat tightly on every number here. What's left is probably where this camera can't look: the strike itself.",
                "你的挥杆在这些数字上都很稳。剩下的差别多半在镜头看不到的地方：触球本身。"
              )}
      </p>
      <details className="alone">
        <summary>{t("Every number, side by side", "所有数字对照")}</summary>
      <div className="tablewrap">
        <table className="ctable">
          <thead>
            <tr>
              <th>{t("Swing", "挥杆")}</th>
              {analyses.map((_, i) => (
                <th key={i}>
                  <button onClick={() => onSelect(i)}>
                    {numbers[i]}
                  </button>
                </th>
              ))}
              <th>{t("Mean ± SD", "均值 ± 标准差")}</th>
            </tr>
          </thead>
          <tbody>
            {table.map((r) => (
              <tr key={r.en} className={enough && r === worst && r.cv > 0.08 ? "most" : ""}>
                <td>{bi(r)}</td>
                {r.vals.map((v, i) => (
                  <td key={i}>
                    {v.toFixed(r.digits)}
                  </td>
                ))}
                <td>
                  {r.m.toFixed(r.digits)} ± {r.s.toFixed(Math.max(1, r.digits))}
                  <small> {r.unit}</small>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      </details>
    </div>
  );
}
