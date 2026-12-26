"use client";

import { useState } from "react";
import type { Analysis, PhaseName } from "@/lib/analysis";
import { PHASES } from "@/lib/analysis";
import type { SavedMeta, Still } from "@/lib/library";
import { bhToMph } from "@/lib/units";
import { useLang } from "./Lang";
import { BigLine, PHASE_NAME } from "./Sky";

// Side-by-side compare of two SAVED swings — phase-locked stills + an A|B|Δ
// table. Honest by construction: rows that two clips can't fairly compare
// (view-sensitive ones when the camera angle differs) are HIDDEN behind a
// banner, and mph uses each swing's own filmed height, never a global value.

type Side = { analysis: Analysis; stills: Still[]; meta: SavedMeta };

type Row = {
  label: string;
  zh: string;
  unit: string;
  digits: number;
  viewSensitive: boolean; // hidden when the two clips were filmed from different views
  get: (s: Side) => number;
};

const ROWS: Row[] = [
  { label: "Tempo", zh: "节奏", unit: ":1", digits: 1, viewSensitive: false, get: (s) => s.analysis.metrics.tempoRatio },
  { label: "Backswing", zh: "上杆", unit: "s", digits: 2, viewSensitive: false, get: (s) => s.analysis.metrics.backswingS },
  { label: "Downswing", zh: "下杆", unit: "s", digits: 2, viewSensitive: false, get: (s) => s.analysis.metrics.downswingS },
  { label: "Peak hand speed", zh: "手部峰值速度", unit: "mph", digits: 0, viewSensitive: false, get: (s) => (s.analysis.speed ? bhToMph(s.analysis.speed.peak, s.meta.heightCmAtSave) : NaN) },
  { label: "Head sway", zh: "头部横向", unit: "%", digits: 0, viewSensitive: true, get: (s) => s.analysis.metrics.headSwayPct },
  { label: "Head vertical", zh: "头部上下", unit: "%", digits: 0, viewSensitive: true, get: (s) => s.analysis.metrics.headVertPct },
  { label: "Hip sway (back)", zh: "髋部后移", unit: "%", digits: 0, viewSensitive: true, get: (s) => s.analysis.metrics.hipSwayBackPct },
];

