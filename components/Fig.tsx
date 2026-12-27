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
    <div className="fig">
      <div className="k">{k}</div>
      <div className="v">
        {v} {unit && <small>{unit}</small>}
      </div>
      {grade && <span className={`grade ${grade.level}`}>{grade.word}</span>}
    </div>
  );
}
