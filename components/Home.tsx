"use client";

import { useEffect, useMemo, useState } from "react";
import type { Analysis } from "@/lib/analysis";
import { daysAgo } from "@/lib/ago";
import { clubFault, type ClubAnalysis } from "@/lib/club";
import { demoAnalyses, demoBody } from "@/lib/demo";
import { decodeFramesXY, getPayload, listMeta, type SavedMeta } from "@/lib/library";
import { applyOutcome } from "@/lib/outcome";
import type { Extraction } from "@/lib/pose";
import { coachReady } from "@/lib/coach-ticket.client";
import { headline, refreshWords } from "@/lib/verdict";
import { BigLine } from "./BigLine";
import { useLang } from "./Lang";
import Section from "./Section";
import Plate, { Figure } from "./Plate";
import { makePlate } from "@/lib/plate";

type Body = Pick<Extraction, "frames" | "times" | "width" | "height">;
type Last = { meta: SavedMeta; analysis: Analysis; club: ClubAnalysis | null; body: Body };

const SAMPLE = demoAnalyses()[0];
const FLASHES = 60; // a second, on the sample
const SAMPLE_BODY = (() => {
  const b = demoBody(0, FLASHES);
  return { ...b, times: b.frames.map((_, i) => i / FLASHES) };
})();

// The first screen is for the person standing at the ball. If there is a saved swing it says
// what that one needed, so the drill comes back to mind. If not, it says how to start.
export default function Home({
  onCamera,
  onPick,
  onSample,
  onOpen,
  onLibrary,
  nav,
}: {
  onCamera: () => void;
  onPick: () => void;
  onSample: () => void;
  onOpen: (m: SavedMeta) => void;
  onLibrary: () => void;
  nav: React.ReactNode;
}) {
  const { t, bi, split } = useLang();
  const [metas, setMetas] = useState<SavedMeta[] | null>(null);
  const [last, setLast] = useState<Last | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const list = (await listMeta().catch(() => [])).slice().sort((a, b) => b.createdAt - a.createdAt);
      const p = list[0] ? await getPayload(list[0].id).catch(() => null) : null;
      if (!live) return;
      if (p)
        setLast({
          meta: list[0],
          analysis: refreshWords(p.analysis),
          club: p.club,
          body: { frames: decodeFramesXY(p.frames), times: p.times, width: p.width, height: p.height },
        });
      setMetas(list);
    })();
    return () => {
      live = false;
    };
  }, []);

  // Until the library answers, this is the page a first visitor gets, so it is also the HTML.
  let line = t("It's over in 1.2\u00a0seconds.", "一杆只有 1.2 秒。");
  let lead = t(
    "Too fast to feel and too fast to see. Swing at your camera and see it held still. Film a real one, and Tracky finds the one thing to fix.",
    "快到感觉不到，也看不清。对着镜头挥一杆，就能看到它定格。拍一段真正的击球，Tracky 帮你找出最该改的一件事。"
  );
  let drill: string | null = null;
  if (last) {
    const low = last.analysis.quality.confidence === "low";
    const hand = last.meta.handAtSave ?? "R";
    const cf = last.club ? clubFault(last.club, hand) : null;
    const { faults } = applyOutcome([...last.analysis.faults, ...(cf ? [cf] : [])], last.meta.outcomeAtSave ?? null, hand, low);
    line = bi(headline(last.analysis, faults[0]));
    lead = t(`Your last swing, ${daysAgo(last.meta.createdAt).en}.`, `你的上一杆，${daysAgo(last.meta.createdAt).zh}。`);
    if (faults[0] && !low) drill = split(faults[0].fix);
  }
  const before = (metas ?? []).slice(last ? 1 : 0, 5);

  return (
    <>
      <div className="head hero">
        {nav}
        <div className="finding">
          <BigLine text={line} />
          <p className="lead">
            {lead} {drill && <b>{drill}</b>}
          </p>
          <div className="row">
            {last ? (
              <>
                <button className="btn" onClick={onPick}>
                  {t("Read a new swing", "分析新的一杆")}
                </button>
                <button className="btn quiet" onClick={() => onOpen(last.meta)}>
                  {t("Open the last one", "打开上一杆")}
                </button>
                <button className="textbtn" onClick={onCamera}>
                  {t("Swing at your camera", "对着摄像头挥杆")}
                </button>
              </>
            ) : (
              <>
                <button className="btn" onClick={onCamera}>
                  {t("Swing at your camera", "对着摄像头挥杆")}
                </button>
                <button className="btn quiet" onClick={onPick}>
                  {t("Read a video", "分析视频")}
                </button>
                <button className="textbtn" onClick={onSample}>
                  {t("See a sample", "先看示例")}
                </button>
              </>
            )}
          </div>
          {!last && <p className="note">{t("No club needed. It runs in your browser, and nothing you film is uploaded.", "不需要球杆。全程在浏览器里运行，拍到的画面绝不上传。")}</p>}
        </div>
        {last ? (
          <Plate key={last.meta.id} analysis={last.analysis} track={last.body} club={last.club} />
        ) : (
          <Plate key="sample" analysis={SAMPLE} track={SAMPLE_BODY} club={SAMPLE_BODY.club} note={t("This swing is made up. Yours goes here.", "这一杆是编出来的，之后换成你的。")} />
        )}
      </div>
      <main>
        {before.length > 0 && (
          <section className="sec">
            <h2>{t("Before that", "再之前")}</h2>
            <ul className="recent" style={{ marginTop: 20 }}>
              {before.map((m) => (
                <li key={m.id}>
                  <button onClick={() => onOpen(m)}>
                    {m.thumb ? <img src={m.thumb} alt="" /> : <i />}
                    <span>
                      <b>{Number.isFinite(m.tempoRatio) ? t(`${m.tempoRatio.toFixed(1)} to 1`, `${m.tempoRatio.toFixed(1)} 比 1`) : m.label || m.fileName}</b>
                      <span className="note">{m.label || m.fileName}</span>
                    </span>
                    <span className="note">{bi(daysAgo(m.createdAt))}</span>
                  </button>
                </li>
              ))}
            </ul>
            {metas && metas.length > 5 && (
              <button className="textbtn" style={{ marginTop: 8 }} onClick={onLibrary}>
                {t(`All ${metas.length} swings`, `全部 ${metas.length} 次挥杆`)}
              </button>
            )}
          </section>
        )}
        {!last && <OneThing onSample={onSample} />}
        <Trust />
        <Filming />
        <Foot />
      </main>
    </>
  );
}

