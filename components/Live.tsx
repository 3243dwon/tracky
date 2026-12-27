"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LM } from "@/lib/analysis";
import { gradeTempo } from "@/lib/grade";
import { BiError, toBi, type Bi } from "@/lib/lang";
import { Catcher, ROUGH_FPS, type Caught, type Cue } from "@/lib/live";
import { against, flip, pack, sideOf, timesOf, type Drawn } from "@/lib/link";
import { around, bodyAt, legsSeen, makePlate, pretendClub, stance, type Body, type P, type Plate as PlateData, type Stance } from "@/lib/plate";
import { createLandmarker, pickGolfer, type Landmarker } from "@/lib/pose";
import { drawPoster, givePoster } from "@/lib/poster";
import { BigLine } from "./BigLine";
import { useLang } from "./Lang";
import Waiting from "./Waiting";
import Plate, { Club, Figure, Hang, Mini } from "./Plate";

export type Shot = Caught & { id: number };
/** Everything is drawn at one size, a body one unit tall, so far away and close up look alike. */
type Scene = { body: Body; x: number; trail: string };
/** The finished lines of the last swing, left hanging where it was made. */
type Hung = { plate: PlateData; body: Body | null; x: number; top: number };

const d = (l: P[]) => `M${l.map((p) => p.map((v) => v.toFixed(3)).join(" ")).join("L")}`;
/** How far off the middle of the picture someone stands, held close enough that a swing still fits. */
const aside = (s: Stance, width: number) => Math.max(-0.2, Math.min(0.2, ((s.midX - width / 2) / s.tall) * 0.4));

const CUE: Record<Cue, { big: Bi; small: Bi }> = {
  enter: {
    big: { en: "Step into view.", zh: "站到镜头前。" },
    small: { en: "Far enough back that it sees your head, hands and hips.", zh: "站远一点，让镜头看到头、手和髋。" },
  },
  back: {
    big: { en: "Step back.", zh: "再退一步。" },
    small: { en: "It needs to see your hips.", zh: "镜头要看得到你的髋。" },
  },
  grip: {
    big: { en: "Take your grip.", zh: "握好杆。" },
    small: { en: "Face the camera, hands together and low. A pretend club is fine.", zh: "面对镜头，双手并拢、放低。假装握杆也行。" },
  },
  still: { big: { en: "Hold still.", zh: "站稳。" }, small: { en: "One second.", zh: "一秒就好。" } },
  swing: { big: { en: "Swing.", zh: "挥。" }, small: { en: "All the way back, all the way through.", zh: "上杆做满，一直收到底。" } },
  swinging: { big: { en: "Swing.", zh: "挥。" }, small: { en: "All the way back, all the way through.", zh: "上杆做满，一直收到底。" } },
};

const VIEW = { x: -0.62, y: -1.34, w: 1.24, h: 1.39 };

/** What a caught swing is laid over: the rival's, turned round if they swing from the other side. */
function facing(rival: Drawn | null, plate: PlateData, top: number): Drawn | null {
  return rival && sideOf(rival.plate, rival.times.top) !== sideOf(plate, top) ? flip(rival) : rival;
}

/** The finished fan is wider than the person was, so the picture steps back until it all fits. */
function room(hung: Hung | null, rival: Drawn | null): string {
  const box = hung ? around(hung.plate.box, rival?.plate.box) : rival?.plate.box;
  if (!box) return "none";
  const k = Math.min(1, VIEW.w / box.w, VIEW.h / box.h);
  return `translate(${-((hung?.x ?? 0) + box.x + box.w / 2) * k}px, ${VIEW.y + VIEW.h - (box.y + box.h) * k}px) scale(${k})`;
}

/** What the tempo means, in words anyone knows. The ratio itself comes after. */
function verdict(r: number): Bi {
  const g = gradeTempo(r);
  if (!g) return { en: "Swing caught.", zh: "接住了。" };
  if (g.level === "good") return { en: "Good tempo.", zh: "节奏很好。" };
  return { en: `${g.en.charAt(0).toUpperCase()}${g.en.slice(1)}.`, zh: `节奏${g.zh}。` };
}

/** Said in place of a result when part of the swing was out of sight. */
const MISSED = {
  big: { en: "Lost you mid-swing.", zh: "挥到一半跟丢了。" },
  small: { en: "Your hands went out of sight for a moment, so any tempo would be a guess. Swing again, with more light or a plainer background.", zh: "有一瞬间没看到你的手，算出来的节奏只会是猜的。请再挥一次，光线亮一些、背景干净一些会更好。" },
};

/** How long a result stays up before the next instruction may replace it. */
const SHOW_MS = 4000;

