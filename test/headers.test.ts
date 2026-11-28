import { describe, expect, it } from "vitest";
import nextConfig from "../next.config.mjs";

// The security headers are config, and config is easy to drop in a refactor. These
// assertions are the wall: the camera app stays unframeable and the header set stays whole.
async function headersFor(source: string) {
  const rules = (await nextConfig.headers?.()) ?? [];
  const rule = rules.find((r) => r.source === source);
  return new Map((rule?.headers ?? []).map((h) => [h.key, h.value]));
}

describe("security headers", () => {
  it("apply to every route", async () => {
    expect((await headersFor("/:path*")).size).toBeGreaterThan(0);
  });

  it("forbid framing, enforced (frame-ancestors is ignored in Report-Only)", async () => {
    const h = await headersFor("/:path*");
    expect(h.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(h.get("X-Frame-Options")).toBe("DENY");
  });

  it("grant the camera to this origin only", async () => {
    const h = await headersFor("/:path*");
    expect(h.get("Permissions-Policy")).toContain("camera=(self)");
    expect(h.get("Permissions-Policy")).toContain("microphone=()");
  });

  it("carry the rest of the hardening set", async () => {
    const h = await headersFor("/:path*");
    expect(h.get("X-Content-Type-Options")).toBe("nosniff");
    expect(h.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(h.get("Strict-Transport-Security")).toContain("includeSubDomains");
    expect(h.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
  });

  it("keep a fetch policy with no wildcard sources", async () => {
    const h = await headersFor("/:path*");
    const full = `${h.get("Content-Security-Policy")}; ${h.get("Content-Security-Policy-Report-Only") ?? ""}`;
    expect(full).toContain("default-src 'self'");
    expect(full).not.toMatch(/(^|\s)(https?:|\*)(\s|;|$)/);
  });

  it("let Turnstile load and draw, so enforcing the policy can't switch off AI coaching", async () => {
    const policy = (await headersFor("/:path*")).get("Content-Security-Policy-Report-Only") ?? "";
    const directive = (name: string) =>
      policy.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).toContain("https://challenges.cloudflare.com");
    expect(directive("frame-src")).toContain("https://challenges.cloudflare.com");
  });
});
