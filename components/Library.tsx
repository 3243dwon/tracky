"use client";

import { useEffect, useRef, useState } from "react";
import {
  listMeta,
  deleteSwing,
  getEstimate,
  getPayload,
  saveSwing,
  toSwingFile,
  fromSwingFile,
  type SavedMeta,
} from "@/lib/library";
import { sortMetas, type SortKey } from "@/lib/trends";
import { daysAgo } from "@/lib/ago";
import { bhToMph } from "@/lib/units";
import type { Bi } from "@/lib/lang";
import { useLang } from "./Lang";
import { BigLine } from "./BigLine";
import Progress from "./Progress";
import { Mini } from "./Plate";
import { demoAnalyses, demoBody } from "@/lib/demo";

/** The shape of three swings, standing in the empty places. */
const PLACES = demoAnalyses().map((analysis, i) => {
  const b = demoBody(i);
  return { analysis, club: b.club, track: { ...b, times: b.frames.map((_, k) => k / 30) } };
});

const SORTS: { key: SortKey; en: string; zh: string }[] = [
  { key: "newest", en: "Newest", zh: "最新" },
  { key: "fast", en: "Fastest", zh: "最快" },
  { key: "smooth", en: "Smoothest", zh: "最流畅" },
];

// The saved-swing library: a grid of past analyses (thumbnail + key numbers),
// with select-to-compare (max 2), delete, a storage meter, honest on-device /
// eviction copy, and .swing export/import so the library survives Safari's
// ~7-day eviction or moves to another device / a coach.

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function Library({
  onReopen,
  onCompare,
  onNew,
  onSample,
  nav,
}: {
  onReopen: (m: SavedMeta) => void;
  onCompare: (a: SavedMeta, b: SavedMeta) => void;
  onNew: () => void;
  onSample: () => void;
  nav: React.ReactNode;
}) {
  const { t, bi } = useLang();
  const [metas, setMetas] = useState<SavedMeta[]>([]);
  const [sel, setSel] = useState<string[]>([]);
  const [est, setEst] = useState<{ usage: number; quota: number } | null>(null);
  const [msg, setMsg] = useState<Bi | null>(null);
  const [armed, setArmed] = useState<string | null>(null); // delete asks once, in place
  const [loaded, setLoaded] = useState(false);
  const [sort, setSort] = useState<SortKey>("newest");
  const importRef = useRef<HTMLInputElement>(null);
  const shown = sortMetas(metas, sort);

  async function refresh() {
    setMetas(await listMeta());
    setEst(await getEstimate());
    setLoaded(true);
  }
  useEffect(() => {
    void refresh();
  }, []);

  function toggle(id: string) {
    setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length >= 2 ? [s[1], id] : [...s, id]));
  }

  async function onDelete(id: string) {
    if (armed !== id) return setArmed(id);
    setArmed(null);
    await deleteSwing(id);
    setSel((s) => s.filter((x) => x !== id));
    void refresh();
  }

  async function onExport() {
    const ids = sel.length ? sel : metas.map((m) => m.id);
    if (!ids.length) return;
    const files = [];
    for (const id of ids) {
      const p = await getPayload(id);
      const m = metas.find((x) => x.id === id);
      if (p && m) files.push(toSwingFile(m, p));
    }
    if (!files.length) return;
    const blob = new Blob([JSON.stringify(files)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = files.length === 1 ? `${files[0].meta.label || "swing"}.swing` : `swings-${files.length}.swing`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg({ en: `Exported ${files.length} swing${files.length > 1 ? "s" : ""}.`, zh: `已导出 ${files.length} 次挥杆。` });
  }

  async function onImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      let n = 0;
      for (const item of arr) {
        const r = fromSwingFile(item);
        if (r) {
          await saveSwing(r.meta, r.payload);
          n++;
        }
      }
      setMsg(
        n
          ? { en: `Imported ${n} swing${n > 1 ? "s" : ""}.`, zh: `已导入 ${n} 次挥杆。` }
          : { en: "No valid swings in that file.", zh: "文件里没有有效的挥杆。" }
      );
      void refresh();
    } catch {
      setMsg({ en: "Couldn't read that file. Is it a .swing export?", zh: "无法读取该文件。它是 .swing 导出文件吗？" });
    }
  }

  const pct = est && est.quota > 0 ? Math.round((est.usage / est.quota) * 100) : null;

  const n = metas.length;

  return (
    <>
      <div className="head">
        {nav}
        <div className="finding">
          <BigLine
            text={
              !loaded
                ? t("Your swings.", "你的挥杆。")
                : n
                  ? t(`${n} swing${n > 1 ? "s" : ""} kept.`, `已存 ${n} 次挥杆。`)
                  : t("Nothing saved yet.", "还没有保存。")
            }
          />
          <p className="lead">
            {n
              ? t(
                  "Kept on this device only. Safari can clear them after a week unused, so export the ones you want to keep.",
                  "只存在这台设备上。Safari 可能会在约一周不用后清除，想保留的请导出。"
                )
              : t("Read a swing, save it, and it waits here to be compared.", "分析一次挥杆并保存，它就会留在这里等你比较。")}
            {pct !== null && pct >= 50 ? t(` Storage is ${pct}% full.`, ` 存储已用 ${pct}%。`) : ""}
          </p>
          <div className="row">
            {sel.length === 2 ? (
              <button
                className="btn"
                onClick={() => onCompare(metas.find((m) => m.id === sel[0])!, metas.find((m) => m.id === sel[1])!)}
              >
                {t("Compare these two", "比较这两次")}
              </button>
            ) : (
              !n && loaded && (
                <button className="btn" onClick={onNew}>
                  {t("Read a swing", "分析挥杆")}
                </button>
              )
            )}
            {n > 0 && (
              <button className="btn quiet" onClick={onExport}>
                {sel.length ? t(`Export ${sel.length}`, `导出 ${sel.length} 个`) : t("Export all", "全部导出")}
              </button>
            )}
            <button className="btn quiet" onClick={() => importRef.current?.click()}>
              {t("Import", "导入")}
            </button>
            {!n && loaded && (
              <button className="textbtn" onClick={onSample}>
                {t("See a sample", "先看示例")}
              </button>
            )}
            <input ref={importRef} type="file" accept=".swing,application/json" hidden onChange={onImportFile} />
          </div>
          {msg && (
            <p className="note" role="status">
              {bi(msg)}
            </p>
          )}
        </div>
      </div>

      {!n && loaded && (
        <div className="waiting" aria-hidden="true">
          {PLACES.map((p, i) => (
            <Mini key={i} {...p} />
          ))}
        </div>
      )}

      {n > 0 && (
        <main>
          <Progress metas={metas} />
          <section className="sec">
            <h2>{t("All swings", "全部挥杆")}</h2>
            {n > 1 && (
              <>
                <p className="note">{t("Tick two to compare them.", "勾选两个进行比较。")}</p>
                <div className="row" style={{ marginTop: 16 }}>
                  {SORTS.map((s) => (
                    <button key={s.key} className={sort === s.key ? "chip on" : "chip"} aria-pressed={sort === s.key} onClick={() => setSort(s.key)}>
                      {bi(s)}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="libgrid">
              {shown.map((m) => {
                const on = sel.includes(m.id);
                const mph = m.peakBh != null ? Math.round(bhToMph(m.peakBh, m.heightCmAtSave)) : null;
                const name = m.label || m.fileName;
                return (
                  <div className={on ? "libitem on" : "libitem"} key={m.id}>
                    <button className="libthumb" onClick={() => onReopen(m)} aria-label={t(`Open ${name}`, `打开 ${name}`)}>
                      {m.thumb ? <img src={m.thumb} alt="" /> : t("No picture", "没有画面")}
                    </button>
                    <div className="libname" title={name}>
                      {name}
                    </div>
                    <div>
                      {!Number.isFinite(m.tempoRatio) ? "–" : m.tempoRatio.toFixed(1)} {t("to 1", "比 1")}
                      {mph != null ? `, ${mph} mph` : ""}
                    </div>
                    <p className="small">
                      {upper(bi(daysAgo(m.createdAt)))}, {m.view === "face-on" ? t("face-on", "正面") : t("down-the-line", "后方")}
                    </p>
                    <div className="libacts">
                      <label>
                        <input type="checkbox" checked={on} onChange={() => toggle(m.id)} /> {t("Compare", "比较")}
                      </label>
                      <button className="textbtn" onClick={() => onDelete(m.id)} onBlur={() => setArmed(null)}>
                        {armed === m.id ? t("Delete for good?", "确定删除？") : t("Delete", "删除")}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </main>
      )}
    </>
  );
}
