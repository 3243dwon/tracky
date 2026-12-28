// The picture a chat app shows when a swing is sent. It is drawn from the link and nothing else.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { unpack } from "@/lib/link";
import { sheet } from "@/lib/sheet";

export const runtime = "nodejs";

const font = (w: number) => readFile(join(process.cwd(), "assets", `schibsted-grotesk-${w}.ttf`));

export async function GET(req: Request) {
  const swing = unpack(new URL(req.url).searchParams.get("c"));
  if (!swing) return new Response("Not a swing.", { status: 404 });
  const [bold, medium] = await Promise.all([font(700), font(500)]);
  const { box } = swing.plate;
  const k = Math.min(560 / box.w, 550 / box.h);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 64px", background: "#e4ebe5", color: "#10231a", fontFamily: "Schibsted Grotesk" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 480 }}>
          <div style={{ fontSize: 100, lineHeight: 0.95, fontWeight: 700, letterSpacing: "-0.045em" }}>Match this swing.</div>
          <div style={{ fontSize: 30, lineHeight: 1.35, marginTop: 28 }}>{`${swing.rough ? "About " : ""}${swing.ratio.toFixed(1)} to 1. No club needed.`}</div>
          <div style={{ fontSize: 24, marginTop: 20, color: "#45574d" }}>Track·Y</div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img alt="" width={Math.round(box.w * k)} height={Math.round(box.h * k)} src={`data:image/svg+xml;base64,${Buffer.from(sheet(swing.plate, swing.times.impact)).toString("base64")}`} />
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: "Schibsted Grotesk", data: bold, weight: 700 },
        { name: "Schibsted Grotesk", data: medium, weight: 500 },
      ],
      headers: { "cache-control": "public, immutable, max-age=31536000", "x-robots-tag": "noindex" },
    }
  );
}
