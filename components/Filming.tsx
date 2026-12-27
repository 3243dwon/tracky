"use client";

import type { Analysis } from "@/lib/analysis";
import type { ClubAnalysis } from "@/lib/club";
import { makePlate, type Track } from "@/lib/plate";
import { useMemo } from "react";
import { useLang } from "./Lang";
import { Figure, Hang } from "./Plate";

/** A phone, upright, its middle at x, y. */
const Phone = ({ x, y, w = 0.12 }: { x: number; y: number; w?: number }) => <rect className="phone" x={x - w / 2} y={y - w} width={w} height={w * 2} rx={w * 0.16} />;

/** From above: a phone lying along `turn`, and what it sees. */
const Eye = ({ x, y, turn }: { x: number; y: number; turn: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path className="view" d="M0 0L0.62 -0.3V0.3Z" />
    <rect className="phone" x={-0.03} y={-0.075} width={0.05} height={0.15} rx={0.015} />
  </g>
);

/** How to film a swing, drawn with the same golfer as everything else. */
export default function Filming({ analysis: a, track, club }: { analysis: Analysis; track: Track; club: ClubAnalysis | null }) {
  const { t } = useLang();
  const plate = useMemo(() => makePlate(a, track, club?.path ?? null), [a, track, club]);
  const stood = plate?.at(a.times.address)?.body;
  const struck = plate?.at(a.times.impact)?.body;
  if (!plate || !stood || !struck) return null;
  const { box } = plate;
  // The whole fan, held inside an upright phone.
  const k = 0.68 / box.w;
  const into = `translate(${-(box.x + box.w / 2) * k} ${-0.62 - (box.y + box.h / 2) * k}) scale(${k})`;

  const steps = [
    {
      name: t("Phone", "手机"),
      how: t("Upright, propped still, at hip height.", "竖着放稳，与髋同高。"),
      art: (
        <>
          <g transform="translate(0.34 0)">
            <Figure body={stood} />
          </g>
          <path className="plumb" d="M-0.42 -0.52H0.2" />
          <path className="stand" d="M-0.5 -0.4V-0.16M-0.5 -0.16L-0.6 0M-0.5 -0.16L-0.4 0" />
          <Phone x={-0.5} y={-0.52} />
        </>
      ),
    },
    {
      name: t("Angle", "角度"),
      how: t("Facing you, or behind your hands looking down the target line. Seen here from above.", "正对着你，或在手的后方朝目标线拍。这是俯视图。"),
      art: (
        <>
          <Eye x={0.12} y={-0.04} turn={-90} />
          <Eye x={-0.6} y={-0.56} turn={0} />
          <path className="plumb" d="M-0.5 -0.56H0.64" />
          <path className="body-top" d="M-0.04 -0.86H0.28M-0.03 -0.85L0.11 -0.68L0.27 -0.85" />
          <circle cx={0.12} cy={-0.88} r={0.075} />
          <path className="shaft" d="M0.11 -0.69L0.12 -0.57" />
          <circle className="ball" cx={0.12} cy={-0.55} r={0.024} />
        </>
      ),
    },
    {
      name: t("Frame", "取景"),
      how: t("All of you and all of the club, start to finish, as large as they fit.", "从起杆到收杆，全身和整支球杆都要入镜，并尽量占满画面。"),
      art: (
        <>
          <rect className="phone open" x={-0.38} y={-1.22} width={0.76} height={1.22} rx={0.07} />
          <g transform={into}>
            <Hang plate={plate} />
            <Figure body={struck} />
            {plate.strike && <path className="strike" d={`M${plate.strike.line.map((p) => p.join(" ")).join("L")}`} />}
          </g>
        </>
      ),
    },
    {
      name: t("Length", "时长"),
      how: t("Up to three minutes. It finds each swing in the clip by itself.", "最长三分钟。它会自己找出每一次挥杆。"),
      art: (
        <>
          {[-0.42, 0.04, 0.46].map((x) => (
            <g key={x}>
              <g transform={`translate(${x - (box.x + box.w / 2) * 0.26} ${-0.44 - (box.y + box.h) * 0.26}) scale(0.26)`}>
                <Hang plate={plate} />
              </g>
              <path className="stand" d={`M${x - 0.07} -0.3H${x + 0.07}`} />
            </g>
          ))}
          <path className="plumb" d="M-0.64 -0.3H0.64" />
        </>
      ),
    },
  ];
  return (
    <section className="sec">
      <h2>{t("How to film it", "怎么拍")}</h2>
      <ol className="steps">
        {steps.map((s) => (
          <li key={s.name}>
            <svg viewBox="-0.7 -1.26 1.4 1.3" aria-hidden="true">
              {s.art}
            </svg>
            <h3>{s.name}</h3>
            <p>{s.how}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
