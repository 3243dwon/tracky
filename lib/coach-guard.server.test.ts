// The parts of the coaching gate that are pure enough to test one by one: the ticket,
// the Turnstile check, the IP bucket, and the limiter's reading of Redis. The route's
// wiring of them is test/coach-abuse.test.ts.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  LIMITS,
  TICKET_TTL_S,
  ipBucket,
  issueTicket,
  takeCoachSlot,
  verifyTicket,
  verifyTurnstile,
} from "./coach-guard.server";

const SECRET = "test-secret-that-is-at-least-32-characters-long";

beforeEach(() => {
  process.env.COACH_TICKET_SECRET = SECRET;
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of [
    "COACH_TICKET_SECRET",
    "TURNSTILE_SECRET_KEY",
    "KV_REST_API_URL",
    "KV_REST_API_TOKEN",
  ]) {
    delete process.env[k];
  }
});

describe("tickets", () => {
  it("round-trips: a ticket this server minted is accepted, and names its nonce", () => {
    const t = issueTicket()!;
    expect(verifyTicket(t.ticket)).toBe(t.nonce);
  });

  it("refuses a ticket with any part altered", () => {
    const [v, exp, nonce, sig] = issueTicket()!.ticket.split(".");
    const flip = (s: string) => (s[0] === "A" ? "B" : "A") + s.slice(1);
    expect(verifyTicket([v, String(Number(exp) - 1000), nonce, sig].join("."))).toBeNull();
    expect(verifyTicket([v, exp, flip(nonce), sig].join("."))).toBeNull();
    expect(verifyTicket([v, exp, nonce, flip(sig)].join("."))).toBeNull();
    expect(verifyTicket(["v2", exp, nonce, sig].join("."))).toBeNull();
  });

  it("expires after its lifetime", () => {
    const now = Date.now();
    const t = issueTicket(now)!;
    expect(verifyTicket(t.ticket, now + TICKET_TTL_S * 1000 - 1)).toBe(t.nonce);
    expect(verifyTicket(t.ticket, now + TICKET_TTL_S * 1000)).toBeNull();
  });

  it("refuses a ticket dated further ahead than any this server would mint", () => {
    const t = issueTicket(Date.now() + 60 * 60 * 1000)!;
    expect(verifyTicket(t.ticket)).toBeNull();
  });

  it("mints and accepts nothing without a secret, or with one too short to trust", () => {
    const t = issueTicket()!;
    delete process.env.COACH_TICKET_SECRET;
    expect(issueTicket()).toBeNull();
    expect(verifyTicket(t.ticket)).toBeNull();
    process.env.COACH_TICKET_SECRET = "short";
    expect(issueTicket()).toBeNull();
  });
});

