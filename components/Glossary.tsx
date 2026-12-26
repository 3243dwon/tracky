"use client";

import { useLang } from "./Lang";

// A quiet, collapsed-by-default glossary so the jargon the analysis uses
// ("kinematic sequence", "X-factor", "over-the-top") is one tap from a plain
// bilingual definition — closing the onboarding gap without cluttering the read.

const TERMS: { en: string; zh: string; defEn: string; defZh: string }[] = [
  {
    en: "Tempo",
    zh: "节奏",
    defEn: "Going back against coming down, in time. Tour players sit near 3 to 1 whether they swing fast or slow.",
    defZh: "上杆和下杆的时间比。巡回赛球手不管挥得快慢，都在 3 比 1 附近。",
  },
  {
    en: "Head sway / lift",
    zh: "头部晃动 / 起伏",
    defEn: "How far your head travels, as a share of your height. It is the centre of the swing, so when it moves, the bottom of the swing moves.",
    defZh: "头移动的距离，占身高的比例。头是挥杆的中心，它一动，最低点就跟着动。",
  },
  {
    en: "Kinematic sequence",
    zh: "动力链顺序",
    defEn: "The order you fire coming down: pelvis, torso, hands.",
    defZh: "下杆时的发力顺序：骨盆、躯干、手。",
  },
  {
    en: "X-factor",
    zh: "X 因子",
    defEn: "How far your shoulders are turned past your hips at the top. Research ties power to the extra stretch as you start down.",
    defZh: "顶点时肩比髋多转了多少。研究里和力量相关的，是开始下杆时多出来的那一下拉伸。",
  },
  {
    en: "Over-the-top",
    zh: "出杆过顶",
    defEn: "The club starts down outside the ball and cuts across it. Half of a slice.",
    defZh: "下杆时球杆从球的外侧落下，再横切过球。右曲球的一半原因。",
  },
  {
    en: "Hand speed (not club speed)",
    zh: "手部速度（不是杆头速度）",
    defEn: "The mph is your hands, worked out from your height. The clubhead goes several times faster. Compare it with your own swings only.",
    defZh: "mph 是手的速度，用身高换算。杆头要快好几倍。只拿它和你自己的挥杆比。",
  },
  {
    en: "Repeatability",
    zh: "可重复性",
    defEn: "How close together your numbers land from swing to swing. It follows skill better than any single position.",
    defZh: "你的数字在多次挥杆之间有多接近。它比任何单一姿势更能反映水平。",
  },
];

export default function Glossary() {
  const { t } = useLang();
  return (
    <details>
      <summary>{t("What the words mean", "这些术语是什么意思")}</summary>
      <dl className="terms">
        {TERMS.map((x) => (
          <div key={x.en}>
            <dt>{t(x.en, x.zh)}</dt>
            <dd>{t(x.defEn, x.defZh)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
