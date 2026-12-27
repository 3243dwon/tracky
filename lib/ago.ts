import type { Bi } from "./lang";

/** Calendar days, so a swing from late last night reads as yesterday. */
export function daysAgo(ts: number, now = Date.now()): Bi {
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const d = Math.round((midnight(now) - midnight(ts)) / 86_400_000);
  if (d <= 0) return { en: "today", zh: "今天" };
  if (d === 1) return { en: "yesterday", zh: "昨天" };
  return { en: `${d} days ago`, zh: `${d} 天前` };
}
