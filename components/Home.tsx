"use client";

import { useEffect, useState } from "react";
import type { Analysis } from "@/lib/analysis";
import { daysAgo } from "@/lib/ago";
import { clubFault, type ClubAnalysis } from "@/lib/club";
import { demoAnalyses, demoBody } from "@/lib/demo";
import { decodeFramesXY, getPayload, listMeta, type SavedMeta } from "@/lib/library";
import { applyOutcome } from "@/lib/outcome";
import type { Extraction } from "@/lib/pose";
import { headline, refreshWords } from "@/lib/verdict";
import { BigLine } from "./BigLine";
import { useLang } from "./Lang";
import { Fold } from "./Section";
import SwingStrip from "./SwingStrip";

type Body = Pick<Extraction, "frames" | "times" | "width" | "height">;
type Last = { meta: SavedMeta; analysis: Analysis; club: ClubAnalysis | null; body: Body };

const SAMPLE = demoAnalyses()[0];
const SAMPLE_BODY = { ...demoBody(0), times: SAMPLE.speed!.t };

// The first screen is for the person standing at the ball. If there is a saved swing it says
// what that one needed, so the drill comes back to mind. If not, it says how to start.
export default function Home({
  onPick,
  onSample,
  onOpen,
  onLibrary,
  nav,
}: {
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

  if (!metas) return <div className="head" style={{ minHeight: "100svh" }}>{nav}</div>;

  let line = t("Film a swing.", "拍一杆。");
  let lead = t("See what it did, and the one thing to work on. The video never leaves your device.", "看清它，再知道先练哪一件。视频不会离开你的设备。");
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
  const before = metas.slice(last ? 1 : 0, 5);

  return (
    <>
      <div className="head">
        {nav}
        <div className="finding">
          <BigLine text={line} />
          <p className="lead">
            {lead} {drill && <b>{drill}</b>}
          </p>
          <div className="row">
            <button className="btn" onClick={onPick}>
              {last ? t("Read a new swing", "分析新的一杆") : t("Choose a video", "选择视频")}
            </button>
            {last ? (
              <button className="btn quiet" onClick={() => onOpen(last.meta)}>
                {t("Open the last one", "打开上一杆")}
              </button>
            ) : (
              <button className="btn quiet" onClick={onSample}>
                {t("See a sample", "看个示例")}
              </button>
            )}
          </div>
        </div>
        {last ? (
          <SwingStrip analysis={last.analysis} extraction={last.body} club={last.club} />
        ) : (
          <SwingStrip analysis={SAMPLE} extraction={SAMPLE_BODY} club={SAMPLE_BODY.club} note={t("A made-up swing. Yours will stand here.", "这是编出来的示例，之后这里是你的挥杆。")} />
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
            {metas.length > 5 && (
              <button className="textbtn" style={{ marginTop: 8 }} onClick={onLibrary}>
                {t(`All ${metas.length} swings`, `全部 ${metas.length} 次挥杆`)}
              </button>
            )}
          </section>
        )}
        <section className="sec">
          <Fold title={t("How to film it", "怎么拍")}>
            <p className="lead">
              {t(
                "Prop the phone at hip height, from the front or from behind your hands. Keep your whole body and the club in frame. One clip with several swings is fine, up to three minutes.",
                "手机放稳，与髋同高，从正面或从手的后方拍。全身和球杆都要入镜。一段视频里有几次挥杆也可以，最长三分钟。"
              )}
            </p>
          </Fold>
          <Fold title={t("What it can't see", "它看不到什么")}>
            <p className="lead">
              {t(
                "Your clubface, and where the ball went. So it won't guess a slice from a pull. Tell it what the ball did and it will match that to the path it measured.",
                "看不到杆面，也看不到球去了哪里，所以不会去猜是右曲还是拉球。告诉它球怎么飞的，它会和量到的轨迹对照。"
              )}
            </p>
          </Fold>
        </section>
        <Foot />
      </main>
    </>
  );
}

export function Foot() {
  const { t } = useLang();
  return (
    <footer>
      <p className="small">
        {t(
          "Read on your device. Nothing is uploaded unless you turn on AI coaching, which sends the numbers and never the video.",
          "在你的设备上分析。除非你启用 AI 教练，否则不上传任何东西；启用后也只发送数字，不发送视频。"
        )}
      </p>
    </footer>
  );
}
