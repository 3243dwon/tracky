// One language at a time. The analysis library writes its copy as one string,
// "English · 中文" (or "English. 中文"), and the coach payload and saved swings depend on
// that shape. So the string stays as it is and only the screen splits it.
export type Lang = "en" | "zh";
export type Bi = { en: string; zh: string };

const CJK = /[\u3400-\u9fff]/;

export function splitBilingual(s: string): Bi {
  const first = s.search(CJK);
  if (first === -1) return { en: s, zh: s };
  // An opening mark right before the first character belongs to the Chinese half.
  let cut = first;
  while (cut > 0 && /[「『（《“]/.test(s[cut - 1])) cut--;
  const en = s.slice(0, cut).replace(/[\s·]+$/, "");
  return { en: en || s, zh: s.slice(cut) };
}

// An error the person will read, so it carries both languages.
export class BiError extends Error {
  readonly bi: Bi;
  constructor(en: string, zh: string) {
    super(en);
    this.bi = { en, zh };
  }
}

export function toBi(err: unknown): Bi {
  if (err instanceof BiError) return err.bi;
  // A script or model that fails to download rejects with a bare DOM event, or with the
  // browser's own fetch words ("Failed to fetch", "Load failed"), which help nobody.
  if (!(err instanceof Error) || /failed to fetch|load failed|networkerror/i.test(err.message))
    return {
      en: "The body-tracking model didn't load. Check your connection and try again.",
      zh: "姿态模型没有加载成功。请检查网络后重试。",
    };
  const m = err.message;
  return { en: m, zh: m };
}
