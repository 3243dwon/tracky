"use client";

import { useInView } from "./useInView";

// An open section: heading and its small words on the left edge, the thing itself beside
// it on a wide screen and under it on a phone. No box around either.
export default function Section({
  title,
  lead,
  children,
}: {
  title: React.ReactNode;
  lead?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { ref, inView } = useInView<HTMLElement>(0.05);
  return (
    <section ref={ref} className={`sec${children ? " split" : ""} rv${inView ? " in" : ""}`}>
      <div className="sechead">
        <h2>{title}</h2>
        {lead && <p className="note">{lead}</p>}
      </div>
      {children && <div>{children}</div>}
    </section>
  );
}
