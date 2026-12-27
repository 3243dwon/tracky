"use client";

import type { Analysis } from "@/lib/analysis";
import type { Level } from "@/lib/grade";
import { classifyPace, PACE_TEMPO_LO, PACE_TEMPO_HI } from "@/lib/pace";
import Fig from "./Fig";
import { useLang } from "./Lang";

// "Too fast or too slow?": a pace verdict, from tempo so slow-mo can't fool it. Hand speed is
// not judged here: one camera reads it too roughly to hold against anyone else's.

type Word = { en: string; zh: string; level: Level } | null;
const PACE: Record<string, Word> = {
  quick: { en: "too quick", zh: "偏快", level: "ok" },
  onpace: { en: "on pace", zh: "刚好", level: "good" },
  slow: { en: "too slow", zh: "偏慢", level: "ok" },
  na: null,
};
export default function PaceCard({ analysis }: { analysis: Analysis }) {
  const { t, bi } = useLang();
  const { tempoRatio: tempo, backswingS, downswingS } = analysis.metrics;
  const word = (w: Word) => (w ? { level: w.level, word: bi(w) } : null);

  return (
    <>
      <div className="figs three">
        <Fig k={t("Tempo", "节奏")} v={!Number.isFinite(tempo) ? "–" : tempo.toFixed(1)} unit={t("to 1", "比 1")} grade={word(PACE[classifyPace(tempo)])} />
        <Fig k={t("Good range", "推荐区间")} v={`${PACE_TEMPO_LO}–${PACE_TEMPO_HI}`} unit={t("to 1", "比 1")} />
        <Fig k={t("Whole swing, rough", "整次挥杆，粗略")} v={`~${(backswingS + downswingS).toFixed(2)}`} unit="s" />
      </div>
      <p className="note" style={{ marginTop: 24 }}>
        {t(
          "Pace comes from the tempo ratio, so it holds up on slow-mo clips. The seconds don't: slow-mo stretches them.",
          "节奏由上下杆的比例判断，慢动作视频也准。秒数则不然，慢动作会把它拉长。"
        )}
      </p>
    </>
  );
}
