"use client";

import { useLang } from "./Lang";
import Section from "./Section";

export default function Landing({ onPick }: { onPick: () => void }) {
  const { t } = useLang();
  const reads: [string, string][] = [
    [
      t("Slow motion with your skeleton drawn on", "慢动作，叠加你的骨架"),
      t("A quarter speed, frame by frame, with the path of your hands. Jump straight to the top or to impact.", "四分之一速，逐帧看，带手部轨迹。直接跳到顶点或触球。"),
    ],
    [
      t("Tempo", "节奏"),
      t("How long you take going back against coming down. Tour players sit near 3 to 1.", "上杆和下杆的时间比。巡回赛球手大多在 3 比 1 附近。"),
    ],
    [
      t("Hand speed and firing order", "手速与发力顺序"),
      t("A speed curve in rough mph, and whether pelvis, torso and hands arrive in turn.", "以 mph 粗略估算的速度曲线，以及骨盆、躯干、手是否依次发力。"),
    ],
    [
      t("Club path", "杆头轨迹"),
      t("Whether you come over the top. If the trace is too weak to say, it says that.", "看你有没有过顶。轨迹太弱、看不准时，会直接告诉你。"),
    ],
    [
      t("How well you repeat", "重复得有多稳"),
      t("Film three or more swings, or one long range video. It finds each swing and shows which number wobbles most.", "拍三次以上，或一段长视频。它会找出每次挥杆，告诉你哪个数字最不稳。"),
    ],
  ];

  return (
    <main>
      <Section title={t("What one clip tells you", "一段视频能告诉你什么")}>
        <ul className="list">
          {reads.map(([h, p]) => (
            <li key={h}>
              <h3>{h}</h3>
              <p>{p}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t("What it can't see", "它看不到什么")}>
        <p className="lead">
          {t(
            "Your clubface, or where the ball went. So it won't guess a slice from a pull. You can tell it, and it will match that to the path it measured.",
            "看不到杆面，也看不到球去了哪里。所以它不会去猜右曲还是拉球。你可以告诉它，它会和量到的轨迹对照。"
          )}
        </p>
      </Section>

      <Section title={t("Why it grades you against yourself", "为什么只拿你和自己比")}>
        <div className="figs">
          <div className="fig">
            <div className="v">r = 0.801</div>
            <p className="note">
              {t(
                "How closely skill follows repeating your own swing, in a study using the same kind of 2D body tracking.",
                "水平与「重复自己的挥杆」之间的相关性，研究用的是同类二维姿态追踪。"
              )}
            </p>
          </div>
          <div className="fig">
            <div className="v">{t("About 2/3", "约 2/3")}</div>
            <p className="note">
              {t(
                "Of the amateur scoring gap is the long game, approach shots above all (Broadie). Sometimes your swing isn't the leak.",
                "业余球手的杆数差距来自长杆，尤其是进攻果岭（Broadie）。有时问题并不在你的挥杆。"
              )}
            </p>
          </div>
        </div>
      </Section>

      <Section title={t("Ready when you are", "随时可以开始")}>
        <p className="lead">
          {t("Whole body in frame, phone held still, from the front or from behind the hands.", "全身入镜，手机稳住，正面或后方拍摄。")}
        </p>
        <div className="row" style={{ marginTop: 24 }}>
          <button className="btn" onClick={onPick}>
            {t("Choose a video", "选择视频")}
          </button>
        </div>
      </Section>
      <Foot />
    </main>
  );
}

export function Foot() {
  const { t } = useLang();
  return (
    <footer>
      <p className="small">
        {t(
          "Tracky reads your swing on your device. No account. Nothing is uploaded unless you turn on AI coaching, which sends the numbers and never the video.",
          "Tracky 在你的设备上分析挥杆。无需账号。除非你启用 AI 教练，否则不上传任何东西；启用后也只发送数字，不发送视频。"
        )}
      </p>
    </footer>
  );
}
