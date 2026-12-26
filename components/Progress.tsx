"use client";

import { summarize, type MetricTrend, type TrendDir } from "@/lib/trends";
import type { SavedMeta } from "@/lib/library";
import { useLang } from "./Lang";
import Section from "./Section";

// The library's retention loop: a single honest headline about whether the
// player is getting more repeatable, plus a sparkline + personal best + spread
// per metric. Reads only from SavedMeta (no payload fetch), so it's instant.

const DIR: Record<TrendDir, { en: string; zh: string } | null> = {
  improving: { en: "improving", zh: "进步中" },
  declining: { en: "drifting", zh: "退步" },
  steady: { en: "steady", zh: "稳定" },
  "n/a": null,
};

function fmt(v: number, unit: string): string {
  return unit === ":1" ? `${v.toFixed(1)}:1` : `${Math.round(v)} ${unit}`;
}

// The saved values in order, the last one marked, with 3:1 as a dashed line for tempo.
function Spark({ m }: { m: MetricTrend }) {
  const W = 240,
    H = 40,
    pad = 4;
  const vals = m.points.map((p) => p.value);
  const ideal = m.unit === ":1" ? 3 : null;
  const all = ideal != null ? [...vals, ideal] : vals;
  const lo = Math.min(...all);
  const span = Math.max(...all) - lo || 1;
  const x = (i: number) => pad + (i / (vals.length - 1)) * (W - 2 * pad);
  const y = (v: number) => H - pad - ((v - lo) / span) * (H - 2 * pad);
  const d = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      {ideal != null && <line x1={pad} x2={W - pad} y1={y(ideal)} y2={y(ideal)} stroke="var(--quiet)" strokeDasharray="2 4" />}
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(vals.length - 1)} cy={y(vals[vals.length - 1])} r="4" fill="var(--ink)" />
    </svg>
  );
}

export default function Progress({ metas }: { metas: SavedMeta[] }) {
  const { t, bi } = useLang();
  const s = summarize(metas);
  if (s.nSwings === 0) return null;
  const shown = s.trends.filter((m) => m.points.length >= 2 && m.latest != null);

  return (
    <Section title={t("Your progress", "你的进步")} lead={s.headline ? bi(s.headline) : undefined}>
      {shown.length > 0 && (
        <div className="figs">
          {shown.map((m) => {
            const dir = DIR[m.dir];
            return (
              <div className="fig" key={m.key}>
                <div className="k">{t(m.labelEn, m.labelZh)}</div>
                <div className="v">
                  {fmt(m.latest!, m.unit)} {dir && <small>{bi(dir)}</small>}
                </div>
                <Spark m={m} />
                <p className="small">
                  {m.best != null && t(`Best ${fmt(m.best, m.unit)}. `, `最佳 ${fmt(m.best, m.unit)}。`)}
                  {t("Spread", "波动")} ±{m.unit === ":1" ? m.sd.toFixed(1) : Math.round(m.sd)}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}
