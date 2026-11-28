// Trades a solved Turnstile challenge for a short-lived coaching ticket.
//
// This route spends nothing on the Anthropic key. It exists so the expensive route
// (/api/coach) can check a cheap HMAC on every call instead of calling Cloudflare
// every time, and so that one human-solved challenge is the price of a handful of
// coaching reads, not of an unlimited number. How many is set in lib/coach-guard.server.ts.
import { clientIp, issueTicket, verifyTurnstile } from "@/lib/coach-guard.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 4 * 1024;
const noStore = { "cache-control": "no-store" };

export async function POST(req: Request) {
  // Configuration first: with no secrets there is nothing to hand out, and saying so
  // tells a stranger no more than every other request here would.
  if (!process.env.TURNSTILE_SECRET_KEY || !issueTicket()) {
    return new Response("AI coaching isn't configured on this server.", {
      status: 503,
      headers: noStore,
    });
  }

  const body = await req.text();
  if (body.length > MAX_BODY_CHARS) {
    return new Response("Payload too large.", { status: 413, headers: noStore });
  }
  let token: unknown;
  try {
    token = (JSON.parse(body) as { turnstile?: unknown })?.turnstile;
  } catch {
    return new Response("Bad request.", { status: 400, headers: noStore });
  }

  if (!(await verifyTurnstile(token, clientIp(req)))) {
    return new Response("Challenge failed.", { status: 403, headers: noStore });
  }

  const issued = issueTicket();
  if (!issued) {
    return new Response("AI coaching isn't configured on this server.", {
      status: 503,
      headers: noStore,
    });
  }
  return Response.json(
    { ticket: issued.ticket, expiresAt: issued.expiresAt },
    { headers: noStore },
  );
}
