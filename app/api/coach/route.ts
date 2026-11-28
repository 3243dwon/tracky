// Server route for AI coaching. This is the ONLY place the Anthropic key lives —
// the browser posts the measured-numbers payload (lib/coach.ts), we call Claude
// Fable 5 here, and stream the coaching text back. No video, image, or landmark
// data is ever received or forwarded; only the derived JSON crosses the network.
//
// Fable 5 specifics honored here: thinking is always on (we omit the param) and
// depth is set with output_config.effort; a server-side fallback to Opus 4.8 keeps
// a false-positive safety refusal from blanking the card. Requires ANTHROPIC_API_KEY
// (and a 30-day-retention org — Fable 5 is not available under zero data retention).
import Anthropic from "@anthropic-ai/sdk";
import { COACH_SYSTEM, coachUserPrompt, sanitizeCoachPayload } from "@/lib/coach";
import { requireFeature } from "@/lib/entitlement.server";
import { clientIp, takeCoachSlot, verifyTicket } from "@/lib/coach-guard.server";

export const runtime = "nodejs";
export const maxDuration = 60; // Fable 5 turns can run long; give Vercel headroom.

// ————— abuse controls —————
//
// Every call to this route spends real money on the org's Anthropic key, the app is
// embedded in a public portfolio, and this repo is public, so every check below is
// readable by whoever wants to get past it. They run cheapest-first, and nothing
// reaches the model until all of them pass:
//
//   1. Same-origin. Turns away other sites' pages in a browser. curl can forge Origin,
//      so this is a filter for noise, not a defence; 2 and 5 are the defences.
//   2. A coaching ticket (401 without one). The page earns it by passing a Cloudflare
//      Turnstile challenge that the server verifies (app/api/coach/ticket); it is an
//      HMAC only this server can mint, and it expires. See lib/coach-guard.server.ts.
//   3. requireFeature(req, "coach"), the entitlement seam (lib/entitlement.ts). Today
//      it admits everyone, so it is a seam, not a paywall.
//   4. A body cap enforced BEFORE JSON.parse, then sanitizeCoachPayload(), which
//      rebuilds the body from known keys only so nothing a stranger invented reaches
//      the prompt.
//   5. The limiter (429), last because it is the one that costs a network call: uses
//      per ticket, calls per IP per hour, and calls per day across everyone. It fails
//      closed, so a deployment without Redis cannot spend at all.
//
// Above all of it, outside this repo, sits the monthly spend limit on the Anthropic
// workspace that owns ANTHROPIC_API_KEY. That is the ceiling if every gate here fails.
const MAX_BODY_CHARS = 16 * 1024;

function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  // x-forwarded-host is what survives Vercel's proxy; host is the local-dev answer.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  // Ahead of the key check on purpose: a stranger learns nothing about whether this
  // deployment is configured.
  if (!sameOrigin(req)) {
    return new Response("Forbidden.", { status: 403 });
  }

  // A forged Origin gets this far; it does not get past here without a ticket.
  const nonce = verifyTicket(req.headers.get("x-coach-ticket"));
  if (!nonce) {
    return new Response("Ticket required.", {
      status: 401,
      headers: { "cache-control": "no-store" },
    });
  }

  // "Where from" is settled; now "who". Before any body work — an unentitled caller
  // gets 402 and this route does no reading, parsing, or spending on their behalf.
  const denied = await requireFeature(req, "coach");
  if (denied) return denied;

  // What the caller sent is judged before what this deployment happens to hold, so a
  // malformed request reads the same whether or not a key is configured.
  const body = await req.text();
  if (body.length > MAX_BODY_CHARS) {
    return new Response("Payload too large.", { status: 413 });
  }

  let payload;
  try {
    payload = sanitizeCoachPayload(JSON.parse(body));
  } catch {
    return new Response("Bad request.", { status: 400 });
  }
  if (!payload) {
    return new Response("Bad request.", { status: 400 });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return new Response("AI coaching isn't configured on this server.", { status: 503 });
  }

  // Counted only once the request is one that would actually be sent to the model.
  const slot = await takeCoachSlot(nonce, clientIp(req));
  if (slot === "ticket-spent") {
    return new Response("Ticket used up.", { status: 401, headers: { "cache-control": "no-store" } });
  }
  if (slot === "limited") {
    return new Response("Too many coaching requests. Try again later.", {
      status: 429,
      headers: { "cache-control": "no-store", "retry-after": "600" },
    });
  }
  if (slot === "unavailable") {
    return new Response("AI coaching isn't available right now.", { status: 503 });
  }

  const client = new Anthropic({ apiKey });
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const s = client.beta.messages.stream({
          model: "claude-fable-5",
          max_tokens: 1200,
          betas: ["server-side-fallback-2026-06-01"],
          fallbacks: [{ model: "claude-opus-4-8" }],
          output_config: { effort: "medium" },
          system: COACH_SYSTEM,
          messages: [{ role: "user", content: coachUserPrompt(payload) }],
        });

        let sawText = false;
        s.on("text", (delta) => {
          sawText = true;
          controller.enqueue(encoder.encode(delta));
        });

        const final = await s.finalMessage();
        // A refusal that survived the fallback (both models declined) leaves no usable
        // text — say so plainly rather than showing an empty card.
        if (final.stop_reason === "refusal" && !sawText) {
          controller.enqueue(
            encoder.encode(
              "Coaching couldn't be generated for this swing. · 这一杆暂时无法生成教练建议。",
            ),
          );
        }
        controller.close();
      } catch {
        controller.enqueue(
          encoder.encode(
            "Sorry — coaching couldn't be generated right now. · 抱歉，暂时无法生成教练建议。",
          ),
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
