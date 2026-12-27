"use client";

import { useState } from "react";
import { SWAY, type Fault } from "@/lib/analysis";
import type { Hand } from "@/lib/club";
import { clubFault } from "@/lib/club";
import { readMetrics, type Grade } from "@/lib/grade";
import { applyOutcome, outcomeChips, type Outcome } from "@/lib/outcome";
import type { Club } from "@/lib/pace";
import type { Bi } from "@/lib/lang";
import type { SwingResult } from "@/lib/swing";
import { headline } from "@/lib/verdict";
import ClubCard from "./ClubCard";
import { coachReady } from "@/lib/coach-ticket.client";
import CoachCard from "./CoachCard";
import ConsistencyCard from "./ConsistencyCard";
import { FigButton } from "./Fig";
import Glossary from "./Glossary";
import { Foot } from "./Home";
import { useLang } from "./Lang";
import PaceCard from "./PaceCard";
import PlaneCard from "./PlaneCard";
import Player from "./Player";
import Shift from "./Shift";
import Section, { Fold } from "./Section";
import SequenceCard from "./SequenceCard";
import { BigLine, PHASE_NAME } from "./BigLine";
import SpeedChart from "./SpeedChart";
import StillPlayer from "./StillPlayer";
import Plate, { type Mark } from "./Plate";

