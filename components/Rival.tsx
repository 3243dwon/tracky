"use client";

import type { Drawn } from "@/lib/link";
import { BigLine } from "./BigLine";
import { Foot } from "./Home";
import { useLang } from "./Lang";
import { Sheet } from "./Plate";

/** The first screen for someone who was sent a swing. */
export default function Rival({ nav, rival, onCamera }: { nav: React.ReactNode; rival: Drawn; onCamera: () => void }) {
  const { t } = useLang();
  const r = rival.ratio.toFixed(1);
  return (
    <>
      <div className="head hero">
        {nav}
        <div className="finding">
          <BigLine text={t("Match this\u00a0swing.", "跟上这一杆。")} />
          <p className="lead">
            {t(
              `Someone sent you their swing${rival.rough ? ", about" : ","} ${r}\u00a0to\u00a01. Swing at your camera, and yours is laid over it.`,
              `有人把自己的挥杆发给了你，节奏${rival.rough ? "约 " : " "}${r}\u00a0比\u00a01。对着摄像头挥一杆，两杆会叠在一起。`
            )}
          </p>
          <div className="row">
            <button className="btn" onClick={onCamera}>
              {t("Swing against it", "挥一杆比比看")}
            </button>
            {/* a full load, so the app starts again without the friend's swing */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className="textbtn" href="/">
              {t("What is Tracky?", "Tracky 是什么？")}
            </a>
          </div>
          <p className="note">{t("No club needed. Your camera's picture never leaves your browser.", "不需要球杆。摄像头画面不会离开你的浏览器。")}</p>
        </div>
        <Sheet plate={rival.plate} times={rival.times} note={t("This is theirs.", "这是对方的。")} />
      </div>
      <main>
        <Foot />
      </main>
    </>
  );
}
