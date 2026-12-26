import { ImageResponse } from "next/og";

// Apple touch / home-screen icon (PNG, generated at build). iOS masks the corners, so the
// sky is full-bleed. The mark is a swing arc coming down to a ball that sits on the horizon.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex" }}>
        <svg width="180" height="180" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#5766a4" />
              <stop offset="1" stopColor="#e7c6bb" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill="#c5cde6" />
          <rect width="64" height="46" fill="url(#s)" />
          <path d="M42 46C20 44 10 28 20 16C27 8 40 9 47 18" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          <circle cx="42" cy="46" r="7" fill="#f6ab7d" />
          <circle cx="42" cy="46" r="4" fill="#fff3e9" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
