"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LM } from "@/lib/analysis";
import { demoBody } from "@/lib/demo";
import { gradeTempo } from "@/lib/grade";
import { BiError, toBi, type Bi } from "@/lib/lang";
import { Catcher, ROUGH_FPS, type Caught, type Cue } from "@/lib/live";
import { bodyAt, legsSeen, makePlate, pretendClub, stance, type Body, type P, type Plate as PlateData, type Stance } from "@/lib/plate";
import { createLandmarker, pickGolfer, type Landmarker } from "@/lib/pose";
import { drawPoster, givePoster } from "@/lib/poster";
import { BigLine } from "./BigLine";
import { useLang } from "./Lang";
import Plate, { Figure, Hang, Mini } from "./Plate";

type Shot = Caught & { id: number };
type Scene = { body: Body; at: Stance; w: number; h: number; trail: string };
/** The finished lines of the last swing, left hanging where it was made. */
type Hung = { plate: PlateData; at: Stance };

const d = (l: P[]) => `M${l.map((p) => p.map((v) => v.toFixed(3)).join(" ")).join("L")}`;
const put = (s: Stance) => `translate(${s.midX} ${s.footY}) scale(${s.tall})`;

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
/** Someone standing over the ball, for before there is anyone to draw. */
const WAITING = (() => {
  const b = demoBody(0);
  const f = b.frames[0]!;
  return bodyAt(f, b.width, b.height, stance(f, b.width, b.height));
})();

/** The finished fan is wider than the person was, so the picture steps back until it all fits. */
function room(hung: Hung | null, s: Scene): string {
  if (!hung) return "none";
  const { box } = hung.plate;
  const { midX, footY, tall } = hung.at;
  const x0 = Math.min(0, midX + box.x * tall);
  const y0 = Math.min(0, footY + box.y * tall);
  const x1 = Math.max(s.w, midX + (box.x + box.w) * tall);
  const y1 = Math.max(s.h, footY + (box.y + (hung.at.legs ? box.h : 0)) * tall);
  const k = Math.min(s.w / (x1 - x0), s.h / (y1 - y0));
  return `translate(${(s.w - (x0 + x1) * k) / 2}px, ${(s.h - (y0 + y1) * k) / 2}px) scale(${k})`;
}

/** How long a result stays up before the next instruction may replace it. */
const SHOW_MS = 4000;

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
export default function Live({ nav, onPick, onSample, onClose }: { nav: React.ReactNode; onPick: () => void; onSample: () => void; onClose: () => void }) {
  const { t, bi } = useLang();
  const video = useRef<HTMLVideoElement>(null);
  const [run, setRun] = useState(1); // counts camera sessions; 0 is off
  const [load, setLoad] = useState<number | null>(0);
  const [error, setError] = useState<Bi | null>(null);
  const [cue, setCue] = useState<Cue>("enter");
  const [scene, setScene] = useState<Scene | null>(null);
  const [hung, setHung] = useState<Hung | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [fresh, setFresh] = useState(false); // the last result is still being shown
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

    const start = async () => {
      const el = video.current!;
      // Ask first: the answer comes while the engine is still loading.
      const [cam, lm] = await Promise.allSettled([openCamera(), createLandmarker((p) => !off && setLoad(p), undefined, true)]);
      if (cam.status === "fulfilled") stream = cam.value;
      if (lm.status === "fulfilled") engine = lm.value;
      if (off) return end();
      if (cam.status === "rejected") throw cam.reason;
      if (lm.status === "rejected") throw lm.reason;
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
          const { track, analysis } = got.caught;
          const plate = makePlate(analysis, track, "pretend");
          const first = track.frames.find((x, i) => x && track.times[i] >= analysis.times.address - 0.15);
          if (plate && first) setHung({ plate, at: stance(first, shape.width, shape.height, plate.at(analysis.times.impact)?.body.limbs.length !== 0) });
          trail = [];
          shown = now;
        } else if (shown && now - shown > SHOW_MS && (got.cue === "swing" || now - shown > 2 * SHOW_MS)) {
          setFresh(false);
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
          if (!trail.length) setHung(null);
          trail.push(d(pretendClub(body)));
        } else trail = [];
        setScene({ body, at: where, w: shape.width, h: shape.height, trail: trail.join("") });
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
  }, [run]);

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
      const big = { en: `${about ? "About " : ""}${r.toFixed(1)}\u00a0to\u00a01.`, zh: `${about ? "约 " : ""}${r.toFixed(1)}\u00a0比\u00a01。` };
      const small =
        g?.level === "good"
          ? { en: "Backswing time against downswing time. Good players live in this range. Now do it twice.", zh: "上杆时间比下杆时间。好球员就在这个区间。再来一次一样的。" }
          : r < 3
            ? { en: "Backswing time against downswing time. Good players sit near 3, so take longer going back.", zh: "上杆时间比下杆时间。好球员接近 3，上杆再慢一点。" }
            : { en: "Backswing time against downswing time. Good players sit near 3, so don't wait at the top.", zh: "上杆时间比下杆时间。好球员接近 3，别在顶点停太久。" };
      return { big, small };
    },
    []
  );

  const viewing = !run && !error ? (shots.find((s) => s.id === open) ?? last) : null;
  // The button that led here is gone, so the keyboard and the reader land on the result.
  const result = useRef<HTMLDivElement>(null);
  const showing = !!viewing;
  useEffect(() => {
    if (showing) result.current?.focus({ preventScroll: true });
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
            <SavePoster shot={viewing} />
          </div>
        </div>
        <Plate key={viewing.id} analysis={viewing.analysis} track={viewing.track} club="pretend" />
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

  const say = fresh && last ? words(last) : CUE[cue];
  return (
    <div className="head live">
      {nav}
      <video ref={video} playsInline muted aria-hidden="true" className="eye" />
      <div className="finding" aria-live="polite">
        {error ? (
          <>
            <BigLine text={t("No camera.", "没有画面。")} />
            <p className="lead" role="alert">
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
        {scene ? (
          <svg viewBox={`0 0 ${scene.w} ${scene.h}`} role="img" aria-label={t("You, as the camera sees you", "镜头里的你")}>
            <g className="room" style={{ transform: room(hung, scene) }}>
            {hung && (
              <g transform={put(hung.at)}>
                <Hang plate={hung.plate} />
              </g>
            )}
            <g transform={put(scene.at)}>
              <path className="trail" d={scene.trail} />
              <Figure body={scene.body} whole={false} />
            </g>
            </g>
          </svg>
        ) : (
          !error && (
            <svg viewBox="-0.6 -1.1 1.2 1.16" role="img" aria-label={t("Where you will stand", "你要站的位置")}>
              <Figure body={WAITING} className="ghost" />
            </svg>
          )
        )}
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

function SavePoster({ shot }: { shot: Shot }) {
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
      const blob = await drawPoster(plate, shot.analysis.times.impact, {
        big: t(`${rough ? "About " : ""}${r}\u00a0to\u00a01.`, `${rough ? "约 " : ""}${r}\u00a0比\u00a01。`),
        small: t("My swing, backswing time against downswing time.", "我的挥杆，上杆时间比下杆时间。"),
        foot: `Track·Y  ${window.location.host}`,
      });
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