const toBall = (s: Caught) => s.analysis.times.impact - s.analysis.times.address;
const beside = (s: Caught, rival: Drawn) => against(timesOf(s.analysis.times), timesOf(rival.times));
const ratio = (s: Caught) => s.analysis.metrics.tempoRatio;

async function openCamera(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia)
    throw new BiError("This browser can't open a camera. Read a video instead.", "这个浏览器打不开摄像头，可以改为分析视频。");
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } },
    });
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === "NotAllowedError")
      throw new BiError(
        "The camera is blocked for this page. Allow it in your browser's address bar, then try again.",
        "这个页面不能使用摄像头。请在浏览器地址栏里允许，然后重试。"
      );
    if (name === "NotFoundError" || name === "OverconstrainedError")
      throw new BiError("No camera found on this device.", "这台设备上没有找到摄像头。");
    throw new BiError("The camera is busy in another app. Close it there and try again.", "摄像头正被其他应用占用，请先关闭再试。");
  }
}

/** Stand in front of the camera and swing. Only the drawn figure is shown; no picture is kept. */
export default function Live({ nav, rival, shots, setShots, onPick, onSample, onClose }: { nav: React.ReactNode; rival: Drawn | null; shots: Shot[]; setShots: React.Dispatch<React.SetStateAction<Shot[]>>; onPick: () => void; onSample: () => void; onClose: () => void }) {
  const { t, bi } = useLang();
  const video = useRef<HTMLVideoElement>(null);
  const [run, setRun] = useState(1); // counts camera sessions; 0 is off
  const [load, setLoad] = useState<number | null>(0);
  const [error, setError] = useState<Bi | null>(null);
  const [cue, setCue] = useState<Cue>("enter");
  const [scene, setScene] = useState<Scene | null>(null);
  const [hung, setHung] = useState<Hung | null>(null);
  const [fresh, setFresh] = useState(false); // the last result is still being shown
  const [missed, setMissed] = useState(false); // the last swing could not be timed
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    if (!run) return;
    let off = false;
    let stream: MediaStream | null = null;
    let engine: Landmarker | null = null;
    let awake: WakeLockSentinel | null | undefined = null;
    setError(null);
    setLoad(0);
    setScene(null);
    setHung(null);
    setMissed(false);

    const start = async () => {
      const el = video.current!;
      // Ask first: the answer comes while the engine is still loading.
      let over = false; // a no to the camera is told at once, and the engine is dropped when it comes
      const lm = createLandmarker((p) => !off && setLoad(p), undefined, true).then((e) => {
        if (over) e.close();
        else engine = e;
      });
      lm.catch(() => {});
      try {
        stream = await openCamera();
        if (!off) await lm;
      } catch (e) {
        over = true;
        throw e;
      }
      if (off) {
        over = true;
        return end();
      }
      stream!.getVideoTracks()[0].onended = () => {
        if (off) return;
        setError({ en: "The camera stopped. Something else may have taken it.", zh: "摄像头停了，可能被别的应用占用了。" });
        setRun(0);
      };
      // The person is three metres away and touching nothing, so the screen has to stay awake.
      awake = await navigator.wakeLock?.request("screen").catch(() => null);
      el.srcObject = stream;
      await el.play();
      if (off) return end();
      setLoad(null);

      let shape = { width: el.videoWidth, height: el.videoHeight };
      let catcher = new Catcher(shape);
      let who: LM[] | null = null;
      let where: Stance | null = null;
      let legs = false; // whether the camera sees them, once it has been sure for a moment
      let doubt = 0;
      let trail: string[] = [];
      let seen = -1;
      let shown = 0;
      let said: Cue | null = null;

      // Timed by when the camera took the picture, where the browser says; the engine is slower
      // on some frames than on others, and that must not move the swing.
      const next = () => {
        if (el.requestVideoFrameCallback) el.requestVideoFrameCallback((now, m) => tick(m.captureTime ?? now));
        else requestAnimationFrame(tick);
      };
      let clock = 0;
      const tick = (taken: number) => {
        if (off) return;
        next();
        if (el.currentTime === seen || !el.videoWidth) return;
        seen = el.currentTime;
        if (el.videoWidth !== shape.width || el.videoHeight !== shape.height) {
          shape = { width: el.videoWidth, height: el.videoHeight }; // the phone was turned
          catcher = new Catcher(shape);
          where = null;
        }
        const now = performance.now();
        clock = Math.max(clock + 1, taken);
        let poses: LM[][] = [];
        try {
          poses = engine!.detectForVideo(el, now).landmarks;
        } catch {
          /* one dropped frame */
        }
        who = poses.length ? pickGolfer(poses, who) : null;
        // Mirrored, so that it moves the way a mirror does.
        const f = who && who.map((p) => ({ ...p, x: 1 - p.x }));
        const got = catcher.push(f, clock / 1000);

        if (got.caught) {
          const shot = { ...got.caught, id: Date.now() };
          setShots((l) => [...l, shot].slice(-8));
          setFresh(true);
          setMissed(false);
          const { track, analysis } = got.caught;
          const plate = makePlate(analysis, track, "pretend");
          if (plate) setHung({ plate, body: plate.at(analysis.times.impact)?.body ?? null, x: where ? aside(where, shape.width) : 0, top: analysis.times.top });
          trail = [];
          shown = now;
        } else if (got.missed) {
          setMissed(true);
          setFresh(false);
          trail = [];
          shown = now;
        } else if (shown && now - shown > SHOW_MS && (got.cue === "swing" || now - shown > 2 * SHOW_MS)) {
          setFresh(false);
          setMissed(false);
          shown = 0;
        }
        if (got.cue !== said) setCue((said = got.cue));

        if (!f) return setScene(null);
        // The figure's size eases, or a breath would make it pulse.
        doubt = legsSeen(f) === legs ? 0 : doubt + 1;
        if (!where || doubt > 12) legs = legsSeen(f);
        const s = stance(f, shape.width, shape.height, legs);
        const k = where && where.legs === legs ? 0.12 : 1;
        where = where && k < 1 ? { ...s, tall: where.tall + (s.tall - where.tall) * k } : s;
        const body = bodyAt(f, shape.width, shape.height, where);
        if (catcher.since) {
          if (!trail.length) {
            setHung(null);
            setFresh(false); // already on the next one
            setMissed(false);
            shown = 0;
          }
          trail.push(d([pretendClub(body)[1]]) + "h0");
        } else trail = [];
        setScene({ body, x: aside(where, shape.width), trail: trail.join("") });
      };
      next();
    };
    const end = () => {
      void awake?.release().catch(() => {});
      stream?.getTracks().forEach((x) => x.stop());
      engine?.close();
      stream = engine = null;
    };
    start().catch((e) => {
      end();
      if (off) return;
      setError(toBi(e));
      setRun(0);
    });
    return () => {
      off = true;
      end();
    };
  }, [run, setShots]);

  // Nobody is watching a hidden tab, so the camera goes off, and comes back with the person.
  const running = run > 0;
  const paused = useRef(false);
  useEffect(() => {
    const flip = () => {
      if (document.hidden && running) {
        paused.current = true;
        setRun(0);
      } else if (!document.hidden && paused.current) {
        paused.current = false;
        setRun((n) => n + 1);
      }
    };
    document.addEventListener("visibilitychange", flip);
    return () => document.removeEventListener("visibilitychange", flip);
  }, [running]);

  const again = () => {
    setOpen(null);
    setFresh(false);
    setRun((n) => n + 1);
    window.scrollTo({ top: 0 });
  };
  const stop = () => {
    setRun(0);
    setOpen(shots.at(-1)?.id ?? null);
  };

  const last = shots.at(-1);
  const words = useCallback(
    (s: Shot): { big: Bi; small: Bi } => {
      const r = ratio(s);
      const g = gradeTempo(r);
      const about = s.fps < ROUGH_FPS;
      const n = {
        en: `${about ? "About " : ""}${r.toFixed(1)}\u00a0to\u00a01, backswing time against downswing time.`,
        zh: `上杆时间比下杆时间，${about ? "约 " : ""}${r.toFixed(1)}\u00a0比\u00a01。`,
      };
      const next =
        g?.level === "good"
          ? { en: "Good players sit near 3. Now do it twice.", zh: "好球员接近 3。再来一次一样的。" }
          : r < 3
            ? { en: "Good players sit near 3, so take longer going back.", zh: "好球员接近 3，上杆再慢一点。" }
            : { en: "Good players sit near 3, so don't wait at the top.", zh: "好球员接近 3，别在顶点停太久。" };
      if (rival) {
        const theirs = `${rival.rough ? "about " : ""}${rival.ratio.toFixed(1)}`;
        return {
          big: beside(s, rival),
          small: {
            en: `You: ${about ? "about " : ""}${r.toFixed(1)}\u00a0to\u00a01, ${toBall(s).toFixed(1)}s to reach the ball. Them: ${theirs}\u00a0to\u00a01, ${rival.times.impact.toFixed(1)}s.`,
            zh: `你：${about ? "约 " : ""}${r.toFixed(1)}\u00a0比\u00a01，${toBall(s).toFixed(1)} 秒到球。对方：${rival.rough ? "约 " : ""}${rival.ratio.toFixed(1)}\u00a0比\u00a01，${rival.times.impact.toFixed(1)} 秒。`,
          },
        };
      }
      const big = verdict(r);
      const small = { en: `${n.en} ${next.en}`, zh: n.zh + next.zh };
      return { big, small };
    },
    [rival]
  );

  const viewing: Shot | null = !run && !error ? (shots.find((s) => s.id === open) ?? last ?? null) : null;
  const behind = useMemo(() => {
    const plate = rival && viewing && makePlate(viewing.analysis, viewing.track, "pretend");
    return plate ? facing(rival, plate, viewing.analysis.times.top) : null;
  }, [rival, viewing]);
  // The button that led here is gone, so the keyboard and the reader land on the result.
  const result = useRef<HTMLDivElement>(null);
  const showing = !!viewing;
  useEffect(() => {
    result.current?.focus({ preventScroll: true });
  }, [showing]);
  const strip = shots.length > 0 && (
    <ol className="shots">
      {shots.map((s) => (
        <li key={s.id}>
          <button
            className={viewing?.id === s.id ? "shot on" : "shot"}
            aria-pressed={viewing?.id === s.id}
            onClick={() => {
              setError(null);
              setRun(0);
              setOpen(s.id);
            }}
          >
            <Mini analysis={s.analysis} track={s.track} club="pretend" />
            <span>{s.fps < ROUGH_FPS ? t(`About ${ratio(s).toFixed(1)}`, `约 ${ratio(s).toFixed(1)}`) : t(`${ratio(s).toFixed(1)} to 1`, `${ratio(s).toFixed(1)} 比 1`)}</span>
          </button>
        </li>
      ))}
    </ol>
  );

  if (viewing) {
    const w = words(viewing);
    return (
      <div className="head hero">
        {nav}
        <div className="finding" ref={result} tabIndex={-1}>
          <BigLine text={bi(w.big)} />
          <p className="lead">{bi(w.small)}</p>
          <div className="row">
            <button className="btn" onClick={again}>
              {t("Swing again", "再挥一次")}
            </button>
            <Send shot={viewing} back={!!rival} />
            <SavePoster shot={viewing} rival={rival} />
          </div>
        </div>
        <Plate
          key={viewing.id}
          analysis={viewing.analysis}
          track={viewing.track}
          club="pretend"
          rival={behind}
          note={behind && t("The pale one behind is theirs. You both set off together.", "后面浅色的是对方的，两杆同时起步。")}
        />
        <div className="after">
          {strip}
          <p className="note">
            {viewing.fps < ROUGH_FPS && t("Your camera was slow, so the timing is rough. More light helps. ", "摄像头帧率偏低，时间只是大概。光线亮一点会更准。")}
            {t("This times your swing and draws it. To find what to fix, ", "这里只计时和画图。想知道该改什么，")}
            <button className="inline" onClick={onPick}>
              {t("read a video", "请分析一段视频")}
            </button>
            {t(".", "。")}
          </p>
        </div>
      </div>
    );
  }

  const theirs = hung ? facing(rival, hung.plate, hung.top) : rival;
  const say = fresh && last ? words(last) : missed ? MISSED : CUE[cue];
  return (
    <div className="head live">
      {nav}
      <video ref={video} playsInline muted aria-hidden="true" className="eye" />
      <div className="finding" ref={result} tabIndex={-1} aria-live="polite">
        {error ? (
          <>
            <BigLine text={t("No camera.", "没有画面。")} />
            <p className="lead">
              {bi(error)}
            </p>
          </>
        ) : load !== null ? (
          <>
            <BigLine text={t("Allow the camera.", "请允许使用摄像头。")} />
            <p className="lead">
              {t(
                "It draws you as a figure, right here in your browser. No picture is kept or sent.",
                "它就在你的浏览器里把你画成一个人形，不保存也不发送任何画面。"
              )}
            </p>
            {load > 0 && load < 100 && <p className="note">{t(`Fetching the pose engine, ${load}%`, `正在下载姿态引擎 ${load}%`)}</p>}
          </>
        ) : (
          <>
            <BigLine text={bi(say.big)} />
            <p className="lead">{bi(say.small)}</p>
          </>
        )}
        {error && (
          <div className="row">
              <button className="btn" onClick={again}>
                {t("Try again", "再试一次")}
              </button>
              <button className="btn quiet" onClick={onPick}>
                {t("Read a video", "分析视频")}
              </button>
              <button className="textbtn" onClick={onSample}>
                {t("See a sample", "先看示例")}
              </button>
          </div>
        )}
      </div>
      <div className="mirror">
        <svg
          viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
          role="img"
          aria-label={hung && fresh ? t("Your swing, held at the strike", "你的挥杆，定格在触球一刻") : scene ? t("You, as the camera sees you", "镜头里的你") : t("Where you will stand", "你要站的位置")}
        >
          <g className="room" style={{ transform: room(hung, theirs) }}>
            {theirs && (
              <g className="theirs" transform={`translate(${hung?.x ?? 0} 0)`}>
                <Hang plate={theirs.plate} />
              </g>
            )}
            {hung && (
              <g transform={`translate(${hung.x} 0)`}>
                <Hang plate={hung.plate} />
                {fresh && hung.body && <Figure body={hung.body} />}
                {fresh && hung.plate.strike && <Club line={hung.plate.strike.line} strike />}
              </g>
            )}
            {!(hung && fresh) &&
              (scene ? (
                <g transform={`translate(${scene.x} 0)`}>
                  <path className="trail" d={scene.trail} />
                  <Figure body={scene.body} />
                  <Club line={pretendClub(scene.body)} />
                </g>
              ) : (
                <Waiting />
              ))}
          </g>
        </svg>
        {!error && (scene || hung || theirs) && <p className="estimate note">{t("Club estimated from arm direction.", "球杆由手臂方向估算。")}</p>}
      </div>
      {(!error || shots.length > 0) && (
        <div className="after">
          {error ? null : shots.length > 0 ? (
            <button className="btn" onClick={stop}>
              {t("Done", "完成")}
            </button>
          ) : (
            <button className="btn quiet" onClick={onClose}>
              {t("Cancel", "取消")}
            </button>
          )}
          {strip}
        </div>
      )}
    </div>
  );
}

