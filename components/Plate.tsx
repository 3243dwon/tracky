"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Analysis } from "@/lib/analysis";
import { PHASES } from "@/lib/analysis";
import type { ClubAnalysis } from "@/lib/club";
import { makePlate, type Body, type P, type Plate as PlateData, type Track } from "@/lib/plate";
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

/**
 * One swing on one plate. It plays through once at real speed, then stays put under a slider.
 * With reduced motion it is simply the finished picture.
 */
export default function Plate({
  analysis,
  track,
  club,
  note,
}: {
  analysis: Analysis;
  track: Track;
  club: ClubAnalysis | "pretend" | null;
  note?: React.ReactNode;
}) {
  const { t: tr, bi } = useLang();
  // A weak club trace would draw a shaft that wasn't there.
  const path = club === "pretend" ? club : club && club.coveragePct >= 45 && club.quality >= 0.4 ? club.path : null;
  const plate = useMemo(() => makePlate(analysis, track, path), [analysis, track, path]);
  const { address, impact } = analysis.times;
  const [now, setNow] = useState(impact);
  const [drawn, setDrawn] = useState<number>(Infinity); // flashes that have fired
  const [playing, setPlaying] = useState(false);
  const raf = useRef(0);

  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
    setDrawn(Infinity);
  }, []);

  const play = useCallback(
    (rate: number) => {
      if (!plate) return;
      cancelAnimationFrame(raf.current);
      setPlaying(true);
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
        // Hold the finish, then ease back to the strike: that is the moment worth looking at.
        let r0 = 0;
        const back = (ts: number) => {
          r0 ||= ts;
          const k = Math.min(1, Math.max(0, (ts - r0 - 600) / 600));
          setNow(plate.end + (impact - plate.end) * (1 - (1 - k) ** 3));
          if (k < 1) raf.current = requestAnimationFrame(back);
        };
        raf.current = requestAnimationFrame(back);
      };
      raf.current = requestAnimationFrame(tick);
    },
    [plate, impact]
  );

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const wait = setTimeout(() => play(1), 700);
    return () => {
      clearTimeout(wait);
      cancelAnimationFrame(raf.current);
    };
  }, [play]);

  if (!plate) return null;
  const { box, strike } = plate;
  const live = plate.at(now);
  const pale = !!live?.body.guess;
  const struck = strike && (drawn === Infinity || now >= strike.t);
  const pct = (t: number) => `${((t - plate.start) / (plate.end - plate.start)) * 100}%`;
  const flashEvery = Math.round(1 / plate.step);

  return (
    <figure className="plate">
      <svg
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        role="img"
        aria-label={tr("One swing on one picture, with a line for every moment of it", "一次挥杆叠在一张图上，每个瞬间一条线")}
      >
        <Fan plate={plate} upto={drawn} />
        {live && <Figure body={live.body} />}
        {live?.line && plate.of !== "arms" && <path className="shaft" d={d(live.line)} />}
        {struck && <path className="strike" d={d(strike.line)} />}
      </svg>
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
            aria-valuetext={`${(now - address).toFixed(2)}s`}
            onChange={(e) => {
              stop();
              setNow(Number(e.target.value));
            }}
          />
          <div className="stops">
            {PHASES.map((p) => (
              <span key={p} className={p === "impact" && impact - plate.start > 0.8 * (plate.end - plate.start) ? "late" : p} style={{ insetInlineStart: pct(analysis.times[p]) }}>
                <b>{bi(PHASE_NAME[p])}</b>
                <span>{(analysis.times[p] - address).toFixed(2)}s</span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="note">
        {plate.of === "pretend"
          ? tr(
              `A line every 1/${flashEvery} second, filled in between camera frames. Wide gaps are speed. The club is pretend: it carries straight on from your arms.${pale ? " The pale legs are a guess, because the camera couldn't see yours." : ""}`,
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
