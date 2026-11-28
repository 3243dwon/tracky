// The abuse gate in front of /api/coach — everything that decides whether a request is
// allowed to spend money on the Anthropic key. Route handlers only; never import this
// from a component (it reads server secrets).
//
// ————— why each piece exists —————
//
// The repo is public, so anyone can read exactly what this route checks. A gate is
// only worth having if reading it does not tell you how to walk past it:
//
//   • Origin is a header. curl sets it to anything, so it only turns away browsers on
//     other sites. It stays in the route as a cheap first filter, not as a defence.
//   • A ticket is what a caller must hold. The page earns one by passing a Cloudflare
//     Turnstile challenge, which this server verifies with Cloudflare directly
//     (verifyTurnstile). The ticket is an HMAC over its own expiry and a nonce, signed
//     with COACH_TICKET_SECRET, so it cannot be minted without the secret and expires
//     on its own after TICKET_TTL_S. Tickets are stateless; the limiter below is
//     what stops one solved challenge from being replayed without end.
//   • The limiter counts in Redis (Upstash over REST, so there is no client library to
//     trust), with three windows: uses per ticket, calls per IP per hour, and calls
//     per day across everyone. The daily cap is the one that holds even against many
//     IPs, so it is what bounds the bill. The Anthropic workspace spend limit sits
//     above it as the last line, and lives outside this repo.
//
// Every check fails CLOSED. A missing secret, a missing Redis, or Redis or Cloudflare
// being unreachable all mean "no", because the cost of a wrong "yes" here is money.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const TICKET_TTL_S = 10 * 60;

/** Windows the limiter enforces. Changing a number here changes the policy, nothing else. */
export const LIMITS = {
  perTicket: 5, // one solved challenge buys at most this many coaching reads
  perIpPerHour: 20,
  perDay: 400, // everyone together; the ceiling on what strangers can spend
} as const;

const TICKET_VERSION = "v1";
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** The action the page's widget declares, so a token solved for anything else is refused. */
export const TURNSTILE_ACTION = "coach";

function ticketSecret(): string | null {
  const s = process.env.COACH_TICKET_SECRET;
  // Short secrets are refused rather than trusted: an HMAC is only as strong as its key.
  return s && s.length >= 32 ? s : null;
}

function sign(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data).digest("base64url");
}

// ————— tickets —————

export type Ticket = { ticket: string; nonce: string; expiresAt: number };

/** Mint a ticket. Returns null when the server holds no usable secret. */
export function issueTicket(now = Date.now()): Ticket | null {
  const secret = ticketSecret();
  if (!secret) return null;
  const expiresAt = now + TICKET_TTL_S * 1000;
  const nonce = randomBytes(16).toString("base64url");
  const body = `${TICKET_VERSION}.${expiresAt}.${nonce}`;
  return { ticket: `${body}.${sign(secret, `coach:${body}`)}`, nonce, expiresAt };
}

/**
 * The ticket's nonce if it is genuine and unexpired, otherwise null. Null too when the
 * server has no secret, so an unconfigured deployment admits no one.
 */
export function verifyTicket(raw: string | null, now = Date.now()): string | null {
  const secret = ticketSecret();
  if (!secret || !raw || raw.length > 256) return null;
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [version, exp, nonce, sig] = parts;
  if (version !== TICKET_VERSION || !/^\d{13}$/.test(exp) || !/^[\w-]{22}$/.test(nonce)) {
    return null;
  }
  const expected = Buffer.from(sign(secret, `coach:${version}.${exp}.${nonce}`));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  const expiresAt = Number(exp);
  // A ticket from the future is a forged or mis-clocked one; neither is admitted.
  if (expiresAt <= now || expiresAt > now + TICKET_TTL_S * 1000) return null;
  return nonce;
}

// ————— Turnstile —————