describe("Turnstile", () => {
  const cloudflare = (out: object, status = 200) =>
    vi.fn(async () => Response.json(out, { status }));

  beforeEach(() => {
    process.env.TURNSTILE_SECRET_KEY = "turnstile-secret";
  });

  it("accepts a token Cloudflare says was solved for the coach action", async () => {
    const fetch = cloudflare({ success: true, action: "coach" });
    vi.stubGlobal("fetch", fetch);
    expect(await verifyTurnstile("tok", "203.0.113.7")).toBe(true);
    const form = fetch.mock.calls[0] as unknown as [string, RequestInit];
    const sent = new URLSearchParams(String(form[1].body));
    expect(sent.get("secret")).toBe("turnstile-secret");
    expect(sent.get("remoteip")).toBe("203.0.113.7");
  });

  it("refuses a token solved for some other action", async () => {
    vi.stubGlobal("fetch", cloudflare({ success: true, action: "login" }));
    expect(await verifyTurnstile("tok", null)).toBe(false);
  });

  it("refuses when Cloudflare says no, errors, or cannot be reached", async () => {
    vi.stubGlobal("fetch", cloudflare({ success: false, action: "coach" }));
    expect(await verifyTurnstile("tok", null)).toBe(false);
    vi.stubGlobal("fetch", cloudflare({ success: true, action: "coach" }, 500));
    expect(await verifyTurnstile("tok", null)).toBe(false);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    expect(await verifyTurnstile("tok", null)).toBe(false);
  });

  it("takes Cloudflare's test-key replies off Vercel only, so test keys can't open production", async () => {
    // The shape the published test secret really returns: success, and no action.
    vi.stubGlobal("fetch", cloudflare({ success: true, metadata: { result_with_testing_key: true } }));
    expect(await verifyTurnstile("tok", null)).toBe(true);
    process.env.VERCEL = "1";
    try {
      expect(await verifyTurnstile("tok", null)).toBe(false);
    } finally {
      delete process.env.VERCEL;
    }
  });

  it("refuses without asking Cloudflare when there is no secret or no token", async () => {
    const fetch = cloudflare({ success: true, action: "coach" });
    vi.stubGlobal("fetch", fetch);
    expect(await verifyTurnstile(undefined, null)).toBe(false);
    expect(await verifyTurnstile(42, null)).toBe(false);
    delete process.env.TURNSTILE_SECRET_KEY;
    expect(await verifyTurnstile("tok", null)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("ipBucket", () => {
  it("keeps an IPv4 address as it is", () => {
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
  });

  it("folds every address in an IPv6 /64 into one bucket", () => {
    const a = ipBucket("2001:db8:abcd:12:1111:2222:3333:4444");
    expect(a).toBe("2001:db8:abcd:12::/64");
    expect(ipBucket("2001:db8:abcd:12::9")).toBe(a);
    expect(ipBucket("2001:0db8:abcd:0012:ffff::1")).toBe(a);
    expect(ipBucket("2001:db8:abcd:13::1")).not.toBe(a);
  });

  it("puts callers with no address in one shared bucket", () => {
    expect(ipBucket(null)).toBe("unknown");
  });
});

describe("takeCoachSlot", () => {
  const nonce = "AAAAAAAAAAAAAAAAAAAAAA";
  // Answers each INCR with the count for that window, in order: ticket, ip, day.
  const redis = (ticket: number, ip: number, day: number) =>
    vi.fn(async () =>
      Response.json([
        { result: "OK" }, { result: ticket },
        { result: null }, { result: ip },
        { result: null }, { result: day },
      ]),
    );

  beforeEach(() => {
    process.env.KV_REST_API_URL = "https://redis.test/";
    process.env.KV_REST_API_TOKEN = "redis-token";
  });

  it("admits a call with room in every window", async () => {
    const fetch = redis(1, 1, 1);
    vi.stubGlobal("fetch", fetch);
    expect(await takeCoachSlot(nonce, "203.0.113.7")).toBe("ok");
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://redis.test/pipeline");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer redis-token");
    // Redis is never handed the raw address.
    expect(String(init.body)).not.toContain("203.0.113.7");
  });

  it("admits the last call a window allows and refuses the one after", async () => {
    vi.stubGlobal("fetch", redis(1, LIMITS.perIpPerHour, 1));
    expect(await takeCoachSlot(nonce, "203.0.113.7")).toBe("ok");
    vi.stubGlobal("fetch", redis(1, LIMITS.perIpPerHour + 1, 1));
    expect(await takeCoachSlot(nonce, "203.0.113.7")).toBe("limited");
    vi.stubGlobal("fetch", redis(1, 1, LIMITS.perDay + 1));
    expect(await takeCoachSlot(nonce, "203.0.113.7")).toBe("limited");
  });

  it("says the ticket is spent, not that the caller is limited, when only the ticket is full", async () => {
    vi.stubGlobal("fetch", redis(LIMITS.perTicket + 1, 1, 1));
    expect(await takeCoachSlot(nonce, "203.0.113.7")).toBe("ticket-spent");
  });

  it("fails closed on no Redis, an error reply, or a reply it cannot read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("nope", { status: 500 })));
    expect(await takeCoachSlot(nonce, null)).toBe("unavailable");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json([{ error: "ERR" }])));
    expect(await takeCoachSlot(nonce, null)).toBe("unavailable");
    delete process.env.KV_REST_API_URL;
    expect(await takeCoachSlot(nonce, null)).toBe("unavailable");
  });
});
