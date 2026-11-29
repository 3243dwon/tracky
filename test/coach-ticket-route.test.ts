// The door the page uses to earn a coaching ticket: it opens only for a Turnstile
// token that Cloudflare confirms, and stays shut on a deployment without its secrets.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { POST } from "@/app/api/coach/ticket/route";
import { verifyTicket } from "@/lib/coach-guard.server";

const ask = (body: unknown) =>
  new Request("https://tracky816.vercel.app/api/coach/ticket", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

let cloudflare: ReturnType<typeof vi.fn>;

beforeEach(() => {
  process.env.COACH_TICKET_SECRET = "test-secret-that-is-at-least-32-characters-long";
  process.env.TURNSTILE_SECRET_KEY = "turnstile-secret";
  cloudflare = vi.fn(async () => Response.json({ success: true, action: "coach" }));
  vi.stubGlobal("fetch", cloudflare);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.COACH_TICKET_SECRET;
  delete process.env.TURNSTILE_SECRET_KEY;
});

describe("/api/coach/ticket", () => {
  it("hands out a ticket the coach route will accept, for a confirmed challenge", async () => {
    const res = await POST(ask({ turnstile: "solved-token" }));
    expect(res.status).toBe(200);
    const { ticket } = (await res.json()) as { ticket: string };
    expect(verifyTicket(ticket)).not.toBeNull();
  });

  it("refuses with 403 when Cloudflare does not confirm the challenge", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ success: false })));
    const res = await POST(ask({ turnstile: "bad-token" }));
    expect(res.status).toBe(403);
  });

  it("refuses with 403 when there is no token at all", async () => {
    const res = await POST(ask({}));
    expect(res.status).toBe(403);
    expect(cloudflare).not.toHaveBeenCalled();
  });

  it("answers 503 and asks nobody when the server is not configured", async () => {
    delete process.env.TURNSTILE_SECRET_KEY;
    expect((await POST(ask({ turnstile: "t" }))).status).toBe(503);
    process.env.TURNSTILE_SECRET_KEY = "turnstile-secret";
    delete process.env.COACH_TICKET_SECRET;
    expect((await POST(ask({ turnstile: "t" }))).status).toBe(503);
    expect(cloudflare).not.toHaveBeenCalled();
  });

  it("rejects malformed and oversized bodies before calling Cloudflare", async () => {
    expect((await POST(ask("{ nope"))).status).toBe(400);
    expect((await POST(ask({ turnstile: "x".repeat(5000) }))).status).toBe(413);
    expect(cloudflare).not.toHaveBeenCalled();
  });
});