/** Ask Cloudflare whether this token is a real, fresh, solved `coach` challenge. */
export async function verifyTurnstile(token: unknown, ip: string | null): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret || typeof token !== "string" || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret, response: token });
  if (ip) form.set("remoteip", ip);
  try {
    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return false;
    const out = (await res.json()) as {
      success?: boolean;
      action?: string;
      metadata?: { result_with_testing_key?: boolean };
    };
    if (out.success !== true) return false;
    // Cloudflare's published test secret passes every token, so a hosted deployment
    // configured with it would have no gate at all. Its replies say so, and are
    // refused anywhere Vercel runs; off Vercel they are how local dev gets a ticket.
    if (out.metadata?.result_with_testing_key) return !process.env.VERCEL;
    return out.action === TURNSTILE_ACTION;
  } catch {
    return false;
  }
}

// ————— who is calling, as far as a network can tell —————

/**
 * The caller's IP. On Vercel, x-forwarded-for is written by the platform's edge and a
 * client-sent value is not passed through, so its first entry is the real client.
 */
export function clientIp(req: Request): string | null {
  const xff = req.headers.get("x-forwarded-for");
  const first = xff?.split(",")[0]?.trim();
  return first || req.headers.get("x-real-ip")?.trim() || null;
}

/**
 * The bucket an address is counted in. An IPv6 user is handed a whole /64, so keying
 * on the full address would give each of them 2^64 fresh allowances.
 */
export function ipBucket(ip: string | null): string {
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = ip.includes("::") ? [...h, ...Array(8 - h.length - t.length).fill("0"), ...t] : h;
  return groups
    .slice(0, 4)
    .map((g) => (parseInt(g, 16) || 0).toString(16))
    .join(":") + "::/64";
}

// ————— the limiter —————

/**
 * "ticket-spent" is told apart from "limited" because the page can fix it (solve a new
 * challenge, get a new ticket), while a full IP or daily window it cannot.
 */
export type LimitVerdict = "ok" | "ticket-spent" | "limited" | "unavailable";

function redis(): { url: string; token: string } | null {
  // Vercel's Upstash integration injects the KV_* names; a direct Upstash setup uses
  // the UPSTASH_* ones. Either is accepted so the integration choice is not a code edit.
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

/**
 * Count one coaching call against every window, and say whether it may proceed.
 * Denied attempts still count: hammering a full window keeps it full.
 */
export async function takeCoachSlot(
  nonce: string,
  ip: string | null,
  now = Date.now(),
): Promise<LimitVerdict> {
  const conn = redis();
  const secret = ticketSecret();
  if (!conn || !secret) return "unavailable";

  // Redis holds a keyed hash of the address, never the address itself.
  const who = createHmac("sha256", secret).update(ipBucket(ip)).digest("base64url").slice(0, 22);
  const hour = Math.floor(now / 3_600_000);
  const day = new Date(now).toISOString().slice(0, 10);
  const windows: Array<[key: string, ttl: number, max: number]> = [
    [`coach:t:${nonce}`, TICKET_TTL_S, LIMITS.perTicket],
    [`coach:ip:${who}:${hour}`, 3600, LIMITS.perIpPerHour],
    [`coach:day:${day}`, 26 * 3600, LIMITS.perDay],
  ];
  // SET NX EX then INCR: the expiry is set once, when the window opens, so a busy key
  // cannot keep pushing its own reset further away.
  const commands = windows.flatMap(([key, ttl]) => [
    ["SET", key, "0", "EX", String(ttl), "NX"],
    ["INCR", key],
  ]);

  try {
    const res = await fetch(`${conn.url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${conn.token}`, "content-type": "application/json" },
      body: JSON.stringify(commands),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return "unavailable";
    const out = (await res.json()) as Array<{ result?: unknown; error?: string }>;
    if (!Array.isArray(out) || out.length !== commands.length) return "unavailable";
    for (let i = 0; i < windows.length; i++) {
      const count = out[i * 2 + 1]?.result;
      if (typeof count !== "number") return "unavailable";
      if (count > windows[i][2]) return i === 0 ? "ticket-spent" : "limited";
    }
    return "ok";
  } catch {
    return "unavailable";
  }
}
