import type { Level } from "@/lib/grade";

/** One measured number: its name, its value, and a word on how it reads. */
export default function Fig({
  k,
  v,
  unit,
  grade,
}: {
  k: React.ReactNode;
  v: React.ReactNode;
  unit?: React.ReactNode;
  grade?: { level: Level; word: string } | null;
}) {
  return (
    <span className="fig">
      <span className="k">{k}</span>
      <span className="v">
        {v} {unit && <small>{unit}</small>}
      </span>
      {grade && <span className={`grade ${grade.level}`}>{grade.word}</span>}
    </span>
  );
}

/** The same, but pointing at it, or tapping it, shows it on the body. */
export function FigButton({ on, onShow, onPin, ...fig }: Parameters<typeof Fig>[0] & { on: boolean; onShow: (over: boolean) => void; onPin: (el: HTMLElement) => void }) {
  return (
    <button
      type="button"
      className={on ? "figbtn on" : "figbtn"}
      aria-pressed={on}
      onPointerEnter={(e) => e.pointerType === "mouse" && onShow(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && onShow(false)}
      onClick={(e) => onPin(e.currentTarget)}
    >
      <Fig {...fig} />
    </button>
  );
}
