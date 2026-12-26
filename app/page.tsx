"use client";

import { useEffect, useRef, useState } from "react";
import { analyzeSwing, PHASES, type Analysis } from "@/lib/analysis";
import {
  createLandmarker,
  extractLandmarks,
  scanForSwings,
  chunkWindows,
  motionVaried,
  captureFrame,
  type Extraction,
  type SwingWindow,
} from "@/lib/pose";
import { analyzeClub, type Hand } from "@/lib/club";
import type { Club } from "@/lib/pace";
import type { Outcome } from "@/lib/outcome";
import {
  SCHEMA,
  saveSwing,
  getPayload,
  getEstimate,
  requestPersist,
  encodeFramesXY,
  decodeFramesXY,
  estimatePayloadBytes,
  type SavedMeta,
  type SavedPayload,
  type Still,
} from "@/lib/library";
import { demoAnalyses } from "@/lib/demo";
import { drawPose, drawGeometry } from "@/lib/draw";
import { BiError, toBi, type Bi } from "@/lib/lang";
import type { SwingResult } from "@/lib/swing";
import ComparePanel from "@/components/ComparePanel";
import Landing from "@/components/Landing";
import { useLang } from "@/components/Lang";
import Library from "@/components/Library";
import Results from "@/components/Results";
import { BigLine, Horizon, Sea } from "@/components/Sky";

type Stage = "idle" | "model" | "scanning" | "processing" | "done" | "error";

type CompareData = {
  a: { analysis: Analysis; stills: Still[]; meta: SavedMeta };
  b: { analysis: Analysis; stills: Still[]; meta: SavedMeta };
};

const fmtT = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// Shown on the opening screen until there is a real swing to draw.
const SAMPLE = demoAnalyses()[0];

