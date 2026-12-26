"use client";

import { PHASES, type Analysis } from "@/lib/analysis";
import { horizonBars } from "@/lib/horizon";
import { useLang } from "./Lang";

export const PHASE_NAME = {
  address: { en: "Address", zh: "瞄球" },
  top: { en: "Top", zh: "顶点" },
  impact: { en: "Impact", zh: "触球" },
  finish: { en: "Finish", zh: "收杆" },
} as const;

/** One very large line whose words arrive one after another. */
export function BigLine({ text }: { text: string }) {
  // Chinese has no spaces, so it rises phrase by phrase. A no-break space keeps "2.7 to 1" whole.
  const words = text.split(/(?<=[，。])| +/).filter(Boolean);
  return (
    <h1 className="big" key={text}>
      {words.map((w, i) => (
        <span key={i}>
          <span className="word" style={{ "--i": i } as React.CSSProperties}>
            {w}
          </span>{" "}
        </span>
      ))}
    </h1>
  );
}

// The horizon is the swing: one bar per moment, as tall as the hands were fast, with the
// sun sitting where the club met the ball. With no speed trace there is no horizon.
export function Horizon({ analysis }: { analysis: Analysis }) {
  const { t } = useLang();
  const h = horizonBars(analysis);
  if (!h) return null;
  const w = 100 / h.bars.length;
  return (
    <div className="horizonwrap">
      <div className="horizon">
        <div className="glow" style={{ left: `${h.at.impact.toFixed(2)}%` }} />
        <svg
          className="bars"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          role="img"
          aria-label={t("Hand speed through the swing, highest near impact", "整次挥杆的手部速度，触球附近最高")}
        >
          {h.bars.map((b, i) => (
            <rect
              key={i}
              x={(i * w).toFixed(3)}
              y={(100 - b.h * 100).toFixed(2)}
              width={(w * 0.62).toFixed(3)}
              height={(b.h * 100).toFixed(2)}
              fill={b.part === "down" ? "#fff" : b.part === "back" ? "rgba(255,255,255,0.62)" : "rgba(28,42,79,0.42)"}
              style={{ animationDelay: `${i * 4}ms` }}
            />
          ))}
        </svg>
        <div className="sun" style={{ left: `${h.at.impact.toFixed(2)}%` }} />
      </div>
    </div>
  );
}

export function Sea({ analysis, note }: { analysis: Analysis; note: React.ReactNode }) {
  const { bi } = useLang();
  const h = horizonBars(analysis);
  // On a clip with a long finish, top and impact sit too near each other to both be centred.
  return (
    <div className="sea">
      {h && (
        <div className="ticks">
          {PHASES.map((p) => (
            <div key={p} className={p === "top" && h.at.impact - h.at.top < 16 ? "close" : undefined} style={{ left: `${h.at[p].toFixed(2)}%` }}>
              <b>{bi(PHASE_NAME[p])}</b>
              <span>{(analysis.times[p] - analysis.times.address).toFixed(2)}s</span>
            </div>
          ))}
        </div>
      )}
      <p className="note">{note}</p>
    </div>
  );
}
