// An open section: heading and its small words on the left edge, the thing itself beside
// it on a wide screen and under it on a phone. No box around either.
export default function Section({
  title,
  lead,
  aside,
  children,
}: {
  title: React.ReactNode;
  lead?: React.ReactNode;
  aside?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className={`sec${children ? " split" : ""}`}>
      <div className="sechead">
        <h2>{title}</h2>
        {lead && <p className="note">{lead}</p>}
        {aside}
      </div>
      {children && <div>{children}</div>}
    </section>
  );
}

/** A section folded away until it is wanted. */
export function Fold({ title, lead, children }: { title: React.ReactNode; lead?: React.ReactNode; children: React.ReactNode }) {
  return (
    <details>
      <summary>{title}</summary>
      <div>
        {lead && (
          <p className="note" style={{ marginBottom: 20 }}>
            {lead}
          </p>
        )}
        {children}
      </div>
    </details>
  );
}