export default function Page() {
  const { t, bi, lang, setLang } = useLang();
  const procRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const landmarkerRef = useRef<Awaited<ReturnType<typeof createLandmarker>> | null>(null);
  const urlsRef = useRef<string[]>([]);

  const [stage, setStage] = useState<Stage>("idle");
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState<Bi>({ en: "", zh: "" });
  const [swings, setSwings] = useState<SwingResult[]>([]);
  const [sel, setSel] = useState(0);
  const [skipped, setSkipped] = useState<Bi[]>([]);
  const [error, setError] = useState<Bi | null>(null);
  const [heightCm, setHeightCmState] = useState(175);
  const [hand, setHandState] = useState<Hand>("R"); // global, persisted — default R = today's behavior
  const [clubs, setClubs] = useState<Record<string, Club>>({}); // per-swing, keyed by swing id
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({}); // per-swing
  const [overlay, setOverlay] = useState<"none" | "library" | "compare">("none");
  const [compare, setCompare] = useState<CompareData | null>(null);
  const [toast, setToast] = useState<Bi | null>(null);
  const [savedTick, setSavedTick] = useState(0);
  const [saving, setSaving] = useState(false);
  const persistAsked = useRef(false);

  function flash(en: string, zh: string) {
    const m = { en, zh };
    setToast(m);
    window.setTimeout(() => setToast((x) => (x === m ? null : x)), 4000);
  }

  useEffect(() => {
    const saved = Number(localStorage.getItem("swingcv-height"));
    if (saved >= 120 && saved <= 220) setHeightCmState(saved);
    const savedHand = localStorage.getItem("swingcv-hand");
    if (savedHand === "R" || savedHand === "L") setHandState(savedHand);
    if (window.location.hash === "#demo") loadDemo();
    if (window.location.hash === "#library") setOverlay("library");
  }, []);

  function setHeightCm(v: number) {
    setHeightCmState(v);
    try {
      localStorage.setItem("swingcv-height", String(v));
    } catch {}
  }

  function setHand(v: Hand) {
    setHandState(v);
    try {
      localStorage.setItem("swingcv-hand", v);
    } catch {}
  }
  // Per-swing tags (club, shot outcome) live in maps keyed by swing id, so each
  // detected swing in a range session can carry its own — unlike the global height/hand.
  const setClub = (id: string, c: Club) => setClubs((m) => ({ ...m, [id]: c }));
  const clearClub = (id: string) => setClubs((m) => { const { [id]: _, ...rest } = m; return rest; });
  const setOutcome = (id: string, o: Outcome) => setOutcomes((m) => ({ ...m, [id]: o }));
  const clearOutcome = (id: string) => setOutcomes((m) => { const { [id]: _, ...rest } = m; return rest; });

  function loadDemo() {
    setSwings(
      demoAnalyses().map((analysis) => {
        const { t: times, v } = analysis.speed!;
        return {
          id: crypto.randomUUID(),
          src: "",
          fileName: "sample",
          win: { start: 0, end: 3.2 },
          extraction: { frames: new Array(v.length).fill(null), times, fps: analysis.fps, width: 360, height: 640, scrubs: [], motion: null },
          analysis,
          club: null,
          stills: [],
          demo: true,
        };
      })
    );
    setSkipped([]);
    setError(null);
    setSel(0);
    setStage("done");
    window.scrollTo({ top: 0 });
  }

  async function onFiles(files: File[]) {
    if (!files.length) return;
    try {
      setError(null);
      setSwings([]);
      setSkipped([]);
      setSel(0);
      for (const u of urlsRef.current) URL.revokeObjectURL(u);
      urlsRef.current = [];

      setStage("model");
      setPct(0);
      setBusy({ en: "Fetching the body-tracking model. First time only.", zh: "正在下载姿态模型，仅首次需要。" });
      if (!landmarkerRef.current) landmarkerRef.current = await createLandmarker(setPct, (en) => setBusy({ en, zh: "正在启动姿态引擎…" }));
      const lm = landmarkerRef.current;

      const video = procRef.current!;
      const results: SwingResult[] = [];
      const skips: Bi[] = [];
      const decodeFailedFiles: string[] = []; // files whose frames never decoded (likely HEVC)

      for (const file of files) {
        if (results.length >= 10) {
          skips.push({ en: `stopped at 10 swings, ${file.name} not read`, zh: `已达 10 次上限，未分析 ${file.name}` });
          break;
        }
        // Per-file decode/coverage tracking: a clip is only flagged as a dead decode
        // if we never saw a trackable human AND the frames never changed — that tells
        // an HEVC/codec failure apart from a clip that decoded fine but had no swing.
        let fileHadPose = false;
        let fileHadMotion = false;
        let fileProduced = false;
        const acceptedImpacts: number[] = []; // absolute impact times kept (fallback de-dupe)
        const url = URL.createObjectURL(file);
        urlsRef.current.push(url);
        video.src = url;
        video.muted = true;
        await new Promise<void>((res, rej) => {
          video.onloadedmetadata = () => res();
          video.onerror = () =>
            rej(
              new BiError(
                "Couldn't open this video. On iPhone, go to Settings, Camera, Formats, choose Most Compatible, and film again.",
                "无法打开这段视频。iPhone 请到「设置」「相机」「格式」选择「兼容性最佳」，再重拍。"
              )
            );
        });

        let windows: SwingWindow[];
        // Short clips skip the cheap scanner entirely and go straight to the reliable
        // pose pass (11s ≈ 20fps at the 220-frame budget — plenty for tempo/phases).
        let fallbackMode = false;
        if (video.duration <= 11) {
          windows = [{ start: 0, end: video.duration }];
        } else {
          setStage("scanning");
          setPct(0);
          setBusy({ en: `Looking for swings in ${file.name}`, zh: `正在 ${file.name} 里寻找挥杆` });
          const scan = await scanForSwings(video, setPct);
          windows = scan.windows;
          fallbackMode = scan.fellBack;
          // Safety net: a long clip is NEVER rejected just because the cheap motion
          // pre-filter found nothing. scanForSwings already degrades to whole-clip
          // chunks, but guard here too so this path can't regress if that contract
          // changes — the dense pose pass + swingQuality (lib/analysis.ts) gate out
          // non-swings, so coarse fallback windows can't surface a false swing.
          if (!windows.length) {
            windows = chunkWindows(video.duration);
            fallbackMode = true;
          }
          if (scan.truncated) {
            const min = Math.round(scan.scannedS / 60);
            skips.push({ en: `${file.name}: only the first ${min} min read`, zh: `${file.name}：只分析了前 ${min} 分钟` });
          }
          if (fallbackMode)
            skips.push({
              en: `${file.name}: no clear motion, so the clip was checked in full` + (video.duration > 54 ? " (first 54s or so)" : ""),
              zh: `${file.name}：动作不明显，已逐段检查` + (video.duration > 54 ? "（约前 54 秒）" : ""),
            });
        }

        for (const win of windows) {
          if (results.length >= 10) break;
          setStage("processing");
          setPct(0);
          const nth = results.length + 1;
          setBusy({ en: `Following your body through swing ${nth}`, zh: `正在追踪第 ${nth} 次挥杆` });
          try {
            const extraction = await extractLandmarks(video, lm, setPct, { window: win, scrubWidth: 480, motionWidth: 160 });
            if (extraction.frames.some(Boolean)) fileHadPose = true;
            if (motionVaried(extraction.motion)) fileHadMotion = true;
            const analysis = analyzeSwing(extraction.frames, extraction.fps, extraction.times);
            if (!analysis.quality.ok) {
              const why = `${fmtT(win.start)}, ${file.name}: ${analysis.quality.reason}`;
              skips.push({ en: why, zh: why });
              continue;
            }
            // In fallback mode the windows are overlapping whole-clip chunks, so one
            // real swing can surface from two adjacent chunks — drop the duplicate by
            // impact-time proximity, but KEEP genuinely distinct swings (a multi-swing
            // range session must not collapse to one). Real scans (fellBack=false) keep
            // every window untouched.
            if (fallbackMode && acceptedImpacts.some((t) => Math.abs(t - analysis.times.impact) < 1.5)) {
              extraction.motion = null;
              continue;
            }
            // Clubhead arc (v3.5) from the motion frames, then free that buffer.
            // hand only flips the verdict's feel-cue; the geometry is handedness-agnostic,
            // and the fault copy is also recomputed live at render from the current hand.
            const club = analyzeClub(extraction.motion, extraction.frames, analysis.phases, hand);
            extraction.motion = null;
            const tmp = document.createElement("canvas");
            const stills: Still[] = [];
            for (const name of PHASES) {
              const time = analysis.times[name];
              await captureFrame(video, time, tmp);
              const ctx = tmp.getContext("2d");
              const fr = extraction.frames[analysis.phases[name]] ?? null;
              if (ctx && fr) {
                drawPose(ctx, fr, tmp.width, tmp.height);
                drawGeometry(ctx, fr, tmp.width, tmp.height);
              }
              stills.push({ name, time, url: tmp.toDataURL("image/jpeg", 0.85) });
            }
            results.push({ id: crypto.randomUUID(), src: url, fileName: file.name, win, extraction, analysis, club, stills });
            acceptedImpacts.push(analysis.times.impact);
            fileProduced = true;
          } catch (err) {
            const why = toBi(err);
            const at = `${fmtT(win.start)}, ${file.name}: `;
            skips.push({ en: at + why.en, zh: at + why.zh });
          }
        }

        // No swing AND we never saw a human or any frame-to-frame change ⇒ the browser
        // didn't actually decode this clip (e.g. HEVC). Flag it so the user gets the
        // codec fix, not a misleading "no swing found". (Covers short clips too, which
        // skip the scanner.) A clip with a visible person standing still has poses, so
        // it won't be mislabelled here.
        if (!fileProduced && !fileHadPose && !fileHadMotion) decodeFailedFiles.push(file.name);
      }

      if (!results.length) {
        if (decodeFailedFiles.length) {
          const which = decodeFailedFiles.length === 1 ? decodeFailedFiles[0] : `${decodeFailedFiles.length} clips`;
          throw new BiError(
            `This didn't decode in your browser (${which}, every frame came through blank). On iPhone, go to Settings, Camera, Formats, choose Most Compatible, and film again. Or convert the clip to H.264 MP4.`,
            `浏览器无法解码（${which}，画面全是空白）。iPhone 请到「设置」「相机」「格式」选择「兼容性最佳」再重拍，或把视频转成 H.264 MP4。`
          );
        }
        const list = (l: "en" | "zh") => (skips.length ? ` (${skips.map((x) => x[l]).join("; ")})` : "");
        throw new BiError(
          `Film from the front or from behind the hands, whole body in frame, with a pause between swings.${list("en")}`,
          `请从正面或后方拍摄，全身入镜，每次挥杆之间停顿一下。${list("zh")}`
        );
      }
      setSwings(results);
      setSkipped(skips);
      setSel(0);
      setStage("done");
    } catch (err) {
      setError(toBi(err));
      setStage("error");
    }
  }

  function onInput(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    void onFiles(files);
  }

  // Persist the current analysis to the on-device library (derived data only —
  // no raw video; see lib/library.ts).
  async function handleSave(r: SwingResult) {
    if (saving || r.saved) return; // guard against a double-click double-write
    setSaving(true);
    try {
      const a = r.analysis;
      const payload: SavedPayload = {
        id: r.id,
        schema: SCHEMA,
        analysis: a,
        club: r.club,
        stills: r.stills,
        scrubs: r.extraction.scrubs,
        frames: encodeFramesXY(r.extraction.frames),
        times: r.extraction.times,
        fps: r.extraction.fps,
        width: r.extraction.width,
        height: r.extraction.height,
      };
      const impact = r.stills.find((s) => s.name === "impact")?.url ?? r.stills[0]?.url ?? "";
      const meta: SavedMeta = {
        id: r.id,
        schema: SCHEMA,
        createdAt: Date.now(),
        fileName: r.fileName,
        label: r.fileName.replace(/\.[^.]+$/, ""),
        view: a.metrics.view,
        heightCmAtSave: heightCm,
        handAtSave: hand,
        ...(clubs[r.id] ? { clubAtSave: clubs[r.id] } : {}),
        ...(outcomes[r.id] ? { outcomeAtSave: outcomes[r.id] } : {}),
        tempoRatio: a.metrics.tempoRatio,
        backswingS: a.metrics.backswingS,
        downswingS: a.metrics.downswingS,
        peakBh: a.speed ? a.speed.peak : null,
        win: r.win,
        thumb: impact,
        hasFrames: true,
        hasScrubs: r.extraction.scrubs.length > 0,
        sizeBytes: estimatePayloadBytes(payload),
      };
      const est = await getEstimate();
      if (est && est.quota > 0 && est.usage / est.quota > 0.9)
        flash("Storage is nearly full. Export or delete swings in the library.", "存储快满了，请在挥杆库里导出或删除。");
      await saveSwing(meta, payload);
      if (!persistAsked.current) {
        persistAsked.current = true;
        void requestPersist();
      }
      setSwings((list) => list.map((s) => (s.id === r.id ? { ...s, saved: true } : s)));
      setSavedTick((n) => n + 1);
      flash("Saved on this device. Open the library to compare.", "已保存在这台设备上，可到挥杆库比较。");
    } catch (e) {
      const quota = (e as { quota?: boolean })?.quota;
      if (quota) flash("Storage is full. Delete or export a swing first.", "存储已满，请先删除或导出。");
      else flash("Couldn't save this swing.", "无法保存这次挥杆。");
    } finally {
      setSaving(false);
    }
  }

  // Reopen a saved swing: rebuild the Extraction (decode the slim frames + restore
  // the scrub stills) so the full results view — including the scroll-scrub hero —
  // comes back. The raw <video> can't return (not stored), so its slot shows the
  // demobox; everything else renders from the saved derived data.
  async function handleReopen(m: SavedMeta) {
    const p = await getPayload(m.id);
    if (!p) {
      flash("This one was saved in an older format and can't be opened.", "这次挥杆是旧格式，无法打开。");
      return;
    }
    const extraction: Extraction = {
      frames: decodeFramesXY(p.frames),
      times: p.times,
      fps: p.fps,
      width: p.width,
      height: p.height,
      scrubs: p.scrubs,
      motion: null,
    };
    const r: SwingResult = {
      id: m.id,
      src: "",
      fileName: m.fileName,
      win: m.win,
      extraction,
      analysis: p.analysis,
      club: p.club,
      stills: p.stills,
      saved: true,
    };
    // Restore the per-swing tags this swing was saved with, and the handedness
    // (global) if it was recorded, so the reopened verdict reads as it did at save.
    if (m.clubAtSave) setClub(m.id, m.clubAtSave);
    if (m.outcomeAtSave) setOutcome(m.id, m.outcomeAtSave);
    if (m.handAtSave) setHand(m.handAtSave);
    setSwings([r]);
    setSel(0);
    setSkipped([]);
    setError(null);
    setStage("done");
    setOverlay("none");
    window.scrollTo({ top: 0 });
  }

  async function handleCompare(am: SavedMeta, bm: SavedMeta) {
    const [pa, pb] = await Promise.all([getPayload(am.id), getPayload(bm.id)]);
    if (!pa || !pb) {
      flash("One of these can't be opened. Try another.", "其中一个无法打开，请换一个。");
      return;
    }
    setCompare({
      a: { analysis: pa.analysis, stills: pa.stills, meta: am },
      b: { analysis: pb.analysis, stills: pb.stills, meta: bm },
    });
    setOverlay("compare");
    window.scrollTo({ top: 0 });
  }

  const pick = () => fileRef.current?.click();
  const cur = swings[sel];
  const reading = stage === "model" || stage === "scanning" || stage === "processing";
  const inLibrary = overlay !== "none";

  const nav = (
    <nav aria-label={t("Main", "主导航")}>
      <button
        className="mark"
        onClick={() => {
          setOverlay("none");
          if (!reading) setStage("idle");
          window.scrollTo({ top: 0 });
        }}
      >
        <svg viewBox="0 0 64 64" aria-hidden="true">
          <path d="M0 0H64V64H0Z" fill="#5766a4" />
          <path d="M0 46H64V64H0Z" fill="#d0d6ec" />
          <path d="M42 46C20 44 10 28 20 16C27 8 40 9 47 18" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          <circle cx="42" cy="46" r="6" fill="#f6ab7d" />
        </svg>
        Track·Y
      </button>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        {(inLibrary || (cur && stage === "idle")) && (
          <button
            className="chip"
            onClick={() => {
              setOverlay("none");
              if (cur && stage === "idle") setStage("done");
            }}
          >
            {t("Swing", "挥杆")}
          </button>
        )}
        <button className={inLibrary ? "chip on" : "chip"} aria-pressed={inLibrary} onClick={() => setOverlay("library")}>
          {t("Library", "挥杆库")}
        </button>
        <button className="chip" lang={lang === "en" ? "zh" : "en"} onClick={() => setLang(lang === "en" ? "zh" : "en")}>
          {lang === "en" ? "中文" : "EN"}
        </button>
      </div>
    </nav>
  );

  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (!reading) void onFiles(Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("video/")));
      }}
    >
      <video ref={procRef} className="procvid" playsInline muted preload="auto" aria-hidden="true" tabIndex={-1} />
      <input ref={fileRef} type="file" accept="video/*" multiple hidden onChange={onInput} />

      {toast && (
        <div className="toast" role="status">
          {bi(toast)}
        </div>
      )}

      {overlay === "library" && (
        <Library
          key={savedTick}
          nav={nav}
          onReopen={handleReopen}
          onCompare={handleCompare}
          onNew={() => {
            setOverlay("none");
            pick();
          }}
        />
      )}
      {overlay === "compare" && compare && <ComparePanel nav={nav} a={compare.a} b={compare.b} onClose={() => setOverlay("library")} />}

      {!inLibrary && (stage === "idle" || stage === "error") && (
        <>
          <div className="sky">
            {nav}
            <div className="finding">
              <BigLine
                text={error && stage === "error" ? t("Couldn’t read that one.", "这段没读出来。") : t("Film a swing. See what it did.", "拍一杆，看清它。")}
              />
              <p className="lead" role={stage === "error" ? "alert" : undefined}>
                {error && stage === "error"
                  ? bi(error)
                  : t(
                      "Tempo, hand speed and swing path from a phone clip. The video never leaves your device.",
                      "用手机拍一段，读出节奏、手速和挥杆轨迹。视频不会离开你的设备。"
                    )}
              </p>
              <div className="row">
                <button className="btn" onClick={pick}>
                  {t("Choose a video", "选择视频")}
                </button>
                <button className="btn quiet" onClick={loadDemo}>
                  {t("See a sample", "看个示例")}
                </button>
              </div>
            </div>
            <Horizon analysis={SAMPLE} />
          </div>
          <Sea
            analysis={SAMPLE}
            note={t("A sample swing. The bars are hand speed, the sun is impact. Yours draws its own.", "示例挥杆。竖条是手部速度，太阳是触球。你的挥杆会画出自己的地平线。")}
          />
          <Landing onPick={pick} />
        </>
      )}

      {!inLibrary && reading && (
        <>
          <div className="sky">
            {nav}
            <div className="finding" role="status">
              <p className="big">{pct > 0 ? `${pct}%` : t("Reading.", "分析中。")}</p>
              <p className="lead">{bi(busy)}</p>
            </div>
            <div className="horizonwrap">
              <div className="progress">
                <div className="glow" style={{ left: `${pct}%` }} />
                <div className="sun" style={{ left: `${pct}%` }} />
              </div>
            </div>
          </div>
          <div className="sea">
            <p className="note">{t("It all happens on this device. Keep the page open.", "全部在这台设备上完成，请不要关闭页面。")}</p>
          </div>
        </>
      )}

      {!inLibrary && stage === "done" && cur && (
        <Results
          nav={nav}
          swings={swings}
          sel={sel}
          onSel={setSel}
          heightCm={heightCm}
          onHeightCm={setHeightCm}
          hand={hand}
          onHand={setHand}
          club={clubs[cur.id] ?? null}
          onClub={(c) => (c ? setClub(cur.id, c) : clearClub(cur.id))}
          outcome={outcomes[cur.id] ?? null}
          onOutcome={(o) => (o ? setOutcome(cur.id, o) : clearOutcome(cur.id))}
          saving={saving}
          onSave={handleSave}
          onNew={pick}
          skipped={skipped}
        />
      )}
    </div>
  );
}
