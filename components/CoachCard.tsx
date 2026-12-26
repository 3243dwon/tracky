"use client";

// AI coaching card. Off by default — the player opts in once (persisted), and even
// then nothing runs until they tap "Get AI coaching". What leaves the device is only
// the measured-numbers payload (buildCoachPayload) — never the video, image, or
// landmarks — so Tracky's "nothing uploads" promise holds until the user chooses this.
import { useEffect, useRef, useState } from "react";
import type { Analysis, Fault } from "@/lib/analysis";
import type { MetricRead } from "@/lib/grade";
import type { Club } from "@/lib/pace";
import type { Hand } from "@/lib/club";
import type { Outcome } from "@/lib/outcome";
import { buildCoachPayload } from "@/lib/coach";
import { useCan } from "@/lib/entitlement.client";
import { requiredTier } from "@/lib/entitlement";
import { useLang } from "./Lang";
import Section from "./Section";
import { CoachNotConfigured, coachTicket, dropCoachTicket } from "@/lib/coach-ticket.client";

const OPT_IN_KEY = "tracky-ai-coach";

type Props = {
  analysis: Analysis;
  mread: MetricRead;
  faults: Fault[];
  club: Club | null;
  hand: Hand;
  outcome: Outcome | null;
};

export default function CoachCard({ analysis, mread, faults, club, hand, outcome }: Props) {
  // Whether this feature is open to this account at all. Presentation only — the route
  // asks the same question again server-side, which is the answer that counts.
  const unlocked = useCan("coach");
  const { t, split } = useLang();
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Where Cloudflare's check draws itself on the rare occasion it needs a click.
  const challengeRef = useRef<HTMLDivElement>(null);

  // Read the persisted opt-in after mount (avoids SSR/client mismatch).
  useEffect(() => {
    try {
      setEnabled(localStorage.getItem(OPT_IN_KEY) === "1");
    } catch {
      /* localStorage unavailable — stay opted out */
    }
  }, []);

  function optIn() {
    try {
      localStorage.setItem(OPT_IN_KEY, "1");
    } catch {
      /* ignore */
    }
    setEnabled(true);
  }

  async function getCoaching() {
    setLoading(true);
    setError(null);
    setText("");
    try {
      const payload = buildCoachPayload(analysis, mread, faults, club, hand, outcome);
      const send = async () =>
        fetch("/api/coach", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-coach-ticket": await coachTicket(challengeRef.current!),
          },
          body: JSON.stringify(payload),
        });
      let res = await send();
      if (res.status === 401) {
        // The ticket expired or ran out of uses: earn one fresh one, once.
        dropCoachTicket();
        res = await send();
      }
      if (!res.ok || !res.body) {
        setError(
          res.status === 402
            ? // The server disagreed with what this page was rendering — a tier that
              // changed or lapsed mid-session. Name it plainly instead of "try again".
              `AI coaching needs ${requiredTier("coach")}. · AI 教练需要升级后使用。`
            : res.status === 503
              ? "AI coaching isn't set up on this server yet. · 服务器尚未启用 AI 教练。"
              : res.status === 429
                ? "That's a lot of coaching for one hour. Try again later. · 请求过于频繁，请稍后再试。"
                : "Couldn't reach AI coaching right now. · 暂时无法连接 AI 教练。",
        );
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        setText((x) => x + decoder.decode(value, { stream: true }));
      }
    } catch (e) {
      setError(
        e instanceof CoachNotConfigured
          ? "AI coaching isn't set up on this server yet. · 服务器尚未启用 AI 教练。"
          : "Couldn't reach AI coaching right now. · 暂时无法连接 AI 教练。",
      );
    } finally {
      setLoading(false);
    }
  }

  // Locked: say what it is and where it's bought, and offer nothing that can't be
  // honoured here. Checkout lives on the web — every other client only reads the
  // entitlement it's handed (see lib/entitlement.server.ts).
  const title = t("AI coaching", "AI 教练");
  if (!unlocked) {
    return (
      <Section
        title={title}
        lead={t(
          `Turns this page's numbers into one coaching read. Included with ${requiredTier("coach")}.`,
          `把这一页的数据变成一段连贯的教练解读，${requiredTier("coach")} 用户可用。`
        )}
      />
    );
  }

  return (
    <Section title={title} lead={t("Optional and experimental. Written by Claude Fable 5.", "可选，实验性。由 Claude Fable 5 撰写。")}>
      {!enabled ? (
        <>
          <p>
            {t(
              "One coaching read from the numbers on this page. Only the measured numbers are sent, never your video, image or body tracking. Requests first pass a Cloudflare bot check. It still can't see your clubface or ball.",
              "根据这一页的数字写一段教练解读。只发送测量出的数字，不发送你的视频、画面或身体追踪。请求前会先经过 Cloudflare 的机器人验证。它同样看不到你的杆面或球。"
            )}
          </p>
          <div className="row" style={{ marginTop: 20 }}>
            <button type="button" className="btn quiet" onClick={optIn}>
              {t("Turn on AI coaching", "启用 AI 教练")}
            </button>
          </div>
        </>
      ) : (
        <>
          {!text && !loading && !error && (
            <p>{t("Written from your measured numbers only, never the video.", "仅根据测量数字生成，不读取视频。")}</p>
          )}
          {text && <p style={{ whiteSpace: "pre-wrap", maxWidth: "64ch" }}>{text}</p>}
          {error && <p role="alert">{split(error)}</p>}
          <div ref={challengeRef} />
          <div className="row" style={{ marginTop: 20 }}>
            <button type="button" className="btn quiet" onClick={getCoaching} disabled={loading}>
              {loading
                ? t("Writing…", "生成中…")
                : text
                  ? t("Write it again", "重新生成")
                  : t("Get a coaching read", "获取教练解读")}
            </button>
          </div>
        </>
      )}
    </Section>
  );
}