/** Hands over a link with the swing inside it: the share sheet on a phone, the clipboard elsewhere. */
function Send({ shot, back }: { shot: Shot; back: boolean }) {
  const { t } = useLang();
  const [told, setTold] = useState<Bi | null>(null);
  const code = useMemo(() => {
    const plate = makePlate(shot.analysis, shot.track, "pretend");
    return plate && pack(plate, shot.analysis.times, shot.fps < ROUGH_FPS);
  }, [shot]);
  if (!code) return null; // part of the swing was never seen, so there is nothing whole to send
  const send = async () => {
    const url = `${window.location.origin}/s?c=${code}`;
    if (matchMedia("(pointer: coarse)").matches && navigator.share) {
      try {
        return await navigator.share({ url, title: t("Match this swing", "跟上这一杆") });
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // they closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setTold({ en: "Link copied. It holds the drawing and its timing, no picture of you.", zh: "链接已复制。里面只有这张图和时间，没有你的画面。" });
    } catch {
      setTold({ en: "The link couldn't be copied. Try again.", zh: "链接没有复制成功，请再试。" });
    }
  };
  return (
    <>
      <button className="btn quiet" onClick={send}>
        {back ? t("Send yours back", "把你的发回去") : t("Challenge a friend", "向朋友挑战")}
      </button>
      {told && (
        <span className="note told" role="status">
          {t(told.en, told.zh)}
        </span>
      )}
    </>
  );
}

function SavePoster({ shot, rival }: { shot: Shot; rival: Drawn | null }) {
  const { t } = useLang();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    const plate = makePlate(shot.analysis, shot.track, "pretend");
    if (!plate) return setFailed(true);
    setBusy(true);
    setFailed(false);
    try {
      const rough = shot.fps < ROUGH_FPS;
      const r = ratio(shot).toFixed(1);
      const big = rival ? beside(shot, rival) : verdict(ratio(shot));
      const blob = await drawPoster(plate, shot.analysis.times.impact, {
        big: t(big.en, big.zh),
        small: t(
          `${rough ? "About " : ""}${r}\u00a0to\u00a01, backswing time against downswing time.`,
          `上杆时间比下杆时间，${rough ? "约 " : ""}${r}\u00a0比\u00a01。`
        ),
        foot: `Track·Y  ${window.location.host}  ·  ${t("Club estimated from arms", "球杆由手臂方向估算")}`,
      }, facing(rival, plate, shot.analysis.times.top)?.plate);
      await givePoster(blob, `swing-${r}-to-1.png`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button className="btn quiet" onClick={save} disabled={busy}>
        {t("Save the picture", "保存图片")}
      </button>
      {failed && (
        <span className="note" role="alert">
          {t("That didn't save. Try again.", "没有保存成功，请再试。")}
        </span>
      )}
    </>
  );
}
