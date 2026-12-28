// Shot outcome — the one thing the camera can't see but the golfer always knows:
// what the ball actually did. The user taps it (optional), and we RELATE it to what
// we MEASURED — we never let it become a clubface claim. This is how the app
// responsibly separates a slice from a pull (the line it has always refused to
// guess): both come from the same out-to-in path we already trace, and only the
// user's report tells the two apart. The rules are deliberately conservative:
//   • never promote or invent a fault that didn't fire on its own thresholds,
//   • when the report CONTRADICTS what we measured, hedge — don't reconcile,
//   • when the report names something the camera structurally CANNOT see (launch
//     height), relate it only where a measured cause exists — and say so either way,
//   • on a low-confidence trace, log the report but relate it to nothing.
import type { Fault } from "./analysis";
import type { Hand } from "./club";

export type Outcome = "flush" | "slice" | "hook" | "pull" | "push" | "thin" | "fat" | "low";

const PATH_FOCUS = "slice / swing path";
const STRIKE_FOCUS = "strike consistency";

// Which way each miss points, in the golfer's own frame (mirrors with handedness).
// slice & push end up on the weak side; hook & pull on the strong side (for a
// right-hander: weak = right, strong = left).
function sides(hand: Hand) {
  const weakEn = hand === "L" ? "left" : "right";
  const strongEn = hand === "L" ? "right" : "left";
  const weakZh = hand === "L" ? "左" : "右";
  const strongZh = hand === "L" ? "右" : "左";
  return { weakEn, strongEn, weakZh, strongZh };
}

// Chips the user taps — concrete and handedness-correct so the label isn't ambiguous.
export function outcomeChips(hand: Hand): { key: Outcome; label: string; en: string; zh: string }[] {
  const { weakEn, strongEn, weakZh, strongZh } = sides(hand);
  const chip = (key: Outcome, en: string, zh: string) => ({ key, en, zh, label: `${en} · ${zh}` });
  return [
    chip("flush", "Flush", "扎实"),
    chip("slice", `Slice, curves ${weakEn}`, `Slice，弯向${weakZh}`),
    chip("hook", `Hook, curves ${strongEn}`, `Hook，弯向${strongZh}`),
    chip("pull", `Pull, straight ${strongEn}`, `Pull，直接偏${strongZh}`),
    chip("push", `Push, straight ${weakEn}`, `Push，直接偏${weakZh}`),
    chip("low", "Low flight", "弹道低"),
    chip("thin", "Thin or topped", "打薄、剃头"),
    chip("fat", "Fat or chunked", "打肥、剁地"),
  ];
}

const NAME: Record<Outcome, { en: string; zh: string }> = {
  flush: { en: "flush", zh: "扎实球" },
  slice: { en: "slice", zh: "slice（弯离身体侧）" },
  hook: { en: "hook", zh: "hook（弯向身体侧）" },
  pull: { en: "pull", zh: "拉球（直接偏向身体侧的反向）" },
  push: { en: "push", zh: "推球" },
  thin: { en: "thin/topped strike", zh: "打薄/剃头" },
  fat: { en: "fat/chunked strike", zh: "打肥/剁地" },
  low: { en: "low ball flight", zh: "低弹道" },
};

const sliceClause =
  "You said it sliced. The out-to-in path we measured is half of that. The other half is an open clubface, which one camera can't see. 你说这一杆右曲了。我们量到的外到内路径是一半原因，另一半是杆面打开，单摄像头看不到。";

const pullClause =
  "You said it pulled. That is the same out-to-in path as a slice, with the clubface square to it. We can't see the face, so your answer is what tells the two apart. 你说这一杆拉球了。它和右曲是同一条外到内路径，只是杆面对着路径。我们看不到杆面，靠你的回答才分得清。";

function strikeClause(o: "thin" | "fat"): string {
  const nameEn = o === "fat" ? "fat" : "thin";
  const nameZh = o === "fat" ? "打肥" : "打薄";
  return `You said it was ${nameEn}. That fits the moving low point above. 你说这一杆${nameZh}了，和上面说的最低点移动吻合。`;
}

// Launch height is the report the camera is FURTHEST from: it's set by dynamic loft,
// where the ball meets the face, and attack angle — a pose trace sees none of the three.
// So `low` never gets the confident voice thin/fat get. It relates ONLY to a measured
// moving low point (a thin strike really does fly low and run), and even then it says
// "consistent", not "this is why". Deliberately NOT matched to the posture faults: early
// extension would fit, but its focus is shared with reverse pivot, which causes the
// OPPOSITE miss (weak and high) — matching on that focus would relate half of them
// backwards, and a wrong relation is worse here than no relation.
const lowFlightClause =
  "You said it came out low. Height comes from dynamic loft, where you hit the face and attack angle, and one camera sees none of them. The moving low point above does thin the strike, and thin ones fly low. Consistent, not conclusive. 你说这一杆弹道低。高度取决于动态杆面倾角、击球点和攻角，单摄像头都看不到。不过上面说的最低点移动会让球打薄，打薄的球就低。吻合，但不是定论。";

