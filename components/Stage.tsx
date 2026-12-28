"use client";

import { useEffect, useRef, useState } from "react";
import { pose, POSE } from "@/lib/demo";
import { BALL, painter } from "@/lib/paint";
import { along, BEATS, floodAt, ghostAt, momentAt, pitchAt, project, yawAt } from "@/lib/stage";
import { PHASE_NAME } from "./BigLine";
import { useLang } from "./Lang";

export type Beat = { id: keyof typeof BEATS; body: React.ReactNode };

/** Where the scroll has to be for each of the four positions. */
const STOPS = [["address", 0.147, 0], ["top", 0.383, POSE.top], ["impact", 0.655, POSE.impact], ["finish", 0.822, POSE.finish]] as const;
const ORDER = Object.keys(BEATS) as (keyof typeof BEATS)[];
const crown = (t: number): [number, number, number] => {
  const [x, y, z] = pose(t).head;
  return [x, y + 14, z];
};
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/**
 * The swing, held still. It plays once at real speed. After that the scroll is the clock: it turns
 * the golfer, runs the club back and down, floods the room at the strike, and ends on the one
 * thing to fix. A mouse leans the view a little, so that it is plainly a body and not a picture.
 */
export default function Stage({ nav, beats, sway, fallback }: { nav: React.ReactNode; beats: Beat[]; sway: string; fallback: React.ReactNode }) {
  const { t: tr, bi } = useLang();
  const room = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    const [el, cv] = [room.current, canvas.current];
    if (!el || !cv) return;
    let paint: ReturnType<typeof painter> = null;
    try {
      paint = painter(cv);
    } catch {}
    if (!paint) return setFlat(true);
    const draw = paint;
    const $ = <T extends Element>(s: string) => el.querySelector<T & HTMLElement>(s)!;
    const [stick, on, off, tape, clock, hands] = [$(".stick"), $(".flood.on"), $(".flood.off"), $(".tape"), $(".when"), $(".tape i")];
    const [gauge, bar, size] = [$<SVGSVGElement>(".gauge"), $(".gauge path"), $(".gauge text")];
    const blocks = ORDER.map((id) => $(`.beat.${id}`));
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lean = { x: 0, y: 0, tx: 0, ty: 0 };
    let [w, h] = [1, 1];
    let goal = 0;
    let p = -1;
    let t = POSE.finish;
    let intro = -1; // seconds into the first, real-speed showing; under zero when it isn't running
    let raf = 0;
    let before = 0;
    let stale = true;
    let seen = true;
    let sharp = 1; // drops on a machine that can't keep up
    let slow = 0;
    let fine = 1; // what is on the screen now: coarser only while it moves

    // Upright, the golfer stands between the words and the buttons, wherever those end up.
    let wide = true;
    let fit = { far: 1000, shift: 0, near: 1000, up: 0 };
    const place = () => {
      wide = matchMedia("(min-width: 960px), (min-aspect-ratio: 11/10)").matches;
      if (wide) return;
      const edge = (i: number, s: string, foot: boolean) => {
        const e = blocks[i].querySelector<HTMLElement>(s)!;
        return blocks[i].offsetTop + e.offsetTop + (foot ? e.offsetHeight : 0);
      };
      // How far back to stand, and how far to drop, for something `tall` with its middle `mid` below the look.
      const between = (top: number, foot: number, tall: number, mid: number, least: number) => {
        const far = Math.max(least, (tall * h) / Math.max(80, foot - top));
        return [far, 1 - (2 * ((top + foot) / 2 - (mid * h) / far)) / h];
      };
      const [far, shift] = between(Math.max(...[0, 1, 2, 3].map((i) => edge(i, ".lead", true))) + 6, edge(0, ".note", false) - 6, 484, -14, 604 / (w / h));
      const [near, up] = between(edge(4, ".big", true) + 64, edge(4, ".lead", false) - 12, 341, 33, far);
      fit = { far, shift, near, up };
    };
    const measure = () => {
      const r = el.getBoundingClientRect();
      goal = clamp(-r.top / Math.max(1, r.height - stick.clientHeight));
      if (goal > 0.012) intro = -1;
      wake();
    };
    const resize = () => {
      [w, h] = [stick.clientWidth, stick.clientHeight];
      place();
      grain(sharp);
      stale = true;
      measure();
    };
    const grain = (k: number) => {
      fine = k;
      // Past about two and a half million dots nobody sees the difference, and a laptop feels it.
      const dots = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2.6e6 / (w * h))) * k;
      const [x, y] = [Math.round(w * dots), Math.round(h * dots)];
      if (cv.width !== x || cv.height !== y) [cv.width, cv.height] = [x, y];
    };
    const frame = (ms: number) => {
      raf = 0;
      const took = before ? ms - before : 16;
      const dt = Math.min(0.05, took / 1000);
      slow = took > 24 ? slow + 1 : Math.max(0, slow - 1);
      if (slow > 12 && sharp > 0.5) {
        slow = 0;
        sharp *= 0.8;
        resize();
      }
      before = ms;
      const near = (a: number, b: number, tau: number) => (calm || Math.abs(b - a) < 1e-4 ? b : a + (b - a) * (1 - Math.exp(-dt / tau)));
      const was = [p, t, lean.x, lean.y].join();
      p = p < 0 ? goal : near(p, goal, 0.11);
      lean.x = near(lean.x, lean.tx, 0.18);
      lean.y = near(lean.y, lean.ty, 0.18);
      if (intro >= 0) {
        intro += dt;
        t = Math.min(POSE.finish, Math.max(0, intro));
        if (intro > POSE.finish) intro = -1;
      } else t = near(t, momentAt(p), 0.05);
      if (stale || intro >= 0 || was !== [p, t, lean.x, lean.y].join()) {
        stale = false;
        if (fine !== sharp) grain(sharp);
        show();
        wake();
      } else {
        before = 0;
        if (fine < 1) {
          grain(1);
          show();
        }
      }
    };
    const wake = () => {
      if (!raf && seen) raf = requestAnimationFrame(frame);
    };

    const show = () => {
      const { on: a, off: b } = calm ? { on: p > 0.62 && p < 0.76 ? 1 : 0, off: 0 } : floodAt(p);
      const flood = a * (1 - b);
      const yaw = (calm ? 0 : yawAt(p)) + lean.x * 0.3;
      const pitch = (calm ? 0.03 : pitchAt(p)) + lean.y * 0.1;
      const ghost = ghostAt(p);
      const moved = along([[0.8, 0], [0.87, 1]], p);
      // Keep clear of the ruler, which is as tall on a short screen as on a tall one.
      const far = Math.max(625, 790 / (w / h), (484 * h) / (h - 130));
      const cam = draw({
        view: wide
          ? { yaw, pitch, far, look: [-6, 104, 0], shiftX: 0.36, shiftY: Math.max(0.06, 60 / h - 28 / far) }
          : { yaw, pitch, far: fit.far + (fit.near - fit.far) * moved, look: [-14, 100, 0], shiftX: 0, shiftY: fit.shift + (fit.up - fit.shift) * moved },
        t,
        swept: t,
        flood,
        ghost,
      });
      const at = (v: [number, number, number]) => {
        const [x, y] = project(cam, v);
        return [x * w, y * h];
      };
      const [bx, by] = at(BALL);
      const reach = Math.hypot(Math.max(bx, w - bx), Math.max(by, h - by)) + 20;
      on.style.clipPath = `circle(${a * reach}px at ${bx}px ${by}px)`;
      off.style.clipPath = `circle(${b * reach}px at ${bx}px ${by}px)`;

      blocks.forEach((block, i) => {
        const from = BEATS[ORDER[i]];
        const to = i + 1 < ORDER.length ? BEATS[ORDER[i + 1]] : 2;
        const come = i ? clamp((p - from) / 0.03) : 1;
        const go = clamp((p - (to - 0.035)) / 0.03);
        const seenBy = come * (1 - go);
        block.style.opacity = String(seenBy);
        block.style.visibility = seenBy > 0.02 ? "visible" : "hidden";
        block.style.transform = calm ? "" : `translateY(${(1 - come) * 48 - go * 48}px)`;
      });
      hands.style.transform = `scaleX(${t / POSE.finish})`;
      clock.textContent = t.toFixed(2);
      tape.style.opacity = String(wide ? 1 : clamp((p - 0.06) / 0.04));

      gauge.style.opacity = String(ghost);
      stick.style.setProperty("--ghost", String(ghost));
      if (ghost > 0) {
        const [x0, y0] = at(crown(0));
        const [x1, y1] = at(crown(POSE.top));
        const y = Math.min(y0, y1) - h * 0.03;
        bar.setAttribute("d", `M${x0} ${y0}V${y}M${x1} ${y1}V${y}M${x0} ${y}H${x0 + (x1 - x0) * ghost}`);
        size.setAttribute("x", String((x0 + x1) / 2));
        size.setAttribute("y", String(y - 14));
      }
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || calm) return;
      lean.tx = (e.clientX / w) * 2 - 1;
      lean.ty = (e.clientY / h) * 2 - 1;
      wake();
    };
    const lost = (e: Event) => {
      e.preventDefault();
      setFlat(true);
    };
    const eyes = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      before = 0;
      wake();
    });
    eyes.observe(stick);
    const sized = new ResizeObserver(resize);
    sized.observe(stick);
    addEventListener("scroll", measure, { passive: true });
    stick.addEventListener("pointermove", move);
    cv.addEventListener("webglcontextlost", lost);
    resize();
    if (!calm && goal < 0.012) {
      t = 0;
      intro = -0.7;
    }
    el.classList.add("ready");
    return () => {
      cancelAnimationFrame(raf);
      eyes.disconnect();
      sized.disconnect();
      removeEventListener("scroll", measure);
      stick.removeEventListener("pointermove", move);
      cv.removeEventListener("webglcontextlost", lost);
    };
  }, []);

  const jump = (to: number) => {
    const el = room.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: el.offsetTop + to * (el.offsetHeight - innerHeight), behavior: calm ? "auto" : "smooth" });
  };

  return (
    <section className={`film${flat ? " flat" : ""}`} ref={room}>
      <div className="stick">
        <div className="flood on" />
        <div className="flood off" />
        <div className="head">{nav}</div>
        <canvas ref={canvas} role="img" aria-label={tr("A golfer, and the path of the club through the air", "一位高尔夫球手，以及球杆在空中划过的轨迹")} />
        {beats.map(({ id, body }) => (
          <div key={id} className={`beat ${id}`}>
            {body}
          </div>
        ))}
        <svg className="gauge" aria-hidden="true">
          <path />
          <text>{sway}</text>
        </svg>
        <div className="tape">
          <p aria-hidden="true">
            <span className="when">{POSE.finish.toFixed(2)}</span>
            {tr("s", " 秒")}
          </p>
          <div>
            <svg viewBox="0 0 104 1" preserveAspectRatio="none" aria-hidden="true">
              <path d={Array.from({ length: 53 }, (_, i) => `M${i * 2} 0V1`).join("")} />
            </svg>
            <i />
            {STOPS.map(([id, to, at]) => (
              <button key={id} style={{ left: `${(at / POSE.finish) * 100}%` }} onClick={() => jump(to)}>
                {bi(PHASE_NAME[id])}
              </button>
            ))}
          </div>
        </div>
      </div>
      {flat && <div className="flatly">{fallback}</div>}
    </section>
  );
}
