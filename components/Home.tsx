"use client";

import { useEffect, useState } from "react";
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
import Filming from "./Filming";
import Plate from "./Plate";
import Stage from "./Stage";

type Body = Pick<Extraction, "frames" | "times" | "width" | "height">;
type Last = { meta: SavedMeta; analysis: Analysis; club: ClubAnalysis | null; body: Body };

const SAMPLE = demoAnalyses(60)[0];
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
  let line = "";
  let lead = t(
    "Film your golf swing, see it held still, and find the one thing to fix.",
    "拍下你的挥杆，让它定格，找出最该改的一件事。"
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
  const fault = SAMPLE.faults[0];
  const [back, down, tempo] = [SAMPLE.metrics.backswingS.toFixed(2), SAMPLE.metrics.downswingS.toFixed(2), SAMPLE.metrics.tempoRatio.toFixed(1)];
  const before = (metas ?? []).slice(last ? 1 : 0, 5);

  return (
    <>
      <Stage
        nav={nav}
        sway={`${SAMPLE.metrics.headSwayPct.toFixed(0)}%`}
        fallback={<Plate sample analysis={SAMPLE} track={SAMPLE_BODY} club={SAMPLE_BODY.club} note={t("This swing is made up. Yours goes here.", "这一杆是编出来的，之后换成你的。")} />}
        beats={[
          {
            id: "open",
            body: (
              <>
                <BigLine text={t("It's over in 1.2\u00a0seconds.", "一杆只有 1.2 秒。")} />
                <p className="lead">
                  {last ? (
                    <>
                      {lead} <b>{line}</b> {drill}
                    </>
                  ) : (
                    lead
                  )}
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
                    </>
                  )}
                </div>
                <p className="note">{t("Scroll to see it again, slowly.", "往下滑，慢慢再看一遍。")}</p>
              </>
            ),
          },
          {
            id: "back",
            body: (
              <>
                <h2 className="big">{t(`${back} seconds going back.`, `上杆 ${back} 秒。`)}</h2>
                <p className="lead">{t("One line for every sixtieth of a second. Close together means slow.", "每一条线是六十分之一秒。线越密，动作越慢。")}</p>
              </>
            ),
          },
          {
            id: "down",
            body: (
              <>
                <h2 className="big">{t(`${down} coming down.`, `下杆 ${down} 秒。`)}</h2>
                <p className="lead">
                  {t(`Wide apart means fast. That is a tempo of ${tempo} to 1, and good players sit near 3.`, `线越疏，动作越快。这一杆的节奏是 ${tempo} 比 1，好手接近 3。`)}
                </p>
              </>
            ),
          },
          {
            id: "strike",
            body: (
              <>
                <h2 className="big">{t("And the ball is gone.", "球已经飞走了。")}</h2>
                <p className="lead">{t("The club touches it for about half a thousandth of a second.", "杆面碰到球的时间，大约只有千分之零点五秒。")}
                  <span className="more">{t(" Nobody feels what happened. So look.", "没有人感觉得到，所以要用看的。")}</span></p>
              </>
            ),
          },
          {
            id: "finding",
            body: (
              <>
                <h2 className="big">{fault ? bi(headline(SAMPLE, fault)) : null}</h2>
                <p className="lead">
                  <span className="more">{t("Tracky measures all of it, and starts with one thing. ", "Tracky 会量完整个挥杆，先说最要紧的一件。")}</span>
                  {t("Here the head moved ", "这里头部移动了身高的 ")}
                  <b>{SAMPLE.metrics.headSwayPct.toFixed(0)}%</b>
                  {t(" of body height.", "。")} <span className="more">{t("Then it gives you a drill.", "然后给你一个练法。")}</span>
                </p>
                <div className="row">
                  <button className="btn" onClick={onSample}>
                    {t("Open this reading", "打开这份分析")}
                  </button>
                </div>
                <p className="note">{t("This swing is made up. Yours goes here.", "这一杆是编出来的，之后换成你的。")}</p>
              </>
            ),
          },
        ]}
      />
      <main className="front">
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
        {last && (
          <section className="sec hero">
            <div className="finding">
              <h2 className="big">{line}</h2>
              <p className="lead">
                {lead} {drill && <b>{drill}</b>}
              </p>
            </div>
            <Plate key={last.meta.id} analysis={last.analysis} track={last.body} club={last.club} />
          </section>
        )}
        <Trust />
        <Filming analysis={SAMPLE} track={SAMPLE_BODY} club={SAMPLE_BODY.club} />
      </main>
      <section className="turn">
        <h2 className="big">{t("Your turn.", "轮到你了。")}</h2>
        <p className="lead">{t("Stand back from the camera and swing. No club needed. Then send it to a friend and see who has the better tempo.", "离镜头远一点，挥一杆，不需要球杆。再发给朋友，看谁的节奏更好。")}</p>
        <div className="row">
          <button className="btn" onClick={onCamera}>
            {t("Swing at your camera", "对着摄像头挥杆")}
          </button>
          <button className="btn quiet" onClick={onPick}>
            {t("Read a video", "分析视频")}
          </button>
        </div>
      </section>
      <main>
        <Foot />
      </main>
    </>
  );
}

/** The words are as solid as the numbers: filled, outlined, hardly there. */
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
    <section className="sec trust">
      <h2>{t("How far to trust it", "可以信到什么程度")}</h2>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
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
