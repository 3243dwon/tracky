"use client";

import type { Analysis } from "@/lib/analysis";
import type { Level } from "@/lib/grade";
import { readPace, PACE_TEMPO_LO, PACE_TEMPO_HI, type Club } from "@/lib/pace";
import Fig from "./Fig";
import { useLang } from "./Lang";

// "Too fast or too slow?": a pace verdict (from tempo, so slow-mo can't fool it) plus
// where your hand speed falls against a typical range for your height.

type Word = { en: string; zh: string; level: Level } | null;
const PACE: Record<string, Word> = {
  quick: { en: "too quick", zh: "偏快", level: "ok" },
  onpace: { en: "on pace", zh: "刚好", level: "good" },
  slow: { en: "too slow", zh: "偏慢", level: "ok" },
  na: null,
};
const SPEED: Record<string, Word> = {
  low: { en: "below typical", zh: "低于常见", level: "ok" },
  typical: { en: "typical", zh: "常见区间", level: "good" },
  high: { en: "above typical", zh: "高于常见", level: "good" },
  na: null,
};
const CLUB_LABEL: Record<Club, { en: string; zh: string }> = {
  driver: { en: "driver", zh: "一号木" },
  iron: { en: "iron", zh: "铁杆" },
  wedge: { en: "wedge", zh: "挖起杆" },
  putt: { en: "putter", zh: "推杆" },
};

export default function PaceCard({ analysis, heightCm, club }: { analysis: Analysis; heightCm: number; club?: Club | null }) {
  const { t, bi } = useLang();
  const r = readPace(analysis, heightCm, club);
  const word = (w: Word) => (w ? { level: w.level, word: bi(w) } : null);
  const noBand = r.speed === "na" && club === "putt";

  return (
    <>
      <div className="figs three">
        <Fig k={t("Tempo", "节奏")} v={!Number.isFinite(r.tempo) ? "–" : r.tempo.toFixed(1)} unit={t("to 1", "比 1")} grade={word(PACE[r.pace])} />
        <Fig k={t("Good range", "推荐区间")} v={`${PACE_TEMPO_LO}–${PACE_TEMPO_HI}`} unit={t("to 1", "比 1")} />
        <Fig k={t("Whole swing, rough", "整次挥杆，粗略")} v={`~${r.totalSwingS.toFixed(2)}`} unit="s" />
        <Fig
          k={t("Peak hand speed", "手部峰值速度")}
          v={r.peakMph != null ? `~${Math.round(r.peakMph)}` : "–"}
          unit="mph"
          grade={word(SPEED[r.speed])}
        />
        <Fig
          k={club ? t(`Typical, ${CLUB_LABEL[club].en}`, `${CLUB_LABEL[club].zh}常见区间`) : t("Typical for your height", "你身高的常见区间")}
          v={noBand ? "–" : `~${Math.round(r.bandLoMph)}–${Math.round(r.bandHiMph)}`}
          unit={noBand ? t("putts aren't a speed read", "推杆不看速度") : "mph"}
        />
      </div>
      <p className="note" style={{ marginTop: 24 }}>
        {t(
          "Pace comes from the tempo ratio, so it holds up on slow-mo clips. The seconds don't: slow-mo stretches them. The speed range is what's common at your height, not a target.",
          "节奏由上下杆的比例判断，慢动作视频也准。秒数则不然，慢动作会把它拉长。速度区间是你这个身高的常见范围，不是目标。"
        )}
      </p>
    </>
  );
}
