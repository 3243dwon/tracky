"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Analysis } from "@/lib/analysis";
import { PHASES } from "@/lib/analysis";
import type { ClubAnalysis } from "@/lib/club";
import type { Drawn } from "@/lib/link";
import { around, handPace, makePlate, nearest, type Body, type Marks, type P, type Plate as PlateData, type Track } from "@/lib/plate";
import { PHASE_NAME } from "./BigLine";
import { useLang } from "./Lang";

const d = (l: P[]) => "M" + l.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L");

/**
 * The body that was tracked, as a solid figure. Its arms are cut out so they read over the chest,
 * and a rim of ground keeps the lines behind it off its edge. `whole` adds legs the camera missed.
 */
export function Figure({ body, className, whole = true }: { body: Body; className?: string; whole?: boolean }) {
  const arms = body.arms.map(d).join("");
  const guess = whole && body.guess ? body.guess.map(d).join("") : "";
  return (
    <g className={`body ${className ?? ""}`}>
      <path className="cut" d={body.limbs.map(d).join("") + guess + arms} strokeWidth={0.082} />
      <path className="cut" d={d(body.torso) + "Z"} strokeWidth={0.092} />
      <path className="cut" d={`M${d([body.head]).slice(1)}h0`} strokeWidth={0.156} />
      {guess && <path className="guess" d={guess} strokeWidth={0.05} />}
      <path d={body.limbs.map(d).join("")} strokeWidth={0.05} />
      <path className="torso" d={d(body.torso) + "Z"} strokeWidth={0.06} />
      <circle cx={body.head[0]} cy={body.head[1]} r={0.062} />
      <path className="cut" d={arms} strokeWidth={0.062} />
      <path d={arms} strokeWidth={0.036} />
    </g>
  );
}

// Every flash up to now. Split out so that moving the body does not redraw a hundred lines.
const Fan = memo(function Fan({ plate, upto }: { plate: PlateData; upto: number }) {
  return (
    <g className="fan">
      {plate.flashes.slice(0, upto).map((f) => (
        <path key={f.t} className={f.part} d={d(f.line)} />
      ))}
    </g>
  );
});

/** A finished fan with no body in it. Lives inside someone else's drawing. */
export const Hang = memo(function Hang({ plate }: { plate: PlateData }) {
  const part = (down: boolean) => plate.flashes.filter((f) => (f.part === "down") === down).map((f) => d(f.line)).join("");
  return (
    <>
      <path className="faint" d={part(false)} />
      <path className="trail" d={part(true)} />
      {plate.strike && <path className="strike" d={d(plate.strike.line)} />}
    </>
  );
});

/** One swing, small enough to sit in a row with the others. */
export function Mini({ analysis, track, club }: { analysis: Analysis; track: Track; club: ClubAnalysis | "pretend" | null }) {
  const p = useMemo(() => makePlate(analysis, track, club === "pretend" ? club : (club?.path ?? null)), [analysis, track, club]);
  if (!p) return null;
  return (
    <svg viewBox={`${p.box.x} ${p.box.y} ${p.box.w} ${p.box.h}`} aria-hidden="true">
      <Hang plate={p} />
    </svg>
  );
}

/** A number that can be pointed at on the body. */
export type Mark = "tempo" | "sway" | "lift";

/** The two moments, between setting up and the strike, when the head was furthest apart one way. */
function extremes(plate: PlateData, impact: number, axis: 0 | 1) {
  const seen = plate.flashes.flatMap(({ t }) => {
    const b = t <= impact ? plate.at(t)?.body : null;
    return b ? [{ t, b }] : [];
  });
  if (!seen.length) return null;
  const by = (sign: number) => seen.reduce((m, v) => (sign * v.b.head[axis] > sign * m.b.head[axis] ? v : m));
  const [from, to] = [by(1), by(-1)].sort((a, b) => a.t - b.t);
  return { from: from.b, to: to.b };
}

/** How far the head went: the body at both ends of it, with a bar between. */
function Travel({ plate, impact, axis }: { plate: PlateData; impact: number; axis: 0 | 1 }) {
  const e = useMemo(() => extremes(plate, impact, axis), [plate, impact, axis]);
  if (!e) return null;
  const [a, b] = [e.from.head, e.to.head];
  const edge = Math.min(a[1], b[1]) - 0.13;
  const side = Math.max(a[0], b[0]) + 0.16;
  return (
    <>
      <Figure body={e.from} className="ghost" />
      <Figure body={e.to} />
      <path className="plumb" d={axis ? `M${a[0]} ${a[1]}H${side}M${b[0]} ${b[1]}H${side}` : `M${a[0]} ${edge}V${a[1]}M${b[0]} ${edge}V${b[1]}`} />
      <path className="strike" d={axis ? `M${side} ${a[1]}V${b[1]}` : `M${a[0]} ${edge}H${b[0]}`} />
    </>
  );
}

