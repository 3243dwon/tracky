// Proof that a stranger with curl cannot spend the Anthropic key.
//
// The attacker this file models has read the public repo, so they send whatever
// headers the code checks for: an Origin that matches the host, because curl can set
// it to anything. What they cannot have is a ticket, since only this server can mint one.
//
// The Anthropic SDK is replaced with a spy and a fake key is set, so a request that
// got through every gate WOULD reach the model. "The spy was never called" is
// therefore the claim that matters, and the positive control at the bottom shows the
// spy is wired: a request with a real ticket does reach it.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { CoachPayload } from "@/lib/coach";

const sdk = vi.hoisted(() => {
  const stream = vi.fn(() => ({
    on: vi.fn(),
    finalMessage: async () => ({ stop_reason: "end_turn" }),
  }));
  const construct = vi.fn();
  return { stream, construct };
});

vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { stream: sdk.stream } };
    constructor(opts: unknown) {
      sdk.construct(opts);
    }
  },
}));

const { POST } = await import("@/app/api/coach/route");
const { issueTicket, LIMITS } = await import("@/lib/coach-guard.server");

const HOST = "tracky816.vercel.app";
const SECRET = "test-secret-that-is-at-least-32-characters-long";

// Stands in for Upstash: answers a pipeline as if each window had been hit `count` times.
function redisAnswering(count: number) {
  return vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const commands = JSON.parse(String(init?.body)) as unknown[][];
    return Response.json(commands.map((c) => ({ result: c[0] === "INCR" ? count : "OK" })));
  });
}

let redis: ReturnType<typeof redisAnswering>;

beforeEach(() => {
  process.env.ANTHROPIC_API_KEY = "sk-ant-test-not-a-real-key";
  process.env.COACH_TICKET_SECRET = SECRET;
  process.env.KV_REST_API_URL = "https://redis.test";
  process.env.KV_REST_API_TOKEN = "redis-token";
  sdk.stream.mockClear();
  sdk.construct.mockClear();
  redis = redisAnswering(1);
  vi.stubGlobal("fetch", redis);
});

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ["ANTHROPIC_API_KEY", "COACH_TICKET_SECRET", "KV_REST_API_URL", "KV_REST_API_TOKEN"]) {
    delete process.env[k];
  }
});

const swing = (): CoachPayload => ({
  view: "down-the-line",
  confidence: "high",
  detectedPct: 91,
  club: "driver",
  hand: "R",
  reportedOutcome: null,
  overallGood: true,
  metrics: {
    tempoRatio: 2.1,
    tempoRead: "a touch quick",
    backswingS: 0.83,
    downswingS: 0.39,
    headSwayPct: 6,
    headSwayRead: "head steady",
    headVertPct: 4,
    headVertRead: "level",
    handSpeedRead: null,
    spineAddrDeg: 34,
    spineTopDeg: 31,
    spineImpactDeg: 37,
  },
  sequence: null,
  xfactorStretchPct: null,
  faults: [],
});

/** Exactly what `curl -H "Origin: https://tracky816.vercel.app"` sends through Vercel. */
function forged(extra: Record<string, string> = {}): Request {
  return new Request(`https://${HOST}/api/coach`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: `https://${HOST}`,
      "x-forwarded-host": HOST,
      "x-forwarded-for": "203.0.113.7",
      ...extra,
    },
    body: JSON.stringify(swing()),
  });
}

function expectModelUntouched() {
  expect(sdk.construct).not.toHaveBeenCalled();
  expect(sdk.stream).not.toHaveBeenCalled();
}

describe("/api/coach: a forged Origin with no ticket", () => {
  it("gets 401 and never reaches the Anthropic client", async () => {
    const res = await POST(forged());
    expect(res.status).toBe(401);
    expectModelUntouched();
    // Turned away before the limiter, too: a ticketless caller costs not even a Redis call.
    expect(redis).not.toHaveBeenCalled();
  });

  it.each([
    ["garbage", "hello"],
    ["the right shape, signed with the wrong secret", "v1.9999999999999.AAAAAAAAAAAAAAAAAAAAAA.c2lnbmF0dXJl"],
    ["an empty header", ""],
  ])("gets 401 for a made-up ticket (%s)", async (_label, ticket) => {
    const res = await POST(forged({ "x-coach-ticket": ticket }));
    expect(res.status).toBe(401);
    expectModelUntouched();
  });

  it("gets 401 for a ticket minted under a different secret", async () => {
    process.env.COACH_TICKET_SECRET = "some-other-secret-also-at-least-32-chars";
    const foreign = issueTicket()!.ticket;
    process.env.COACH_TICKET_SECRET = SECRET;
    const res = await POST(forged({ "x-coach-ticket": foreign }));
    expect(res.status).toBe(401);
    expectModelUntouched();
  });

  it("gets 401 for a genuine ticket that has expired", async () => {
    const stale = issueTicket(Date.now() - 11 * 60 * 1000)!.ticket;
    const res = await POST(forged({ "x-coach-ticket": stale }));
    expect(res.status).toBe(401);
    expectModelUntouched();
  });

  it("gets 401 even with a valid-looking ticket when the server holds no secret", async () => {
    const ticket = issueTicket()!.ticket;
    delete process.env.COACH_TICKET_SECRET;
    const res = await POST(forged({ "x-coach-ticket": ticket }));
    expect(res.status).toBe(401);
    expectModelUntouched();
  });
});

describe("/api/coach: a real ticket still meets the limiter", () => {
  it("answers 429 once the IP or daily window is full", async () => {
    // Over every window except the ticket's own, which is checked first.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: unknown, init?: RequestInit) => {
        const commands = JSON.parse(String(init?.body)) as string[][];
        return Response.json(
          commands.map((c) =>
            c[0] !== "INCR" ? { result: "OK" } : { result: c[1].startsWith("coach:t:") ? 1 : LIMITS.perDay + 1 },
          ),
        );
      }),
    );
    const res = await POST(forged({ "x-coach-ticket": issueTicket()!.ticket }));
    expect(res.status).toBe(429);
    expectModelUntouched();
  });

  it("answers 401 when the ticket's own uses are spent, so the page earns a new one", async () => {
    vi.stubGlobal("fetch", redisAnswering(LIMITS.perTicket + 1));
    const res = await POST(forged({ "x-coach-ticket": issueTicket()!.ticket }));
    expect(res.status).toBe(401);
    expectModelUntouched();
  });

  it("fails closed with 503 when no Redis is configured", async () => {
    delete process.env.KV_REST_API_URL;
    const res = await POST(forged({ "x-coach-ticket": issueTicket()!.ticket }));
    expect(res.status).toBe(503);
    expectModelUntouched();
  });

  it("fails closed with 503 when Redis cannot be reached", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("ECONNREFUSED"))));
    const res = await POST(forged({ "x-coach-ticket": issueTicket()!.ticket }));
    expect(res.status).toBe(503);
    expectModelUntouched();
  });
});

describe("/api/coach: positive control", () => {
  it("does reach the (mocked) model with a real ticket and room in every window", async () => {
    const res = await POST(forged({ "x-coach-ticket": issueTicket()!.ticket }));
    expect(res.status).toBe(200);
    await res.text(); // drain the stream so the handler finishes its turn
    expect(sdk.construct).toHaveBeenCalledTimes(1);
    expect(sdk.stream).toHaveBeenCalledTimes(1);
    // And the limiter was consulted on the way: three windows, two commands each.
    expect(redis).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(redis.mock.calls[0][1]?.body))).toHaveLength(6);
  });
});
