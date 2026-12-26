"use client";

export const PHASE_NAME = {
  address: { en: "Address", zh: "瞄球" },
  top: { en: "Top", zh: "顶点" },
  impact: { en: "Impact", zh: "触球" },
  finish: { en: "Finish", zh: "收杆" },
} as const;

/** One very large line whose words arrive one after another. */
export function BigLine({ text }: { text: string }) {
  // Chinese has no spaces, so it rises phrase by phrase. A no-break space keeps "2.7 to 1" whole.
  const words = text.split(/(?<=[，。])| +/).filter(Boolean);
  return (
    <h1 className="big" key={text}>
      {words.map((w, i) => (
        <span key={i}>
          <span className="word" style={{ "--i": i } as React.CSSProperties}>
            {w}
          </span>{" "}
        </span>
      ))}
    </h1>
  );
}