/** One tracked swing on one plate. */
export default function Plate({
  analysis,
  track,
  club,
  note,
  rival,
  show,
}: {
  analysis: Analysis;
  track: Track;
  club: ClubAnalysis | "pretend" | null;
  note?: React.ReactNode;
  rival?: Drawn | null;
  show?: Mark | null;
}) {
  // A weak club trace would draw a shaft that wasn't there.
  const path = club === "pretend" ? club : club && club.coveragePct >= 45 && club.quality >= 0.4 ? club.path : null;
  const plate = useMemo(() => makePlate(analysis, track, path), [analysis, track, path]);
  return plate && <Sheet plate={plate} times={analysis.times} note={note} rival={rival} show={show} />;
}

/**
 * A swing, drawn. It plays through once at real speed, then stays put under a slider. With reduced
 * motion it is simply the finished picture. A rival's swing goes behind it, pale, and both set off
 * together, so whoever is quicker is seen to be. Moving over the picture, or dragging a finger
 * across it, holds the moment under the pointer. `show` draws one of the numbers on the body.
 */
export function Sheet({ plate, times, note, rival, show }: { plate: PlateData; times: Marks; note?: React.ReactNode; rival?: Drawn | null; show?: Mark | null }) {
  const { t: tr, bi } = useLang();
  const { address, impact } = times;
  const [now, setNow] = useState(impact);
  const [drawn, setDrawn] = useState<number>(Infinity); // flashes that have fired
  const [playing, setPlaying] = useState(false);
  const [held, setHeld] = useState(false); // a moment was picked by hand
  const raf = useRef(0);
  const pace = useMemo(() => handPace(plate), [plate]);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
    setDrawn(Infinity);
  }, []);

  // Hold it, then ease back to the strike: that is the moment worth looking at.
  const settle = useCallback(
    (from: number) => {
      cancelAnimationFrame(raf.current);
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setNow(impact);
      let r0 = 0;
      const back = (ts: number) => {
        r0 ||= ts;
        const k = Math.min(1, Math.max(0, (ts - r0 - 600) / 600));
        setNow(from + (impact - from) * (1 - (1 - k) ** 3));
        if (k < 1) raf.current = requestAnimationFrame(back);
      };
      raf.current = requestAnimationFrame(back);
    },
    [impact]
  );

  const play = useCallback(
    (rate: number) => {
      cancelAnimationFrame(raf.current);
      setPlaying(true);
      setHeld(false);
      let t0 = 0;
      const tick = (ts: number) => {
        t0 ||= ts;
        const t = plate.start + ((ts - t0) / 1000) * rate;
        const done = t >= plate.end;
        const at = done ? plate.end : t;
        setNow(at);
        setDrawn(done ? Infinity : plate.flashes.filter((f) => f.t <= at).length);
        if (!done) {
          raf.current = requestAnimationFrame(tick);
          return;
        }
        setPlaying(false);
        settle(plate.end);
      };
      raf.current = requestAnimationFrame(tick);
    },
    [plate, settle]
  );

  const first = useRef(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    first.current = window.setTimeout(() => play(1), 700);
    return () => {
      clearTimeout(first.current);
      cancelAnimationFrame(raf.current);
    };
  }, [play]);

  const { strike } = plate;
  const box = around(plate.box, rival?.plate.box);
  const other = rival?.plate.at(Math.min(rival.times.finish, Math.max(0, now - address) + rival.times.address));
  const hold = (e: React.PointerEvent<SVGSVGElement>) => {
    // A finger has to be down and moving; a mouse only has to be over it.
    if (show || (e.pointerType !== "mouse" && e.type !== "pointermove")) return;
    const m = e.currentTarget.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    clearTimeout(first.current);
    stop();
    setHeld(true);
    setNow((was) => nearest(plate, [p.x, p.y], was));
  };
  const letGo = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || !held) return;
    setHeld(false);
    settle(now);
  };
  const live = plate.at(now);
  const pale = !!live?.body.guess;
  const struck = strike && (drawn === Infinity || now >= strike.t);
  const pct = (t: number) => `${((t - plate.start) / (plate.end - plate.start)) * 100}%`;
  const following = held || playing;
  const wake = following && !show ? plate.flashes.filter((f) => f.t <= now + 1e-4 && f.t > now - 0.1) : [];
  const share = Math.round(pace(now) * 100);
  const gap = now - impact;
  const took = { back: (times.top - address).toFixed(2), down: (impact - times.top).toFixed(2) };
  const flashEvery = Math.round(1 / plate.step);

  return (
    <figure className="plate">
      <svg
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        role="img"
        aria-label={tr("One swing on one picture, with a line for every moment of it", "一次挥杆叠在一张图上，每个瞬间一条线")}
        className={show ? `show ${show}` : undefined}
        onPointerMove={hold}
        onPointerLeave={letGo}
      >
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="transparent" />
        {rival && (
          <g className="theirs">
            <Hang plate={rival.plate} />
            {other && <Figure body={other.body} className="ghost" />}
          </g>
        )}
        <Fan plate={plate} upto={drawn} />
        {show === "sway" || show === "lift" ? (
          <Travel plate={plate} impact={impact} axis={show === "lift" ? 1 : 0} />
        ) : (
          <>
            <g className="wake">
              {wake.map((f) => (
                <path key={f.t} d={d(f.line)} opacity={1 - (now - f.t) / 0.11} />
              ))}
            </g>
            {live && <Figure body={live.body} />}
            {live?.line && plate.of !== "arms" && <path className="shaft" d={d(live.line)} />}
            {struck && <path className="strike" d={d(strike.line)} />}
          </>
        )}
      </svg>
      <p className="readout" aria-hidden="true">
        {show === "tempo" ? (
          <>
            <b>{tr(`${took.back}s going back, ${took.down}s coming down.`, `上杆 ${took.back} 秒，下杆 ${took.down} 秒。`)}</b> {tr("The dark lines are the downswing.", "深色的线是下杆。")}
          </>
        ) : show ? (
          <>
            <b>{show === "sway" ? tr("The furthest your head went sideways.", "头部左右移动的最大距离。") : tr("The furthest your head went up and down.", "头部上下移动的最大距离。")}</b>{" "}
            {tr("Pale is earlier.", "浅色的在前。")}
          </>
        ) : following ? (
          <>
            <b>{tr(`Hands at ${share}% of their top speed,`, `手速是最快时的 ${share}%，`)}</b>{" "}
            {Math.abs(gap) < 0.012
              ? tr("at the strike", "触球一刻")
              : gap < 0
                ? tr(`${(-gap).toFixed(2)}s before the strike`, `触球前 ${(-gap).toFixed(2)} 秒`)
                : tr(`${gap.toFixed(2)}s after the strike`, `触球后 ${gap.toFixed(2)} 秒`)}
          </>
        ) : (
          <>
            <span className="mouse">{tr("Move over the swing to hold any moment.", "把鼠标移到图上，定住任意一刻。")}</span>
            <span className="finger">{tr("Slide a finger across the swing to hold any moment.", "手指在图上横向滑动，定住任意一刻。")}</span>
          </>
        )}
      </p>
      <div className="scrub">
        <button
          className="iconbtn"
          onClick={() => (playing ? stop() : play(0.25))}
          aria-label={playing ? tr("Pause", "暂停") : tr("Play slowly", "慢放")}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d={playing ? "M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" : "M6 3.5v13l10.5-6.5z"} fill="currentColor" />
          </svg>
        </button>
        <div className="rail">
          <input
            type="range"
            min={plate.start}
            max={plate.end}
            step={0.005}
            value={now}
            aria-label={tr("Position in the swing", "挥杆进度")}
            aria-valuetext={tr(`${(now - address).toFixed(2)}s, hands at ${share}% of their top speed`, `${(now - address).toFixed(2)} 秒，手速是最快时的 ${share}%`)}
            onChange={(e) => {
              stop();
              setHeld(true);
              setNow(Number(e.target.value));
            }}
          />
          <div className="stops">
            {PHASES.map((p) => (
              <span key={p} className={p === "impact" && impact - plate.start > 0.8 * (plate.end - plate.start) ? "late" : p} style={{ insetInlineStart: pct(times[p]) }}>
                <b>{bi(PHASE_NAME[p])}</b>
                <span>{(times[p] - address).toFixed(2)}s</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="note">
        {plate.of === "pretend"
          ? tr(
              `A line every 1/${flashEvery} second, filled in between camera frames. Wide gaps are speed. The club is pretend: it carries straight on from the arms.${pale ? " The pale legs are a guess, because the camera couldn't see them." : ""}`,
              `每 1/${flashEvery} 秒一条线，摄像头帧之间补齐。间隔越宽，速度越快。球杆是假想的，顺着手臂延伸出去。${pale ? "镜头没拍到腿，浅色的腿是猜的。" : ""}`
            )
          : plate.of === "club"
          ? tr(`One line every 1/${flashEvery} second. Wide gaps are speed.`, `每 1/${flashEvery} 秒一条线，间隔越宽，速度越快。`)
          : tr(`Your arms, every 1/${flashEvery} second. Wide gaps are speed.`, `每 1/${flashEvery} 秒画一次手臂，间隔越宽，速度越快。`)}{" "}
        {note}
      </figcaption>
    </figure>
  );
}