const CLUBS: { key: Club; en: string; zh: string }[] = [
  { key: "driver", en: "Driver", zh: "木杆" },
  { key: "iron", en: "Iron", zh: "铁杆" },
  { key: "wedge", en: "Wedge", zh: "挖起杆" },
  { key: "putt", en: "Putter", zh: "推杆" },
];

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// A second fault, kept short. The first one has the top of the page to itself.
function FaultRow({ f, lowConf }: { f: Fault; lowConf: boolean }) {
  const { t, split } = useLang();
  return (
    <li>
      <h3>{split(f.say ?? f.title)}</h3>
      <p>{split(f.detail)}</p>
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
  const [pin, setPin] = useState<Mark | null>(null); // tapped, so it stays
  const [over, setOver] = useState<Mark | null>(null);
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
  const others = faults.slice(1);
  const mread = readMetrics(m, a.speed, selClub);
  const word = (g: Grade | null) => (g ? { level: g.level, word: bi(g) } : null);
  const tempo = m.tempoRatio.toFixed(1);

  const finding = lowConf
    ? t(
        "The tracking was patchy, so every number below is rough. Film again with your whole body in frame and the phone still.",
        "追踪不稳，下面的数字都只作粗略参考。请全身入镜、手机稳住，再拍一次。"
      )
    : topFault
      ? split(topFault.mishit)
      : mread.allGood
        ? t(
            "That is your backswing against your downswing. The camera sees nothing that would cost you a strike.",
            "这是上杆与下杆的时间比。镜头没有看到会影响触球的问题。"
          )
        : t(
            "That is your backswing against your downswing. No real fault here, so what follows is fine tuning.",
            "这是上杆与下杆的时间比。没有明显的毛病，下面只是微调。"
          );

  // Only clean swings anchor the repeatability read: folding a shaky one into the spread
  // would contradict the caution above it.
  const reliable = swings.map((s, i) => ({ a: s.analysis, i })).filter((x) => x.a.quality.confidence !== "low");
  const excluded = swings.length - reliable.length;
  const points = [
    { mark: "tempo" as const, k: t("Tempo", "节奏"), v: Number.isFinite(m.tempoRatio) ? tempo : "–", unit: t("to 1", "比 1"), grade: word(mread.tempo) },
    { mark: "sway" as const, k: t("Head sideways", "头部左右"), v: `${m.headSwayPct.toFixed(0)}%`, unit: t("of height", "身高"), grade: word(mread.sway) },
    { mark: "lift" as const, k: t("Head up/down", "头部上下"), v: `${m.headVertPct.toFixed(0)}%`, unit: t("of height", "身高"), grade: word(mread.vert) },
  ];
  const still = (name: string) => cur.stills.find((s) => s.name === name)?.url ?? cur.stills[0]?.url;

  return (
    <>
      <div className="head hero">
        {nav}
        {swings.length > 1 && (
          <div className="row which" role="group" aria-label={t("Swing", "第几次")}>
            {swings.map((s, i) => (
              <button key={s.id} className={i === sel ? "chip on" : "chip"} aria-pressed={i === sel} onClick={() => onSel(i)}>
                {t(`Swing ${i + 1}`, `第 ${i + 1} 次`)}
                {!cur.demo && <span>{fmtT(s.win.start)}</span>}
              </button>
            ))}
          </div>
        )}
        <div className="finding">
          <BigLine text={bi(headline(a, topFault))} />
          <p className="lead">{finding}</p>
          <div className="points" role="group" aria-label={t("Show it on the body", "在身体上显示")}>
            {points.map(({ mark, ...fig }) => (
              <FigButton
                key={mark}
                {...fig}
                on={(over ?? pin) === mark}
                onShow={(on) => setOver(on ? mark : null)}
                onPin={(el) => {
                  // On a phone the picture is below the numbers, so bring both into view.
                  const plate = el.closest(".hero")?.querySelector(".plate > svg");
                  if (plate && plate.getBoundingClientRect().bottom > window.innerHeight) el.scrollIntoView({ block: "start", behavior: "smooth" });
                  setOver(null);
                  setPin((was) => (was === mark ? null : mark));
                }}
              />
            ))}
          </div>
        </div>
        <Plate
          key={cur.id}
          analysis={a}
          track={cur.extraction}
          club={club}
          sample={cur.demo}
          show={over ?? pin}
          onMove={() => {
            setOver(null);
            setPin(null);
          }}
          note={cur.demo ? t("This swing is made up.", "这一杆是编出来的。") : undefined}
        />
      </div>

      <main key={cur.id}>
        <Section
          title={lowConf ? t("Film it again", "重拍一次") : t("Try this", "这样练")}
          aside={!lowConf && topFault?.title === SWAY && m.view === "face-on" && <Shift analysis={a} track={cur.extraction} club={club} />}
        >
          {lowConf ? (
            <p className="drill">{t("One clean clip and the drills come back.", "拍一段干净的，练习建议就会回来。")}</p>
          ) : topFault ? (
            <>
              <p className="drill">{split(topFault.fix)}</p>
              <p>{split(topFault.detail)}</p>
              {topFault.reported && <p style={{ marginTop: 12, maxWidth: "60ch" }}>{split(topFault.reported)}</p>}
              <p className="note">
                {t(
                  "Ten slow ones until it feels normal. Then fifteen, changing club and target every ball. Then film one more.",
                  "先慢打十球，直到习惯。再打十五球，每球换杆、换目标。最后再拍一次。"
                )}
              </p>
            </>
          ) : (
            <p className="drill">{t(mread.focusEn, mread.focusZh)}</p>
          )}
          <div className="row" style={{ marginTop: 28 }}>
            <button className="btn" onClick={onNew}>
              {cur.demo ? t("Read your own swing", "分析你的挥杆") : t("Read another", "再分析一段")}
            </button>
            {cur.src && (
              <button className="btn quiet" onClick={() => onSave(cur)} disabled={!!cur.saved || saving}>
                {cur.saved ? t("Saved", "已保存") : saving ? t("Saving…", "保存中…") : t("Save this swing", "保存这次挥杆")}
              </button>
            )}
          </div>
        </Section>

        {cur.src ? (
          <section className="sec">
            <Player src={cur.src} win={cur.win} extraction={cur.extraction} analysis={a} seekSignal={seekSig} />
          </section>
        ) : (
          !cur.demo && (
            <section className="sec">
              <StillPlayer extraction={cur.extraction} analysis={a} />
              <p className="note">{t("The video itself isn't kept, only these stills.", "视频本身不会保存，只留下这些画面。")}</p>
            </section>
          )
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
                    {(s.time - a.times.address).toFixed(2)}s
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}

        {(others.length > 0 || a.notes.length > 0) && (
          <Section
            title={t("Also seen", "还看到")}
            lead={others.length ? t("For another day. One thing at a time.", "改天再练，一次只练一件。") : undefined}
          >
            {others.length > 0 && (
              <ul className="list">
                {others.map((f) => (
                  <FaultRow key={f.title} f={f} lowConf={lowConf} />
                ))}
              </ul>
            )}
            {a.notes.map((n) => (
              <p key={n} style={{ marginTop: others.length ? 20 : 0, maxWidth: "60ch" }}>
                {split(n)}
              </p>
            ))}
          </Section>
        )}

        <Section title={t("The camera can't see the ball", "镜头看不到球")} lead={t("You can. Tell it, and it checks your answer against what it measured.", "但你看得到。告诉它，它会拿来和测量结果对照。")}>
          <div className="setup">
            <div>
              <p className="small">{t("What it did", "球怎么飞的")}</p>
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
              {outcomeNote && <p style={{ marginTop: 16, maxWidth: "60ch" }}>{split(outcomeNote)}</p>}
            </div>
            <div>
              <p className="small">{t("Club", "球杆")}</p>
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
          </div>
        </Section>

        {swings.length > 1 && (
          <Section
            title={t("How well you repeat", "重复得有多稳")}
          >
            {reliable.length > 1 ? (
              <ConsistencyCard swings={reliable.map((x) => swings[x.i])} numbers={reliable.map((x) => x.i + 1)} current={sel} heightCm={heightCm} onSelect={(j) => onSel(reliable[j].i)} />
            ) : (
              <p>{t("Not enough clean swings yet. Film three or more.", "干净的挥杆还不够，请拍三次以上。")}</p>
            )}
            {excluded > 0 && (
              <p className="note">{t(`Left out as too rough: ${excluded}.`, `因不够清晰而排除：${excluded} 次。`)}</p>
            )}
          </Section>
        )}

        <section className="sec">
          <h2 style={{ marginBottom: 20 }}>{t("The rest of it", "其余数据")}</h2>
          {a.speed && (
            <Fold
              title={t("Hand speed", "手部速度")}
              lead={t(
                "Hands, not clubhead: the shaft multiplies this several times over. Use it to compare your own swings.",
                "这是手，不是杆头：杆身会把它放大好几倍。用它来比较你自己的挥杆。"
              )}
            >
              <SpeedChart analysis={a} heightCm={heightCm} onHeightCm={onHeightCm} />
              <h3 style={{ margin: "32px 0 16px" }}>{t("Too fast or too slow?", "太快还是太慢？")}</h3>
              <PaceCard analysis={a} />
            </Fold>
          )}
          {a.sequence && (
            <Fold
              title={t("What fires first", "谁先发力")}
              lead={t("Experimental. When each part of you reaches top speed on the way down.", "实验性。下杆时身体各部分何时达到最快。")}
            >
              <SequenceCard analysis={a} />
            </Fold>
          )}
          {club && club.coveragePct > 0 && cur.stills.length > 0 && (
            <Fold title={t("Club path", "杆头轨迹")} lead={t("Experimental. The clubhead, traced from motion.", "实验性。根据画面运动追踪杆头。")}>
              <ClubCard club={club} phases={a.phases} impactUrl={still("impact")!} width={cur.extraction.width} height={cur.extraction.height} />
            </Fold>
          )}
          {club && club.coveragePct > 0 && cur.stills.length > 0 && m.view === "down-the-line" && (
            <Fold title={t("Swing plane", "挥杆平面")} lead={t("Experimental. Where the butt of the club points at the top.", "实验性。顶点时杆尾指向哪里。")}>
              <PlaneCard
                frames={cur.extraction.frames}
                club={club}
                phases={a.phases}
                backdropUrl={still("top")}
                width={cur.extraction.width}
                height={cur.extraction.height}
              />
            </Fold>
          )}
          <Glossary />
          <Fold title={t("What this can't see", "它看不到什么")}>
            <p style={{ maxWidth: "60ch" }}>
              {t(
                "The clubface, or where on it you hit the ball. Turn and tilt are guessed from one camera, so trust the direction and not the degrees. It is good at key positions, tempo, head and hip movement, and how well your swing repeats.",
                "看不到杆面，也看不到击球点。转动和倾斜由单摄像头估算，方向可信，度数别较真。它擅长关键位置、节奏、头和髋的移动，以及你的挥杆有多稳定。"
              )}
            </p>
            <p className="note">
              {t(
                `This clip: filmed ${m.view === "face-on" ? "from the front" : "from behind"}, body tracked in ${a.detectedPct.toFixed(0)}% of frames. Back ${m.backswingS.toFixed(2)}s, down ${m.downswingS.toFixed(2)}s. Spine tilt, rough: ${m.spineAddrDeg.toFixed(0)}° at address, ${m.spineTopDeg.toFixed(0)}° at the top, ${m.spineImpactDeg.toFixed(0)}° at impact.`,
                `这段视频：${m.view === "face-on" ? "正面" : "后方"}拍摄，${a.detectedPct.toFixed(0)}% 的画面追踪到身体。上杆 ${m.backswingS.toFixed(2)} 秒，下杆 ${m.downswingS.toFixed(2)} 秒。脊柱角度（粗略）：瞄球 ${m.spineAddrDeg.toFixed(0)}°，顶点 ${m.spineTopDeg.toFixed(0)}°，触球 ${m.spineImpactDeg.toFixed(0)}°。`
              )}
            </p>
          </Fold>
        </section>

        {!cur.demo && coachReady && <CoachCard analysis={a} mread={mread} faults={faults} club={selClub} hand={hand} outcome={outcome} />}

        {skipped.length > 0 && (
            <p className="note" style={{ marginTop: 20 }}>
              {t("Skipped: ", "已跳过：")}
              {skipped.map(bi).join("; ")}
            </p>
          )}
        <Foot />
      </main>
    </>
  );
}