const noLowFlightNote =
  "You said it came out low. We won't pretend we measured that, and we saw nothing here that would cause it. A low iron is often not a fault. Look at your divot: if it starts behind the ball, you are hitting up on it. 你说这一杆弹道低。我们不会假装量到了，这一杆也没看到会造成它的原因。铁杆弹道低常常不是毛病。看看草皮：如果从球的后面开始，说明你在往上捞。";

function noPathNote(o: Outcome): string {
  const n = NAME[o];
  // Over the top gives slices and pulls. Its absence says nothing about a hook or a push.
  if (o === "hook" || o === "push")
    return `You said ${n.en}. That usually comes from the opposite path to the one we look for, or from the clubface, which one camera can't see. So nothing on this page explains it, and the drill stays as it is. 你说是${n.zh}。它通常来自和我们检测的相反的路径，或者来自杆面，单摄像头看不到。所以这一页解释不了它，练习也不变。`;
  return `You said ${n.en}, but we didn't measure an over-the-top path on this swing. The clubface does the rest, and one camera can't see it. Film from behind for a better look at the path. 你说是${n.zh}，但这一杆没量到过顶的路径。其余取决于杆面，单摄像头看不到。从后方拍，路径会更清楚。`;
}

function disagreeNote(o: "hook" | "push"): string {
  const n = NAME[o];
  return `You said ${n.en}, but the path we measured is over the top, which usually gives a slice or a pull. Either the clubface did something we can't see, or the track is off. Film from behind to settle it. 你说是${n.zh}，但我们量到的路径偏过顶，通常打出右曲或拉球。可能是杆面做了我们看不到的事，也可能是追踪不准。从后方拍一段就能确认。`;
}

function noStrikeNote(o: "thin" | "fat"): string {
  const n = NAME[o];
  return `You said ${n.en}, but your head and hips stayed steady on this swing. We didn't measure a cause. 你说是${n.zh}，但这一杆头和髋都很稳，没量到原因。`;
}

function lowConfNote(o: Outcome): string {
  const n = NAME[o];
  return `You said ${n.en}. This track isn't clean enough to say why. Film again. 你说是${n.zh}。这段追踪不够干净，说不出原因，请重拍。`;
}

const flushNote =
  "You said flush. One good strike doesn't clear what we measured, but it means there is no hurry. See if it holds over a few more. 你说这一杆很扎实。一次打好不代表上面的测量不算数，但也不用急着改。再多打几杆，看看能不能保持。";

export type OutcomeResult = { faults: Fault[]; note: string | null };

// Move `target` to the front of the list and attach the reported-vs-measured clause.
function promote(faults: Fault[], target: Fault, reported: string): Fault[] {
  const augmented: Fault = { ...target, reported };
  return [augmented, ...faults.filter((f) => f !== target)];
}

// Relate a user-reported outcome to the faults we already fired. NEVER lowers a
// gate, NEVER promotes a fault that didn't independently fire, and on a shaky
// trace (lowConf) relates the report to nothing.
export function applyOutcome(
  faults: Fault[],
  outcome: Outcome | null,
  hand: Hand,
  lowConf: boolean
): OutcomeResult {
  if (!outcome) return { faults, note: null };
  if (lowConf) return { faults, note: lowConfNote(outcome) };
  if (outcome === "flush") return { faults, note: flushNote };

  const pathFault = faults.find((f) => f.focus === PATH_FOCUS) ?? null;
  const strikeFault = faults.find((f) => f.focus === STRIKE_FOCUS) ?? null;

  // Curve / start-direction reports relate to the swing-path verdict.
  if (outcome === "slice" || outcome === "pull") {
    if (pathFault) return { faults: promote(faults, pathFault, outcome === "slice" ? sliceClause : pullClause), note: null };
    return { faults, note: noPathNote(outcome) };
  }
  // A hook/push is in-to-out — it CONTRADICTS a measured over-the-top path, so we
  // hedge rather than reconcile; we never promote here.
  if (outcome === "hook" || outcome === "push") {
    return { faults, note: pathFault ? disagreeNote(outcome) : noPathNote(outcome) };
  }
  // Strike reports relate to the head/hip-movement verdict.
  if (outcome === "thin" || outcome === "fat") {
    if (strikeFault) return { faults: promote(faults, strikeFault, strikeClause(outcome)), note: null };
    return { faults, note: noStrikeNote(outcome) };
  }
  // Flight height rides on the same low-point verdict, but hedged a tier further down —
  // see lowFlightClause. No measured low-point movement means no relation at all.
  if (outcome === "low") {
    if (strikeFault) return { faults: promote(faults, strikeFault, lowFlightClause), note: null };
    return { faults, note: noLowFlightNote };
  }
  return { faults, note: null };
}
