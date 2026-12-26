"use client";

import { useEffect, useRef, useState } from "react";

// The drawn width of an element, so a chart can be laid out in real pixels. A fixed
// viewBox shrinks its labels along with the drawing, down to 7px on a phone.
export function useWidth<T extends HTMLElement>(fallback = 600) {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ob = new ResizeObserver(([e]) => setWidth(Math.max(260, Math.round(e.contentRect.width))));
    ob.observe(el);
    return () => ob.disconnect();
  }, []);
  return { ref, width };
}
