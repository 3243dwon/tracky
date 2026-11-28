// Security headers for every response. test/headers.test.ts fails if any go missing.
//
// Tracky asks for the camera, so it must never render inside another site's frame:
// frame-ancestors 'none' plus X-Frame-Options DENY, both enforced, and the camera is
// granted to this origin only.
//
// The full fetch policy ships as Content-Security-Policy-Report-Only first: pose
// detection pulls MediaPipe's WASM loader from jsDelivr and the model from Google
// Cloud Storage, and a wrong guess there would break the one thing the app does. Once
// consoles stay clean on real phones, rename the header to enforce it.
// 'unsafe-inline' is for Next's inline page-data scripts and React's style attributes;
// 'wasm-unsafe-eval' lets MediaPipe compile its WASM. challenges.cloudflare.com is
// Turnstile, the bot check AI coaching asks for before it spends anything
// (lib/coach-ticket.client.ts): its script loads from there and draws in a frame from there.

const enforced = ["frame-ancestors 'none'", "base-uri 'self'", "object-src 'none'"].join("; ");

const reportOnly = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self' https://cdn.jsdelivr.net https://storage.googleapis.com",
  "worker-src 'self' blob:",
  "frame-src https://challenges.cloudflare.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

export const securityHeaders = [
  { key: "Content-Security-Policy", value: enforced },
  { key: "Content-Security-Policy-Report-Only", value: reportOnly },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pose detection + analysis run entirely client-side (MediaPipe WASM from CDN).
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
