"use client";

import { useState } from "react";
import type { Fault } from "@/lib/analysis";
import type { Hand } from "@/lib/club";
import { clubFault } from "@/lib/club";
import { readMetrics, type Grade } from "@/lib/grade";
import { applyOutcome, outcomeChips, type Outcome } from "@/lib/outcome";
import type { Club } from "@/lib/pace";
import type { Bi } from "@/lib/lang";
import type { SwingResult } from "@/lib/swing";
import ClubCard from "./ClubCard";
import CoachCard from "./CoachCard";
import ConsistencyCard from "./ConsistencyCard";
import Fig from "./Fig";
import Glossary from "./Glossary";
import { Foot } from "./Landing";
import { useLang } from "./Lang";
import PaceCard from "./PaceCard";
import PlaneCard from "./PlaneCard";
import Player from "./Player";
import ScrubHero from "./ScrubHero";
import Section from "./Section";
import SequenceCard from "./SequenceCard";
import { BigLine, Horizon, PHASE_NAME, Sea } from "./Sky";
import SpeedChart from "./SpeedChart";

const CLUBS: { key: Club; en: string; zh: string }[] = [
  { key: "driver", en: "Driver", zh: "木杆" },
  { key: "iron", en: "Iron", zh: "铁杆" },
  { key: "wedge", en: "Wedge", zh: "挖起杆" },
  { key: "putt", en: "Putter", zh: "推杆" },
];

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// One fault. The drill (`fix`) is withheld on a low-confidence track, the same silence
// every prescription here obeys.
function FaultRow({ f, lowConf }: { f: Fault; lowConf: boolean }) {
  const { t, split } = useLang();
  return (
    <li>
      <h3>{split(f.title)}</h3>
      <p>{upper(split(f.mishit))}</p>
      <p className="note">{upper(split(f.detail))}</p>
      {f.reported && (
        <p>
          <b>{t("You told us.", "你的反馈。")}</b> {split(f.reported)}
        </p>
      )}
      {f.fix && !lowConf && (
        <p>
          <b>{t("Try this.", "这样练。")}</b> {split(f.fix)}
        </p>
      )}
    </li>
  );
}