/** What a reading looks like: the sample's own finding, measured on the sample's own body. */
function OneThing({ onSample }: { onSample: () => void }) {
  const { t, bi, split } = useLang();
  const plate = useMemo(() => makePlate(SAMPLE, SAMPLE_BODY, SAMPLE_BODY.club.path), []);
  const from = plate?.at(SAMPLE.times.address)?.body;
  const to = plate?.at(SAMPLE.times.top)?.body;
  const fault = SAMPLE.faults[0];
  if (!from || !to || !fault) return null;
  const [x0, x1] = [from.head[0], to.head[0]];
  return (
    <section className="sec one">
      <svg viewBox="-0.62 -1.2 1.1 1.27" role="img" aria-label={t("The head at address and at the top, 17% of body height apart", "瞄球与顶点时头部的位置，相差身高的 17%")}>
        <Figure body={from} className="ghost" />
        <Figure body={to} />
        <path className="plumb" d={`M${x0} -1.12V0.03M${x1} -1.12V0.03`} />
        <path className="strike" d={`M${x1} -1.12H${x0}`} />
        <text x={x0 + 0.03} y={-1.105}>
          {SAMPLE.metrics.headSwayPct}%
        </text>
      </svg>
      <div>
        <h2>{t("One finding comes first.", "先说最要紧的一件。")}</h2>
        <p className="lead" style={{ marginTop: 20 }}>
          {t("On the sample it is this: ", "这个示例是：")}
          <b>{bi(headline(SAMPLE, fault))}</b> {split(fault.mishit)}
        </p>
        <p className="lead" style={{ marginTop: 16 }}>
          {t("Then something to do about it: ", "再给一个练法：")}
          <b>{split(fault.fix)}</b>
        </p>
        <p className="note" style={{ marginTop: 16 }}>
          {t("Tempo, hand speed, sequence and club path are all there too, underneath.", "节奏、手速、发力顺序和杆头轨迹也都有，放在后面。")}
        </p>
        <div className="row" style={{ marginTop: 28 }}>
          <button className="btn quiet" onClick={onSample}>
            {t("Open the sample", "打开示例")}
          </button>
        </div>
      </div>
    </section>
  );
}

function Trust() {
  const { t } = useLang();
  const rows = [
    [
      t("Measured", "实测"),
      t("Tempo. The four key positions. How far your head and hips move. How well one swing repeats the next.", "节奏、四个关键位置、头和髋移动了多少，以及每一杆有多一致。"),
    ],
    [
      t("Estimated", "估算"),
      t("Hand speed, shoulder turn and club path. One camera has to guess at depth, so compare them with your own swings and nobody else's.", "手速、转肩和杆头轨迹。单个镜头只能推测深度，所以只和自己的挥杆比。"),
    ],
    [
      t("Can't be seen", "看不到"),
      t("The clubface, the contact, and where the ball went. You tell it the ball flight. When the tracking is poor it says so and gives no drill.", "杆面、击球点和球的去向。球怎么飞由你告诉它。追踪不好时，它会直说，也不给练习。"),
    ],
  ];
  return (
    <Section title={t("How far to trust it", "可以信到什么程度")}>
      <dl className="plain">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

function Filming() {
  const { t } = useLang();
  const rows = [
    [t("Phone", "手机"), t("Upright, propped still, at hip height.", "竖着放稳，与髋同高。")],
    [t("Angle", "角度"), t("Facing you, or behind your hands looking down the target line.", "正对着你，或在手的后方朝目标线拍。")],
    [t("Frame", "取景"), t("All of you and all of the club, start to finish, as large as they fit. The bigger you are in the picture, the better the reading.", "从起杆到收杆，全身和整支球杆都要入镜，并尽量占满画面。人越大，读数越准。")],
    [t("Length", "时长"), t("Up to three minutes. It finds each swing in the clip by itself.", "最长三分钟。它会自己找出每一次挥杆。")],
  ];
  return (
    <Section title={t("How to film it", "怎么拍")}>
      <dl className="plain">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function Foot() {
  const { t } = useLang();
  return (
    <footer>
      <p className="note">
        {t("Your video is read on your device and stays there.", "视频只在你的设备上分析，也只留在那里。")}{" "}
        {coachReady &&
          t(
            "AI coaching is off until you turn it on, and then it sends numbers, never pictures.",
            "AI 教练默认关闭；启用后只发送数字，不发送画面。"
          )}
      </p>
      <p className="note links">
        <a href="https://tzyh3243.com">{t("Made by tzyh3243", "tzyh3243 出品")}</a>
        <a href="https://github.com/3243dwon/tracky">{t("Source", "源代码")}</a>
      </p>
    </footer>
  );
}
