// Turns raw metrics into a good / okay / needs-work read + a suggestive, data-driven
// summary — so "Tempo 2.0" reads as "a touch quick" rather than a bare number, and the
// metrics lead-in + "what to work on" change with the actual swing instead of a fixed line.
// Thresholds are the fault gates in analysis.ts: sway and vert grade "work" at >15 / >12 exactly
// where the fault fires, and the rushed fault asks gradeTempo, so a badge can't contradict it.
import type { Metrics, SpeedAnalysis } from "./analysis";
import { clubSpeedBand, type Club } from "./pace";

export type Level = "good" | "ok" | "work";
export type Grade = { level: Level; en: string; zh: string };

const RANK: Record<Level, number> = { good: 0, ok: 1, work: 2 };

export function gradeTempo(raw: number): Grade | null {
  if (!Number.isFinite(raw)) return null;
  const t = Math.round(raw * 10) / 10; // graded as it is shown, so 2.5 never reads two ways
  if (t >= 2.5 && t <= 3.6) return { level: "good", en: "smooth", zh: "流畅" };
  // A reading can be a few tenths out, so just past the line is not worth a correction.
  if (t >= 2.2 && t <= 3.9) return { level: "good", en: "close to smooth", zh: "接近流畅" };
  if (t >= 1.8 && t < 2.2) return { level: "ok", en: "a touch quick", zh: "略快" };
  if (t > 3.9 && t <= 4.5) return { level: "ok", en: "a touch slow", zh: "略慢" };
  if (t < 1.8) return { level: "work", en: "rushed", zh: "偏急" };
  return { level: "work", en: "very slow", zh: "偏慢" };
}

export function gradeSway(p: number): Grade {
  if (p < 10) return { level: "good", en: "steady", zh: "稳" };
  if (p <= 15) return { level: "ok", en: "a little loose", zh: "略大" };
  return { level: "work", en: "too much", zh: "过大" };
}

export function gradeVert(p: number): Grade {
  if (p < 8) return { level: "good", en: "steady", zh: "稳" };
  if (p <= 12) return { level: "ok", en: "a little loose", zh: "略大" };
  return { level: "work", en: "too much", zh: "过大" };
}

// Hand speed is genuinely hard to grade (it's HAND speed, not clubhead, and "good" depends
// on club/level), so this is a soft orientation only — never the harsh "work" band — and the
// UI labels it rough. Bands are on body-heights/sec (height-independent). When the club is
// known the band shifts with it (driver faster, wedge slower); unset = the neutral band.
export function gradeHandSpeed(bh: number | null | undefined, club?: Club | null): Grade | null {
  if (!bh || !Number.isFinite(bh)) return null;
  const b = clubSpeedBand(club);
  if (!Number.isFinite(b.lo) || !Number.isFinite(b.hi)) return null; // e.g. putt — no speed read
  if (bh >= b.hi) return { level: "good", en: "quick", zh: "偏快" };
  if (bh >= b.lo) return { level: "ok", en: "solid", zh: "中等" };
  return { level: "ok", en: "developing", zh: "发展中" };
}

// A suggestive sentence about the single metric most worth attention.
function suggest(key: "tempo" | "sway" | "vert", m: Metrics): { en: string; zh: string } {
  if (key === "tempo") {
    const t = m.tempoRatio.toFixed(1);
    return m.tempoRatio < 2.5
      ? {
          en: `Your tempo is ${t} to 1. Smooth is near 3, so slow the change at the top first.`,
          zh: `上杆用时是下杆的 ${t} 倍，流畅约为 3 倍。先把顶点的转换放慢。`,
        }
      : {
          en: `Your tempo is ${t} to 1. Smooth is near 3, so keep the club moving through the top.`,
          zh: `上杆用时是下杆的 ${t} 倍，流畅约为 3 倍。过顶点时别停太久。`,
        };
  }
  if (key === "sway") {
    return {
      en: `Your head drifts ${m.headSwayPct.toFixed(0)}% of your height side to side. Quiet that first.`,
      zh: `你的头左右移动了身高的 ${m.headSwayPct.toFixed(0)}%。先把它稳住。`,
    };
  }
  return {
    en: `Your head moves ${m.headVertPct.toFixed(0)}% of your height up and down. Quiet that first.`,
    zh: `你的头上下移动了身高的 ${m.headVertPct.toFixed(0)}%。先把它稳住。`,
  };
}

export type MetricRead = {
  tempo: Grade | null;
  sway: Grade;
  vert: Grade;
  hand: Grade | null;
  worstKey: "tempo" | "sway" | "vert";
  allGood: boolean;
  leadEn: string;
  leadZh: string;
  focusEn: string; // one-line "the thing to nudge", for "what to work on"
  focusZh: string;
};

export function readMetrics(m: Metrics, speed: SpeedAnalysis | null, club?: Club | null): MetricRead {
  const tempo = gradeTempo(m.tempoRatio);
  const sway = gradeSway(m.headSwayPct);
  const vert = gradeVert(m.headVertPct);
  const hand = gradeHandSpeed(speed?.peak, club);

  const core: { key: "tempo" | "sway" | "vert"; g: Grade }[] = [
    ...(tempo ? [{ key: "tempo" as const, g: tempo }] : []),
    { key: "sway", g: sway },
    { key: "vert", g: vert },
  ];
  const worst = core.slice().sort((a, b) => RANK[b.g.level] - RANK[a.g.level])[0];
  const allGood = core.every((c) => c.g.level === "good");
  const s = suggest(worst.key, m);

  return {
    tempo,
    sway,
    vert,
    hand,
    worstKey: worst.key,
    allGood,
    leadEn: allGood
      ? "All steady. The next gain is doing it again: film a few and see how far apart they land."
      : s.en,
    leadZh: allGood
      ? "都很稳。下一步是再做一次：多拍几次，看看差多少。"
      : s.zh,
    focusEn: allGood
      ? "Nothing here is off. Next is repeating it: film three or more and see which number moves most."
      : s.en,
    focusZh: allGood
      ? "这里没有问题。拍三次以上，看哪个数字波动最大。"
      : s.zh,
  };
}
