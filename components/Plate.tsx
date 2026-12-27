"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Analysis } from "@/lib/analysis";
import { PHASES } from "@/lib/analysis";
import type { ClubAnalysis } from "@/lib/club";
import { figure, IRON, RIM } from "@/lib/figure";
import type { Drawn } from "@/lib/link";
import { around, handPace, makePlate, trace, type Body, type Marks, type P, type Plate as PlateData, type Track } from "@/lib/plate";
import { PHASE_NAME } from "./BigLine";
import { useLang } from "./Lang";

const d = (l: P[]) => "M" + l.map(([x, y]) => `${x.toFixed(3)} ${y.toFixed(3)}`).join("L");

/** The body that was tracked, as a solid figure. A rim of ground keeps what is behind it off its edge. Only the made-up golfer wears a cap. */
export function Figure({ body, className, sample }: { body: Body; className?: string; sample?: boolean }) {
  const shapes = figure(body, sample);
  return (
    <g className={`body ${className ?? ""}`}>
      <path className="cut" d={shapes.map((s) => s.d).join("")} strokeWidth={2 * RIM} />
      {shapes.map((s, i) => (
        <g key={i}>
          {s.rim && <path className="cut" d={s.rim} strokeWidth={s.gap ?? RIM} />}
          <path className={s.guess ? "flesh guess" : "flesh"} d={s.d} />
        </g>
      ))}
    </g>
  );
}

// A compact mark centered on the tip. It encodes position only, never face angle.
export function Club({ line, strike = false }: { line: [P, P]; strike?: boolean }) {
  const [a, b] = line;
  const grip: P = [a[0] + (b[0] - a[0]) * 0.14, a[1] + (b[1] - a[1]) * 0.14];
  return (
    <g className="club">
      <path className="cut" d={d(line)} strokeWidth={0.023} />
      <path d={d(line)} strokeWidth={0.009} />
      <path d={d([a, grip])} strokeWidth={0.018} />
      <circle cx={a[0]} cy={a[1]} r={0.022} />
      <path className={strike ? "iron contact" : "iron"}
        d={IRON}
        transform={`translate(${b}) rotate(${Math.atan2(a[0] - b[0], b[1] - a[1]) * 180 / Math.PI})`} />
    </g>
  );
}

// Keep the time spacing, but only plot tips. Never connect across missing flashes.
export const Hang = memo(function Hang({ plate }: { plate: PlateData }) {
  return (
    <g className="orbit">
      {(["back", "through", "down"] as const).map((part) => {
        const points = plate.flashes.filter((f) => f.part === part);
        const marks = part === "down" ? trace(plate) : [];
        return (
          <g key={part} className={part}>
            <path d={marks.map(d).join("")} />
            <path className="dots" d={points.map(({ line }) => d([line[1]]) + "h0").join("")} />
          </g>
        );
      })}
      {plate.strike && <circle className="contact" cx={plate.strike.line[1][0]} cy={plate.strike.line[1][1]} r={0.017} />}
    </g>
  );
});

function reliablePath(club: ClubAnalysis | "pretend" | null) {
  return club === "pretend" ? club : club && club.coveragePct >= 45 && club.quality >= 0.4 ? club.path : null;
}

/** One swing, small enough to sit in a row with the others. */
export function Mini({ analysis, track, club }: { analysis: Analysis; track: Track; club: ClubAnalysis | "pretend" | null }) {
  const p = useMemo(() => makePlate(analysis, track, reliablePath(club)), [analysis, track, club]);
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
export function extremes(plate: PlateData, impact: number, axis: 0 | 1) {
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
      <path className="measure" d={axis ? `M${side} ${a[1]}V${b[1]}` : `M${a[0]} ${edge}H${b[0]}`} />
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
  onMove,
  sample,
}: {
  sample?: boolean;
  analysis: Analysis;
  track: Track;
  club: ClubAnalysis | "pretend" | null;
  note?: React.ReactNode;
  rival?: Drawn | null;
  show?: Mark | null;
  onMove?: () => void;
}) {
  // A weak club trace would draw a shaft that wasn't there.
  const path = reliablePath(club);
  const plate = useMemo(() => makePlate(analysis, track, path), [analysis, track, path]);
  return plate && <Sheet sample={sample} plate={plate} times={analysis.times} note={note} rival={rival} show={show} onMove={onMove} />;
}

/**
 * A swing, drawn. It plays once at real speed and stops with the club coming down on the ball. A
 * rival's swing goes behind it, pale, and both set off together, so whoever is quicker is seen to
 * be. A mouse passing over it previews, a sideways drag moves through it, a tap holds. `show` draws
 * one of the numbers on the body; anything that moves the swing calls `onMove`, so that whoever
 * showed it can let go.
 */
