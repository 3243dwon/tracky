"use client";

import { demoBody } from "@/lib/demo";
import { bodyAt, stance } from "@/lib/plate";
import { Figure } from "./Plate";

const BODY = (() => {
  const b = demoBody(0);
  const f = b.frames[0]!;
  return bodyAt(f, b.width, b.height, stance(f, b.width, b.height));
})();

/** Someone standing over the ball, pale, for when there is nobody to draw. Goes inside an svg. */
export default function Waiting() {
  return <Figure body={BODY} className="ghost" />;
}
