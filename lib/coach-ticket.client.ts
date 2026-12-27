// The browser half of the coaching gate: pass a Cloudflare Turnstile challenge, trade
// the token for a short-lived ticket (app/api/coach/ticket), and attach that ticket to
// every /api/coach call. The server half, and why it exists, is lib/coach-guard.server.ts.
//
// Turnstile's script is loaded only when the player asks for coaching, never on page
// load, so a player who never opts in never contacts Cloudflare.
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type TurnstileApi = {
  render(
    el: HTMLElement,
    opts: {
      sitekey: string;
      action: string;
      appearance?: "always" | "execute" | "interaction-only";
      callback: (token: string) => void;
      "error-callback": () => void;
      "expired-callback": () => void;
    },
  ): string;
  remove(id: string): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

/** Without a site key coaching can never start here, so the page does not offer it. */
export const coachReady = !!SITE_KEY;

export class CoachNotConfigured extends Error {}

let script: Promise<TurnstileApi> | null = null;
let held: { ticket: string; expiresAt: number } | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  script ??= new Promise<TurnstileApi>((resolve, reject) => {
    const el = document.createElement("script");
    el.src = SCRIPT_SRC;
    el.async = true;
    el.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile")));
    el.onerror = () => {
      script = null; // let the next attempt try again rather than fail forever
      reject(new Error("turnstile"));
    };
    document.head.appendChild(el);
  });
  return script;
}

async function solve(container: HTMLElement, siteKey: string): Promise<string> {
  const turnstile = await loadTurnstile();
  return new Promise<string>((resolve, reject) => {
    // "interaction-only": invisible for most players, a checkbox for the few Cloudflare
    // is unsure about. The widget lives in the coaching card so that checkbox has a home.
    const id = turnstile.render(container, {
      sitekey: siteKey,
      action: "coach",
      appearance: "interaction-only",
      callback: (token) => {
        turnstile.remove(id);
        resolve(token);
      },
      "error-callback": () => {
        turnstile.remove(id);
        reject(new Error("turnstile"));
      },
      "expired-callback": () => {
        turnstile.remove(id);
        reject(new Error("turnstile"));
      },
    });
  });
}

/** A ticket good for at least the next 30 seconds, earning a fresh one when needed. */
export async function coachTicket(container: HTMLElement): Promise<string> {
  if (held && held.expiresAt - Date.now() > 30_000) return held.ticket;
  if (!SITE_KEY) throw new CoachNotConfigured();
  const token = await solve(container, SITE_KEY);
  const res = await fetch("/api/coach/ticket", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ turnstile: token }),
  });
  if (res.status === 503) throw new CoachNotConfigured();
  if (!res.ok) throw new Error(`ticket ${res.status}`);
  held = (await res.json()) as { ticket: string; expiresAt: number };
  return held.ticket;
}

/** Forget the held ticket, after the server refused it or it ran out of uses. */
export function dropCoachTicket() {
  held = null;
}