export default function Results({
  swings,
  sel,
  onSel,
  heightCm,
  onHeightCm,
  hand,
  onHand,
  club: selClub,
  onClub,
  outcome,
  onOutcome,
  saving,
  onSave,
  onNew,
  skipped,
  nav,
}: {
  swings: SwingResult[];
  sel: number;
  onSel: (i: number) => void;
  heightCm: number;
  onHeightCm: (v: number) => void;
  hand: Hand;
  onHand: (h: Hand) => void;
  club: Club | null;
  onClub: (c: Club | null) => void;
  outcome: Outcome | null;
  onOutcome: (o: Outcome | null) => void;
  saving: boolean;
  onSave: (r: SwingResult) => void;
  onNew: () => void;
  skipped: Bi[];
  nav: React.ReactNode;
}) {
  const { t, bi, split } = useLang();
  const [seekSig, setSeekSig] = useState<{ t: number; n: number } | null>(null);
  const cur = swings[sel];
  const a = cur.analysis;
  const m = a.metrics;
  const club = cur.club;

  // A window that only squeaked past the loosened quality gate: hedge the read and drop
  // the drills, so a marginal track can't pose as a confident diagnosis.
  const lowConf = a.quality.confidence === "low";
  // Recompute the clubhead fault's COPY from the CURRENT handedness (geometry is
  // unchanged), so flipping the right/left toggle updates the feel-cue live.
  const clubFaultLive = club ? clubFault(club, hand) : null;
  // Body faults (pose) + the clubhead fault (motion), shown as one list, then RELATED
  // (never reconciled) to the user's reported ball flight. Re-ranks only faults that
  // already fired; on a low-confidence trace it relates to nothing.
  const baseFaults = [...a.faults, ...(clubFaultLive ? [clubFaultLive] : [])];
  const { faults, note: outcomeNote } = applyOutcome(baseFaults, outcome, hand, lowConf);
  const topFault = faults[0];
  // Split for display only: measured strike and tempo faults, then the depth-estimated
  // posture faults, so an estimate never sits next to a measured fact unlabelled.
  const strikeFaults = faults.filter((f) => f.focus !== "posture");
  const postureFaults = faults.filter((f) => f.focus === "posture");
  const mread = readMetrics(m, a.speed, selClub);
  const word = (g: Grade | null) => (g ? { level: g.level, word: bi(g) } : null);

  // The finding is the headline.
  const tempo = m.tempoRatio.toFixed(1);
  const headline = lowConf
    ? t("Too rough to call.", "看不准，先不下结论。")
    : Number.isFinite(m.tempoRatio)
      ? t(`${tempo}\u00a0to\u00a01. ${upper(mread.tempo?.en ?? "")}.`, `${tempo} 比 1，${mread.tempo?.zh ?? ""}。`)
      : t("Swing found. Tempo unclear.", "找到挥杆，节奏不清楚。");
  const finding = lowConf
    ? t(
        "The tracking was patchy or the hands were hard to follow. Take every number below as rough, and film again with your whole body in frame and the phone still.",
        "追踪不稳，或手部轨迹太弱。下面的数字都只作粗略参考。请全身入镜、手机稳住，再拍一次。"
      )
    : topFault
      ? t(`One thing to work on: ${split(topFault.title)}.`, `先练这一件：${split(topFault.title)}。`)
      : t(
          "That is your backswing against your downswing. The camera sees no fault that would cost you a strike.",
          "这是上杆与下杆的时间比。镜头没有看到会影响触球的问题。"
        );

  // Only clean swings anchor the repeatability read: folding a shaky one into the spread
  // would contradict the caution above it.
  const reliable = swings.map((s, i) => ({ a: s.analysis, i })).filter((x) => x.a.quality.confidence !== "low");
  const excluded = swings.length - reliable.length;
  const still = (name: string) => cur.stills.find((s) => s.name === name)?.url ?? cur.stills[0]?.url;

  return (
    <>
      <div className="sky">
        {nav}
        <div className="finding">
          <BigLine text={headline} />
          <p className="lead">{finding}</p>
          <div className="row">
            <button className="btn" onClick={onNew}>
              {cur.demo ? t("Read your own swing", "分析你的挥杆") : t("Read another", "再分析一段")}
            </button>
            {cur.src && (
              <button className="btn quiet" onClick={() => onSave(cur)} disabled={!!cur.saved || saving}>
                {cur.saved ? t("Saved", "已保存") : saving ? t("Saving…", "保存中…") : t("Save this swing", "保存这次挥杆")}
              </button>
            )}
          </div>
        </div>
        <Horizon analysis={a} />
      </div>
      <Sea
        analysis={a}
        note={
          cur.demo
            ? t("Sample numbers, not a real person. The bars are hand speed. The sun is impact.", "示例数字，并非真人。竖条是手部速度，太阳是触球。")
            : t("The bars are your hand speed. The sun is impact.", "竖条是你的手部速度，太阳是触球。")
        }
      />

      <main key={cur.id}>
        <div className="setup">
          {swings.length > 1 && (
            <div>
              <p className="small">{t("Swing", "第几次")}</p>
              <div className="row">
                {swings.map((s, i) => (
                  <button key={s.id} className={i === sel ? "chip on" : "chip"} aria-pressed={i === sel} onClick={() => onSel(i)}>
                    {i + 1}
                    {!cur.demo && <span>{fmtT(s.win.start)}</span>}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <p className="small">{t("You swing", "持杆手")}</p>
            <div className="row">
              {(["R", "L"] as const).map((h) => (
                <button key={h} className={hand === h ? "chip on" : "chip"} aria-pressed={hand === h} onClick={() => onHand(h)}>
                  {h === "R" ? t("Right-handed", "右手") : t("Left-handed", "左手")}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="small">{t("Club, if you like", "球杆，可不选")}</p>
            <div className="row">
              {CLUBS.map((c) => (
                <button
                  key={c.key}
                  className={selClub === c.key ? "chip on" : "chip"}
                  aria-pressed={selClub === c.key}
                  onClick={() => onClub(selClub === c.key ? null : c.key)}
                >
                  {bi(c)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <ScrubHero key={cur.id} extraction={cur.extraction} analysis={a} />

        {cur.src && (
          <section className="sec">
            <Player src={cur.src} win={cur.win} extraction={cur.extraction} analysis={a} seekSignal={seekSig} />
          </section>
        )}
        {!cur.src && !cur.demo && (
          <p className="note" style={{ marginTop: 32 }}>
            {t("Opened from your library. The video itself isn't stored, only what was measured from it.", "从挥杆库打开。视频本身不会保存，只保存测量结果。")}
          </p>
        )}

        {cur.stills.length > 0 && (
          <div className="frames">
            {cur.stills.map((s) => (
              <button
                className="frame"
                key={s.name}
                disabled={!cur.src}
                onClick={() => setSeekSig((p) => ({ t: s.time, n: (p?.n ?? 0) + 1 }))}
              >
                <img src={s.url} alt={t(`Your body at ${PHASE_NAME[s.name].en.toLowerCase()}`, `${PHASE_NAME[s.name].zh}时的身体姿态`)} />
                <span>
                  <b>{bi(PHASE_NAME[s.name])}</b>
                  <span style={{ margin: 0 }}>
                    {s.time.toFixed(2)}s
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}

        <Section
          title={t("What did the ball do?", "球怎么飞的？")}
          lead={t(
            "The camera can't see it, but you did. We match your answer to what we measured, and never claim to have seen it.",
            "镜头看不到，但你看到了。我们会把你的回答和测量结果对照，绝不会说成是我们看到的。"
          )}
        >
          <div className="row">
            {outcomeChips(hand).map((c) => (
              <button
                key={c.key}
                className={outcome === c.key ? "chip on" : "chip"}
                aria-pressed={outcome === c.key}
                onClick={() => onOutcome(outcome === c.key ? null : c.key)}
              >
                {bi(c)}
              </button>
            ))}
          </div>
          {outcomeNote && <p style={{ marginTop: 20, maxWidth: "64ch" }}>{split(outcomeNote)}</p>}
        </Section>

        <Section
          title={
            faults.length
              ? t(faults.length > 1 ? `${faults.length} things that cost strokes` : "One thing that costs strokes", `${faults.length} 个会丢杆的问题`)
              : t("No fault the camera can see", "镜头没看到问题")
          }
          lead={
            faults.length
              ? t("Bad contact loses strokes. An unpretty backswing doesn't, so it isn't here.", "丢杆是因为触球差，不是因为上杆不好看，所以后者不在这里。")
              : t("On strike alone, this swing looks sound.", "单看触球，这次挥杆很扎实。")
          }
        >
          {strikeFaults.length > 0 && (
            <ul className="list">
              {strikeFaults.map((f) => (
                <FaultRow key={f.title} f={f} lowConf={lowConf} />
              ))}
            </ul>
          )}
          {postureFaults.length > 0 && (
            <>
              <p className="note" style={{ margin: strikeFaults.length ? "32px 0 16px" : "0 0 16px" }}>
                {t("Posture is estimated from one camera. Treat these as things to check, not verdicts.", "体态由单摄像头估算，请当作检查点，而非定论。")}
              </p>
              <ul className="list">
                {postureFaults.map((f) => (
                  <FaultRow key={f.title} f={f} lowConf={lowConf} />
                ))}
              </ul>
            </>
          )}
          {a.notes.length > 0 && (
            <>
              <h3 style={{ margin: faults.length ? "32px 0 8px" : "0 0 8px" }}>{t("Worth checking", "值得留意")}</h3>
              {a.notes.map((n) => (
                <p className="note" key={n}>
                  {split(n)}
                </p>
              ))}
            </>
          )}
          {!faults.length && !a.notes.length && !mread.allGood && <p className="lead">{t(mread.focusEn, mread.focusZh)}</p>}
        </Section>

        <Section title={t("What to do next", "接下来练什么")}>
          {lowConf ? (
            <p className="lead">
              {t(
                "Film again first. A plan built on a shaky read wastes range time. One clean clip and the drills come back.",
                "先重拍。根据不可靠的读数安排练习，只会浪费时间。拍一段干净的，练习建议就会回来。"
              )}
            </p>
          ) : topFault ? (
            <>
              <p className="lead">
                {t("One focus, about 20 minutes. The drill is above. This is how to make it stay.", "只练一件，约 20 分钟。动作在上面，下面是让它留住的办法。")}
              </p>
              <ol className="list" style={{ marginTop: 24 }}>
                {(
                  [
                    ["Groove it, 10 balls", "Same club, slow, until the feel runs by itself. Then stop. Repeating one shot flatters you and fades.", "打进去，10 球", "同一支杆，放慢，直到感觉自己出来。然后停。一直重复同一杆会让你感觉良好，但很快消退。"],
                    ["Make it stick, 15 balls", "Keep the feel, change club and target every ball. It feels messier. That is what survives the first tee.", "让它留住，15 球", "保持感觉，每一球都换杆、换目标。会更乱，但这样练的才扛得住第一洞。"],
                    ["Test it", "One target, ten balls, count the clean strikes. Write the number down and beat it next time.", "考一考", "一个目标，十球，数干净的触球。记下数字，下次超过它。"],
                    ["Film one more", "You want your number to drop, not a prettier position.", "再拍一次", "你要的是那个数字下降，不是姿势更好看。"],
                  ] as const
                ).map(([en, den, zh, dzh]) => (
                  <li key={en}>
                    <h3>{t(en, zh)}</h3>
                    <p>{t(den, dzh)}</p>
                  </li>
                ))}
              </ol>
            </>
          ) : (
            <ol className="list">
              <li>
                <h3>{t("Here: film three or more", "在这里：拍三次以上")}</h3>
                <p>
                  {t(
                    "See which number wobbles most and steady that one. Repeating your own swing is the honest sign of skill (r = 0.801), not matching a model.",
                    "看哪个数字最不稳，先练稳它。重复自己的挥杆才是水平的真实标志（r = 0.801），而不是模仿标准动作。"
                  )}
                </p>
              </li>
              <li>
                <h3>{t("On the course: log one round", "在球场：记录一轮")}</h3>
                <p>
                  {t(
                    "About two thirds of the amateur gap is the long game, approach shots above all. Find where your strokes go, then practise that.",
                    "业余差距约三分之二来自长杆，尤其是进攻果岭。先找到杆数丢在哪里，再去练那里。"
                  )}
                </p>
              </li>
            </ol>
          )}
        </Section>

        <Section title={t("The numbers to trust", "可靠的数据")} lead={t(mread.leadEn, mread.leadZh)}>
          <div className="figs three">
            <Fig k={t("Tempo", "节奏")} v={Number.isNaN(m.tempoRatio) ? "–" : tempo} unit={t("to 1, smooth is near 3", "比 1，流畅约为 3")} grade={word(mread.tempo)} />
            <Fig k={t("Head, side to side", "头部左右移动")} v={`${m.headSwayPct.toFixed(0)}%`} unit={t("of height", "身高")} grade={word(mread.sway)} />
            <Fig k={t("Head, up and down", "头部上下移动")} v={`${m.headVertPct.toFixed(0)}%`} unit={t("of height", "身高")} grade={word(mread.vert)} />
            <Fig k={t("Backswing", "上杆")} v={m.backswingS.toFixed(2)} unit="s" />
            <Fig k={t("Downswing", "下杆")} v={m.downswingS.toFixed(2)} unit="s" />
            <Fig k={t("Camera angle", "拍摄角度")} v={m.view === "face-on" ? t("Face-on", "正面") : t("Behind", "后方")} />
          </div>
          <p className="note" style={{ marginTop: 24 }}>
            {t(
              `Your body was tracked in ${a.detectedPct.toFixed(0)}% of frames. Spine tilt, rough: ${m.spineAddrDeg.toFixed(0)}° at address, ${m.spineTopDeg.toFixed(0)}° at the top, ${m.spineImpactDeg.toFixed(0)}° at impact.`,
              `在 ${a.detectedPct.toFixed(0)}% 的画面里追踪到了身体。脊柱角度（粗略）：瞄球 ${m.spineAddrDeg.toFixed(0)}°，顶点 ${m.spineTopDeg.toFixed(0)}°，触球 ${m.spineImpactDeg.toFixed(0)}°。`
            )}
          </p>
        </Section>

        {a.speed && (
          <Section
            title={t("Hand speed", "手部速度")}
            lead={t(
              "Hands, not clubhead: the shaft multiplies this several times over. Use it to compare your own swings.",
              "这是手，不是杆头：杆身会把它放大好几倍。用它来比较你自己的挥杆。"
            )}
          >
            <SpeedChart analysis={a} heightCm={heightCm} onHeightCm={onHeightCm} club={selClub} />
          </Section>
        )}
        {a.speed && (
          <Section title={t("Too fast or too slow?", "太快还是太慢？")}>
            <PaceCard analysis={a} heightCm={heightCm} club={selClub} />
          </Section>
        )}
        {a.sequence && (
          <Section
            title={t("What fires first", "谁先发力")}
            lead={t("Experimental. When each part of you reaches top speed on the way down.", "实验性。下杆时身体各部分何时达到最快。")}
          >
            <SequenceCard analysis={a} />
          </Section>
        )}
        {club && club.coveragePct > 0 && (
          <Section title={t("Club path", "杆头轨迹")} lead={t("Experimental. The clubhead, traced from motion.", "实验性。根据画面运动追踪杆头。")}>
            <ClubCard club={club} phases={a.phases} impactUrl={still("impact")} width={cur.extraction.width} height={cur.extraction.height} />
          </Section>
        )}
        {club && club.coveragePct > 0 && m.view === "down-the-line" && (
          <Section title={t("Swing plane", "挥杆平面")} lead={t("Experimental. Where the butt of the club points at the top.", "实验性。顶点时杆尾指向哪里。")}>
            <PlaneCard
              frames={cur.extraction.frames}
              club={club}
              phases={a.phases}
              backdropUrl={still("top")}
              width={cur.extraction.width}
              height={cur.extraction.height}
            />
          </Section>
        )}

        {swings.length > 1 && (
          <Section
            title={t("How well you repeat", "重复得有多稳")}
            lead={t("The number that tracks skill best.", "最能反映水平的指标。")}
          >
            {reliable.length > 1 ? (
              <ConsistencyCard analyses={reliable.map((x) => x.a)} heightCm={heightCm} onSelect={(j) => onSel(reliable[j].i)} />
            ) : (
              <p>{t("Not enough clean swings yet. Film three or more.", "干净的挥杆还不够，请拍三次以上。")}</p>
            )}
            {excluded > 0 && (
              <p className="note">{t(`Left out as too rough: ${excluded}.`, `因不够清晰而排除：${excluded} 次。`)}</p>
            )}
          </Section>
        )}

        {!cur.demo && <CoachCard analysis={a} mread={mread} faults={faults} club={selClub} hand={hand} outcome={outcome} />}

        <section className="sec">
          <Glossary />
          <details>
            <summary>{t("What this can't see", "它看不到什么")}</summary>
            <dl className="terms">
              <div>
                <dt>{t("The clubface", "杆面")}</dt>
                <dd>
                  {t(
                    "Half of why a ball curves. It can flag an over-the-top path, but only you or a launch monitor can tell a slice from a pull.",
                    "球弯曲的一半原因。它能标记过顶轨迹，但只有你或弹道测量仪能分清右曲和拉球。"
                  )}
                </dd>
              </div>
              <div>
                <dt>{t("True 3D angles", "真正的三维角度")}</dt>
                <dd>{t("Depth is guessed from one camera. Rotation is a trend, not a protractor reading.", "深度来自单摄像头估算。旋转是趋势，不是量角器读数。")}</dd>
              </div>
              <div>
                <dt>{t("Where the ball met the face", "触球位置")}</dt>
                <dd>{t("What decides the flight happens on the clubface, not in your joints.", "决定球路的事发生在杆面上，不在你的关节里。")}</dd>
              </div>
              <div>
                <dt>{t("What it is good at", "它擅长什么")}</dt>
                <dd>
                  {t(
                    "Key positions, tempo, head and hip movement, and above all how well your swing repeats.",
                    "关键位置、节奏、头和髋的移动，以及最重要的：你的挥杆有多稳定。"
                  )}
                </dd>
              </div>
            </dl>
          </details>
          {skipped.length > 0 && (
            <p className="note" style={{ marginTop: 20 }}>
              {t("Skipped: ", "已跳过：")}
              {skipped.map(bi).join("; ")}
            </p>
          )}
        </section>
        <Foot />
      </main>
    </>
  );
}
