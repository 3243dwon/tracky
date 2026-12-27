// The one line a swing is summed up by. A fault says itself in plain words; without one the
// tempo is the finding; a rough track says that it is rough.
import { flagFaults, watchNotes, type Analysis, type Fault } from "./analysis";
import { gradeTempo } from "./grade";
import { splitBilingual, type Bi } from "./lang";

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function headline(a: Analysis, topFault: Fault | undefined): Bi {
  if (a.quality.confidence === "low") return { en: "Too rough to call.", zh: "看不准，先不下结论。" };
  if (topFault) return splitBilingual(topFault.say ?? topFault.title);
  const r = a.metrics.tempoRatio;
  const g = gradeTempo(r);
  if (!g) return { en: "Swing found. Tempo unclear.", zh: "找到挥杆，节奏不清楚。" };
  // No-break spaces keep "2.7 to 1" on one line.
  return { en: `${r.toFixed(1)}\u00a0to\u00a01. ${upper(g.en)}.`, zh: `${r.toFixed(1)}\u00a0比\u00a01，${g.zh}。` };
}

/** A saved swing keeps the words it was saved with. Say the same findings in today's words. */
export function refreshWords(a: Analysis): Analysis {
  const fresh = flagFaults(a.metrics);
  return {
    ...a,
    faults: a.faults.map((f) => fresh.find((x) => x.title === f.title) ?? f),
    notes: a.notes.length ? watchNotes(a.metrics) : [],
  };
}