export default function ComparePanel({ a, b, onClose, nav }: { a: Side; b: Side; onClose: () => void; nav: React.ReactNode }) {
  const { t, bi } = useLang();
  const [phase, setPhase] = useState<PhaseName>("impact");
  const sides: [Side, Side] = [a, b];

  const viewMismatch = a.meta.view !== b.meta.view;
  const heightMismatch = a.meta.heightCmAtSave !== b.meta.heightCmAtSave;
  // Only a mismatch when BOTH sides tagged a club and they differ — an untagged
  // (older / unset) swing doesn't trigger a false warning.
  const clubMismatch = !!a.meta.clubAtSave && !!b.meta.clubAtSave && a.meta.clubAtSave !== b.meta.clubAtSave;

  const stillFor = (s: Side) => s.stills.find((x) => x.name === phase)?.url ?? s.stills[0]?.url;
  const label = (s: Side) => s.meta.label || s.meta.fileName;

  // Build the visible rows; drop view-sensitive ones on a view mismatch.
  const rows = ROWS.filter((r) => !(r.viewSensitive && viewMismatch))
    .map((r) => {
      const va = r.get(a);
      const vb = r.get(b);
      if (Number.isNaN(va) || Number.isNaN(vb)) return null;
      return { ...r, va, vb, delta: vb - va };
    })
    .filter(Boolean) as (Row & { va: number; vb: number; delta: number })[];

  // Highlight the biggest relative change.
  let biggest = -1;
  let biggestRel = 0;
  rows.forEach((r, i) => {
    const rel = Math.abs(r.va) > 0.15 ? Math.abs(r.delta) / Math.abs(r.va) : 0;
    if (rel > biggestRel) {
      biggestRel = rel;
      biggest = i;
    }
  });

  const top = biggest >= 0 && biggestRel > 0.05 ? rows[biggest] : null;
  // Tempo is already a ratio, so its difference needs no unit.
  const unitOf = (r: Row) => (r.unit === ":1" ? "" : r.unit === "%" ? "%" : ` ${r.unit}`);
  const viewName = (v: Analysis["metrics"]["view"]) => (v === "face-on" ? t("face-on", "正面") : t("down-the-line", "后方"));

  return (
    <>
      <div className="sky short">
        {nav}
        <div className="finding" style={{ paddingTop: 16 }}>
          <BigLine
            text={
              top
                ? t(
                    `${top.label} ${top.delta >= 0 ? "up" : "down"} ${Math.abs(top.delta).toFixed(top.digits)}${unitOf(top)}.`,
                    `${top.zh}${top.delta >= 0 ? "增加" : "减少"} ${Math.abs(top.delta).toFixed(top.digits)}${unitOf(top)}。`
                  )
                : t("Two swings, much the same.", "两次挥杆，几乎一样。")
            }
          />
          <p className="lead">{t(`From ${label(a)} to ${label(b)}.`, `从 ${label(a)} 到 ${label(b)}。`)}</p>
          <div className="row">
            <button className="btn quiet" onClick={onClose}>
              {t("Back to library", "回到挥杆库")}
            </button>
          </div>
        </div>
      </div>
      <main>
        <div className="seg" style={{ marginTop: 32 }}>
          {PHASES.map((p) => (
            <button key={p} className={p === phase ? "on" : ""} aria-pressed={p === phase} onClick={() => setPhase(p)}>
              {bi(PHASE_NAME[p])}
            </button>
          ))}
        </div>
        <div className="cmpcols">
          {sides.map((s, i) => (
            <figure key={i}>
              {stillFor(s) ? <img src={stillFor(s)} alt={`${label(s)}, ${bi(PHASE_NAME[phase])}`} /> : <p className="note">{t("No still saved", "没有保存画面")}</p>}
              <figcaption>
                <b>{i ? "B" : "A"}</b> {label(s)}, {viewName(s.meta.view)}
              </figcaption>
            </figure>
          ))}
        </div>

        <div className="tablewrap" style={{ maxWidth: 880 }}>
          <table>
            <thead>
              <tr>
                <th>{t("Number", "数据")}</th>
                <th>A</th>
                <th>B</th>
                <th>{t("B minus A", "B 减 A")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className={r === top ? "most" : ""}>
                  <td>{t(r.label, r.zh)}</td>
                  <td>{r.va.toFixed(r.digits)}</td>
                  <td>{r.vb.toFixed(r.digits)}</td>
                  <td>
                    {r.delta >= 0 ? "+" : ""}
                    {r.delta.toFixed(r.digits)}
                    {unitOf(r)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {viewMismatch && (
          <p className="note">
            {t(
              `Filmed from different angles, ${viewName(a.meta.view)} and ${viewName(b.meta.view)}. Only tempo, timing and hand speed compare fairly, so head and hip movement are hidden.`,
              `两段拍摄角度不同（${viewName(a.meta.view)}和${viewName(b.meta.view)}）。只有节奏、时间和手速能公平比较，所以隐藏了头部和髋部移动。`
            )}
          </p>
        )}
        {heightMismatch && (
          <p className="note">
            {t(
              `Saved with different heights, ${a.meta.heightCmAtSave} and ${b.meta.heightCmAtSave} cm. Speed is scaled from height, so the mph gap is approximate.`,
              `保存时的身高不同（${a.meta.heightCmAtSave} 和 ${b.meta.heightCmAtSave} cm）。速度按身高换算，所以 mph 差值只是近似。`
            )}
          </p>
        )}
        {clubMismatch && (
          <p className="note">
            {t(
              "Different clubs. A longer club is swung faster, so hand speed isn't a fair comparison.",
              "球杆不同。长杆挥得更快，手速不能直接比。"
            )}
          </p>
        )}
      </main>
    </>
  );
}
