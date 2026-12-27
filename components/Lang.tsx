"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { splitBilingual, type Bi, type Lang } from "@/lib/lang";

const KEY = "tracky-lang";
const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "en", setLang: () => {} });

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, set] = useState<Lang>("en");

  // Read after mount so the server and the first client render agree.
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {}
    if (saved === "en" || saved === "zh") set(saved);
    else if (navigator.language.toLowerCase().startsWith("zh")) set("zh");
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = (l: Lang) => {
    set(l);
    try {
      localStorage.setItem(KEY, l);
    } catch {}
  };
  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}

export function useLang() {
  const { lang, setLang } = useContext(Ctx);
  return {
    lang,
    setLang,
    /** pick a side: t("Top", "顶点") */
    t: (en: string, zh: string) => (lang === "zh" ? zh : en),
    /** pick a side of a string the analysis library wrote in both */
    split: (s: string) => splitBilingual(s)[lang],
    bi: (b: Bi) => b[lang],
  };
}

export function T({ en, zh }: { en: React.ReactNode; zh: React.ReactNode }) {
  return <>{useContext(Ctx).lang === "zh" ? zh : en}</>;
}
