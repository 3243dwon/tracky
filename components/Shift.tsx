"use client";

import { useMemo } from "react";
import type { Analysis } from "@/lib/analysis";
import type { ClubAnalysis } from "@/lib/club";
import { makePlate, type Track } from "@/lib/plate";
import { useLang } from "./Lang";
import { Figure } from "./Plate";

/** How far the head moved: the body at both ends of it, the earlier one behind, and the gap between them. */
export default function Shift({ analysis: a, track, club, sample }: { sample?: boolean; analysis: Analysis; track: Track; club: ClubAnalysis | null }) {
  const { t } = useLang();
  const plate = useMemo(() => makePlate(a, track, club?.path ?? null), [a, track, club]);
  // The same two frames that the percentage is measured between.
  const e = plate?.ends?.sway;
  if (!e) return null;
  const [from, to] = e;
  const [x0, x1] = [from.head[0], to.head[0]];
  const pts = [from, to].flatMap((b) => [b.head, ...b.torso, ...b.arms.flat(), ...b.limbs.flat(), ...(b.guess ?? []).flat()]);
  const xs = pts.map((p) => p[0]);
  const top = Math.min(...pts.map((p) => p[1])) - 0.12;
  const left = Math.min(...xs) - 0.1;
  const pct = a.metrics.headSwayPct.toFixed(0);
  return (
    <svg
      className="shift"
      viewBox={`${left} ${top - 0.08} ${Math.max(Math.max(...xs) + 0.1, Math.max(x0, x1) + 0.24) - left} ${0.14 - top}`}
      role="img"
      aria-label={t(`The head at the two ends of its travel, ${pct}% of body height apart`, `头部移动的两端，相差身高的 ${pct}%`)}
    >
      <Figure body={from} className="ghost" sample={sample} />
      <Figure body={to} sample={sample} />
      <path className="plumb" d={`M${x0} ${top}V0.03M${x1} ${top}V0.03`} />
      <path className="measure" d={`M${x1} ${top}H${x0}`} />
      <text x={Math.max(x0, x1) + 0.03} y={top + 0.015}>
        {pct}%
      </text>
    </svg>
  );
}