export function Sheet({ plate, times, note, rival, show, sample, onMove }: { sample?: boolean; plate: PlateData; times: Marks; note?: React.ReactNode; rival?: Drawn | null; show?: Mark | null; onMove?: () => void }) {
  const { t: tr, bi } = useLang();
  const { address, impact } = times;
  // The club on its way down to the ball says swing; the club at the ball says putter.
  const [rest] = useState(() => {
    const coming = impact - (impact - times.top) * 0.11;
    return plate.of !== "arms" && plate.at(coming)?.line ? coming : impact;
  });
  const [selected, setNow] = useState(rest);
  const [preview, setPreview] = useState<number | null>(null);
  const now = preview ?? selected;
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.25);
  const speed = useRef(rate);
  const [held, setHeld] = useState(false);
  const raf = useRef(0);
  const pace = useMemo(() => handPace(plate), [plate]);
  const compare = show === "lift" || show === "sway";
  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    setPlaying(false);
  }, []);
  // Once, at real speed, as far as the moment it rests on. Nothing runs backwards.
  const first = useRef(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    first.current = window.setTimeout(() => {
      setPlaying(true);
      let t0 = 0;
      const tick = (ts: number) => {
        t0 ||= ts;
        const t = Math.min(rest, plate.start + (ts - t0) / 1000);
        setNow(t);
        if (t < rest) raf.current = requestAnimationFrame(tick);
        else setPlaying(false);
      };
      raf.current = requestAnimationFrame(tick);
    }, 700);
    return () => {
      clearTimeout(first.current);
      cancelAnimationFrame(raf.current);
    };
  }, [plate, rest]);
  useEffect(() => {
    if (!compare) return;
    clearTimeout(first.current);
    stop();
  }, [compare, stop]);

  const seek = (t: number) => {
    clearTimeout(first.current);
    stop();
    setPreview(null);
    setHeld(true);
    setNow(t);
  };
  const play = () => {
    clearTimeout(first.current);
    cancelAnimationFrame(raf.current);
    setPreview(null);
    const start = held && now < plate.end - 0.005 ? now : plate.start;
    setHeld(true);
    setPlaying(true);
    let previous = performance.now();
    let t = start;
    const tick = (ts: number) => {
      t = Math.min(plate.end, t + Math.max(0, ts - previous) * speed.current / 1000);
      previous = ts;
      setNow(t);
      if (t < plate.end) raf.current = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    raf.current = requestAnimationFrame(tick);
  };
  const box = around(plate.box, rival?.plate.box);
  const other = rival?.plate.at(Math.min(rival.times.finish, Math.max(0, now - address) + rival.times.address));
  const drag = useRef<{x: number; y: number; t: number; active: boolean} | null>(null);
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const start = drag.current;
    if (!e.isPrimary || compare) return;
    if (!start) {
      if (e.pointerType === "mouse" && !held && !playing && !show && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const rect = e.currentTarget.getBoundingClientRect();
        const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        setPreview(address + u * (plate.end - address));
      }
      return;
    }
    const dx = e.clientX - start.x;
    if (!start.active && Math.abs(dx) < Math.max(5, Math.abs(e.clientY - start.y))) return;
    start.active = true;
    const dt = dx / e.currentTarget.getBoundingClientRect().width * (plate.end - plate.start);
    seek(Math.max(plate.start, Math.min(plate.end, start.t + dt)));
  };
  const live = plate.at(now);
  const club = live?.line && plate.of !== "arms" && <Club line={live.line} strike={Math.abs(now - impact) < 0.008} />;
  const high = live && live.body.hands[1] < live.body.head[1] + 0.07;
  const pct = (t: number) => `${((t - plate.start) / (plate.end - plate.start)) * 100}%`;
  const following = held || playing || preview !== null;
  const closestPhases = Math.min(times.top - address, impact - times.top, times.finish - impact);
  const compact = closestPhases / (plate.end - address) < 0.18;
  const share = Math.round(pace(now) * 100);
  // Thin dense recordings and stop at gaps. The wake should disappear smoothly at rest.
  const wake = [];
  if (live?.line && plate.of !== "arms") {
    let last = now;
    for (let i = plate.flashes.length - 1; i >= 0; i--) {
      const f = plate.flashes[i];
      if (f.t > now) continue;
      if (now - f.t >= 0.075 || last - f.t > Math.max(0.03, plate.step * 1.6)) break;
      if (last - f.t < 0.012) continue;
      wake.push(f);
      last = f.t;
    }
  }
  const gap = now - impact;
  const took = { back: (times.top - address).toFixed(2), down: (impact - times.top).toFixed(2) };

  return (
    <figure className="plate">
      <svg
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        role="img"
        aria-label={tr("Swing path and body position", "挥杆轨迹和身体姿势")}
        className={show ? `show ${show}` : undefined}
        onPointerDown={(e) => {
          if (compare || !e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, t: now, active: false };
        }}
        onPointerLeave={() => { if (!drag.current) setPreview(null); }}
        onPointerMove={move}
        onPointerUp={(e) => {
          const start = drag.current;
          if (!start || !e.isPrimary) return;
          drag.current = null;
          if (start.active || compare) return;
          const matrix = e.currentTarget.getScreenCTM();
          if (!matrix) return;
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
          let distance = 24 / matrix.a;
          let time = now;
          for (const { line: [, tip], t } of plate.flashes) {
            const delta = Math.hypot(p.x - tip[0], p.y - tip[1]);
            if (delta < distance) {
              distance = delta;
              time = t;
            }
          }
          seek(time);
        }}
        onLostPointerCapture={() => { drag.current = null; setPreview(null); }}
      >
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="transparent" />
        {rival && (
          <g className="theirs">
            <Hang plate={rival.plate} />
            {other && <Figure body={other.body} className="ghost" />}
          </g>
        )}
        {!compare && <Hang plate={plate} />}
        {compare ? (
          <Travel plate={plate} impact={impact} axis={show === "lift" ? 1 : 0} />
        ) : (
          <>
            <g className="wake">
              {wake.map((f) => (
                <path key={f.t} d={d(f.line)} strokeWidth={0.005} opacity={0.42 * Math.min(1, share / 55) * (1 - (now - f.t) / 0.075)} />
              ))}
            </g>
            {high && club}
            {live && <Figure body={live.body} sample={sample} />}
            {!high && club}
          </>
        )}
      </svg>
      <p className="readout" aria-hidden="true">
        {show === "tempo" ? (
          <>
            <b>{tr(`${took.back}s going back, ${took.down}s coming down.`, `上杆 ${took.back} 秒，下杆 ${took.down} 秒。`)}</b> {tr("Dark marks show the downswing.", "深色的点是下杆。")}
          </>
        ) : show ? (
          <>
            <b>{show === "sway" ? tr("The furthest your head went sideways.", "头部左右移动的最大距离。") : tr("The furthest your head went up and down.", "头部上下移动的最大距离。")}</b>{" "}
            {tr("Pale is earlier.", "浅色的在前。")}
          </>
        ) : !live ? (
          tr("No pose tracked here.", "此处没有追踪到身体。")
        ) : !live.line && plate.of === "club" ? (
          tr("Clubhead lost in this frame.", "这一帧未追踪到杆头。")
        ) : following ? (
          <>
            <b>{tr(`Hands at ${share}% of top speed,`, `手速是最快时的 ${share}%，`)}</b>{" "}
            {Math.abs(gap) < 0.012
              ? tr("at the strike", "触球一刻")
              : gap < 0
                ? tr(`${(-gap).toFixed(2)}s before the strike`, `触球前 ${(-gap).toFixed(2)} 秒`)
                : tr(`${gap.toFixed(2)}s after the strike`, `触球后 ${gap.toFixed(2)} 秒`)}
          </>
        ) : (
          tr("Drag to move through the swing. Tap to hold.", "左右拖动查看挥杆动作，轻点定格。")
        )}
      </p>
      <div className="scrub">
        <button
          className="iconbtn"
          onClick={() => {
            if (playing) return stop();
            onMove?.();
            play();
          }}
          aria-label={playing ? tr("Pause", "暂停") : tr("Play", "播放")}
        >
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d={playing ? "M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" : "M6 3.5v13l10.5-6.5z"} fill="currentColor" />
          </svg>
        </button>
        <button className="speed" aria-label={tr(`Playback speed ${rate}×`, `播放速度 ${rate} 倍`)}
          onClick={() => {
            speed.current = rate === 1 ? 0.25 : 1;
            setRate(speed.current);
          }}>
          {rate === 1 ? "1×" : "¼×"}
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
            onPointerDown={stop}
            onChange={(e) => {
              onMove?.();
              seek(Number(e.target.value));
            }}
          />
          <div className="ticks" aria-hidden="true">
            {PHASES.map((p) => <i key={p} style={{left: pct(times[p])}} />)}
          </div>
          <div className={`stops ${compact ? "compact" : ""}`}>
            {PHASES.map((p) => (
              <button key={p} style={{ left: pct(times[p]) }} onClick={() => {
                  onMove?.();
                  seek(times[p]);
                }} aria-pressed={Math.abs(now - times[p]) < 0.005}>
                <b>{bi(PHASE_NAME[p])}</b>
                <span>{(times[p] - address).toFixed(2)}s</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="note">
        {plate.of === "pretend"
          ? tr(
              `Club estimated from the arms. Motion between frames is interpolated.${live?.body.guess ? " The pale legs are a guess, because the camera couldn't see them." : ""}`,
              `球杆根据手臂方向估算，帧间动作由插值补齐。${live?.body.guess ? "镜头没拍到腿，浅色的腿是猜的。" : ""}`
            )
          : plate.of === "club"
          ? tr("Dark marks show the downswing. Motion between frames is interpolated.", "深色标记表示下杆。帧间动作由插值补齐。")
          : tr("Dots mark hand positions. Motion between dots is interpolated. No reliable club trace.", "圆点标出双手位置，点间动作由插值补齐。未能可靠追踪球杆。")}{" "}
        {!sample && plate.of === "club" && tr("Clubface angle isn’t measured.", "未测量杆面角度。")}{" "}
        {rival && tr("Pale dots show the other estimated club.", "浅色圆点表示对方估算的球杆。")}{" "}
        {note}
      </figcaption>
    </figure>
  );
}
